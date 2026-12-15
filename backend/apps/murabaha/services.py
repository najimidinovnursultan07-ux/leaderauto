"""Бизнес-логика мурабахи: коды подтверждения, статусы, договор, график, уведомления."""

import calendar
import hashlib
import hmac
import io
import logging
import os
import re
import secrets
from datetime import date, timedelta
from pathlib import Path

from django.conf import settings
from django.core.files.base import ContentFile
from django.db import transaction
from django.db.models import Count, Q
from django.utils import timezone

from .models import Application, Contract, Manager, MurabahaSettings, OtpCode, PaymentSchedule, StatusHistory

log = logging.getLogger("murabaha")

S = Application.Status

# ---------- Телефон ----------


class PhoneError(ValueError):
    pass


def normalize_phone(raw: str) -> str:
    """Приводит номер к виду +996XXXXXXXXX. Принимает 0555…, 555…, +996 555 …"""
    digits = re.sub(r"\D", "", raw or "")
    if digits.startswith("0") and len(digits) == 10:
        digits = "996" + digits[1:]
    elif len(digits) == 9:
        digits = "996" + digits
    if not (digits.startswith("996") and len(digits) == 12):
        raise PhoneError("Введите номер в формате +996 XXX XXX XXX")
    return "+" + digits


# ---------- Отправка сообщений ----------


class SmsError(RuntimeError):
    pass


NIKITA_URL = "https://smspro.nikita.kg/api/message"
NIKITA_ERRORS = {
    1: "ошибка формата запроса",
    2: "неверный логин или пароль Nikita",
    3: "IP-адрес сервера не разрешён в кабинете Nikita",
    4: "недостаточно средств на счёте Nikita",
    5: "имя отправителя не одобрено",
    6: "сообщение заблокировано по стоп-словам",
    7: "некорректный номер телефона",
    9: "провайдер не успел обработать запрос",
    10: "повтор id сообщения",
}


def _send_nikita(phone: str, text: str) -> None:
    """SMS через smspro.nikita.kg (XML API).

    Переменные окружения: NIKITA_LOGIN, NIKITA_PASSWORD, NIKITA_SENDER (одобренное имя отправителя),
    NIKITA_TEST=true — сообщение проверяется провайдером, но не отправляется и не оплачивается.
    """
    import time
    import urllib.request
    from xml.etree import ElementTree as ET
    from xml.sax.saxutils import escape

    login, pwd, sender = (os.getenv(k, "") for k in ("NIKITA_LOGIN", "NIKITA_PASSWORD", "NIKITA_SENDER"))
    if not (login and pwd and sender):
        raise SmsError("SMS не настроены: задайте NIKITA_LOGIN, NIKITA_PASSWORD и NIKITA_SENDER")
    test = os.getenv("NIKITA_TEST", "").lower() in ("1", "true", "yes")
    digits = re.sub(r"\D", "", phone)
    msg_id = secrets.token_hex(6)  # до 12 символов, только латиница и цифры; повтор — с тем же id
    body = (
        '<?xml version="1.0" encoding="utf-8"?><message>'
        f"<login>{escape(login)}</login><pwd>{escape(pwd)}</pwd><id>{msg_id}</id>"
        f"<sender>{escape(sender)}</sender><text>{escape(text)}</text>"
        f"<phones><phone>{digits}</phone></phones>"
        f"{'<test>1</test>' if test else ''}</message>"
    ).encode("utf-8")

    for attempt in range(2):
        req = urllib.request.Request(NIKITA_URL, data=body, headers={"Content-Type": "application/xml; charset=utf-8"})
        try:
            with urllib.request.urlopen(req, timeout=15) as resp:
                raw = resp.read()
            status = next((int(el.text) for el in ET.fromstring(raw).iter() if el.tag.split("}")[-1] == "status"), -1)
        except (OSError, ValueError, ET.ParseError) as e:
            raise SmsError(f"Nikita недоступна: {e}") from e
        if status == 0 or (status == 11 and test):
            log.info("SMS Nikita → %s принято (id %s%s)", phone, msg_id, ", тест" if test else "")
            return
        if status == 9 and attempt == 0:
            time.sleep(6)
            continue
        raise SmsError(f"Nikita: {NIKITA_ERRORS.get(status, f'статус {status}')}")


