from rest_framework.permissions import AllowAny
from rest_framework import generics, serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from apps.cars.api import public_cars

from .models import QuickFilter, Reel, SalonProfile


class SalonSerializer(serializers.ModelSerializer):
    class Meta:
        model = SalonProfile
        exclude = ("id",)


class SalonView(APIView):
    permission_classes = [AllowAny]
    def get(self, request):
        data = SalonSerializer(SalonProfile.get(), context={"request": request}).data
        cars = public_cars()
        data["stats"] = {
            "cars_total": cars.count(),
            "in_stock": cars.filter(status="in_stock").count(),
            "brands_total": cars.values("brand").distinct().count(),
            "new_total": cars.filter(is_new=True).count(),
        }
        return Response(data)


class ReelSerializer(serializers.ModelSerializer):
    src = serializers.SerializerMethodField()
    car_slug = serializers.CharField(source="car.slug", default=None)
    car_title = serializers.SerializerMethodField()
    car_price = serializers.IntegerField(source="car.price_usd", default=None)

    class Meta:
        model = Reel
        fields = ("id", "title", "source_type", "src", "poster", "sound_default_on", "car_slug", "car_title", "car_price")

    def get_car_title(self, obj):
        c = obj.car
        return f"{c.brand.name} {c.model.name} {c.year}" if c else None

    def get_src(self, obj):
        if obj.file:
            return self.context["request"].build_absolute_uri(obj.file.url)
        return obj.url


class ReelListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = ReelSerializer
    pagination_class = None
    queryset = Reel.objects.filter(is_active=True).select_related("car__brand", "car__model")[:12]


class QuickFilterSerializer(serializers.ModelSerializer):
    count = serializers.SerializerMethodField()

    class Meta:
        model = QuickFilter
        fields = ("slug", "title", "kind", "price_min", "price_max", "icon", "count")

    def get_count(self, obj):
        return obj.apply(public_cars()).count()


class QuickFilterListView(generics.ListAPIView):
    permission_classes = [AllowAny]
    serializer_class = QuickFilterSerializer
    pagination_class = None
    queryset = QuickFilter.objects.filter(is_active=True)
