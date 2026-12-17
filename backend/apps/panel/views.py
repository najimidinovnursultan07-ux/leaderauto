"""API панели управления на сайте (/api/panel/). Только для сотрудников."""

import os

from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import filters, mixins, permissions, status, viewsets
from rest_framework.authtoken.models import Token
from rest_framework.decorators import action
from rest_framework.pagination import PageNumberPagination
from rest_framework.parsers import FormParser, JSONParser, MultiPartParser
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle
from rest_framework.views import APIView

from apps.cars.models import Brand, Car, CarDeliveryEvent, CarModel, CarPhoto
from apps.murabaha import services as svc
from apps.murabaha.models import (
    Application, ApplicationDocument, Client, Manager, MurabahaSettings, RequiredDocType,
)
from apps.salon.models import QuickFilter, Reel, SalonProfile

from . import serializers as s
from .roles import ROLE_LABELS, IsAdmin, IsContent, IsManager, IsStaff, main_role, own_manager, roles_of

A = Application.Status
OPEN = [A.NEW, A.ASSIGNED, A.COLLECTING, A.REVIEW, A.APPROVED, A.CONTRACT, A.CONFIRMED, A.READY]
PARSERS = [JSONParser, MultiPartParser, FormParser]


class Pages(PageNumberPagination):
    page_size = 20
    page_size_query_param = "page_size"
    max_page_size = 200


class LoginThrottle(AnonRateThrottle):
    rate = "10/min"


def me_payload(user):
    role = main_role(user)
    m = getattr(user, "manager", None)
    return {
        "id": user.pk, "username": user.username, "full_name": user.get_full_name() or (m.full_name if m else user.username),
        "role": role, "role_label": ROLE_LABELS.get(role or "", ""), "roles": sorted(roles_of(user)),
    }


# ---------- Вход ----------


class LoginView(APIView):
    permission_classes = [permissions.AllowAny]
    authentication_classes = []
    throttle_classes = [LoginThrottle]

    def post(self, request):
        user = authenticate(request, username=request.data.get("username", "").strip(), password=request.data.get("password", ""))
        if not user or not main_role(user):
            return Response({"detail": "Неверный логин или пароль, либо у пользователя нет доступа к панели."}, status=400)
        user.last_login = timezone.now()
        user.save(update_fields=["last_login"])
        token, _ = Token.objects.get_or_create(user=user)
        return Response({"token": token.key, "me": me_payload(user)})


class MeView(APIView):
    permission_classes = [IsStaff]

    def get(self, request):
        return Response(me_payload(request.user))


class LogoutView(APIView):
    permission_classes = [IsStaff]

    def post(self, request):
        Token.objects.filter(user=request.user).delete()
        return Response(status=204)


# ---------- Сводка ----------


def scoped_apps(user):
    qs = Application.objects.all()
    m = own_manager(user)
    if m:
        qs = qs.filter(manager=m)
    elif "admin" not in roles_of(user) and "manager" not in roles_of(user):
        qs = qs.none()
    return qs


class PulseView(APIView):
    """Лёгкий опрос раз в минуту: счётчики для меню и вкладок, номер последней заявки."""

    permission_classes = [IsStaff]

    def get(self, request):
        r = roles_of(request.user)
        if "manager" not in r and "admin" not in r:
            return Response({"by_status": {}, "attention": 0, "last_id": 0})
        apps = scoped_apps(request.user)
        by = dict(apps.order_by().values_list("status").annotate(n=Count("id")))
        last = apps.order_by("-id").values_list("id", flat=True).first()
        return Response({"by_status": by, "attention": by.get(A.NEW, 0) + by.get(A.REVIEW, 0), "last_id": last or 0})


