"""Роли сотрудников панели управления.

admin   — суперпользователь: всё, включая сотрудников и настройки.
content — группа «Контент-менеджер»: салон, рилсы, быстрые фильтры, автомобили.
manager — группа «Менеджер продаж» и карточка менеджера: только свои заявки.
"""

from rest_framework.permissions import BasePermission

CONTENT_GROUP = "Контент-менеджер"
SALES_GROUP = "Менеджер продаж"
ROLE_LABELS = {"admin": "Администратор", "content": "Контент-менеджер", "manager": "Менеджер продаж"}


def roles_of(user) -> set[str]:
    if not user or not user.is_authenticated or not user.is_active or not user.is_staff:
        return set()
    if user.is_superuser:
        return {"admin", "content", "manager"}
    groups = set(user.groups.values_list("name", flat=True))
    roles = set()
    if CONTENT_GROUP in groups:
        roles.add("content")
    if SALES_GROUP in groups or hasattr(user, "manager"):
        roles.add("manager")
    return roles


def main_role(user) -> str | None:
    r = roles_of(user)
    for role in ("admin", "content", "manager"):
        if role in r:
            return role
    return None


def own_manager(user):
    """Карточка менеджера, если сотрудник видит только свои заявки (не админ)."""
    if user.is_superuser:
        return None
    return getattr(user, "manager", None)


class Role(BasePermission):
    """Role("content") пропускает админа и контент-менеджера."""

    message = "Недостаточно прав для этого раздела."

    def __init__(self, *needed):
        self.needed = set(needed)

    def __call__(self):
        return self

    def has_permission(self, request, view):
        r = roles_of(request.user)
        return "admin" in r or bool(r & self.needed)


IsStaff = Role("content", "manager")
IsContent = Role("content")
IsManager = Role("manager")
IsAdmin = Role("admin")
