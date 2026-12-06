from django.db import models
from django.utils.text import slugify


class Brand(models.Model):
    name = models.CharField("Марка", max_length=60, unique=True)
    logo = models.ImageField("Логотип", upload_to="brands/", blank=True)

    class Meta:
        verbose_name = "Марка"
        verbose_name_plural = "Марки"
        ordering = ["name"]

    def __str__(self):
        return self.name


class CarModel(models.Model):
    brand = models.ForeignKey(Brand, verbose_name="Марка", on_delete=models.CASCADE, related_name="models")
    name = models.CharField("Модель", max_length=80)

    class Meta:
        verbose_name = "Модель"
        verbose_name_plural = "Модели"
        ordering = ["brand__name", "name"]
        unique_together = ("brand", "name")

    def __str__(self):
        return f"{self.brand} {self.name}"


class Car(models.Model):
    class Fuel(models.TextChoices):
        PETROL = "petrol", "Бензин"
        DIESEL = "diesel", "Дизель"
        HYBRID = "hybrid", "Гибрид"
        PHEV = "phev", "Плагин-гибрид"
        EV = "ev", "Электро"
        GAS = "gas", "Газ/бензин"

    class Transmission(models.TextChoices):
        AUTO = "auto", "Автомат"
        MANUAL = "manual", "Механика"
        ROBOT = "robot", "Робот"
        CVT = "cvt", "Вариатор"
        REDUCER = "reducer", "Редуктор (EV)"

    class Drive(models.TextChoices):
        FWD = "fwd", "Передний"
        RWD = "rwd", "Задний"
        AWD = "awd", "Полный"

    class Body(models.TextChoices):
        SEDAN = "sedan", "Седан"
        SUV = "suv", "Кроссовер / SUV"
        HATCH = "hatch", "Хэтчбек"
        WAGON = "wagon", "Универсал"
        MINIVAN = "minivan", "Минивэн"
        PICKUP = "pickup", "Пикап"
        COUPE = "coupe", "Купе"

    class Status(models.TextChoices):
        IN_STOCK = "in_stock", "В наличии"
        IN_TRANSIT = "in_transit", "В пути из Китая"
        CUSTOMS = "customs", "На растаможке"
        ON_ORDER = "on_order", "Под заказ"
        SOLD = "sold", "Продано"

    class Publish(models.TextChoices):
        DRAFT = "draft", "Черновик"
        PUBLISHED = "published", "Опубликовано"
        HIDDEN = "hidden", "Скрыто"

    brand = models.ForeignKey(Brand, verbose_name="Марка", on_delete=models.PROTECT, related_name="cars")
    model = models.ForeignKey(CarModel, verbose_name="Модель", on_delete=models.PROTECT, related_name="cars")
    trim = models.CharField("Комплектация", max_length=120, blank=True)
    slug = models.SlugField("Адрес страницы", max_length=160, unique=True, blank=True)
    year = models.PositiveSmallIntegerField("Год")
    vin = models.CharField("VIN", max_length=17, blank=True)
    mileage_km = models.PositiveIntegerField("Пробег, км", default=0)
    fuel = models.CharField("Топливо", max_length=10, choices=Fuel.choices, default=Fuel.PETROL)
    engine_volume = models.DecimalField("Объём двигателя, л", max_digits=3, decimal_places=1, null=True, blank=True)
    power_hp = models.PositiveSmallIntegerField("Мощность, л.с.", null=True, blank=True)
    battery_kwh = models.DecimalField("Батарея, кВт·ч", max_digits=5, decimal_places=1, null=True, blank=True)
    range_km = models.PositiveSmallIntegerField("Запас хода, км", null=True, blank=True)
    transmission = models.CharField("КПП", max_length=10, choices=Transmission.choices, default=Transmission.AUTO)
    drive = models.CharField("Привод", max_length=5, choices=Drive.choices, default=Drive.FWD)
    body = models.CharField("Кузов", max_length=10, choices=Body.choices, default=Body.SEDAN)
    color = models.CharField("Цвет", max_length=40, blank=True)

    price_usd = models.PositiveIntegerField("Цена, $")
    price_includes = models.CharField(
        "Что входит в цену", max_length=255, blank=True, default="Доставка, растаможка, постановка на учёт"
    )
    is_taxi = models.BooleanField("Подходит для такси", default=False)
    is_new = models.BooleanField("Новый (без пробега)", default=False)
    status = models.CharField("Статус", max_length=12, choices=Status.choices, default=Status.IN_STOCK)
    publish_state = models.CharField("Публикация", max_length=10, choices=Publish.choices, default=Publish.DRAFT)

    # Из Китая
    china_city = models.CharField("Город в Китае", max_length=80, blank=True)
    purchase_date = models.DateField("Дата покупки", null=True, blank=True)
    eta_date = models.DateField("Ожидаемое прибытие", null=True, blank=True)
    inspection_report = models.FileField("Отчёт об осмотре", upload_to="inspections/", blank=True)

    description = models.TextField("Описание", blank=True)
    video_url = models.URLField("Видео-обзор (ссылка)", blank=True)
    created_at = models.DateTimeField("Создано", auto_now_add=True)
    updated_at = models.DateTimeField("Изменено", auto_now=True)

    class Meta:
        verbose_name = "Автомобиль"
        verbose_name_plural = "Автомобили"
        ordering = ["-created_at"]

    def __str__(self):
        return f"{self.model} {self.trim} {self.year}".replace("  ", " ")

    def save(self, *args, **kwargs):
        if not self.slug:
            base = slugify(f"{self.brand.name}-{self.model.name}-{self.year}") or "car"
            super().save(*args, **kwargs)
            self.slug = f"{base}-{self.pk}"
            return super().save(update_fields=["slug"])
        return super().save(*args, **kwargs)


class CarPhoto(models.Model):
    car = models.ForeignKey(Car, on_delete=models.CASCADE, related_name="photos")
    image = models.ImageField("Фото", upload_to="cars/")
    order = models.PositiveIntegerField("Порядок", default=0)

    class Meta:
        verbose_name = "Фото"
        verbose_name_plural = "Фото"
        ordering = ["order", "id"]


class CarDeliveryEvent(models.Model):
    class Stage(models.TextChoices):
        BOUGHT = "bought", "Куплено в Китае"
        SHIPPED = "shipped", "Отправлено"
        BORDER = "border", "Пересекло границу"
        CUSTOMS = "customs", "Растаможка"
        ARRIVED = "arrived", "В салоне"

    car = models.ForeignKey(Car, on_delete=models.CASCADE, related_name="delivery_events")
    stage = models.CharField("Этап", max_length=10, choices=Stage.choices)
    date = models.DateField("Дата")
    note = models.CharField("Комментарий", max_length=255, blank=True)

    class Meta:
        verbose_name = "Этап доставки"
        verbose_name_plural = "Доставка из Китая"
        ordering = ["date", "id"]
