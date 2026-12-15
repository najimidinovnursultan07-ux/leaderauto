"""Мурабаха: заявки, документы, договоры — всё до этапа оплаты (оплата офлайн)."""

from decimal import ROUND_HALF_UP, Decimal

from django.conf import settings
from django.core.files.storage import storages
from django.db import models


def private_storage():
    return storages["private"]


class MurabahaSettings(models.Model):
    """Настройки мурабахи — одна запись."""

    markup_percent_per_year = models.DecimalField(
        "Наценка салона, % в год", max_digits=5, decimal_places=2, default=Decimal("12.00"),
        help_text="Фиксированная наценка, рассчитывается один раз при заключении договора. Не процент по кредиту.",
    )
    terms_months = models.CharField("Доступные сроки, мес.", max_length=60, default="6,12,18,24,36")
    min_down_payment_percent = models.PositiveSmallIntegerField("Минимальный взнос, %", default=30)
    usd_rate = models.DecimalField("Курс $ → сом", max_digits=8, decimal_places=2, default=Decimal("87.50"))
    contract_template = models.TextField(
        "Шаблон договора", blank=True,
        help_text="Переменные: {client}, {car}, {price}, {markup}, {total}, {term}, {monthly}, {down_payment}",
    )

    class Meta:
        verbose_name = "Настройки мурабахи"
        verbose_name_plural = "Настройки мурабахи"

    def __str__(self):
        return "Настройки мурабахи"

    @classmethod
    def get(cls):
        obj, _ = cls.objects.get_or_create(pk=1)
        return obj

    def terms(self):
        return [int(x) for x in self.terms_months.split(",") if x.strip().isdigit()]

    def calculate(self, price: int, down_payment: int, term_months: int) -> dict:
        financed = Decimal(max(price - down_payment, 0))
        markup = (financed * self.markup_percent_per_year / 100 * Decimal(term_months) / 12).quantize(
            Decimal("1"), ROUND_HALF_UP
        )
        total_financed = financed + markup
        monthly = (total_financed / term_months).quantize(Decimal("1"), ROUND_HALF_UP) if term_months else 0
        return {
            "price": price,
            "down_payment": down_payment,
            "financed": int(financed),
            "markup": int(markup),
            "total": int(price + markup),
            "monthly": int(monthly),
            "term_months": term_months,
        }


class RequiredDocType(models.Model):
    name = models.CharField("Документ", max_length=120)
    is_required = models.BooleanField("Обязательный", default=True)
    for_guarantor = models.BooleanField("Для поручителя", default=False)
    for_cash = models.BooleanField("Нужен и при покупке сразу", default=False,
                                   help_text="Иначе документ запрашивается только для мурабахи")
    order = models.PositiveIntegerField("Порядок", default=0)

    class Meta:
        verbose_name = "Тип документа"
        verbose_name_plural = "Типы документов"
        ordering = ["order", "id"]

    def __str__(self):
        return self.name


class Manager(models.Model):
    user = models.OneToOneField(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, verbose_name="Пользователь")
    full_name = models.CharField("ФИО", max_length=120)
    photo = models.ImageField("Фото", upload_to="managers/", blank=True)
    phone = models.CharField("Телефон", max_length=32)
    whatsapp = models.CharField("WhatsApp", max_length=32, blank=True)
    telegram_chat_id = models.CharField("Telegram chat id (уведомления)", max_length=32, blank=True)
    is_active = models.BooleanField("Принимает заявки", default=True)

    class Meta:
        verbose_name = "Менеджер"
        verbose_name_plural = "Менеджеры"

    def __str__(self):
        return self.full_name


class Client(models.Model):
    user = models.OneToOneField(
        settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True, verbose_name="Пользователь"
    )
    full_name = models.CharField("ФИО", max_length=120)
    phone = models.CharField("Телефон", max_length=32, unique=True)
    inn = models.CharField("ИНН", max_length=14, blank=True)
    created_at = models.DateTimeField("Создан", auto_now_add=True)

    class Meta:
        verbose_name = "Клиент"
        verbose_name_plural = "Клиенты"

    def __str__(self):
        return f"{self.full_name} ({self.phone})"


