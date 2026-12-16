from django.urls import include, path
from rest_framework.routers import DefaultRouter

from . import views as v

router = DefaultRouter(trailing_slash=True)
router.include_root_view = False
router.register("reels", v.ReelViewSet, basename="panel-reel")
router.register("quick-filters", v.QuickFilterViewSet, basename="panel-quick")
router.register("brands", v.BrandViewSet, basename="panel-brand")
router.register("models", v.CarModelViewSet, basename="panel-model")
router.register("cars", v.CarViewSet, basename="panel-car")
router.register("delivery-events", v.DeliveryEventViewSet, basename="panel-delivery")
router.register("applications", v.ApplicationViewSet, basename="panel-app")
router.register("clients", v.ClientViewSet, basename="panel-client")
router.register("doc-types", v.DocTypeViewSet, basename="panel-doctype")
router.register("staff", v.StaffViewSet, basename="panel-staff")

urlpatterns = [
    path("login/", v.LoginView.as_view()),
    path("logout/", v.LogoutView.as_view()),
    path("me/", v.MeView.as_view()),
    path("pulse/", v.PulseView.as_view()),
    path("dashboard/", v.DashboardView.as_view()),
    path("salon/", v.SalonView.as_view()),
    path("murabaha-settings/", v.MurabahaSettingsView.as_view()),
    path("managers/", v.ManagerOptionsView.as_view()),
    path("", include(router.urls)),
]
