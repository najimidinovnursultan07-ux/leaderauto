from django.conf import settings
from django.conf.urls.static import static
from django.contrib import admin
from django.urls import include, path

from apps.cars.api import BrandListView, CarDetailView, CarListView
from apps.murabaha import client_api as c
from apps.murabaha.api import MurabahaCalculateView, MurabahaConfigView
from apps.salon.api import QuickFilterListView, ReelListView, SalonView

api = [
    path("salon/", SalonView.as_view()),
    path("reels/", ReelListView.as_view()),
    path("quick-filters/", QuickFilterListView.as_view()),
    path("cars/", CarListView.as_view()),
    path("cars/<slug:slug>/", CarDetailView.as_view()),
    path("brands/", BrandListView.as_view()),
    path("murabaha/config/", MurabahaConfigView.as_view()),
    path("murabaha/calculate/", MurabahaCalculateView.as_view()),
    # Личный кабинет
    path("auth/check/", c.AuthCheckView.as_view()),
    path("auth/login/", c.LoginView.as_view()),
    path("auth/register/", c.RegisterView.as_view()),
    path("me/password/", c.PasswordView.as_view()),
    path("auth/logout/", c.LogoutView.as_view()),
    path("me/", c.ProfileView.as_view()),
    path("applications/", c.ApplicationsView.as_view()),
    path("applications/<int:pk>/", c.ApplicationDetailView.as_view()),
    path("applications/<int:pk>/documents/", c.DocumentUploadView.as_view()),
    path("applications/<int:pk>/documents/<int:doc_id>/", c.DocumentDeleteView.as_view()),
    path("applications/<int:pk>/submit/", c.SubmitView.as_view()),
    path("applications/<int:pk>/cancel/", c.CancelView.as_view()),
    path("applications/<int:pk>/contract/confirm/", c.ContractConfirmView.as_view()),
    # Приватные файлы (владелец или сотрудник с доступом)
    path("files/document/<int:doc_id>/", c.DocumentFileView.as_view(), name="private-document"),
    path("files/contract/<int:pk>/", c.ContractFileView.as_view(), name="private-contract"),
    # Панель управления для сотрудников
    path("panel/", include("apps.panel.urls")),
]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/", include(api)),
]

if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
elif settings.STORAGES["default"]["BACKEND"].endswith("FileSystemStorage"):
    # Пока не подключено хранилище Supabase, файлы отдаёт сам сервер (временно: диск Render не сохраняется).
    from django.urls import re_path
    from django.views.static import serve

    urlpatterns += [re_path(r"^media/(?P<path>.*)$", serve, {"document_root": settings.MEDIA_ROOT})]