def site_todo(is_admin: bool) -> list[str]:
    """Чего не хватает сайту — подсказки на сводке панели."""
    p = SalonProfile.get()
    todo = []
    if not any(ch.isdigit() for ch in p.address):
        todo.append("address")
    if not p.gis_url:
        todo.append("gis")
    if not (p.instagram or p.telegram):
        todo.append("social")
    if not p.cover:
        todo.append("cover")
    return todo


class DashboardView(APIView):
    permission_classes = [IsStaff]

    def get(self, request):
        user = request.user
        r = roles_of(user)
        data = {"me": me_payload(user)}
        if "manager" in r or "admin" in r:
            apps = scoped_apps(user)
            by_status = dict(apps.values_list("status").annotate(n=Count("id")))
            data["applications"] = {
                "by_status": [{"status": k, "label": l, "count": by_status.get(k, 0)} for k, l in A.choices],
                "open": apps.filter(status__in=OPEN).count(),
                "attention": apps.filter(status__in=[A.NEW, A.REVIEW]).count(),
                "ready": apps.filter(status=A.READY).count(),
                "new": by_status.get(A.NEW, 0),
                "review": by_status.get(A.REVIEW, 0),
                "approved": by_status.get(A.APPROVED, 0),
                "confirmed": by_status.get(A.CONFIRMED, 0),
                "unassigned": apps.filter(status__in=OPEN, manager=None).count(),
                "closed_month": apps.filter(
                    status=A.CLOSED, updated_at__gte=timezone.now().replace(day=1, hour=0, minute=0, second=0)
                ).count(),
                "recent": s.ApplicationListSerializer(
                    apps.select_related("client", "car__brand", "car__model", "manager")
                    .annotate(docs_pending=Count("documents", filter=Q(documents__status="pending")))
                    .order_by("-updated_at")[:8],
                    many=True,
                ).data,
            }
        if "content" in r or "admin" in r:
            cars = Car.objects.all()
            by = dict(cars.values_list("status").annotate(n=Count("id")))
            data["cars"] = {
                "total": cars.exclude(status=Car.Status.SOLD).count(),
                "published": cars.filter(publish_state=Car.Publish.PUBLISHED).exclude(status=Car.Status.SOLD).count(),
                "drafts": cars.filter(publish_state=Car.Publish.DRAFT).count(),
                "no_photo": cars.exclude(status=Car.Status.SOLD).annotate(p=Count("photos")).filter(p=0).count(),
                "by_status": [{"status": k, "label": l, "count": by.get(k, 0)} for k, l in Car.Status.choices],
            }
            data["site_todo"] = site_todo("admin" in r)
            data["reels"] = Reel.objects.filter(is_active=True).count()
        if "admin" in r:
            data["clients"] = Client.objects.count()
            data["managers"] = Manager.objects.filter(is_active=True).count()
        return Response(data)


# ---------- Салон, рилсы, быстрые фильтры ----------


class SalonView(APIView):
    permission_classes = [IsContent]
    parser_classes = PARSERS

    def get(self, request):
        return Response(s.SalonSerializer(SalonProfile.get(), context={"request": request}).data)

    def patch(self, request):
        ser = s.SalonSerializer(SalonProfile.get(), data=request.data, partial=True, context={"request": request})
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)


class OrderedMixin:
    @action(detail=False, methods=["post"])
    def reorder(self, request):
        ids = request.data.get("ids", [])
        if not isinstance(ids, list):
            return Response({"detail": "ids — список"}, status=400)
        for i, pk in enumerate(ids):
            self.get_queryset().filter(pk=pk).update(order=i)
        return Response(status=204)


class ReelViewSet(OrderedMixin, viewsets.ModelViewSet):
    pagination_class = None
    permission_classes = [IsContent]
    parser_classes = PARSERS
    serializer_class = s.ReelSerializer
    queryset = Reel.objects.select_related("car__brand", "car__model").order_by("order", "id")


class QuickFilterViewSet(OrderedMixin, viewsets.ModelViewSet):
    pagination_class = None
    permission_classes = [IsContent]
    serializer_class = s.QuickFilterSerializer
    queryset = QuickFilter.objects.order_by("order", "id")


