from django.contrib.auth.models import Group, User
from django.db import transaction
from django.urls import reverse
from rest_framework import serializers

from apps.cars.models import Brand, Car, CarDeliveryEvent, CarModel, CarPhoto
from apps.murabaha.models import (
    Application, ApplicationDocument, Client, Manager, MurabahaSettings, RequiredDocType,
)
from apps.murabaha import services as svc
from apps.salon.models import QuickFilter, Reel, SalonProfile

from .roles import CONTENT_GROUP, ROLE_LABELS, SALES_GROUP, main_role


class ClearableFilesMixin:
    """Поле <name>_clear=1 в запросе удаляет файл (логотип, обложку и т.д.)."""

    def update(self, instance, validated_data):
        data = getattr(self, "initial_data", {}) or {}
        for f in instance._meta.get_fields():
            if getattr(f, "upload_to", None) is not None and str(data.get(f"{f.name}_clear", "")).lower() in ("1", "true"):
                getattr(instance, f.name).delete(save=False)
                setattr(instance, f.name, None)
        return super().update(instance, validated_data)


# ---------- Сайт ----------


class SalonSerializer(ClearableFilesMixin, serializers.ModelSerializer):
    class Meta:
        model = SalonProfile
        exclude = ("id",)


class ReelSerializer(ClearableFilesMixin, serializers.ModelSerializer):
    car_title = serializers.CharField(source="car.__str__", read_only=True, default="")

    class Meta:
        model = Reel
        fields = "__all__"

    def validate(self, attrs):
        url = attrs.get("url", getattr(self.instance, "url", ""))
        file = attrs.get("file", getattr(self.instance, "file", None))
        if "file" not in attrs and str(self.initial_data.get("file_clear", "")).lower() in ("1", "true"):
            file = None
        if not url and not file:
            raise serializers.ValidationError({"url": "Укажите ссылку на видео или загрузите файл."})
        return attrs


class QuickFilterSerializer(serializers.ModelSerializer):
    count = serializers.SerializerMethodField()

    class Meta:
        model = QuickFilter
        exclude = ("icon",)

    def get_count(self, obj):
        from apps.cars.api import public_cars

        return obj.apply(public_cars()).count()

    def validate(self, attrs):
        kind = attrs.get("kind", getattr(self.instance, "kind", None))
        pmin = attrs.get("price_min", getattr(self.instance, "price_min", None))
        pmax = attrs.get("price_max", getattr(self.instance, "price_max", None))
        if kind == QuickFilter.Kind.PRICE and pmin is None and pmax is None:
            raise serializers.ValidationError({"price_min": "Для ценового фильтра укажите цену от или до."})
        if pmin is not None and pmax is not None and pmax <= pmin:
            raise serializers.ValidationError({"price_max": "«Цена до» должна быть больше «цены от»."})
        return attrs


# ---------- Автомобили ----------


class CarModelSerializer(serializers.ModelSerializer):
    cars_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = CarModel
        fields = ("id", "brand", "name", "cars_count")


class BrandSerializer(ClearableFilesMixin, serializers.ModelSerializer):
    models = CarModelSerializer(many=True, read_only=True)
    cars_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Brand
        fields = ("id", "name", "logo", "models", "cars_count")


class CarPhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = CarPhoto
        fields = ("id", "image", "order")


class DeliveryEventSerializer(serializers.ModelSerializer):
    stage_label = serializers.CharField(source="get_stage_display", read_only=True)

    class Meta:
        model = CarDeliveryEvent
        fields = ("id", "car", "stage", "stage_label", "date", "note")


class CarListSerializer(serializers.ModelSerializer):
    title = serializers.CharField(source="__str__", read_only=True)
    photo = serializers.SerializerMethodField()
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    publish_label = serializers.CharField(source="get_publish_state_display", read_only=True)
    photos_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Car
        fields = (
            "id", "slug", "title", "trim", "year", "price_usd", "status", "status_label", "publish_state",
            "publish_label", "is_taxi", "is_new", "photo", "photos_count", "updated_at",
        )

    def get_photo(self, obj):
        p = obj.photos.first()
        if not p:
            return None
        req = self.context.get("request")
        return req.build_absolute_uri(p.image.url) if req else p.image.url


class CarSerializer(ClearableFilesMixin, serializers.ModelSerializer):
    title = serializers.CharField(source="__str__", read_only=True)
    photos = CarPhotoSerializer(many=True, read_only=True)
    delivery_events = DeliveryEventSerializer(many=True, read_only=True)

    class Meta:
        model = Car
        fields = "__all__"
        read_only_fields = ("slug", "created_at", "updated_at")

    def validate(self, attrs):
        brand = attrs.get("brand", getattr(self.instance, "brand", None))
        model = attrs.get("model", getattr(self.instance, "model", None))
        if brand and model and model.brand_id != brand.pk:
            raise serializers.ValidationError({"model": "Эта модель относится к другой марке."})
        vin = attrs.get("vin")
        if vin and len(vin) != 17:
            raise serializers.ValidationError({"vin": "VIN состоит из 17 символов."})
        return attrs