def send_sms(phone: str, text: str) -> None:
    """Отправка SMS клиенту. Ошибка — SmsError.

    SMS_BACKEND=console — текст печатается в журнал сервера (разработка);
    SMS_BACKEND=nikita — smspro.nikita.kg.
    """
    backend = os.getenv("SMS_BACKEND", "console")
    if backend == "console":
        log.warning("[SMS → %s] %s", phone, text)
        print(f"[SMS → {phone}] {text}", flush=True)
        return
    if backend == "nikita":
        _send_nikita(phone, text)
        return
    raise SmsError(f"Неизвестный SMS_BACKEND: {backend}")


def send_telegram(chat_id: str, text: str) -> None:
    """Уведомление менеджеру в Telegram (TELEGRAM_BOT_TOKEN в .env)."""
    token = os.getenv("TELEGRAM_BOT_TOKEN")
    if not token or not chat_id:
        return
    import json
    import urllib.request

    req = urllib.request.Request(
        f"https://api.telegram.org/bot{token}/sendMessage",
        data=json.dumps({"chat_id": chat_id, "text": text}).encode(),
        headers={"Content-Type": "application/json"},
    )
    try:
        urllib.request.urlopen(req, timeout=5)
    except Exception:  # уведомление не должно ломать работу с заявкой
        log.exception("Telegram notify failed")


# ---------- Одноразовые коды ----------

OTP_TTL = timedelta(minutes=5)
OTP_RESEND = timedelta(seconds=60)
OTP_PER_HOUR = 5
OTP_MAX_ATTEMPTS = 5


class OtpError(ValueError):
    pass


def _hash(phone: str, code: str) -> str:
    return hmac.new(settings.SECRET_KEY.encode(), f"{phone}:{code}".encode(), hashlib.sha256).hexdigest()


def issue_otp(phone: str, purpose=OtpCode.Purpose.LOGIN) -> None:
    now = timezone.now()
    recent = OtpCode.objects.filter(phone=phone, created_at__gte=now - timedelta(hours=1))
    if recent.filter(purpose=purpose, created_at__gte=now - OTP_RESEND).exists():
        raise OtpError("Код уже отправлен. Повторить можно через минуту.")
    if recent.count() >= OTP_PER_HOUR:
        raise OtpError("Слишком много попыток. Попробуйте через час.")
    code = f"{secrets.randbelow(10**6):06d}"
    otp = OtpCode.objects.create(phone=phone, purpose=purpose, code_hash=_hash(phone, code))
    try:
        send_sms(phone, otp_text(code, purpose))
    except SmsError:
        log.exception("OTP SMS failed")
        otp.delete()  # не блокируем повторную попытку
        raise OtpError("Не удалось отправить SMS. Попробуйте ещё раз через минуту или позвоните в салон.")


def otp_text(code: str, purpose) -> str:
    """Не длиннее 70 символов — одно SMS на кириллице."""
    if purpose == OtpCode.Purpose.LOGIN:
        return f"LeaderAuto: код входа {code}. Никому не сообщайте его."
    return f"LeaderAuto: код подписания договора {code}. Никому не сообщайте."


def check_otp(phone: str, code: str, purpose=OtpCode.Purpose.LOGIN) -> None:
    otp = (
        OtpCode.objects.filter(phone=phone, purpose=purpose, used=False, created_at__gte=timezone.now() - OTP_TTL)
        .order_by("-created_at")
        .first()
    )
    if not otp:
        raise OtpError("Код устарел. Запросите новый.")
    if otp.attempts >= OTP_MAX_ATTEMPTS:
        raise OtpError("Превышено число попыток. Запросите новый код.")
    if not hmac.compare_digest(otp.code_hash, _hash(phone, (code or "").strip())):
        otp.attempts += 1
        otp.save(update_fields=["attempts"])
        raise OtpError("Неверный код.")
    otp.used = True
    otp.save(update_fields=["used"])


# ---------- Статусы ----------

