"""API личного кабинета клиента: вход по номеру и паролю, заявки, документы, договор."""

import mimetypes
from pathlib import Path

from django.contrib.auth.models import User
from django.db import transaction
from django.http import FileResponse, Http404
from django.shortcuts import get_object_or_404
from rest_framework import permissions, serializers, status
from rest_framework.authtoken.models import Token
from rest_framework.parsers import FormParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.cars.api import public_cars

from . import services as svc
from .models import Application, ApplicationDocument, Client, MurabahaSettings, RequiredDocType

S = Application.Status
OPEN_STATUSES = [S.NEW, S.ASSIGNED, S.COLLECTING, S.REVIEW, S.APPROVED, S.CONTRACT, S.CONFIRMED, S.READY]
UPLOAD_STATUSES = [S.NEW, S.ASSIGNED, S.COLLECTING]
MAX_UPLOAD = 10 * 1024 * 1024
ALLOWED_EXT = {".pdf", ".jpg", ".jpeg", ".png", ".heic", ".webp"}


class AuthThrottle(AnonRateThrottle):
    rate = "30/hour"


def client_of(request) -> Client:
    client = Client.objects.filter(user=request.user).first()
    if not client:
        raise Http404("Профиль клиента не найден")
    return client


# ---------- Вход ----------


class PublicAuthView(APIView):
    permission_classes = [permissions.AllowAny]
    throttle_classes = [AuthThrottle]
    authentication_classes = []  # публичный шаг входа: чужая сессия (Django-админка) не должна требовать CSRF


class AuthCheckView(PublicAuthView):
    """Первый шаг: по номеру решаем — спросить пароль или предложить его придумать."""

    def post(self, request):
        try:
            phone = svc.normalize_phone(request.data.get("phone", ""))
        except svc.PhoneError as e:
            return Response({"detail": str(e)}, status=400)
        return Response({"phone": phone, "state": svc.login_state(phone)})


def signed_in(user, phone):
    client = Client.objects.filter(phone=phone).first()
    if client and client.user_id != user.pk:
        client.user = user
        client.save(update_fields=["user"])
    token, _ = Token.objects.get_or_create(user=user)
    return Response({"token": token.key, "profile": ProfileSerializer(client).data if client else None, "phone": phone})


class LoginView(PublicAuthView):
    def post(self, request):
        try:
            phone = svc.normalize_phone(request.data.get("phone", ""))
            user = svc.login_with_password(phone, request.data.get("password", ""))
        except (svc.PhoneError, svc.AuthError) as e:
            return Response({"detail": str(e)}, status=400)
        return signed_in(user, phone)


class RegisterView(PublicAuthView):
    def post(self, request):
        try:
            phone = svc.normalize_phone(request.data.get("phone", ""))
            user = svc.register_with_password(phone, request.data.get("password", ""))
        except (svc.PhoneError, svc.AuthError) as e:
            return Response({"detail": str(e)}, status=400)
        return signed_in(user, phone)


class PasswordView(APIView):
    """Смена пароля в профиле: нужен текущий."""

    def post(self, request):
        user = request.user
        if not user.check_password(request.data.get("old_password", "")):
            return Response({"detail": "Текущий пароль указан неверно"}, status=400)
        try:
            svc.check_password_rules(request.data.get("new_password", ""))
        except svc.AuthError as e:
            return Response({"detail": str(e)}, status=400)
        user.set_password(request.data["new_password"])
        user.save()
        # Выйти на других устройствах: старый токен удаляем, выдаём новый
        Token.objects.filter(user=user).delete()
        return Response({"token": Token.objects.create(user=user).key})


class LogoutView(APIView):
    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=204)


# ---------- Профиль ----------


