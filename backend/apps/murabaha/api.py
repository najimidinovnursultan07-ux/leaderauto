from rest_framework.permissions import AllowAny
from rest_framework import serializers
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import MurabahaSettings


class CalcInput(serializers.Serializer):
    price = serializers.IntegerField(min_value=1)
    down_payment = serializers.IntegerField(min_value=0)
    term_months = serializers.IntegerField(min_value=1)


class MurabahaConfigView(APIView):
    """Параметры для калькулятора на фронте."""

    permission_classes = [AllowAny]
    def get(self, request):
        s = MurabahaSettings.get()
        return Response({
            "terms": s.terms(),
            "min_down_payment_percent": s.min_down_payment_percent,
            "markup_percent_per_year": s.markup_percent_per_year,
            "usd_rate": s.usd_rate,
        })


class MurabahaCalculateView(APIView):
    permission_classes = [AllowAny]
    def post(self, request):
        data = CalcInput(data=request.data)
        data.is_valid(raise_exception=True)
        s = MurabahaSettings.get()
        v = data.validated_data
        if v["term_months"] not in s.terms():
            return Response({"term_months": ["Недоступный срок"]}, status=400)
        if v["down_payment"] * 100 < v["price"] * s.min_down_payment_percent:
            return Response({"down_payment": [f"Минимальный взнос — {s.min_down_payment_percent}%"]}, status=400)
        return Response(s.calculate(v["price"], v["down_payment"], v["term_months"]))