# Каждый текст не длиннее 70 символов (одно SMS на кириллице) — проверяется тестом.
CLIENT_MESSAGES = {
    S.ASSIGNED: "LeaderAuto: заявка №{id} принята. Загрузите документы в кабинете.",
    S.COLLECTING: "LeaderAuto: по заявке №{id} нужны документы. Откройте кабинет.",
    S.APPROVED: "LeaderAuto: заявка №{id} одобрена! Скоро пришлём договор.",
    S.REJECTED: "LeaderAuto: заявка №{id} отклонена. Менеджер свяжется с вами.",
    S.CONTRACT: "LeaderAuto: договор по заявке №{id} готов. Подтвердите в кабинете.",
    S.READY: "LeaderAuto: всё готово по заявке №{id}! Ждём вас в офисе для оплаты.",
}


def set_status(app: Application, status: str, by_user=None, comment: str = "", notify: bool = True) -> None:
    old = app.status
    if old == status:
        return
    app.status = status
    app.save(update_fields=["status", "updated_at"])
    StatusHistory.objects.create(application=app, from_status=old, to_status=status, by_user=by_user, comment=comment)
    if not notify:
        return
    tpl = CLIENT_MESSAGES.get(status)
    if tpl:
        try:
            send_sms(app.client.phone, tpl.format(id=app.pk))
        except SmsError:  # уведомление не должно ломать работу с заявкой
            log.exception("Status SMS failed")
    if app.manager:
        send_telegram(
            app.manager.telegram_chat_id,
            f"Заявка №{app.pk} ({app.client.full_name}, {app.car}): {app.get_status_display()}",
        )


def assign_manager(app: Application) -> None:
    """Назначает активного менеджера с наименьшим числом открытых заявок."""
    closed = [S.CLOSED, S.CANCELLED, S.REJECTED]
    manager = (
        Manager.objects.filter(is_active=True)
        .annotate(open=Count("applications", filter=~Q(applications__status__in=closed)))
        .order_by("open", "id")
        .first()
    )
    if manager:
        app.manager = manager
        app.save(update_fields=["manager"])
        set_status(app, S.ASSIGNED)


# ---------- Документы ----------


def doc_types_for(app: Application):
    """Документы, которые нужны по этой заявке: для покупки сразу — только отмеченные «при покупке сразу»."""
    from .models import RequiredDocType

    qs = RequiredDocType.objects.all()
    if app.kind == Application.Kind.CASH:
        qs = qs.filter(for_cash=True)
    return qs


def missing_required_docs(app: Application):
    have = set(
        app.documents.exclude(status="rejected").values_list("doc_type_id", flat=True)
    )
    return [d for d in doc_types_for(app).filter(is_required=True) if d.pk not in have]


# ---------- График и договор ----------


def add_months(d: date, n: int) -> date:
    m = d.month - 1 + n
    y, m = d.year + m // 12, m % 12 + 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def build_schedule(app: Application, start: date) -> None:
    app.schedule.all().delete()
    if app.kind != Application.Kind.MURABAHA or not app.term_months:
        return
    rest = app.total - app.down_payment
    for n in range(1, app.term_months + 1):
        amount = app.monthly if n < app.term_months else rest - app.monthly * (app.term_months - 1)
        PaymentSchedule.objects.create(application=app, n=n, due_date=add_months(start, n), amount=amount)


DEFAULT_TEMPLATE = """{title} № {number}

г. Бишкек, {date}

Продавец: {salon}
Покупатель: {client}, ИНН {inn}, тел. {phone}

1. Предмет договора
Продавец продаёт, а Покупатель покупает автомобиль: {car}, VIN {vin}.

2. Цена
{price_block}

3. Порядок оплаты
{payment_block}

4. Переход права собственности
Право собственности переходит к Покупателю с момента подписания договора в офисе Продавца.

5. Прочее
Договор вступает в силу с момента подписания сторонами в офисе Продавца.
Электронное подтверждение на сайте означает ознакомление Покупателя с условиями.

ШАБЛОН. Окончательная редакция утверждается юристом / шариатским советом.
"""