class ProfileSerializer(serializers.ModelSerializer):
    class Meta:
        model = Client
        fields = ("full_name", "phone", "inn")
        read_only_fields = ("phone",)

    def validate_full_name(self, v):
        v = " ".join(v.split())
        if len(v) < 5 or " " not in v:
            raise serializers.ValidationError("Укажите фамилию и имя полностью")
        return v

    def validate_inn(self, v):
        if v and (not v.isdigit() or len(v) != 14):
            raise serializers.ValidationError("ИНН — 14 цифр")
        return v


class ProfileView(APIView):
    def get(self, request):
        client = Client.objects.filter(user=request.user).first()
        return Response({"phone": request.user.username, "profile": ProfileSerializer(client).data if client else None})

    def put(self, request):
        client = Client.objects.filter(user=request.user).first()
        ser = ProfileSerializer(client, data=request.data, partial=bool(client))
        ser.is_valid(raise_exception=True)
        if client:
            ser.save()
        else:
            client = ser.save(user=request.user, phone=request.user.username)
        return Response(ProfileSerializer(client).data)


# ---------- Заявки ----------


class DocumentSerializer(serializers.ModelSerializer):
    doc_type_name = serializers.CharField(source="doc_type.name")
    status_label = serializers.CharField(source="get_status_display")
    filename = serializers.SerializerMethodField()

    class Meta:
        model = ApplicationDocument
        fields = ("id", "doc_type", "doc_type_name", "status", "status_label", "comment", "uploaded_at", "filename")

    def get_filename(self, obj):
        return Path(obj.file.name).name


class ApplicationListSerializer(serializers.ModelSerializer):
    car_title = serializers.SerializerMethodField()
    car_slug = serializers.CharField(source="car.slug")
    status_label = serializers.CharField(source="get_status_display")
    kind_label = serializers.CharField(source="get_kind_display")
    car_photo = serializers.SerializerMethodField()

    class Meta:
        model = Application
        fields = ("id", "car_title", "car_slug", "car_photo", "kind", "kind_label", "status", "status_label", "total",
                  "monthly", "term_months", "created_at")

    def get_car_title(self, obj):
        return f"{obj.car.brand.name} {obj.car.model.name} {obj.car.year}"

    def get_car_photo(self, obj):
        photo = next(iter(obj.car.photos.all()), None)
        return photo.image.url if photo and photo.image else None


class ApplicationDetailSerializer(ApplicationListSerializer):
    manager = serializers.SerializerMethodField()
    documents = DocumentSerializer(many=True)
    doc_types = serializers.SerializerMethodField()
    missing = serializers.SerializerMethodField()
    history = serializers.SerializerMethodField()
    contract = serializers.SerializerMethodField()
    schedule = serializers.SerializerMethodField()
    can_upload = serializers.SerializerMethodField()

    class Meta(ApplicationListSerializer.Meta):
        fields = ApplicationListSerializer.Meta.fields + (
            "price", "down_payment", "markup", "manager", "documents", "doc_types", "missing", "history",
            "contract", "schedule", "can_upload", "note",
        )

    def get_manager(self, obj):
        m = obj.manager
        if not m:
            return None
        req = self.context["request"]
        return {"full_name": m.full_name, "phone": m.phone, "whatsapp": m.whatsapp,
                "photo": req.build_absolute_uri(m.photo.url) if m.photo else None}

    def get_doc_types(self, obj):
        return [{"id": d.id, "name": d.name, "is_required": d.is_required, "for_guarantor": d.for_guarantor}
                for d in svc.doc_types_for(obj)]

    def get_missing(self, obj):
        return [d.name for d in svc.missing_required_docs(obj)]

    def get_history(self, obj):
        labels = dict(S.choices)
        return [{"status": h.to_status, "label": labels.get(h.to_status, h.to_status), "at": h.at, "comment": h.comment}
                for h in obj.history.all().order_by("at")]

    def get_contract(self, obj):
        c = getattr(obj, "contract", None)
        if not c or obj.status in (S.NEW, S.ASSIGNED, S.COLLECTING, S.REVIEW, S.APPROVED):
            return None
        return {"text": c.text, "has_pdf": bool(c.text), "generated_at": c.generated_at, "confirmed_at": c.confirmed_at}

    def get_schedule(self, obj):
        if not getattr(obj, "contract", None):
            return []
        return [{"n": p.n, "due_date": p.due_date, "amount": p.amount} for p in obj.schedule.all()]

    def get_can_upload(self, obj):
        return obj.status in UPLOAD_STATUSES


