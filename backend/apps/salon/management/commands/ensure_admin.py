"""Создаёт (или обновляет пароль) администратора из переменных окружения.

DJANGO_ADMIN_USERNAME и DJANGO_ADMIN_PASSWORD задаются на хостинге (Render → Environment).
Если переменных нет — команда ничего не делает.
"""

import os

from django.contrib.auth.models import User
from django.core.management.base import BaseCommand


class Command(BaseCommand):
    help = "Создать администратора из DJANGO_ADMIN_USERNAME / DJANGO_ADMIN_PASSWORD"

    def handle(self, *args, **opts):
        username = os.getenv("DJANGO_ADMIN_USERNAME", "").strip()
        password = os.getenv("DJANGO_ADMIN_PASSWORD", "")
        if not username or not password:
            self.stdout.write("DJANGO_ADMIN_USERNAME/PASSWORD не заданы — пропускаю")
            return
        user, created = User.objects.get_or_create(username=username, defaults={"first_name": "Администратор"})
        user.is_staff = user.is_superuser = user.is_active = True
        if created or not user.check_password(password):
            user.set_password(password)
        user.save()
        self.stdout.write(self.style.SUCCESS(f"Администратор {username} {'создан' if created else 'обновлён'}"))
