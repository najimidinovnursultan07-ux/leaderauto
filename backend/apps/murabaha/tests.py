import shutil
import tempfile
from unittest import mock

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.cars.models import Brand, Car, CarModel

from . import services as svc
from .models import Application, ApplicationDocument, Manager, MurabahaSettings, RequiredDocType

S = Application.Status
TMP = tempfile.mkdtemp()


@override_settings(
    STORAGES={
        "default": {"BACKEND": "django.core.files.storage.FileSystemStorage", "OPTIONS": {"location": TMP}},
        "private": {"BACKEND": "django.core.files.storage.FileSystemStorage", "OPTIONS": {"location": TMP}},
        "staticfiles": {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"},
    },
    REST_FRAMEWORK={
        "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.TokenAuthentication",
                                           "rest_framework.authentication.SessionAuthentication"],
        "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    },
)
class MurabahaFlowTest(TestCase):
    PHONE = "0555123456"

    @classmethod
    def tearDownClass(cls):
        super().tearDownClass()
        shutil.rmtree(TMP, ignore_errors=True)

    def setUp(self):
        # Хранилище у FileField фиксируется при старте, поэтому подменяем его явно, чтобы тесты не писали в private_media
        from django.core.files.storage import FileSystemStorage

        from .models import Contract

        tmp_storage = FileSystemStorage(location=TMP)
        for field in (ApplicationDocument._meta.get_field("file"), Contract._meta.get_field("pdf")):
            p_ = mock.patch.object(field, "storage", tmp_storage)
            p_.start()
            self.addCleanup(p_.stop)
        from django.core.cache import cache

        cache.clear()  # счётчик неверных паролей
        b = Brand.objects.create(name="BYD")
        m = CarModel.objects.create(brand=b, name="Song Plus")
        self.car = Car.objects.create(brand=b, model=m, year=2024, price_usd=24000, publish_state="published")
        self.passport = RequiredDocType.objects.create(name="Паспорт", is_required=True)
        RequiredDocType.objects.create(name="Поручитель", is_required=False)
        staff = User.objects.create_user("mgr", password="x", is_staff=True)
        self.manager = Manager.objects.create(user=staff, full_name="Айбек Менеджер", phone="+996700000000")
        MurabahaSettings.get()
        self.api = APIClient()

    PASSWORD = "секрет123"

    def post(self, url, data):
        return self.api.post(url, data, format="json")

    def login(self):
        self.assertEqual(self.post("/api/auth/check/", {"phone": self.PHONE}).data["state"], "register")
        r = self.post("/api/auth/register/", {"phone": self.PHONE, "password": self.PASSWORD})
        self.assertEqual(r.status_code, 200, r.data)
        self.api.credentials(HTTP_AUTHORIZATION="Token " + r.data["token"])

    def test_full_flow_until_ready_for_payment(self):
        self.login()
        r = self.api.put("/api/me/", {"full_name": "Асанов Бакыт", "inn": "12345678901234"}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(r.data["phone"], "+996555123456")

        r = self.api.post("/api/applications/", {"car_slug": self.car.slug, "term_months": 12, "down_payment": 7200}, format="json")
        self.assertEqual(r.status_code, 201, r.data)
        app = Application.objects.get(pk=r.data["id"])
        self.assertEqual(app.manager, self.manager)
        self.assertEqual(app.status, S.ASSIGNED)
        # 16800 × 12% × 1 год = 2016 наценки
        self.assertEqual((app.markup, app.total, app.monthly), (2016, 26016, 1568))

        # отправить без документов нельзя
        self.assertEqual(self.api.post(f"/api/applications/{app.pk}/submit/").status_code, 400)

        f = SimpleUploadedFile("passport.jpg", b"\xff\xd8fake", content_type="image/jpeg")
        r = self.api.post(f"/api/applications/{app.pk}/documents/", {"doc_type": self.passport.pk, "file": f}, format="multipart")
        self.assertEqual(r.status_code, 201, r.data)
        doc_id = r.data["id"]
        self.assertEqual(self.api.post(f"/api/applications/{app.pk}/submit/").status_code, 200)
        app.refresh_from_db()
        self.assertEqual(app.status, S.REVIEW)

        # чужой не может скачать документ
        other = APIClient()
        other.force_authenticate(User.objects.create_user("+996777000000"))
        self.assertEqual(other.get(f"/api/files/document/{doc_id}/").status_code, 404)
        self.assertEqual(self.api.get(f"/api/files/document/{doc_id}/").status_code, 200)

        # менеджер принимает документ, одобряет, формирует договор
        ApplicationDocument.objects.filter(pk=doc_id).update(status="accepted")
        svc.set_status(app, S.APPROVED)
        svc.generate_contract(app)
        app.refresh_from_db()
        self.assertEqual(app.status, S.CONTRACT)
        self.assertEqual(app.schedule.count(), 12)
        self.assertEqual(sum(p.amount for p in app.schedule.all()), app.total - app.down_payment)
        self.assertTrue(app.contract.pdf.name.endswith(".pdf"))
        self.assertIn("Асанов Бакыт", app.contract.text)

        detail = self.api.get(f"/api/applications/{app.pk}/").data
        self.assertIsNotNone(detail["contract"])
        r = self.api.get(f"/api/files/contract/{app.pk}/")
        self.assertEqual(r.status_code, 200)
        self.assertTrue(b"".join(r.streaming_content).startswith(b"%PDF"))

        # подтверждение договора галочкой: без неё нельзя
        bad = self.api.post(f"/api/applications/{app.pk}/contract/confirm/", {"agree": False}, format="json")
        self.assertEqual(bad.status_code, 400)
        r = self.api.post(f"/api/applications/{app.pk}/contract/confirm/", {"agree": True}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        app.refresh_from_db()
        self.assertEqual(app.status, S.READY)
        self.assertIsNotNone(app.contract.confirmed_at)

    def test_password_login(self):
        self.login()
        anon = APIClient()
        r = anon.post("/api/auth/check/", {"phone": "+996 555 123 456"}, format="json")
        self.assertEqual(r.data["state"], "login")
        # повторно зарегистрировать номер нельзя
        self.assertEqual(anon.post("/api/auth/register/", {"phone": self.PHONE, "password": "другой123"}, format="json").status_code, 400)
        self.assertEqual(anon.post("/api/auth/login/", {"phone": self.PHONE, "password": "неверный"}, format="json").status_code, 400)
        r = anon.post("/api/auth/login/", {"phone": self.PHONE, "password": self.PASSWORD}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        # короткий пароль новому номеру не подойдёт
        self.assertEqual(anon.post("/api/auth/register/", {"phone": "0700111222", "password": "123"}, format="json").status_code, 400)

    def test_wrong_passwords_lock_the_number(self):
        self.login()
        anon = APIClient()
        for _ in range(svc.LOGIN_FAILS_LIMIT):
            anon.post("/api/auth/login/", {"phone": self.PHONE, "password": "неверный"}, format="json")
        r = anon.post("/api/auth/login/", {"phone": self.PHONE, "password": self.PASSWORD}, format="json")
        self.assertEqual(r.status_code, 400)
        self.assertIn("Слишком много", r.data["detail"])

    def test_change_password(self):
        self.login()
        self.assertEqual(self.post("/api/me/password/", {"old_password": "неверный", "new_password": "новый123"}).status_code, 400)
        r = self.post("/api/me/password/", {"old_password": self.PASSWORD, "new_password": "новый123"})
        self.assertEqual(r.status_code, 200, r.data)
        self.assertEqual(self.api.get("/api/me/").status_code, 401)  # старый вход закрыт
        self.assertEqual(APIClient().post("/api/auth/login/", {"phone": self.PHONE, "password": "новый123"}, format="json").status_code, 200)

    def test_client_from_sms_times_cannot_take_number(self):
        """Клиент с заявками, но без пароля: придумать пароль сам не может, только через менеджера."""
        from .models import Client

        Client.objects.create(full_name="Старый Клиент", phone="+996700999888")
        User.objects.create_user("+996700999888")  # без пароля, как заходили по SMS
        anon = APIClient()
        self.assertEqual(anon.post("/api/auth/check/", {"phone": "0700999888"}, format="json").data["state"], "ask_manager")
        self.assertEqual(anon.post("/api/auth/register/", {"phone": "0700999888", "password": "хакер123"}, format="json").status_code, 400)

    def test_bad_phone_and_low_down_payment(self):
        r = self.api.post("/api/auth/check/", {"phone": "123"}, format="json")
        self.assertEqual(r.status_code, 400)
        self.login()
        self.api.put("/api/me/", {"full_name": "Асанов Бакыт"}, format="json")
        r = self.api.post("/api/applications/", {"car_slug": self.car.slug, "term_months": 12, "down_payment": 100}, format="json")
        self.assertEqual(r.status_code, 400)

    def test_rejected_document_returns_to_collecting(self):
        self.login()
        self.api.put("/api/me/", {"full_name": "Асанов Бакыт"}, format="json")
        app_id = self.api.post("/api/applications/", {"car_slug": self.car.slug, "kind": "cash"}, format="json").data["id"]
        f = SimpleUploadedFile("p.pdf", b"%PDF-1.4", content_type="application/pdf")
        self.api.post(f"/api/applications/{app_id}/documents/", {"doc_type": self.passport.pk, "file": f}, format="multipart")
        self.api.post(f"/api/applications/{app_id}/submit/")
        admin_user = User.objects.create_superuser("boss", password="x")
        web = self.client
        web.force_login(admin_user)
        app = Application.objects.get(pk=app_id)
        doc = app.documents.get()
        url = f"/admin/murabaha/application/{app_id}/change/"
        page = web.get(url)
        self.assertEqual(page.status_code, 200)
        form = page.context["adminform"].form
        data = {k: (v.pk if hasattr(v, "pk") else v) for k, v in form.initial.items() if v is not None}
        prefixes = {fs.formset.prefix: fs.formset for fs in page.context["inline_admin_formsets"]}
        for prefix, fs in prefixes.items():
            data.update({f"{prefix}-{k}": v for k, v in fs.management_form.initial.items()})
            for i, f_ in enumerate(fs.forms):
                data[f"{prefix}-{i}-id"] = f_.instance.pk
                data[f"{prefix}-{i}-application"] = app_id
        dprefix = next(p for p, fs in prefixes.items() if fs.model is ApplicationDocument)
        data[f"{dprefix}-0-status"] = "rejected"
        data[f"{dprefix}-0-comment"] = "Нечитаемое фото"
        r = web.post(url, data)
        self.assertEqual(r.status_code, 302, getattr(r, "context", None) and r.context["adminform"].form.errors)
        doc.refresh_from_db()
        app.refresh_from_db()
        self.assertEqual(doc.status, "rejected")
        self.assertEqual(app.status, S.COLLECTING)