# ---------- Автомобили ----------


class BrandViewSet(viewsets.ModelViewSet):
    pagination_class = None
    permission_classes = [IsContent]
    parser_classes = PARSERS
    serializer_class = s.BrandSerializer

    def get_queryset(self):
        return Brand.objects.annotate(cars_count=Count("cars")).prefetch_related("models").order_by("name")

    def destroy(self, request, *args, **kwargs):
        if self.get_object().cars.exists():
            return Response({"detail": "У марки есть автомобили — сначала удалите или перенесите их."}, status=400)
        return super().destroy(request, *args, **kwargs)


class CarModelViewSet(viewsets.ModelViewSet):
    pagination_class = None
    permission_classes = [IsContent]
    serializer_class = s.CarModelSerializer

    def get_queryset(self):
        qs = CarModel.objects.annotate(cars_count=Count("cars")).order_by("name")
        if b := self.request.query_params.get("brand"):
            qs = qs.filter(brand_id=b)
        return qs

    def destroy(self, request, *args, **kwargs):
        if self.get_object().cars.exists():
            return Response({"detail": "У модели есть автомобили — удалить нельзя."}, status=400)
        return super().destroy(request, *args, **kwargs)


class CarViewSet(viewsets.ModelViewSet):
    permission_classes = [IsContent]
    parser_classes = PARSERS
    pagination_class = Pages
    filter_backends = [filters.SearchFilter, filters.OrderingFilter]
    search_fields = ["brand__name", "model__name", "trim", "vin", "color"]
    ordering_fields = ["price_usd", "year", "updated_at", "created_at"]
    ordering = ["-updated_at"]

    def get_queryset(self):
        qs = Car.objects.select_related("brand", "model").prefetch_related("photos", "delivery_events")
        p = self.request.query_params
        for f in ("status", "publish_state", "brand"):
            if p.get(f):
                qs = qs.filter(**{f: p[f]})
        if p.get("is_taxi") in ("1", "true"):
            qs = qs.filter(is_taxi=True)
        if p.get("no_photo") in ("1", "true"):
            qs = qs.filter(photos=None).exclude(status=Car.Status.SOLD)
        if self.action == "list":
            qs = qs.annotate(photos_count=Count("photos"))
        return qs

    def get_serializer_class(self):
        return s.CarListSerializer if self.action == "list" else s.CarSerializer

    def destroy(self, request, *args, **kwargs):
        if self.get_object().applications.exists():
            return Response({"detail": "По этому автомобилю есть заявки. Скройте его или отметьте «Продано»."}, status=400)
        return super().destroy(request, *args, **kwargs)

    @action(detail=True, methods=["post"], parser_classes=[MultiPartParser])
    def photos(self, request, pk=None):
        car = self.get_object()
        files = request.FILES.getlist("images")
        if not files:
            return Response({"detail": "Выберите фотографии."}, status=400)
        start = CarPhoto.objects.filter(car=car).count()
        for i, f in enumerate(files):
            if not (f.content_type or "").startswith("image/"):
                return Response({"detail": f"{f.name}: это не изображение."}, status=400)
            if f.size > 15 * 1024 * 1024:
                return Response({"detail": f"{f.name}: файл больше 15 МБ."}, status=400)
        for i, f in enumerate(files):
            CarPhoto.objects.create(car=car, image=f, order=start + i)
        return Response(s.CarPhotoSerializer(CarPhoto.objects.filter(car=car).order_by("order", "id"), many=True, context={"request": request}).data, status=201)

    @action(detail=True, methods=["post"], url_path="photos/reorder")
    def photos_reorder(self, request, pk=None):
        car = self.get_object()
        for i, pid in enumerate(request.data.get("ids", [])):
            car.photos.filter(pk=pid).update(order=i)
        return Response(s.CarPhotoSerializer(CarPhoto.objects.filter(car=car).order_by("order", "id"), many=True, context={"request": request}).data)

    @action(detail=True, methods=["delete"], url_path=r"photos/(?P<photo_id>\d+)")
    def photo_delete(self, request, pk=None, photo_id=None):
        photo = get_object_or_404(CarPhoto, pk=photo_id, car_id=pk)
        photo.image.delete(save=False)
        photo.delete()
        return Response(status=204)

    @action(detail=True, methods=["post"])
    def duplicate(self, request, pk=None):
        car = self.get_object()
        car.pk = None
        car.slug = ""
        car.vin = ""
        car.publish_state = Car.Publish.DRAFT
        car.save()
        return Response(s.CarSerializer(car, context={"request": request}).data, status=201)