class CreateApplicationSerializer(serializers.Serializer):
    car_slug = serializers.SlugField()
    kind = serializers.ChoiceField(choices=Application.Kind.choices, default=Application.Kind.MURABAHA)
    term_months = serializers.IntegerField(required=False, min_value=1)
    down_payment = serializers.IntegerField(required=False, min_value=0)
    note = serializers.CharField(required=False, allow_blank=True, max_length=1000)

    def validate(self, data):
        car = public_cars().filter(slug=data["car_slug"]).first()
        if not car:
            raise serializers.ValidationError({"car_slug": "Автомобиль недоступен"})
        data["car"] = car
        if data["kind"] == Application.Kind.MURABAHA:
            s = MurabahaSettings.get()
            term, down = data.get("term_months"), data.get("down_payment")
            if term not in s.terms():
                raise serializers.ValidationError({"term_months": "Недоступный срок"})
            if down is None or down * 100 < car.price_usd * s.min_down_payment_percent or down >= car.price_usd:
                raise serializers.ValidationError({"down_payment": f"Взнос — от {s.min_down_payment_percent}% и меньше цены"})
            data["calc"] = s.calculate(car.price_usd, down, term)
        return data


class ApplicationsView(APIView):
    def get(self, request):
        client = Client.objects.filter(user=request.user).first()
        qs = client.applications.select_related("car__brand", "car__model").prefetch_related("car__photos") if client else []
        return Response(ApplicationListSerializer(qs, many=True).data)

    def post(self, request):
        client = Client.objects.filter(user=request.user).first()
        if not client:
            return Response({"detail": "Сначала заполните профиль"}, status=400)
        ser = CreateApplicationSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        d = ser.validated_data
        existing = client.applications.filter(car=d["car"], status__in=OPEN_STATUSES).first()
        if existing:
            return Response({"id": existing.pk, "existing": True}, status=200)
        calc = d.get("calc") or {"price": d["car"].price_usd, "down_payment": d["car"].price_usd, "markup": 0,
                                 "total": d["car"].price_usd, "monthly": 0, "term_months": None}
        with transaction.atomic():
            app = Application.objects.create(
                client=client, car=d["car"], kind=d["kind"], note=d.get("note", ""),
                term_months=calc["term_months"], price=calc["price"], down_payment=calc["down_payment"],
                markup=calc["markup"], total=calc["total"], monthly=calc["monthly"],
            )
            app.history.create(from_status="", to_status=S.NEW, comment="Заявка с сайта")
            svc.assign_manager(app)
        return Response({"id": app.pk}, status=201)


def own_app(request, pk) -> Application:
    return get_object_or_404(
        Application.objects.select_related("car__brand", "car__model", "manager", "client"),
        pk=pk, client__user=request.user,
    )


class ApplicationDetailView(APIView):
    def get(self, request, pk):
        app = own_app(request, pk)
        return Response(ApplicationDetailSerializer(app, context={"request": request}).data)


class DocumentUploadView(APIView):
    parser_classes = [MultiPartParser, FormParser]

    def post(self, request, pk):
        app = own_app(request, pk)
        if app.status not in UPLOAD_STATUSES:
            return Response({"detail": "Сейчас документы загружать нельзя"}, status=400)
        f = request.FILES.get("file")
        doc_type = RequiredDocType.objects.filter(pk=request.data.get("doc_type")).first()
        if not f or not doc_type:
            return Response({"detail": "Выберите тип документа и файл"}, status=400)
        if f.size > MAX_UPLOAD:
            return Response({"detail": "Файл больше 10 МБ"}, status=400)
        if Path(f.name).suffix.lower() not in ALLOWED_EXT:
            return Response({"detail": "Допустимы PDF, JPG, PNG, HEIC"}, status=400)
        # предыдущий непринятый файл этого типа заменяем
        for old in app.documents.filter(doc_type=doc_type).exclude(status=ApplicationDocument.Status.ACCEPTED):
            old.file.delete(save=False)
            old.delete()
        doc = ApplicationDocument.objects.create(application=app, doc_type=doc_type, file=f)
        return Response(DocumentSerializer(doc).data, status=201)


