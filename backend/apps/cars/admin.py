from django.contrib import admin
from unfold.admin import ModelAdmin, TabularInline

from .models import Brand, Car, CarDeliveryEvent, CarModel, CarPhoto


class CarModelInline(TabularInline):
    model = CarModel
    extra = 1


@admin.register(Brand)
class BrandAdmin(ModelAdmin):
    search_fields = ("name",)
    inlines = [CarModelInline]


@admin.register(CarModel)
class CarModelAdmin(ModelAdmin):
    list_display = ("name", "brand")
    list_filter = ("brand",)
    search_fields = ("name", "brand__name")


class CarPhotoInline(TabularInline):
    model = CarPhoto
    extra = 3
    fields = ("image", "order")


class DeliveryInline(TabularInline):
    model = CarDeliveryEvent
    extra = 1


@admin.register(Car)
class CarAdmin(ModelAdmin):
    list_display = ("__str__", "price_usd", "status", "publish_state", "is_taxi", "created_at")
    list_filter = ("publish_state", "status", "is_taxi", "fuel", "brand")
    list_editable = ("status", "publish_state")
    search_fields = ("model__name", "brand__name", "vin", "trim")
    autocomplete_fields = ("brand", "model")
    readonly_fields = ("slug", "created_at", "updated_at")
    inlines = [CarPhotoInline, DeliveryInline]
    actions = ["publish", "mark_sold", "duplicate"]
    fieldsets = (
        ("Автомобиль", {"fields": ("brand", "model", "trim", "year", "vin", "color", "body", "is_new", "mileage_km")}),
        ("Технические данные", {"fields": ("fuel", "engine_volume", "power_hp", "battery_kwh", "range_km", "transmission", "drive")}),
        ("Цена и статус", {"fields": ("price_usd", "price_includes", "is_taxi", "status", "publish_state")}),
        ("Из Китая", {"fields": ("china_city", "purchase_date", "eta_date", "inspection_report")}),
        ("Описание", {"fields": ("description", "video_url")}),
        ("Служебное", {"fields": ("slug", "created_at", "updated_at")}),
    )

    @admin.action(description="Опубликовать")
    def publish(self, request, qs):
        qs.update(publish_state=Car.Publish.PUBLISHED)

    @admin.action(description="Отметить как проданные")
    def mark_sold(self, request, qs):
        qs.update(status=Car.Status.SOLD)

    @admin.action(description="Создать копию (черновик)")
    def duplicate(self, request, qs):
        for car in qs:
            photos = list(car.photos.all())
            car.pk = None
            car.slug = ""
            car.vin = ""
            car.publish_state = Car.Publish.DRAFT
            car.save()
            for p in photos:
                CarPhoto.objects.create(car=car, image=p.image, order=p.order)
