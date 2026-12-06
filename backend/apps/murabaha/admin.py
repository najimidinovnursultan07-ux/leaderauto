from django.contrib import admin, messages
from django.shortcuts import get_object_or_404, redirect
from django.urls import reverse
from django.utils.html import format_html
from unfold.admin import ModelAdmin, TabularInline
from unfold.decorators import action

from . import services as svc
from .models import (
    Application,
    ApplicationDocument,
    Client,
    Contract,
    Manager,
    MurabahaSettings,
    PaymentSchedule,
    RequiredDocType,
    StatusHistory,
)

S = Application.Status


@admin.register(MurabahaSettings)
class MurabahaSettingsAdmin(ModelAdmin):
    def has_add_permission(self, request):
        return not MurabahaSettings.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(RequiredDocType)
class RequiredDocTypeAdmin(ModelAdmin):
    list_display = ("name", "is_required", "for_guarantor", "order")
    list_editable = ("is_required", "for_guarantor", "order")


@admin.register(Manager)
class ManagerAdmin(ModelAdmin):
    list_display = ("full_name", "phone", "is_active", "open_count")
    list_editable = ("is_active",)
    autocomplete_fields = ("user",)

    @admin.display(description="Открытых заявок")
    def open_count(self, obj):
        return obj.applications.exclude(status__in=[S.CLOSED, S.CANCELLED, S.REJECTED]).count()


@admin.register(Client)
class ClientAdmin(ModelAdmin):
    list_display = ("full_name", "phone", "inn", "created_at")
    search_fields = ("full_name", "phone", "inn")
    readonly_fields = ("user",)


class DocumentInline(TabularInline):
    model = ApplicationDocument
    extra = 0
    fields = ("doc_type", "open_file", "status", "comment", "uploaded_at")
    readonly_fields = ("doc_type", "open_file", "uploaded_at")

    def has_add_permission(self, request, obj=None):
        return False

    @admin.display(description="Файл")
    def open_file(self, obj):
        if not obj.pk:
            return "—"
        return format_html('<a href="{}" target="_blank">Открыть</a>', reverse("private-document", args=[obj.pk]))


class ScheduleInline(TabularInline):
    model = PaymentSchedule
    extra = 0
    readonly_fields = ("n", "due_date", "amount")
    can_delete = False

    def has_add_permission(self, request, obj=None):
        return False


class HistoryInline(TabularInline):
    model = StatusHistory
    extra = 0
    can_delete = False
    fields = ("at", "from_status", "to_status", "by_user", "comment")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False


class ContractInline(TabularInline):
    model = Contract
    extra = 0
    can_delete = False
    fields = ("open_pdf", "generated_at", "confirmed_at", "confirm_ip")
    readonly_fields = fields

    def has_add_permission(self, request, obj=None):
        return False

    @admin.display(description="PDF")
    def open_pdf(self, obj):
        if not obj.pdf:
            return "—"
        return format_html('<a href="{}" target="_blank">Открыть договор</a>', reverse("private-contract", args=[obj.application_id]))


