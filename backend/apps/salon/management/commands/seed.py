"""Начальные данные: профиль салона, быстрые фильтры, роли, настройки мурабахи.

python manage.py seed          — базовые справочники (безопасно запускать повторно)
python manage.py seed --demo   — плюс демо-автомобили для проверки вёрстки
"""

from django.contrib.auth.models import Group, Permission
from django.core.management.base import BaseCommand

from apps.cars.models import Brand, Car, CarModel
from apps.murabaha.models import MurabahaSettings, RequiredDocType
from apps.salon.models import QuickFilter, SalonProfile

QUICK_FILTERS = [
    ("taxi", "Для такси", "taxi", None, None, ""),
    ("from-10k", "от $10 000", "price", 10000, 20000, ""),
    ("from-20k", "от $20 000", "price", 20000, 30000, ""),
    ("from-30k", "от $30 000", "price", 30000, None, ""),
]

DOC_TYPES = [
    # (название, обязательный, для поручителя, нужен и при покупке сразу)
    ("Паспорт (лицевая сторона)", True, False, True),
    ("Паспорт (обратная сторона)", True, False, True),
    ("ИНН", True, False, False),
    ("Справка о доходах / выписка", True, False, False),
    ("Паспорт поручителя", False, True, False),
]

ROLES = {
    "Контент-менеджер": ["salon", "cars"],
    "Менеджер продаж": [],
}

DEMO_CARS = [
    ("BYD", "Song Plus", "Flagship", 2024, 24500, "phev", True, "in_stock"),
    ("BYD", "Qin Plus", "EV 510", 2024, 15900, "ev", True, "in_stock"),
    ("Toyota", "Camry", "2.5 Hybrid", 2023, 27800, "hybrid", True, "in_transit"),
    ("Zeekr", "001", "YOU", 2024, 41500, "ev", False, "customs"),
    ("Li Auto", "L7", "Pro", 2024, 36900, "phev", False, "in_stock"),
    ("Changan", "Eado", "Plus", 2023, 11200, "petrol", True, "in_stock"),
    ("Geely", "Monjaro", "Flagship", 2024, 29900, "petrol", False, "on_order"),
    ("Hyundai", "Elantra", "1.5 CVT", 2022, 13800, "petrol", True, "in_stock"),
]


class Command(BaseCommand):
    help = "Заполнить начальные данные"

    def add_arguments(self, parser):
        parser.add_argument("--demo", action="store_true", help="Добавить демо-автомобили")

    def handle(self, *args, demo=False, **opts):
        salon = SalonProfile.get()
        if not salon.address:
            salon.address = "Бишкек"
            salon.about_ru = "LeaderAuto — автомобили из Китая под ключ: подбор, доставка, растаможка и мурабаха."
            salon.lat, salon.lng = 42.8746, 74.5698
            salon.save()
        if not salon.phone:
            salon.phone = "+996 559 032 222"
            salon.whatsapp = "996559032222"
            salon.save(update_fields=["phone", "whatsapp"])

        for i, (slug, title, kind, pmin, pmax, icon) in enumerate(QUICK_FILTERS):
            QuickFilter.objects.get_or_create(
                slug=slug, defaults=dict(title=title, kind=kind, price_min=pmin, price_max=pmax, icon=icon, order=i)
            )

        MurabahaSettings.get()
        for i, (name, req, guar, cash) in enumerate(DOC_TYPES):
            RequiredDocType.objects.get_or_create(name=name, defaults=dict(is_required=req, for_guarantor=guar, for_cash=cash, order=i))

        for role, apps in ROLES.items():
            group, _ = Group.objects.get_or_create(name=role)
            if apps:
                group.permissions.set(Permission.objects.filter(content_type__app_label__in=apps))
        sales = Group.objects.get(name="Менеджер продаж")
        sales.permissions.set(
            Permission.objects.filter(
                content_type__app_label="murabaha",
                content_type__model__in=["application", "applicationdocument", "contract", "paymentschedule", "client"],
            ).exclude(codename__startswith="delete_")
        )

        if demo:
            for brand_name, model_name, trim, year, price, fuel, taxi, status in DEMO_CARS:
                brand, _ = Brand.objects.get_or_create(name=brand_name)
                model, _ = CarModel.objects.get_or_create(brand=brand, name=model_name)
                Car.objects.get_or_create(
                    brand=brand, model=model, trim=trim, year=year,
                    defaults=dict(
                        price_usd=price, fuel=fuel, is_taxi=taxi, status=status, is_new=year >= 2024,
                        publish_state=Car.Publish.PUBLISHED, china_city="Гуанчжоу",
                        transmission="reducer" if fuel == "ev" else "auto",
                        mileage_km=0 if year >= 2024 else 35000,
                    ),
                )
        self.stdout.write(self.style.SUCCESS("Готово"))