class DeliveryEventViewSet(viewsets.ModelViewSet):
    pagination_class = None
    permission_classes = [IsContent]
    serializer_class = s.DeliveryEventSerializer
    queryset = CarDeliveryEvent.objects.all()


# ---------- Заявки ----------


class ApplicationViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsManager]
    pagination_class = Pages
    filter_backends = [filters.SearchFilter]
    search_fields = ["client__full_name", "client__phone", "car__brand__name", "car__model__name"]

    def get_queryset(self):
        qs = scoped_apps(self.request.user).select_related("client", "car__brand", "car__model", "manager")
        p = self.request.query_params
        if st := p.get("status"):
            qs = qs.filter(status__in=st.split(","))
        if p.get("open") in ("1", "true"):
            qs = qs.filter(status__in=OPEN)
        if p.get("manager"):
            qs = qs.filter(manager_id=p["manager"])
        if self.action == "list":
            qs = qs.annotate(docs_pending=Count("documents", filter=Q(documents__status="pending")))
        return qs.order_by("-updated_at")

    def get_serializer_class(self):
        return s.ApplicationListSerializer if self.action == "list" else s.ApplicationDetailSerializer

    def update(self, request, *args, **kwargs):
        """Менять можно только ответственного менеджера (администратор)."""
        app = self.get_object()
        if "manager" in request.data:
            if "admin" not in roles_of(request.user):
                return Response({"detail": "Переназначать заявки может только администратор."}, status=403)
            mid = request.data.get("manager")
            app.manager = get_object_or_404(Manager, pk=mid) if mid else None
            app.save(update_fields=["manager", "updated_at"])
            if app.manager and app.status == A.NEW:
                svc.set_status(app, A.ASSIGNED, by_user=request.user)
        return Response(s.ApplicationDetailSerializer(app, context={"request": request}).data)

    @action(detail=True, methods=["post"], url_path="action")
    def run_action(self, request, pk=None):
        app = self.get_object()
        key = request.data.get("action")
        comment = (request.data.get("comment") or "").strip()
        fns = {
            "approve": lambda: svc.approve(app, by_user=request.user),
            "request_docs": lambda: svc.request_docs(app, by_user=request.user, comment=comment),
            "reject": lambda: svc.reject(app, by_user=request.user, comment=comment),
            "generate_contract": lambda: svc.make_contract(app, by_user=request.user),
            "close": lambda: svc.close_paid(app, by_user=request.user),
        }
        if key not in fns:
            return Response({"detail": "Неизвестное действие."}, status=400)
        if key == "reject" and not comment:
            return Response({"detail": "Укажите причину отказа — клиент её увидит."}, status=400)
        try:
            fns[key]()
        except svc.ActionError as e:
            return Response({"detail": str(e)}, status=400)
        app.refresh_from_db()
        return Response(s.ApplicationDetailSerializer(app, context={"request": request}).data)

    @action(detail=True, methods=["patch"], url_path=r"documents/(?P<doc_id>\d+)")
    def review_document(self, request, pk=None, doc_id=None):
        app = self.get_object()
        doc = get_object_or_404(ApplicationDocument, pk=doc_id, application=app)
        ser = s.DocumentReviewSerializer(data=request.data)
        ser.is_valid(raise_exception=True)
        try:
            svc.review_document(doc, ser.validated_data["status"], ser.validated_data.get("comment", ""), by_user=request.user)
        except svc.ActionError as e:
            return Response({"detail": str(e)}, status=400)
        app.refresh_from_db()
        return Response(s.ApplicationDetailSerializer(app, context={"request": request}).data)