# ---------- Мурабаха ----------


class MurabahaSettingsSerializer(serializers.ModelSerializer):
    class Meta:
        model = MurabahaSettings
        exclude = ("id",)

    def validate_terms_months(self, value):
        try:
            terms = [int(x) for x in value.split(",") if x.strip()]
        except ValueError:
            raise serializers.ValidationError("Сроки — числа через запятую, например 6,12,24.")
        if not terms or any(t <= 0 or t > 120 for t in terms):
            raise serializers.ValidationError("Сроки — от 1 до 120 месяцев.")
        return ",".join(str(t) for t in sorted(set(terms)))


class DocTypeSerializer(serializers.ModelSerializer):
    class Meta:
        model = RequiredDocType
        fields = "__all__"


class ClientSerializer(serializers.ModelSerializer):
    applications_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Client
        fields = ("id", "full_name", "phone", "inn", "created_at", "applications_count")
        read_only_fields = ("phone", "created_at")


class ApplicationListSerializer(serializers.ModelSerializer):
    client_name = serializers.CharField(source="client.full_name", read_only=True)
    client_phone = serializers.CharField(source="client.phone", read_only=True)
    car_title = serializers.CharField(source="car.__str__", read_only=True)
    manager_name = serializers.CharField(source="manager.full_name", read_only=True, default="")
    status_label = serializers.CharField(source="get_status_display", read_only=True)
    kind_label = serializers.CharField(source="get_kind_display", read_only=True)
    docs_pending = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Application
        fields = (
            "id", "client_name", "client_phone", "car_title", "manager", "manager_name", "kind", "kind_label",
            "status", "status_label", "total", "monthly", "term_months", "created_at", "updated_at", "docs_pending",
        )


ACTIONS = {
    # действие: (подпись, статусы, где доступно)
    "approve": ("Одобрить", {Application.Status.REVIEW}),
    "request_docs": ("Запросить документы", {Application.Status.NEW, Application.Status.ASSIGNED, Application.Status.REVIEW}),
    "generate_contract": ("Сформировать договор", {Application.Status.APPROVED, Application.Status.CONTRACT}),
    "close": ("Оплачено — закрыть", {Application.Status.READY}),
    "reject": ("Отклонить", {
        Application.Status.NEW, Application.Status.ASSIGNED, Application.Status.COLLECTING, Application.Status.REVIEW,
        Application.Status.APPROVED, Application.Status.CONTRACT,
    }),
}


class ApplicationDetailSerializer(ApplicationListSerializer):
    client = ClientSerializer(read_only=True)
    car = serializers.SerializerMethodField()
    price = serializers.IntegerField(read_only=True)
    documents = serializers.SerializerMethodField()
    missing = serializers.SerializerMethodField()
    contract = serializers.SerializerMethodField()
    schedule = serializers.SerializerMethodField()
    history = serializers.SerializerMethodField()
    actions = serializers.SerializerMethodField()

    class Meta(ApplicationListSerializer.Meta):
        fields = ApplicationListSerializer.Meta.fields + (
            "client", "car", "price", "down_payment", "markup", "note", "documents", "missing", "contract",
            "schedule", "history", "actions",
        )

    def get_car(self, obj):
        c = obj.car
        p = c.photos.first()
        req = self.context.get("request")
        return {
            "id": c.pk, "slug": c.slug, "title": str(c), "year": c.year, "vin": c.vin, "price_usd": c.price_usd,
            "status_label": c.get_status_display(),
            "photo": (req.build_absolute_uri(p.image.url) if req else p.image.url) if p else None,
        }

    def get_documents(self, obj):
        return [
            {
                "id": d.pk, "doc_type_name": d.doc_type.name, "status": d.status, "status_label": d.get_status_display(),
                "comment": d.comment, "uploaded_at": d.uploaded_at, "filename": d.file.name.rsplit("/", 1)[-1],
                "file_path": reverse("private-document", args=[d.pk]).removeprefix("/api/"),
            }
            for d in obj.documents.select_related("doc_type").order_by("doc_type__order", "uploaded_at")
        ]

    def get_missing(self, obj):
        return [d.name for d in svc.missing_required_docs(obj)]

    def get_contract(self, obj):
        c = getattr(obj, "contract", None)
        if not c:
            return None
        return {
            "generated_at": c.generated_at, "confirmed_at": c.confirmed_at, "confirm_ip": c.confirm_ip,
            "has_pdf": bool(c.pdf), "file_path": reverse("private-contract", args=[obj.pk]).removeprefix("/api/"),
        }

    def get_schedule(self, obj):
        return list(obj.schedule.order_by("n").values("n", "due_date", "amount"))

    def get_history(self, obj):
        labels = dict(Application.Status.choices)
        return [
            {
                "from": labels.get(h.from_status, ""), "to": labels.get(h.to_status, h.to_status), "at": h.at,
                "comment": h.comment, "by": (h.by_user.get_full_name() or h.by_user.username) if h.by_user else "Система",
            }
            for h in obj.history.select_related("by_user").order_by("-at", "-id")
        ]

    def get_actions(self, obj):
        return [{"key": k, "label": label} for k, (label, st) in ACTIONS.items() if obj.status in st]


