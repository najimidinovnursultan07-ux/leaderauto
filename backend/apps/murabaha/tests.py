import os
import re
import shutil
import tempfile
from unittest import mock

from django.contrib.auth.models import User
from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import TestCase, override_settings
from rest_framework.test import APIClient

from apps.cars.models import Brand, Car, CarModel

from . import services as svc
from .models import Application, ApplicationDocument, Manager, MurabahaSettings, OtpCode, RequiredDocType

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
        self.sms = []
        p = mock.patch.object(svc, "send_sms", side_effect=lambda phone, text: self.sms.append((phone, text)))
        p.start()
        self.addCleanup(p.stop)
        b = Brand.objects.create(name="BYD")
        m = CarModel.objects.create(brand=b, name="Song Plus")
        self.car = Car.objects.create(brand=b, model=m, year=2024, price_usd=24000, publish_state="published")
        self.passport = RequiredDocType.objects.create(name="Паспорт", is_required=True)
        RequiredDocType.objects.create(name="Поручитель", is_required=False)
        staff = User.objects.create_user("mgr", password="x", is_staff=True)
        self.manager = Manager.objects.create(user=staff, full_name="Айбек Менеджер", phone="+996700000000")
        MurabahaSettings.get()
        self.api = APIClient()

    def last_code(self):
        return re.search(r"\b(\d{6})\b", self.sms[-1][1]).group(1)

    def login(self):
        r = self.api.post("/api/auth/otp/send/", {"phone": self.PHONE}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        r = self.api.post("/api/auth/otp/verify/", {"phone": self.PHONE, "code": self.last_code()}, format="json")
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

        # подтверждение договора кодом
        self.api.post(f"/api/applications/{app.pk}/contract/send-code/")
        bad = self.api.post(f"/api/applications/{app.pk}/contract/confirm/", {"code": "000000", "agree": True}, format="json")
        self.assertEqual(bad.status_code, 400)
        r = self.api.post(f"/api/applications/{app.pk}/contract/confirm/", {"code": self.last_code(), "agree": True}, format="json")
        self.assertEqual(r.status_code, 200, r.data)
        app.refresh_from_db()
        self.assertEqual(app.status, S.READY)
        self.assertIsNotNone(app.contract.confirmed_at)
        self.assertIn("офисе", self.sms[-1][1])

    def test_otp_wrong_code_and_rate_limit(self):
        self.api.post("/api/auth/otp/send/", {"phone": self.PHONE}, format="json")
        r = self.api.post("/api/auth/otp/verify/", {"phone": self.PHONE, "code": "111111"}, format="json")
        self.assertEqual(r.status_code, 400)
        r = self.api.post("/api/auth/otp/send/", {"phone": self.PHONE}, format="json")
        self.assertEqual(r.status_code, 400)  # повтор раньше чем через минуту

    def test_bad_phone_and_low_down_payment(self):
        r = self.api.post("/api/auth/otp/send/", {"phone": "123"}, format="json")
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


class NikitaSmsTest(TestCase):
    """Отправка через smspro.nikita.kg — HTTP подменён."""

    ENV = {"SMS_BACKEND": "nikita", "NIKITA_LOGIN": "lg", "NIKITA_PASSWORD": "p<w&d", "NIKITA_SENDER": "LeaderAuto"}

    def _resp(self, status):
        r = mock.MagicMock()
        r.__enter__.return_value.read.return_value = (
            f'<?xml version="1.0" encoding="UTF-8"?><response><id>x</id><status>{status}</status>'
            "<phones>1</phones><smscnt>1</smscnt></response>"
        ).encode()
        return r

    def test_sends_xml_and_accepts_ok(self):
        with mock.patch.dict(os.environ, self.ENV), mock.patch("urllib.request.urlopen", return_value=self._resp(0)) as op:
            svc.send_sms("+996700123456", "Код <1>")
        body = op.call_args[0][0].data.decode()
        self.assertIn("<phone>996700123456</phone>", body)
        self.assertIn("<pwd>p&lt;w&amp;d</pwd>", body)
        self.assertIn("<text>Код &lt;1&gt;</text>", body)
        self.assertNotIn("<test>", body)

    def test_error_status_raises(self):
        with mock.patch.dict(os.environ, self.ENV), mock.patch("urllib.request.urlopen", return_value=self._resp(4)):
            with self.assertRaisesMessage(svc.SmsError, "недостаточно средств"):
                svc.send_sms("+996700123456", "x")

    def test_timeout_status_retried_with_same_id(self):
        with mock.patch.dict(os.environ, self.ENV), mock.patch("time.sleep"), mock.patch(
            "urllib.request.urlopen", side_effect=[self._resp(9), self._resp(0)]
        ) as op:
            svc.send_sms("+996700123456", "x")
        ids = [re.search(r"<id>(\w+)</id>", c[0][0].data.decode()).group(1) for c in op.call_args_list]
        self.assertEqual(len(ids), 2)
        self.assertEqual(ids[0], ids[1])

    def test_missing_settings(self):
        with mock.patch.dict(os.environ, {"SMS_BACKEND": "nikita", "NIKITA_LOGIN": ""}):
            with self.assertRaises(svc.SmsError):
                svc.send_sms("+996700123456", "x")

    def test_otp_send_failure_is_user_error_and_not_counted(self):
        with mock.patch.object(svc, "send_sms", side_effect=svc.SmsError("down")):
            with self.assertRaises(svc.OtpError):
                svc.issue_otp("+996700123456", OtpCode.Purpose.LOGIN)
        self.assertFalse(OtpCode.objects.exists())

    def test_texts_fit_one_sms(self):
        for p in OtpCode.Purpose:
            self.assertLessEqual(len(svc.otp_text("123456", p)), 70)
        for tpl in svc.CLIENT_MESSAGES.values():
            self.assertLessEqual(len(tpl.format(id=999999)), 70)
