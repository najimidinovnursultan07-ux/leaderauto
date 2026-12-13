"""Настройки Django для LeaderAuto.

Все секреты и адреса берутся из переменных окружения (.env).
Без .env проект запускается локально на SQLite и хранит файлы в папке media/.
"""

import os
from pathlib import Path

import dj_database_url
from django.urls import reverse_lazy
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")


def env_bool(name, default=False):
    return os.getenv(name, str(default)).lower() in ("1", "true", "yes", "on")


def env_list(name, default=""):
    return [x.strip() for x in os.getenv(name, default).split(",") if x.strip()]


SECRET_KEY = os.getenv("DJANGO_SECRET_KEY", "dev-only-insecure-key-change-me")
DEBUG = env_bool("DJANGO_DEBUG", True)
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS", "localhost,127.0.0.1")
if not DEBUG and SECRET_KEY.startswith("dev-only"):
    raise RuntimeError("Задайте DJANGO_SECRET_KEY для продакшена")

INSTALLED_APPS = [
    "unfold",
    "unfold.contrib.filters",
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "rest_framework.authtoken",
    "django_filters",
    "corsheaders",
    "apps.salon",
    "apps.cars",
    "apps.murabaha",
    "apps.panel",
]

MIDDLEWARE = [
    "corsheaders.middleware.CorsMiddleware",
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

WSGI_APPLICATION = "config.wsgi.application"

# База данных: DATABASE_URL из Supabase (Project Settings → Database → Connection string).
# Без неё используется локальная SQLite.
DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=600,
        ssl_require=env_bool("DATABASE_SSL", False),
    )
}

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation.UserAttributeSimilarityValidator"},
    {"NAME": "django.contrib.auth.password_validation.MinimumLengthValidator"},
    {"NAME": "django.contrib.auth.password_validation.CommonPasswordValidator"},
    {"NAME": "django.contrib.auth.password_validation.NumericPasswordValidator"},
]

LANGUAGE_CODE = "ru"
TIME_ZONE = "Asia/Bishkek"
USE_I18N = True
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
MEDIA_URL = "/media/"
MEDIA_ROOT = BASE_DIR / "media"

# Хранилище файлов: Supabase Storage (S3-совместимый API) или локальная папка media/.
STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}
if DEBUG:
    STORAGES["staticfiles"] = {"BACKEND": "django.contrib.staticfiles.storage.StaticFilesStorage"}
# Включается само, когда на хостинге заданы ключи S3 (Supabase → Project Settings → Storage → S3 Access Keys).
USE_SUPABASE_STORAGE = env_bool("USE_SUPABASE_STORAGE") or bool(
    os.getenv("SUPABASE_S3_ACCESS_KEY") and os.getenv("SUPABASE_S3_SECRET_KEY")
)
if USE_SUPABASE_STORAGE:
    _s3 = {
        "endpoint_url": os.getenv("SUPABASE_S3_ENDPOINT"),  # https://<ref>.supabase.co/storage/v1/s3
        "region_name": os.getenv("SUPABASE_S3_REGION", "eu-central-1"),
        "access_key": os.getenv("SUPABASE_S3_ACCESS_KEY"),
        "secret_key": os.getenv("SUPABASE_S3_SECRET_KEY"),
        "addressing_style": "path",
        "file_overwrite": False,
    }
    STORAGES["default"] = {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {
            **_s3,
            "bucket_name": os.getenv("SUPABASE_PUBLIC_BUCKET", "public"),
            "querystring_auth": False,
            "custom_domain": os.getenv("SUPABASE_PUBLIC_DOMAIN") or None,
        },
    }
    # Приватный бакет для документов клиентов (паспорта и т.п.): только временные ссылки.
    STORAGES["private"] = {
        "BACKEND": "storages.backends.s3.S3Storage",
        "OPTIONS": {
            **_s3,
            "bucket_name": os.getenv("SUPABASE_PRIVATE_BUCKET", "private"),
            "querystring_auth": True,
            "querystring_expire": 600,
        },
    }