class DocumentReviewSerializer(serializers.Serializer):
    status = serializers.ChoiceField(choices=ApplicationDocument.Status.choices)
    comment = serializers.CharField(required=False, allow_blank=True, max_length=255)


# ---------- Сотрудники ----------


class StaffSerializer(serializers.ModelSerializer):
    full_name = serializers.CharField(source="first_name", max_length=120)
    role = serializers.ChoiceField(choices=list(ROLE_LABELS.items()), write_only=True)
    role_label = serializers.SerializerMethodField()
    password = serializers.CharField(write_only=True, required=False, allow_blank=True, min_length=8)
    phone = serializers.CharField(required=False, allow_blank=True, max_length=32, write_only=True)
    whatsapp = serializers.CharField(required=False, allow_blank=True, max_length=32, write_only=True)
    telegram_chat_id = serializers.CharField(required=False, allow_blank=True, max_length=32, write_only=True)
    accepts_applications = serializers.BooleanField(required=False, write_only=True)
    open_applications = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = (
            "id", "username", "full_name", "role", "role_label", "is_active", "password", "phone", "whatsapp",
            "telegram_chat_id", "accepts_applications", "open_applications", "last_login",
        )
        read_only_fields = ("last_login",)

    def to_representation(self, user):
        data = super().to_representation(user)
        data["role"] = main_role(user) or ""
        m = getattr(user, "manager", None)
        data.update(
            phone=m.phone if m else "", whatsapp=m.whatsapp if m else "",
            telegram_chat_id=m.telegram_chat_id if m else "", accepts_applications=m.is_active if m else False,
        )
        return data

    def get_role_label(self, user):
        return ROLE_LABELS.get(main_role(user) or "", "Без роли")

    def get_open_applications(self, user):
        m = getattr(user, "manager", None)
        if not m:
            return 0
        return m.applications.exclude(status__in=["closed", "cancelled", "rejected"]).count()

    def validate(self, attrs):
        if not self.instance and not attrs.get("password"):
            raise serializers.ValidationError({"password": "Задайте пароль (не короче 8 символов)."})
        if attrs.get("role") == "manager" and not (attrs.get("phone") or getattr(getattr(self.instance, "manager", None), "phone", "")):
            raise serializers.ValidationError({"phone": "Телефон менеджера нужен — его увидит клиент."})
        return attrs

    @transaction.atomic
    def save_user(self, user, data):
        role = data.pop("role", None)
        password = data.pop("password", "")
        extra = {k: data.pop(k) for k in ("phone", "whatsapp", "telegram_chat_id", "accepts_applications") if k in data}
        for k, v in data.items():
            setattr(user, k, v)
        user.is_staff = True
        if password:
            user.set_password(password)
        if role:
            user.is_superuser = role == "admin"
        user.save()
        if role:
            groups = {"content": [CONTENT_GROUP], "manager": [SALES_GROUP]}.get(role, [])
            user.groups.set(Group.objects.filter(name__in=groups))
        if role == "manager" or hasattr(user, "manager"):
            m, _ = Manager.objects.get_or_create(user=user, defaults={"full_name": user.first_name, "phone": extra.get("phone", "")})
            m.full_name = user.first_name or user.username
            for k in ("phone", "whatsapp", "telegram_chat_id"):
                if k in extra:
                    setattr(m, k, extra[k])
            if "accepts_applications" in extra:
                m.is_active = extra["accepts_applications"] and role in (None, "manager")
            if role and role != "manager":
                m.is_active = False
            m.save()
        return user

    def create(self, validated_data):
        for name in (CONTENT_GROUP, SALES_GROUP):
            Group.objects.get_or_create(name=name)
        return self.save_user(User(), validated_data)

    def update(self, instance, validated_data):
        return self.save_user(instance, validated_data)