class ClientViewSet(mixins.ListModelMixin, mixins.RetrieveModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    permission_classes = [IsManager]
    serializer_class = s.ClientSerializer
    pagination_class = Pages
    filter_backends = [filters.SearchFilter]
    search_fields = ["full_name", "phone", "inn"]

    def get_queryset(self):
        qs = Client.objects.annotate(applications_count=Count("applications")).order_by("-created_at")
        m = own_manager(self.request.user)
        if m:
            qs = qs.filter(applications__manager=m).distinct()
        return qs

    @action(detail=True, methods=["post"], url_path="set-password")
    def set_password(self, request, pk=None):
        """Новый пароль клиенту: забыл свой или заходил ещё по SMS. Показывается менеджеру один раз."""
        client = self.get_object()
        user = client.user or User.objects.filter(username=client.phone).first()
        if user and user.is_staff:
            return Response({"detail": "Это учётная запись сотрудника"}, status=400)
        if not user:
            user = User.objects.create(username=client.phone)
        password = svc.temporary_password()
        user.set_password(password)
        user.save()
        Token.objects.filter(user=user).delete()  # старые входы больше не действуют
        if client.user_id != user.pk:
            client.user = user
            client.save(update_fields=["user"])
        return Response({"password": password, "phone": client.phone})


# ---------- Настройки мурабахи, документы, сотрудники ----------


class MurabahaSettingsView(APIView):
    permission_classes = [IsAdmin]

    def get(self, request):
        return Response(s.MurabahaSettingsSerializer(MurabahaSettings.get()).data)

    def patch(self, request):
        ser = s.MurabahaSettingsSerializer(MurabahaSettings.get(), data=request.data, partial=True)
        ser.is_valid(raise_exception=True)
        ser.save()
        return Response(ser.data)


class DocTypeViewSet(OrderedMixin, viewsets.ModelViewSet):
    pagination_class = None
    permission_classes = [IsAdmin]
    serializer_class = s.DocTypeSerializer
    queryset = RequiredDocType.objects.order_by("order", "id")

    def destroy(self, request, *args, **kwargs):
        if ApplicationDocument.objects.filter(doc_type=self.get_object()).exists():
            return Response({"detail": "Клиенты уже загружали этот документ. Снимите «Обязательный» вместо удаления."}, status=400)
        return super().destroy(request, *args, **kwargs)


class StaffViewSet(mixins.ListModelMixin, mixins.CreateModelMixin, mixins.UpdateModelMixin, viewsets.GenericViewSet):
    pagination_class = None
    permission_classes = [IsAdmin]
    serializer_class = s.StaffSerializer

    def get_queryset(self):
        return User.objects.filter(is_staff=True).select_related("manager").prefetch_related("groups").order_by("-is_superuser", "first_name", "username")

    def update(self, request, *args, **kwargs):
        user = self.get_object()
        if user.pk == request.user.pk and (
            request.data.get("is_active") is False or request.data.get("role", "admin") != "admin"
        ):
            return Response({"detail": "Нельзя отключить себя или снять с себя роль администратора."}, status=400)
        return super().update(request, *args, **kwargs)


class ManagerOptionsView(APIView):
    """Короткий список менеджеров для выбора ответственного."""

    permission_classes = [IsManager]

    def get(self, request):
        return Response(list(Manager.objects.order_by("full_name").values("id", "full_name", "is_active")))