@admin.register(Application)
class ApplicationAdmin(ModelAdmin):
    list_display = ("__str__", "car", "kind", "status", "manager", "total", "monthly", "created_at")
    list_filter = ("status", "kind", "manager")
    search_fields = ("client__full_name", "client__phone", "id")
    autocomplete_fields = ("client", "car")
    inlines = [DocumentInline, ContractInline, ScheduleInline, HistoryInline]
    actions_detail = ["approve", "request_docs", "reject", "generate_contract", "mark_closed"]
    fieldsets = (
        ("Заявка", {"fields": ("client", "car", "kind", "status", "manager", "note")}),
        ("Расчёт", {"fields": ("price", "down_payment", "term_months", "markup", "total", "monthly")}),
    )

    def _is_manager_only(self, request):
        return not request.user.is_superuser and hasattr(request.user, "manager")

    def get_queryset(self, request):
        qs = super().get_queryset(request).select_related("client", "car__brand", "car__model", "manager")
        if self._is_manager_only(request):
            qs = qs.filter(manager=request.user.manager)  # менеджер видит только свои заявки
        return qs

    def get_readonly_fields(self, request, obj=None):
        ro = ["status"]  # статус меняется кнопками — так клиент получает уведомления и пишется история
        if self._is_manager_only(request):
            ro += ["client", "car", "kind", "manager", "price", "down_payment", "term_months", "markup", "total", "monthly"]
        return ro

    def save_formset(self, request, form, formset, change):
        super().save_formset(request, form, formset, change)
        if formset.model is not ApplicationDocument:
            return
        app = form.instance
        rejected = app.documents.filter(status=ApplicationDocument.Status.REJECTED)
        if app.status == S.REVIEW and rejected.exists():
            names = ", ".join(d.doc_type.name for d in rejected)
            svc.set_status(app, S.COLLECTING, by_user=request.user, comment=f"Отклонены: {names}")
            messages.warning(request, "Клиенту отправлено уведомление: нужно дозагрузить документы.")

    def _get(self, request, object_id):
        return get_object_or_404(self.get_queryset(request), pk=object_id)

    def _back(self, object_id):
        return redirect(reverse("admin:murabaha_application_change", args=[object_id]))

    @action(description="Одобрить", icon="check_circle")
    def approve(self, request, object_id):
        app = self._get(request, object_id)
        if app.status != S.REVIEW:
            messages.error(request, "Одобрить можно заявку в статусе «На проверке».")
        elif app.documents.exclude(status=ApplicationDocument.Status.ACCEPTED).exists() or svc.missing_required_docs(app):
            messages.error(request, "Сначала примите все документы (статус «Принят») и сохраните.")
        else:
            svc.set_status(app, S.APPROVED, by_user=request.user)
            messages.success(request, "Заявка одобрена.")
        return self._back(object_id)

    @action(description="Запросить документы", icon="upload_file")
    def request_docs(self, request, object_id):
        app = self._get(request, object_id)
        if app.status in (S.NEW, S.ASSIGNED, S.REVIEW):
            svc.set_status(app, S.COLLECTING, by_user=request.user)
            messages.success(request, "Клиенту отправлено уведомление о документах.")
        else:
            messages.error(request, "На этом этапе нельзя.")
        return self._back(object_id)

    @action(description="Отклонить", icon="block")
    def reject(self, request, object_id):
        app = self._get(request, object_id)
        if app.status in (S.CONFIRMED, S.READY, S.CLOSED, S.CANCELLED, S.REJECTED):
            messages.error(request, "На этом этапе отклонить нельзя.")
        else:
            svc.set_status(app, S.REJECTED, by_user=request.user)
            messages.success(request, "Заявка отклонена, клиент уведомлён.")
        return self._back(object_id)

    @action(description="Сформировать договор", icon="description")
    def generate_contract(self, request, object_id):
        app = self._get(request, object_id)
        if app.status not in (S.APPROVED, S.CONTRACT):
            messages.error(request, "Договор формируется после одобрения заявки.")
        else:
            try:
                svc.generate_contract(app, by_user=request.user)
                messages.success(request, "Договор и график сформированы. Клиент получил уведомление.")
            except RuntimeError as e:
                messages.error(request, str(e))
        return self._back(object_id)

    @action(description="Оплачено в офисе — закрыть", icon="paid")
    def mark_closed(self, request, object_id):
        app = self._get(request, object_id)
        if app.status != S.READY:
            messages.error(request, "Закрыть можно заявку в статусе «Готово к оплате».")
        else:
            svc.set_status(app, S.CLOSED, by_user=request.user, comment="Оплата получена в офисе")
            app.car.status = app.car.Status.SOLD
            app.car.save(update_fields=["status"])
            messages.success(request, "Заявка закрыта, автомобиль отмечен как проданный.")
        return self._back(object_id)