def render_contract_text(app: Application) -> str:
    from apps.salon.models import SalonProfile

    s = MurabahaSettings.get()
    tpl = s.contract_template.strip() or DEFAULT_TEMPLATE
    ctx = {
        "number": f"{app.pk:05d}",
        "date": timezone.localdate().strftime("%d.%m.%Y"),
        "salon": SalonProfile.get().name,
        "client": app.client.full_name,
        "inn": app.client.inn or "не указан",
        "phone": app.client.phone,
        "car": f"{app.car.brand} {app.car.model.name} {app.car.trim} {app.car.year}".replace("  ", " "),
        "vin": app.car.vin or "уточняется",
        "price": f"{app.price:,}".replace(",", " "),
        "markup": f"{app.markup:,}".replace(",", " "),
        "total": f"{app.total:,}".replace(",", " "),
        "down_payment": f"{app.down_payment:,}".replace(",", " "),
        "rest": f"{app.total - app.down_payment:,}".replace(",", " "),
        "term": app.term_months or "—",
        "monthly": f"{app.monthly:,}".replace(",", " "),
    }
    installments = bool(app.term_months) and app.total > app.down_payment
    if installments:
        ctx["title"] = "ДОГОВОР КУПЛИ-ПРОДАЖИ АВТОМОБИЛЯ НА УСЛОВИЯХ МУРАБАХА"
        ctx["price_block"] = (
            f"Себестоимость автомобиля для Продавца: ${ctx['price']}.\n"
            f"Наценка Продавца (фиксированная, не изменяется в течение срока договора): ${ctx['markup']}.\n"
            f"Итоговая цена: ${ctx['total']}.")
        ctx["payment_block"] = (
            f"Первоначальный взнос: ${ctx['down_payment']}.\n"
            f"Остаток ${ctx['rest']} выплачивается в течение {ctx['term']} мес. равными платежами "
            f"по ${ctx['monthly']} согласно графику (Приложение 1).\n"
            "Проценты, штрафы за просрочку в пользу Продавца и иные приращения долга не начисляются.")
    else:
        ctx["title"] = "ДОГОВОР КУПЛИ-ПРОДАЖИ АВТОМОБИЛЯ"
        ctx["price_block"] = f"Цена автомобиля: ${ctx['total']}."
        ctx["payment_block"] = (
            f"Покупатель оплачивает полную стоимость ${ctx['total']} единовременно "
            "в офисе Продавца при подписании договора.\n"
            "Рассрочка не предоставляется, дополнительные платежи не начисляются.")
    return tpl.format_map(_SafeDict(ctx))


class _SafeDict(dict):
    def __missing__(self, key):
        return "{" + key + "}"


FONT_CANDIDATES = [
    os.getenv("CONTRACT_FONT", ""),
    str(Path(settings.BASE_DIR) / "assets" / "fonts" / "DejaVuSans.ttf"),
    "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf",
    "C:/Windows/Fonts/arial.ttf",
]


def _font():
    from reportlab.pdfbase import pdfmetrics
    from reportlab.pdfbase.ttfonts import TTFont

    if "ContractFont" in pdfmetrics.getRegisteredFontNames():
        return "ContractFont"
    for path in FONT_CANDIDATES:
        if path and Path(path).exists():
            pdfmetrics.registerFont(TTFont("ContractFont", path))
            return "ContractFont"
    raise RuntimeError("Не найден шрифт с кириллицей. Укажите CONTRACT_FONT в .env (например, DejaVuSans.ttf).")


def render_contract_pdf(text: str, app: Application) -> bytes:
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import PageBreak, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle
    from xml.sax.saxutils import escape

    font = _font()
    body = ParagraphStyle("b", fontName=font, fontSize=10.5, leading=15)
    head = ParagraphStyle("h", parent=body, fontSize=13, leading=18, alignment=1, spaceAfter=8)
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=20 * mm, rightMargin=20 * mm, topMargin=18 * mm, bottomMargin=18 * mm)
    lines = text.splitlines()
    story = [Paragraph(escape(lines[0]), head)] if lines else []
    for line in lines[1:]:
        story.append(Paragraph(escape(line), body) if line.strip() else Spacer(1, 6))

    rows = list(app.schedule.all())
    if rows:
        story += [PageBreak(), Paragraph("Приложение 1. График платежей", head)]
        data = [["№", "Дата", "Сумма, $"]] + [[r.n, r.due_date.strftime("%d.%m.%Y"), f"{r.amount:,}".replace(",", " ")] for r in rows]
        t = Table(data, colWidths=[20 * mm, 50 * mm, 50 * mm])
        t.setStyle(TableStyle([
            ("FONT", (0, 0), (-1, -1), font, 10),
            ("GRID", (0, 0), (-1, -1), 0.5, "#94a3b8"),
            ("BACKGROUND", (0, 0), (-1, 0), "#e2e8f0"),
            ("ALIGN", (2, 1), (2, -1), "RIGHT"),
        ]))
        story.append(t)
    doc.build(story)
    return buf.getvalue()


