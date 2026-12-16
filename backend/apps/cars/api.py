import math

from rest_framework.permissions import AllowAny
import django_filters
from rest_framework import generics, serializers

from apps.salon.models import QuickFilter

from .models import Brand, Car, CarDeliveryEvent, CarPhoto


class PhotoSerializer(serializers.ModelSerializer):
    class Meta:
        model = CarPhoto
        fields = ("id", "image")


class DeliverySerializer(serializers.ModelSerializer):
    stage_label = serializers.CharField(source="get_stage_display")

    class Meta:
        model = CarDeliveryEvent
        fields = ("stage", "stage_label", "date", "note")


class CarListSerializer(serializers.ModelSerializer):
    title = serializers.SerializerMethodField()
    brand = serializers.CharField(source="brand.name")
    model = serializers.CharField(source="model.name")
    photos = PhotoSerializer(many=True)
    fuel_label = serializers.CharField(source="get_fuel_display")
    transmission_label = serializers.CharField(source="get_transmission_display")
    status_label = serializers.CharField(source="get_status_display")
    monthly_from = serializers.SerializerMethodField()

    class Meta:
        model = Car
        fields = (
            "id", "slug", "title", "brand", "model", "trim", "year", "mileage_km", "fuel", "fuel_label",
            "transmission_label", "price_usd", "monthly_from", "is_taxi", "is_new", "status", "status_label", "photos",
        )

    def get_title(self, obj):
        return f"{obj.brand.name} {obj.model.name}"

    def get_monthly_from(self, obj):
        """Самый маленький платёж в рассрочку: минимальный взнос и самый длинный срок."""
        from apps.murabaha.models import MurabahaSettings

        if "murabaha" not in self.context:  # настройки читаем один раз на весь список
            self.context["murabaha"] = MurabahaSettings.get()
        cfg = self.context["murabaha"]
        terms = [t for t in cfg.terms() if t > 0]
        if not terms:
            return None
        down = math.ceil(obj.price_usd * cfg.min_down_payment_percent / 100)
        return cfg.calculate(obj.price_usd, down, max(terms))["monthly"]


class CarDetailSerializer(CarListSerializer):
    drive_label = serializers.CharField(source="get_drive_display")
    body_label = serializers.CharField(source="get_body_display")
    delivery_events = DeliverySerializer(many=True)
    vin_masked = serializers.SerializerMethodField()

    class Meta(CarListSerializer.Meta):
        fields = CarListSerializer.Meta.fields + (
            "vin_masked", "engine_volume", "power_hp", "battery_kwh", "range_km", "drive_label", "body_label",
            "color", "price_includes", "china_city", "purchase_date", "eta_date", "inspection_report",
            "description", "video_url", "delivery_events",
        )

    def get_vin_masked(self, obj):
        return f"{obj.vin[:8]}*****{obj.vin[-4:]}" if len(obj.vin) == 17 else ""


class CarFilter(django_filters.FilterSet):
    quick = django_filters.CharFilter(method="filter_quick", label="Быстрый фильтр (slug)")
    price_min = django_filters.NumberFilter(field_name="price_usd", lookup_expr="gte")
    price_max = django_filters.NumberFilter(field_name="price_usd", lookup_expr="lte")
    year_min = django_filters.NumberFilter(field_name="year", lookup_expr="gte")
    brand = django_filters.CharFilter(field_name="brand__name", lookup_expr="iexact")

    class Meta:
        model = Car
        fields = ("fuel", "transmission", "drive", "body", "status", "is_taxi")

    def filter_quick(self, qs, name, value):
        # Несколько кнопок через запятую: «Для такси» вместе с ценой
        for qf in QuickFilter.objects.filter(slug__in=value.split(","), is_active=True):
            qs = qf.apply(qs)
        return qs


SORTS = {"new": "-created_at", "cheap": "price_usd", "expensive": "-price_usd", "year": "-year"}


def public_cars():
    return (
        Car.objects.filter(publish_state=Car.Publish.PUBLISHED)
        .exclude(status=Car.Status.SOLD)
        .select_related("brand", "model")
        .prefetch_related("photos")
    )


class CarListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = CarListSerializer
    filterset_class = CarFilter

    def get_queryset(self):
        return public_cars().order_by(SORTS.get(self.request.query_params.get("sort"), "-created_at"))


class CarDetailView(generics.RetrieveAPIView):
    permission_classes = [AllowAny]
    serializer_class = CarDetailSerializer
    lookup_field = "slug"

    def get_queryset(self):
        return public_cars().prefetch_related("delivery_events")


class BrandSerializer(serializers.ModelSerializer):
    class Meta:
        model = Brand
        fields = ("id", "name")


class BrandListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = BrandSerializer
    pagination_class = None

    def get_queryset(self):
        return Brand.objects.filter(cars__in=public_cars()).distinct()
