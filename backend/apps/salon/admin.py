from django.contrib import admin
from unfold.admin import ModelAdmin

from .models import QuickFilter, Reel, SalonProfile


@admin.register(SalonProfile)
class SalonProfileAdmin(ModelAdmin):
    fieldsets = (
        ("Основное", {"fields": ("name", "slogan", "logo", "cover", "verified", "highlights")}),
        ("О салоне", {"fields": ("about_ru", "about_ky")}),
        ("Контакты", {"fields": ("phone", "phone_extra", "whatsapp", "whatsapp_text", "telegram", "instagram", "work_hours")}),
        ("Адрес и карта", {"fields": ("address", "lat", "lng", "gis_url")}),
    )

    def has_add_permission(self, request):
        return not SalonProfile.objects.exists()

    def has_delete_permission(self, request, obj=None):
        return False


@admin.register(Reel)
class ReelAdmin(ModelAdmin):
    list_display = ("__str__", "source_type", "sound_default_on", "is_active", "order")
    list_editable = ("sound_default_on", "is_active", "order")
    list_filter = ("source_type", "is_active")
    autocomplete_fields = ("car",)
    fields = ("title", "source_type", "url", "file", "poster", "sound_default_on", "car", "is_active", "order")


@admin.register(QuickFilter)
class QuickFilterAdmin(ModelAdmin):
    list_display = ("title", "kind", "price_min", "price_max", "is_active", "order")
    list_editable = ("is_active", "order")
    prepopulated_fields = {"slug": ("title",)}
    exclude = ("icon",)


# Пользователи и роли в стиле Unfold
from django.contrib.auth.admin import GroupAdmin as BaseGroupAdmin  # noqa: E402
from django.contrib.auth.admin import UserAdmin as BaseUserAdmin  # noqa: E402
from django.contrib.auth.models import Group, User  # noqa: E402
from unfold.forms import AdminPasswordChangeForm, UserChangeForm, UserCreationForm  # noqa: E402

admin.site.unregister(User)
admin.site.unregister(Group)


@admin.register(User)
class UserAdmin(BaseUserAdmin, ModelAdmin):
    form = UserChangeForm
    add_form = UserCreationForm
    change_password_form = AdminPasswordChangeForm


@admin.register(Group)
class GroupAdmin(BaseGroupAdmin, ModelAdmin):
    pass
