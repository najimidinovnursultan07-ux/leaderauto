import io
import shutil
import tempfile
from unittest import mock

from django.contrib.auth.models import Group, User
from django.core.files.storage import FileSystemStorage
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from PIL import Image
from rest_framework.test import APIClient

from apps.cars.models import Brand, Car, CarModel
from apps.murabaha import services as svc
from apps.murabaha.models import (
    Application, ApplicationDocument, Client, Contract, Manager, MurabahaSettings, RequiredDocType,
)

from .roles import CONTENT_GROUP, SALES_GROUP

S = Application.Status
TMP = tempfile.mkdtemp()
PW = "test-pass-123"


def png(name="a.png"):
    buf = io.BytesIO()
    Image.new("RGB", (8, 8), "gold").save(buf, "PNG")
    return SimpleUploadedFile(name, buf.getvalue(), content_type="image/png")


@override_settings(
    STORAGES={
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage", "OPTIONS": {"location": TMP}},
        "private": {"BACKEND": "django.core.files.storage.FileSystemStorage", "OPTIONS": {"location": TMP}},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    },
)
class PanelTest(TestCase):
    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP, ignore_errors=True)

    def setUp(self):
        from django.core.cache import cache

        cache.clear()  # счётчик ограничения входов
        tmp = FileSystemStorage(location=TMP)
        for field in (ApplicationDocument._meta.get_field("file"), Contract._meta.get_field("pdf")):
            p = mock.patch.object(field, "storage", tmp)
            p.start()
            self.addCleanup(p.stop)

        self.admin = User.objects.create_superuser("boss", password=PW)
        content = User.objects.create_user("content", password=PW, is_staff=True)
        content.groups.add(Group.objects.create(name=CONTENT_GROUP))
        sales = Group.objects.create(name=SALES_GROUP)
        self.m1 = self._manager("m1", sales)
        self.m2 = self._manager("m2", sales)
        User.objects.create_user("client", password=PW)

        b = Brand.objects.create(name="BYD")
        self.model = CarModel.objects.create(brand=b, name="Song Plus")
        self.car = Car.objects.create(brand=b, model=self.model, year=2024, price_usd=24000, publish_state="published")
        self.doc_type = RequiredDocType.objects.create(name="Паспорт", is_required=True)
        calc = MurabahaSettings.get().calculate(24000, 8000, 12)
        cl = Client.objects.create(full_name="Клиент Тест", phone="+996555000111")
        self.app1 = Application.objects.create(client=cl, car=self.car, manager=self.m1, term_months=12, price=24000, down_payment=8000,
                                               markup=calc["markup"], total=calc["total"], monthly=calc["monthly"], status=S.REVIEW)
        self.app2 = Application.objects.create(client=cl, car=self.car, manager=self.m2, status=S.NEW)
        self.doc = ApplicationDocument.objects.create(application=self.app1, doc_type=self.doc_type, file=png("p.png"))
        self.api = APIClient()

    def _manager(self, username, group):
        u = User.objects.create_user(username, password=PW, is_staff=True, first_name=username.upper())
        u.groups.add(group)
        return Manager.objects.create(user=u, full_name=username.upper(), phone="+996700000000")

    def login(self, username, password=PW):
        r = self.api.post("/api/panel/login/", {"username": username, "password": password}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.api.credentials(HTTP_AUTHORIZATION=f"Token {r.data['token']}")
        return r.data["me"]

    def test_login_only_for_staff(self):
        r = self.api.post("/api/panel/login/", {"username": "client", "password": PW}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.api.post("/api/panel/login/", {"username": "boss", "password": "wrong"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertEqual(self.login("boss")["role"], "admin")
        self.assertEqual(self.api.get("/api/panel/dashboard/").status_code, 200)

    def test_roles_limit_sections(self):
        self.assertEqual(self.login("m1")["role"], "manager")
        self.assertEqual(self.api.get("/api/panel/cars/").status_code, 403)
        self.assertEqual(self.api.get("/api/panel/staff/").status_code, 403)
        ids = [a["id"] for a in self.api.get("/api/panel/applications/").data["results"]]
        self.assertEqual(ids, [self.app1.pk])  # видит только свои
        self.assertEqual(self.api.get(f"/api/panel/applications/{self.app2.pk}/").status_code, 404)
        r = self.api.patch(f"/api/panel/applications/{self.app1.pk}/", {"manager": self.m2.pk}, format="json")
        self.assertEqual(r.status_code, 403)

        self.api.credentials()
        self.assertEqual(self.login("content")["role"], "content")
        self.assertEqual(self.api.get("/api/panel/applications/").status_code, 403)
        self.assertEqual(self.api.get("/api/panel/cars/").status_code, 200)

    def test_pulse_counts_only_visible_applications(self):
        self.login("m1")
        r = self.api.get("/api/panel/pulse/").data
        self.assertEqual((r["attention"], r["by_status"], r["last_id"]), (1, {"review": 1}, self.app1.pk))
        self.api.credentials()
        self.login("boss")
        r = self.api.get("/api/panel/pulse/").data
        self.assertEqual((r["attention"], r["last_id"]), (2, self.app2.pk))
        self.api.credentials()
        self.login("content")
        self.assertEqual(self.api.get("/api/panel/pulse/").data["attention"], 0)
        self.api.credentials()
        self.assertEqual(self.api.get("/api/panel/pulse/").status_code, 401)

    def test_manager_gives_client_a_password(self):
        cl = self.app1.client
        self.login("content")  # без доступа к заявкам — нельзя
        self.assertEqual(self.api.post(f"/api/panel/clients/{cl.pk}/set-password/").status_code, 403)
        self.api.credentials()
        self.login("m1")
        r = self.api.post(f"/api/panel/clients/{cl.pk}/set-password/")
        self.assertEqual(r.status_code, 200, r.data)
        r = APIClient().post("/api/auth/login/", {"phone": cl.phone, "password": r.data["password"]}, format="json")
        self.assertEqual(r.status_code, 200, r.data)

    def test_cars_without_photo_filter(self):
        self.login("content")
        self.assertEqual(self.api.get("/api/panel/cars/?no_photo=1").data["count"], 1)
        self.car.photos.create(image="cars/x.jpg")
        self.assertEqual(self.api.get("/api/panel/cars/?no_photo=1").data["count"], 0)

    def test_manager_workflow(self):
        self.login("m1")
        url = f"/api/panel/applications/{self.app1.pk}/"
        r = self.api.post(url + "action/", {"action": "approve"}, format="json")
        self.assertEqual(r.status_code, 400)  # документ ещё не принят
        r = self.api.patch(url + f"documents/{self.doc.pk}/", {"status": "rejected"}, format="json")
        self.assertEqual(r.status_code, 400)  # без причины нельзя
        r = self.api.patch(url + f"documents/{self.doc.pk}/", {"status": "rejected", "comment": "Размыто"}, format="json")
        self.assertEqual(r.data["status"], S.COLLECTING)  # вернулась клиенту
        self.doc.refresh_from_db()
        self.doc.status = "pending"
        self.doc.save()
        Application.objects.filter(pk=self.app1.pk).update(status=S.REVIEW)

        r = self.api.patch(url + f"documents/{self.doc.pk}/", {"status": "accepted"}, format="json")
        self.assertEqual(r.status_code, 200)
        self.assertIn("approve", [a["key"] for a in r.data["actions"]])
        r = self.api.post(url + "action/", {"action": "approve"}, format="json")
        self.assertEqual(r.data["status"], S.APPROVED, r.data)
        r = self.api.post(url + "action/", {"action": "generate_contract"}, format="json")
        self.assertEqual(r.data["status"], S.CONTRACT, r.data)
        self.assertEqual(len(r.data["schedule"]), 12)
        self.assertTrue(r.data["contract"]["has_pdf"])
        self.assertEqual(self.api.get("/api/" + r.data["contract"]["file_path"]).status_code, 200)
        self.assertEqual(self.api.get("/api/" + r.data["documents"][0]["file_path"]).status_code, 200)

        svc.confirm_contract(Application.objects.get(pk=self.app1.pk), "127.0.0.1")
        r = self.api.post(url + "action/", {"action": "close"}, format="json")
        self.assertEqual(r.data["status"], S.CLOSED)
        self.car.refresh_from_db()
        self.assertEqual(self.car.status, Car.Status.SOLD)

    def test_reject_needs_reason_and_admin_reassigns(self):
        self.login("boss")
        url = f"/api/panel/applications/{self.app2.pk}/"
        self.assertEqual(self.api.post(url + "action/", {"action": "reject"}, format="json").status_code, 400)
        r = self.api.patch(url, {"manager": self.m1.pk}, format="json")
        self.assertEqual(r.data["manager"], self.m1.pk)
        self.assertEqual(r.data["status"], S.ASSIGNED)

    def test_content_manages_cars_and_site(self):
        self.login("content")
        r = self.api.post("/api/panel/cars/", {
            "brand": self.car.brand_id, "model": self.model.pk, "year": 2025, "price_usd": 18500, "fuel": "ev",
            "transmission": "reducer", "is_taxi": True, "publish_state": "draft",
        }, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        cid = r.data["id"]
        self.assertTrue(r.data["slug"])
        r = self.api.post(f"/api/panel/cars/{cid}/photos/", {"images": [png("1.png"), png("2.png")]}, format="multipart")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(len(r.data), 2)
        ids = [p["id"] for p in r.data][::-1]
        r = self.api.post(f"/api/panel/cars/{cid}/photos/reorder/", {"ids": ids}, format="json")
        self.assertEqual([p["id"] for p in r.data], ids)
        self.assertEqual(self.api.delete(f"/api/panel/cars/{cid}/photos/{ids[0]}/").status_code, 204)
        r = self.api.patch(f"/api/panel/cars/{cid}/", {"publish_state": "published"}, format="json")
        self.assertEqual(r.data["publish_state"], "published")
        self.assertEqual(self.api.delete(f"/api/panel/cars/{self.car.pk}/").status_code, 400)  # есть заявки

        r = self.api.patch("/api/panel/salon/", {"phone": "+996 559 032 222", "logo": png("logo.png")}, format="multipart")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertTrue(r.data["logo"])
        r = self.api.patch("/api/panel/salon/", {"logo_clear": "1"}, format="multipart")
        self.assertFalse(r.data["logo"])

        r = self.api.post("/api/panel/reels/", {"title": "Обзор", "source_type": "youtube"}, format="json")
        self.assertEqual(r.status_code, 400)  # без ссылки и файла
        r = self.api.post("/api/panel/reels/", {"title": "Обзор", "source_type": "youtube",
                                                "url": "https://youtube.com/shorts/abc", "sound_default_on": True}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        r = self.api.post("/api/panel/quick-filters/", {"title": "до $15 000", "slug": "to-15k", "kind": "price",
                                                        "price_min": 20000, "price_max": 10000}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_admin_creates_staff(self):
        self.login("boss")
        r = self.api.post("/api/panel/staff/", {"username": "new", "full_name": "Нурлан", "role": "manager",
                                                "password": "short"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.api.post("/api/panel/staff/", {"username": "new", "full_name": "Нурлан", "role": "manager",
                                                "password": "long-enough-1", "phone": "+996700111222"}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        self.assertEqual(r.data["role"], "manager")
        self.assertTrue(Manager.objects.get(user__username="new").is_active)
        r = self.api.patch(f"/api/panel/staff/{self.admin.pk}/", {"is_active": False}, format="json")
        self.assertEqual(r.status_code, 400)  # себя не отключить
        self.api.credentials()
        self.assertEqual(self.login("new", "long-enough-1")["role"], "manager")
