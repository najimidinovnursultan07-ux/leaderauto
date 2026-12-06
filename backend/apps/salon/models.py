from django.core.exceptions import ValidationError
from django.db import models


class SalonProfile(models.Model):
    """Профиль салона — одна запись (синглтон)."""

    name = models.CharField("Название", max_length=120, default="LeaderAuto")
    logo = models.ImageField("Логотип", upload_to="salon/", blank=True)
    cover = models.ImageField("Обложка (баннер)", upload_to="salon/", blank=True)
    verified = models.BooleanField("Проверенный дилер", default=True)
    slogan = models.CharField("Слоган", max_length=120, blank=True, default="Качество в каждой машине")
    highlights = models.CharField(
        "Преимущества (через запятую)", max_length=255, blank=True,
        default="Авто из Китая под ключ, Мурабаха без процентов, Проверка перед продажей",
    )
    about_ru = models.TextField("О салоне (RU)", blank=True)
    about_ky = models.TextField("О салоне (KG)", blank=True)
    address = models.CharField("Адрес", max_length=255, blank=True)
    lat = models.DecimalField("Широта", max_digits=9, decimal_places=6, null=True, blank=True)
    lng = models.DecimalField("Долгота", max_digits=9, decimal_places=6, null=True, blank=True)
    phone = models.CharField("Телефон", max_length=32, blank=True)
    phone_extra = models.CharField("Доп. телефон", max_length=32, blank=True)
    whatsapp = models.CharField("WhatsApp (номер без +)", max_length=32, blank=True)
    whatsapp_text = models.CharField(
        "Текст сообщения WhatsApp", max_length=255, default="Здравствуйте! Пишу с сайта LeaderAuto."
    )
    telegram = models.CharField("Telegram (username)", max_length=64, blank=True)
    instagram = models.CharField("Instagram (username)", max_length=64, blank=True)
    work_hours = models.CharField("Режим работы", max_length=120, blank=True, default="Ежедневно 9:00–19:00")
    gis_url = models.URLField("Ссылка 2ГИС", blank=True)

    class Meta:
        verbose_name = "Профиль салона"
        verbose_name_plural = "Профиль салона"

    def __str__(self):
        return self.name

    def clean(self):
        if not self.pk and SalonProfile.objects.exists():
            raise ValidationError("Профиль салона может быть только один.")

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj


class Reel(models.Model):
    """Короткое вертикальное видео для блока рилсов."""

    class Source(models.TextChoices):
        MP4 = "mp4", "MP4 (файл или прямая ссылка)"
        YOUTUBE = "youtube", "YouTube Shorts"
        INSTAGRAM = "instagram", "Instagram Reels"

    title = models.CharField("Подпись", max_length=120, blank=True)
    source_type = models.CharField("Источник", max_length=16, choices=Source.choices, default=Source.MP4)
    url = models.URLField("Ссылка на видео", blank=True, help_text="MP4, YouTube Shorts или Instagram Reels")
    file = models.FileField("Или загрузить файл", upload_to="reels/", blank=True)
    poster = models.ImageField("Обложка", upload_to="reels/posters/", blank=True)
    sound_default_on = models.BooleanField(
        "Звук по умолчанию включён",
        default=False,
        help_text="Браузер запускает видео без звука; со звуком — после первого нажатия посетителя.",
    )
    car = models.ForeignKey(
        "cars.Car", verbose_name="Привязать к авто", on_delete=models.SET_NULL, null=True, blank=True
    )
    is_active = models.BooleanField("Показывать", default=True)
    order = models.PositiveIntegerField("Порядок", default=0)

    class Meta:
        verbose_name = "Рилс"
        verbose_name_plural = "Рилсы"
        ordering = ["order", "id"]

    def __str__(self):
        return self.title or f"Рилс #{self.pk}"

    def clean(self):
        if not self.url and not self.file:
            raise ValidationError("Укажите ссылку или загрузите файл.")


class QuickFilter(models.Model):
    """Кнопка быстрого фильтра над каталогом."""

    class Kind(models.TextChoices):
        TAXI = "taxi", "Для такси"
        PRICE = "price", "Ценовой диапазон"

    title = models.CharField("Название кнопки", max_length=60)
    slug = models.SlugField("Код в ссылке", unique=True, help_text="Например: taxi, from-10k")
    kind = models.CharField("Тип", max_length=10, choices=Kind.choices, default=Kind.PRICE)
    price_min = models.PositiveIntegerField("Цена от, $", null=True, blank=True)
    price_max = models.PositiveIntegerField("Цена до, $", null=True, blank=True, help_text="Пусто — без верхней границы")
    icon = models.CharField("Иконка (эмодзи)", max_length=8, blank=True)
    is_active = models.BooleanField("Показывать", default=True)
    order = models.PositiveIntegerField("Порядок", default=0)

    class Meta:
        verbose_name = "Быстрый фильтр"
        verbose_name_plural = "Быстрые фильтры"
        ordering = ["order", "id"]

    def __str__(self):
        return self.title

    def apply(self, qs):
        if self.kind == self.Kind.TAXI:
            return qs.filter(is_taxi=True)
        if self.price_min is not None:
            qs = qs.filter(price_usd__gte=self.price_min)
        if self.price_max is not None:
            qs = qs.filter(price_usd__lt=self.price_max)
        return qs