else:
    STORAGES["private"] = {
        "BACKEND": "django.core.files.storage.FileSystemStorage",
        "OPTIONS": {"location": BASE_DIR / "private_media", "base_url": None},
    }

LOGGING = {
    "version": 1,
    "handlers": {"console": {"class": "logging.StreamHandler"}},
    "loggers": {"murabaha": {"handlers": ["console"], "level": "INFO"}},
}

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# CORS: адрес фронтенда (Vite dev-сервер по умолчанию)
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")
CSRF_TRUSTED_ORIGINS = env_list("CSRF_TRUSTED_ORIGINS", "http://localhost:5173,http://127.0.0.1:5173")

# Продакшен: сайт открывается через Vercel, API и админка — на Render за HTTPS-прокси.
if not DEBUG:
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    USE_X_FORWARDED_HOST = True
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
    SECURE_CONTENT_TYPE_NOSNIFF = True
    SECURE_REFERRER_POLICY = "same-origin"

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": [
        "rest_framework.authentication.TokenAuthentication",
        "rest_framework.authentication.SessionAuthentication",
    ],
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_FILTER_BACKENDS": ["django_filters.rest_framework.DjangoFilterBackend"],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 12,
}

UNFOLD = {
    "SITE_TITLE": "LeaderAuto — админка",
    "SITE_HEADER": "LeaderAuto",
    "SITE_SYMBOL": "directions_car",
    "SHOW_HISTORY": True,
    "COLORS": {
        "primary": {
            "50": "254 242 242", "100": "254 226 226", "200": "254 202 202",
            "300": "252 165 165", "400": "248 113 113", "500": "239 68 68",
            "600": "220 38 38", "700": "185 28 28", "800": "153 27 27",
            "900": "127 29 29", "950": "69 10 10",
        },
    },
    "SIDEBAR": {
        "show_search": True,
        "show_all_applications": False,
        "navigation": [
            {
                "title": "Сайт",
                "items": [
                    {"title": "Профиль салона", "icon": "storefront", "link": reverse_lazy("admin:salon_salonprofile_changelist")},
                    {"title": "Рилсы", "icon": "movie", "link": reverse_lazy("admin:salon_reel_changelist")},
                    {"title": "Быстрые фильтры", "icon": "filter_alt", "link": reverse_lazy("admin:salon_quickfilter_changelist")},
                ],
            },
            {
                "title": "Автомобили",
                "items": [
                    {"title": "Автомобили", "icon": "directions_car", "link": reverse_lazy("admin:cars_car_changelist")},
                    {"title": "Марки", "icon": "label", "link": reverse_lazy("admin:cars_brand_changelist")},
                    {"title": "Модели", "icon": "category", "link": reverse_lazy("admin:cars_carmodel_changelist")},
                ],
            },
            {
                "title": "Мурабаха",
                "items": [
                    {"title": "Заявки", "icon": "assignment", "link": reverse_lazy("admin:murabaha_application_changelist")},
                    {"title": "Клиенты", "icon": "person", "link": reverse_lazy("admin:murabaha_client_changelist")},
                    {"title": "Менеджеры", "icon": "support_agent", "link": reverse_lazy("admin:murabaha_manager_changelist")},
                    {"title": "Типы документов", "icon": "description", "link": reverse_lazy("admin:murabaha_requireddoctype_changelist")},
                    {"title": "Настройки мурабахи", "icon": "settings", "link": reverse_lazy("admin:murabaha_murabahasettings_changelist")},
                ],
            },
            {
                "title": "Доступ",
                "items": [
                    {"title": "Пользователи", "icon": "group", "link": reverse_lazy("admin:auth_user_changelist")},
                    {"title": "Роли", "icon": "shield_person", "link": reverse_lazy("admin:auth_group_changelist")},
                ],
            },
        ],
    },
}
