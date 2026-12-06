# LeaderAuto

Сайт автосалона: витрина авто из Китая и мурабаха до этапа оплаты. ТЗ: [ТЗ_LeaderAuto.md](ТЗ_LeaderAuto.md).

```
backend/    Django + DRF + админка Unfold (apps: salon, cars, murabaha)
frontend/   React + Vite + TypeScript
```

## Запуск локально

Бэкенд (порт 8000):
```powershell
cd backend
.venv\Scripts\python manage.py migrate
.venv\Scripts\python manage.py seed --demo
.venv\Scripts\python manage.py runserver
```

Фронт (порт 5173, запросы `/api` и `/media` проксируются на Django):
```powershell
cd frontend
npm run dev
```

- Сайт: http://localhost:5173
- Админка: http://localhost:8000/admin/ (логин `admin`, пароль в `backend/.env` → `LOCAL_ADMIN_PASSWORD`)

## Подключение Supabase

В `backend/.env` раскомментировать и заполнить:
- `DATABASE_URL` и `DATABASE_SSL=true` (Supabase → Project Settings → Database → Connection string, Session pooler);
- `USE_SUPABASE_STORAGE=true` и ключи S3 (Supabase → Storage → S3 Connection). Нужны два бакета:
  `public` (фото, рилсы, публичный) и `private` (документы клиентов, **приватный**).

Затем `python manage.py migrate`, `python manage.py seed` и `python manage.py createsuperuser`.

## API

| Метод | Путь | Что отдаёт |
|---|---|---|
| GET | `/api/salon/` | профиль салона + статистика |
| GET | `/api/reels/` | до 4 активных рилсов |
| GET | `/api/quick-filters/` | кнопки «Такси / от $10k / …» с количеством авто |
| GET | `/api/cars/?quick=&brand=&fuel=&status=&price_min=&price_max=&sort=&page=` | каталог |
| GET | `/api/cars/<slug>/` | карточка авто |
| GET | `/api/brands/` | марки, у которых есть авто |
| GET | `/api/murabaha/config/` | сроки, мин. взнос |
| POST | `/api/murabaha/calculate/` | расчёт мурабахи |

## Мурабаха (этап 5)

Путь клиента: карточка авто → «Оформить мурабаху» → вход по SMS-коду → заявка → загрузка документов →
проверка менеджером → договор (PDF + график) → подтверждение договора SMS-кодом → «Готово к оплате» → оплата в офисе.

Менеджер в админке (заявка → кнопки сверху): **Одобрить**, **Запросить документы**, **Отклонить**,
**Сформировать договор**, **Оплачено в офисе — закрыть** (авто помечается проданным). Документы принимаются
или отклоняются в таблице «Документы» (с комментарием), затем «Сохранить». Отклонённый документ
возвращает заявку клиенту на дозагрузку. Менеджер видит только свои заявки; новые распределяются
автоматически на менеджера с наименьшей загрузкой.

Настройки в `backend/.env`:
- `SMS_BACKEND=console` (по умолчанию): коды и уведомления печатаются в консоль Django. Реальный
  SMS-провайдер подключается в `apps/murabaha/services.py → send_sms` после его выбора.
- `TELEGRAM_BOT_TOKEN`: уведомления менеджерам о смене статуса (в карточке менеджера указать chat id).
- `CONTRACT_FONT`: путь к TTF-шрифту с кириллицей для PDF. Локально на Windows берётся Arial,
  на Linux-сервере нужен DejaVuSans (`apt install fonts-dejavu-core`).
- Шаблон договора редактируется в «Настройках мурабахи» (переменные `{client}`, `{car}`, `{total}` и т.д.).

Тесты: `.venv\Scripts\python manage.py test apps.murabaha`