class Application(models.Model):
    class Kind(models.TextChoices):
        MURABAHA = "murabaha", "Мурабаха"
        CASH = "cash", "Покупка сразу"

    class Status(models.TextChoices):
        NEW = "new", "Новая"
        ASSIGNED = "assigned", "Назначен менеджер"
        COLLECTING = "collecting", "Сбор документов"
        REVIEW = "review", "На проверке"
        APPROVED = "approved", "Одобрена"
        REJECTED = "rejected", "Отклонена"
        CONTRACT = "contract", "Договор сформирован"
        CONFIRMED = "confirmed", "Договор подтверждён клиентом"
        READY = "ready", "Готово к оплате"
        CLOSED = "closed", "Закрыта (оплачено в офисе)"
        CANCELLED = "cancelled", "Отменена"

    client = models.ForeignKey(Client, verbose_name="Клиент", on_delete=models.PROTECT, related_name="applications")
    car = models.ForeignKey("cars.Car", verbose_name="Автомобиль", on_delete=models.PROTECT, related_name="applications")
    manager = models.ForeignKey(
        Manager, verbose_name="Менеджер", on_delete=models.SET_NULL, null=True, blank=True, related_name="applications"
    )
    kind = models.CharField("Тип", max_length=10, choices=Kind.choices, default=Kind.MURABAHA)
    term_months = models.PositiveSmallIntegerField("Срок, мес.", null=True, blank=True)
    price = models.PositiveIntegerField("Цена авто, $", default=0)
    down_payment = models.PositiveIntegerField("Первоначальный взнос, $", default=0)
    markup = models.PositiveIntegerField("Наценка, $", default=0)
    total = models.PositiveIntegerField("Итого, $", default=0)
    monthly = models.PositiveIntegerField("Ежемесячно, $", default=0)
    status = models.CharField("Статус", max_length=12, choices=Status.choices, default=Status.NEW)
    note = models.TextField("Комментарий клиента", blank=True)
    created_at = models.DateTimeField("Создана", auto_now_add=True)
    updated_at = models.DateTimeField("Изменена", auto_now=True)

    class Meta:
        verbose_name = "Заявка"
        verbose_name_plural = "Заявки"
        ordering = ["-created_at"]

    def __str__(self):
        return f"Заявка №{self.pk} — {self.client.full_name}"


class ApplicationDocument(models.Model):
    class Status(models.TextChoices):
        PENDING = "pending", "На проверке"
        ACCEPTED = "accepted", "Принят"
        REJECTED = "rejected", "Отклонён"

    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name="documents")
    doc_type = models.ForeignKey(RequiredDocType, verbose_name="Тип", on_delete=models.PROTECT)
    file = models.FileField("Файл", upload_to="applications/%Y/%m/", storage=private_storage)
    status = models.CharField("Статус", max_length=10, choices=Status.choices, default=Status.PENDING)
    comment = models.CharField("Комментарий менеджера", max_length=255, blank=True)
    uploaded_at = models.DateTimeField("Загружен", auto_now_add=True)

    class Meta:
        verbose_name = "Документ"
        verbose_name_plural = "Документы"

    def __str__(self):
        return self.doc_type.name


class Contract(models.Model):
    application = models.OneToOneField(Application, on_delete=models.CASCADE, related_name="contract")
    text = models.TextField("Текст договора", blank=True)
    pdf = models.FileField("PDF договора", upload_to="contracts/", storage=private_storage, blank=True)
    generated_at = models.DateTimeField("Сформирован", auto_now_add=True)
    confirmed_at = models.DateTimeField("Подтверждён клиентом", null=True, blank=True)
    confirm_ip = models.GenericIPAddressField("IP подтверждения", null=True, blank=True)

    class Meta:
        verbose_name = "Договор"
        verbose_name_plural = "Договоры"

    def __str__(self):
        return f"Договор по заявке №{self.application_id}"


class PaymentSchedule(models.Model):
    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name="schedule")
    n = models.PositiveSmallIntegerField("№")
    due_date = models.DateField("Дата")
    amount = models.PositiveIntegerField("Сумма, $")

    class Meta:
        verbose_name = "Платёж по графику"
        verbose_name_plural = "График платежей"
        ordering = ["n"]

    def __str__(self):
        return f"Платёж {self.n}"


class StatusHistory(models.Model):
    application = models.ForeignKey(Application, on_delete=models.CASCADE, related_name="history")
    from_status = models.CharField("Было", max_length=12, blank=True)
    to_status = models.CharField("Стало", max_length=12)
    by_user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    comment = models.CharField("Комментарий", max_length=255, blank=True)
    at = models.DateTimeField("Когда", auto_now_add=True)

    class Meta:
        verbose_name = "Смена статуса"
        verbose_name_plural = "История статусов"
        ordering = ["-at"]


class OtpCode(models.Model):
    """Одноразовый код для входа и подтверждения договора. Храним только хеш."""

    class Purpose(models.TextChoices):
        LOGIN = "login", "Вход"
        CONTRACT = "contract", "Подтверждение договора"

    phone = models.CharField(max_length=32, db_index=True)
    purpose = models.CharField(max_length=10, choices=Purpose.choices, default=Purpose.LOGIN)
    code_hash = models.CharField(max_length=128)
    attempts = models.PositiveSmallIntegerField(default=0)
    used = models.BooleanField(default=False)
    created_at = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        verbose_name = "Код подтверждения"
        verbose_name_plural = "Коды подтверждения"
