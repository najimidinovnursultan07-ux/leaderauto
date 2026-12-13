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
- `SMS_BACKEND=console` (по умолчанию): коды и уведомления печатаются в консоль Django (в продакшене — в Logs на Render).
- `SMS_BACKEND=nikita`: настоящие SMS через [smspro.nikita.kg](https://smspro.nikita.kg). Нужны переменные
  `NIKITA_LOGIN`, `NIKITA_PASSWORD`, `NIKITA_SENDER` (имя отправителя, одобренное операторами).
  `NIKITA_TEST=true` — Nikita проверяет запрос, но не отправляет и не списывает деньги.
  Все тексты укладываются в одно SMS (≤ 70 символов). Если SMS не ушло, клиент видит понятную ошибку,
  а уведомления о статусах просто пишутся в журнал и не мешают работе менеджера.
- `TELEGRAM_BOT_TOKEN`: уведомления менеджерам о смене статуса (в карточке менеджера указать chat id).
- `CONTRACT_FONT`: путь к TTF-шрифту с кириллицей для PDF. Локально на Windows берётся Arial,
  на Linux-сервере нужен DejaVuSans (`apt install fonts-dejavu-core`).
- Шаблон договора редактируется в «Настройках мурабахи» (переменные `{client}`, `{car}`, `{total}` и т.д.).

Тесты: `.venv\Scripts\python manage.py test apps.murabaha`

## Продакшен

| Что | Где |
|---|---|
| Сайт (React) | Vercel, проект `leaderauto`, папка `frontend`. `/api` и `/media` проксируются на Render (`frontend/vercel.json`) |
| API и Django-админка | Render, сервис `leaderauto-api` (Docker, `backend/Dockerfile`), регион Frankfurt |
| База данных | Supabase, проект `leaderauto` (eu-central-1), схема `app`, пользователь `leaderauto_app` |
| Файлы | Supabase Storage: бакеты `public` (фото, видео) и `private` (документы клиентов) |

Пуш в ветку `main` на GitHub автоматически пересобирает и сайт, и API.
При каждом запуске API выполняет `migrate`, `seed` (справочники) и `ensure_admin`
(администратор из `DJANGO_ADMIN_USERNAME` / `DJANGO_ADMIN_PASSWORD` в Render → Environment).

Чтобы загруженные фото не пропадали при перезапуске, в Render → Environment добавьте
ключи Supabase Storage (Supabase → Storage → S3 Connection → New access key):
`USE_SUPABASE_STORAGE=true`, `SUPABASE_S3_ENDPOINT=https://mzlyjfzghfplobmvrjez.supabase.co/storage/v1/s3`,
`SUPABASE_S3_REGION=eu-central-1`, `SUPABASE_S3_ACCESS_KEY`, `SUPABASE_S3_SECRET_KEY`,
`SUPABASE_PUBLIC_DOMAIN=mzlyjfzghfplobmvrjez.supabase.co/storage/v1/object/public/public`.