@transaction.atomic
def generate_contract(app: Application, by_user=None) -> Contract:
    build_schedule(app, timezone.localdate())
    text = render_contract_text(app)
    contract, _ = Contract.objects.get_or_create(application=app)
    contract.text = text
    contract.confirmed_at = None
    contract.confirm_ip = None
    if contract.pdf:
        contract.pdf.delete(save=False)
    contract.pdf.save(f"contract_{app.pk}.pdf", ContentFile(render_contract_pdf(text, app)), save=False)
    contract.save()
    set_status(app, S.CONTRACT, by_user=by_user)
    return contract


def ensure_contract_pdf(contract: Contract):
    """PDF договора; если файл пропал из хранилища — собираем заново из сохранённого текста."""
    if contract.pdf:
        try:
            if contract.pdf.storage.exists(contract.pdf.name):
                return contract.pdf
        except Exception:
            log.exception("Не удалось проверить PDF договора %s", contract.pk)
    contract.pdf.save(f"contract_{contract.application_id}.pdf",
                      ContentFile(render_contract_pdf(contract.text, contract.application)), save=False)
    contract.save(update_fields=["pdf"])
    return contract.pdf


def confirm_contract(app: Application, ip: str | None) -> None:
    c = app.contract
    c.confirmed_at = timezone.now()
    c.confirm_ip = ip
    c.save(update_fields=["confirmed_at", "confirm_ip"])
    set_status(app, S.CONFIRMED, notify=False, comment="Подтверждено клиентом по SMS-коду")
    set_status(app, S.READY)


# ---------- Действия менеджера (общие для админки на сайте и Django-админки) ----------


class ActionError(ValueError):
    pass


def approve(app: Application, by_user=None) -> None:
    from .models import ApplicationDocument

    if app.status != S.REVIEW:
        raise ActionError("Одобрить можно заявку в статусе «На проверке».")
    if app.documents.exclude(status=ApplicationDocument.Status.ACCEPTED).exists() or missing_required_docs(app):
        raise ActionError("Сначала примите все документы.")
    set_status(app, S.APPROVED, by_user=by_user)


def request_docs(app: Application, by_user=None, comment: str = "") -> None:
    if app.status not in (S.NEW, S.ASSIGNED, S.REVIEW):
        raise ActionError("На этом этапе запросить документы нельзя.")
    set_status(app, S.COLLECTING, by_user=by_user, comment=comment)


def reject(app: Application, by_user=None, comment: str = "") -> None:
    if app.status in (S.CONFIRMED, S.READY, S.CLOSED, S.CANCELLED, S.REJECTED):
        raise ActionError("На этом этапе отклонить нельзя.")
    set_status(app, S.REJECTED, by_user=by_user, comment=comment)


def make_contract(app: Application, by_user=None):
    if app.status not in (S.APPROVED, S.CONTRACT):
        raise ActionError("Договор формируется после одобрения заявки.")
    try:
        return generate_contract(app, by_user=by_user)
    except RuntimeError as e:
        raise ActionError(str(e)) from e


def close_paid(app: Application, by_user=None) -> None:
    if app.status != S.READY:
        raise ActionError("Закрыть можно заявку в статусе «Готово к оплате».")
    set_status(app, S.CLOSED, by_user=by_user, comment="Оплата получена в офисе")
    app.car.status = app.car.Status.SOLD
    app.car.save(update_fields=["status"])


def review_document(doc, status: str, comment: str = "", by_user=None) -> None:
    """Принять/отклонить документ. Отклонение во время проверки возвращает заявку клиенту."""
    from .models import ApplicationDocument

    if status not in ApplicationDocument.Status.values:
        raise ActionError("Неизвестный статус документа.")
    if status == ApplicationDocument.Status.REJECTED and not comment.strip():
        raise ActionError("Укажите причину отклонения — клиент её увидит.")
    doc.status = status
    doc.comment = comment.strip()
    doc.save(update_fields=["status", "comment"])
    app = doc.application
    if status == ApplicationDocument.Status.REJECTED and app.status == S.REVIEW:
        set_status(app, S.COLLECTING, by_user=by_user, comment=f"Отклонён: {doc.doc_type.name} — {doc.comment}")
