from django.test import TestCase
from rest_framework.test import APIClient

from apps.murabaha.models import MurabahaSettings
from apps.salon.models import QuickFilter

from .models import Brand, Car, CarModel


class CatalogApiTests(TestCase):
    def setUp(self):
        brand = Brand.objects.create(name="Тест")
        model = CarModel.objects.create(brand=brand, name="Авто")
        common = {"brand": brand, "model": model, "year": 2024, "fuel": "petrol",
                  "publish_state": Car.Publish.PUBLISHED}
        self.taxi_cheap = Car.objects.create(slug="a", price_usd=10000, is_taxi=True, status="in_stock", **common)
        Car.objects.create(slug="b", price_usd=25000, is_taxi=True, status="in_transit", **common)
        Car.objects.create(slug="c", price_usd=12000, is_taxi=False, status="in_stock", **common)
        QuickFilter.objects.all().delete()
        QuickFilter.objects.create(title="Для такси", slug="taxi", kind="taxi")
        QuickFilter.objects.create(title="от $10 000", slug="from-10k", price_min=10000, price_max=20000)
        self.api = APIClient()

    def slugs(self, query):
        return {c["slug"] for c in self.api.get(f"/api/cars/?{query}").json()["results"]}

    def test_quick_filters_combine(self):
        self.assertEqual(self.slugs("quick=taxi"), {"a", "b"})
        self.assertEqual(self.slugs("quick=from-10k"), {"a", "c"})
        self.assertEqual(self.slugs("quick=taxi,from-10k"), {"a"})

    def test_monthly_from_matches_calculator(self):
        cfg = MurabahaSettings.get()
        down = 10000 * cfg.min_down_payment_percent // 100
        car = next(c for c in self.api.get("/api/cars/").json()["results"] if c["slug"] == "a")
        self.assertEqual(car["monthly_from"], cfg.calculate(10000, down, max(cfg.terms()))["monthly"])

    def test_salon_counts_only_cars_in_stock(self):
        stats = self.api.get("/api/salon/").json()["stats"]
        self.assertEqual((stats["cars_total"], stats["in_stock"]), (3, 2))
