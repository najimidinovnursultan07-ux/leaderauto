"""Бизнес-логика мурабахи: вход клиента, статусы, договор, график, уведомления менеджеру."""

import calendar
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

from .models import Application, Contract, Manager, MurabahaSettings, PaymentSchedule, StatusHistory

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


# ---------- Уведомления менеджеру ----------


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


# ---------- Пароль клиента ----------

LOGIN_FAILS_LIMIT = 10  # неверных паролей подряд на один номер
LOGIN_LOCK = 30 * 60  # секунд блокировки


class AuthError(ValueError):
    pass


def check_password_rules(password: str) -> None:
    if len(password or "") < 6:
        raise AuthError("Пароль — не короче 6 символов")
    if password.isdigit() and len(set(password)) == 1:
        raise AuthError("Слишком простой пароль")


def login_state(phone: str) -> str:
    """login — пароль задан; register — номер новый; ask_manager — клиент из времён SMS, пароль выдаёт менеджер."""
    from django.contrib.auth.models import User

    from .models import Client

    user = User.objects.filter(username=phone).first()
    if user and user.password and user.has_usable_password():
        return "login"
    # У номера уже есть заявки: задать пароль сам не может — иначе чужой мог бы войти, назвав этот номер
    if Client.objects.filter(phone=phone).exists():
        return "ask_manager"
    return "register"


def login_with_password(phone: str, password: str):
    from django.contrib.auth import authenticate
    from django.core.cache import cache

    key = f"client-login-fails:{phone}"
    if cache.get(key, 0) >= LOGIN_FAILS_LIMIT:
        raise AuthError("Слишком много неверных попыток. Попробуйте через 30 минут или напишите менеджеру.")
    user = authenticate(username=phone, password=password or "")
    if not user or user.is_staff:
        cache.set(key, cache.get(key, 0) + 1, LOGIN_LOCK)
        raise AuthError("Неверный пароль")
    cache.delete(key)
    return user


def register_with_password(phone: str, password: str):
    from django.contrib.auth.models import User

    check_password_rules(password)
    with transaction.atomic():
        if login_state(phone) != "register":
            raise AuthError("Этот номер уже зарегистрирован. Войдите по паролю.")
        user, _ = User.objects.get_or_create(username=phone)
        user.set_password(password)
        user.save()
    return user


def temporary_password() -> str:
    """Пароль, который менеджер диктует клиенту: 8 цифр, легко продиктовать по телефону."""
    return f"{secrets.randbelow(10**8):08d}"


# ---------- Статусы ----------


def set_status(app: Application, status: str, by_user=None, comment: str = "", notify: bool = True) -> None:
    old = app.status
    if old == status:
        return
    app.status = status
    app.save(update_fields=["status", "updated_at"])
    StatusHistory.objects.create(application=app, from_status=old, to_status=status, by_user=by_user, comment=comment)
    if not notify:
        return
    # Клиент видит новый статус в личном кабинете; менеджеру — сообщение в Telegram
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
    set_status(app, S.CONFIRMED, notify=False, comment="Клиент подтвердил ознакомление с договором в кабинете")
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