class DocumentDeleteView(APIView):
    def delete(self, request, pk, doc_id):
        app = own_app(request, pk)
        doc = get_object_or_404(app.documents, pk=doc_id)
        if app.status not in UPLOAD_STATUSES or doc.status == ApplicationDocument.Status.ACCEPTED:
            return Response({"detail": "Этот документ удалить нельзя"}, status=400)
        doc.file.delete(save=False)
        doc.delete()
        return Response(status=204)


class SubmitView(APIView):
    def post(self, request, pk):
        app = own_app(request, pk)
        if app.status not in UPLOAD_STATUSES:
            return Response({"detail": "Заявка уже на проверке"}, status=400)
        missing = svc.missing_required_docs(app)
        if missing:
            return Response({"detail": "Не хватает: " + ", ".join(d.name for d in missing)}, status=400)
        svc.set_status(app, S.REVIEW, by_user=request.user, comment="Клиент отправил документы")
        return Response({"status": app.status})


class CancelView(APIView):
    def post(self, request, pk):
        app = own_app(request, pk)
        if app.status in (S.READY, S.CLOSED, S.CANCELLED):
            return Response({"detail": "Заявку нельзя отменить на этом этапе"}, status=400)
        svc.set_status(app, S.CANCELLED, by_user=request.user, comment="Отменена клиентом")
        return Response({"status": app.status})


class ContractConfirmView(APIView):
    def post(self, request, pk):
        app = own_app(request, pk)
        if app.status != S.CONTRACT:
            return Response({"detail": "Договор ещё не готов"}, status=400)
        if not request.data.get("agree"):
            return Response({"detail": "Отметьте, что ознакомились с договором"}, status=400)
        ip = request.META.get("HTTP_X_FORWARDED_FOR", "").split(",")[0].strip() or request.META.get("REMOTE_ADDR")
        svc.confirm_contract(app, ip)
        return Response({"status": app.status})


# ---------- Скачивание приватных файлов ----------


def staff_can_see(user, app: Application) -> bool:
    if not user.is_staff:
        return False
    if user.is_superuser:
        return True
    manager = getattr(user, "manager", None)
    if manager:
        return app.manager_id == manager.pk
    return user.has_perm("murabaha.view_application")


def _file_response(f, name):
    ctype = mimetypes.guess_type(name)[0] or "application/octet-stream"
    resp = FileResponse(f.open("rb"), content_type=ctype)
    resp["Content-Disposition"] = f'inline; filename="{Path(name).name}"'
    resp["Cache-Control"] = "private, no-store"
    return resp


class DocumentFileView(APIView):
    def get(self, request, doc_id):
        doc = get_object_or_404(ApplicationDocument.objects.select_related("application__client"), pk=doc_id)
        app = doc.application
        if app.client.user_id != request.user.pk and not staff_can_see(request.user, app):
            raise Http404
        return _file_response(doc.file, doc.file.name)


class ContractFileView(APIView):
    def get(self, request, pk):
        app = get_object_or_404(Application.objects.select_related("client"), pk=pk)
        if app.client.user_id != request.user.pk and not staff_can_see(request.user, app):
            raise Http404
        c = getattr(app, "contract", None)
        if not c or not c.text:
            raise Http404
        return _file_response(svc.ensure_contract_pdf(c), f"Договор_{app.pk}.pdf")
