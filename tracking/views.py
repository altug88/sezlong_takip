from __future__ import annotations

import json
import uuid
from decimal import Decimal, InvalidOperation

from django.contrib.auth import authenticate, login, logout
from django.db import transaction
from django.http import HttpRequest, HttpResponse, JsonResponse
from django.shortcuts import render
from django.utils import timezone
from django.utils.dateparse import parse_date, parse_datetime
from django.views.decorators.csrf import ensure_csrf_cookie
from django.views.decorators.http import require_GET, require_http_methods

from .models import Bed, Day, Sale


def today_date():
    return timezone.localdate()


def default_beds_payload() -> list[dict]:
    return [
        {
            "id": str(uuid.uuid4()),
            "number": number,
            "row": ((number - 1) // 6) + 1,
            "sales": [],
        }
        for number in range(1, 25)
    ]


def decimal_amount(value) -> Decimal:
    try:
        return Decimal(str(value or 0))
    except (InvalidOperation, ValueError):
        return Decimal("0")


def aware_datetime(value):
    if not value:
        return timezone.now()
    parsed = parse_datetime(str(value))
    if parsed is None:
        return timezone.now()
    if timezone.is_naive(parsed):
        return timezone.make_aware(parsed, timezone.get_current_timezone())
    return parsed


def nullable_aware_datetime(value):
    if not value:
        return None
    return aware_datetime(value)


def normalize_sale_payload(sale: dict) -> dict:
    return {
        "id": str(sale.get("id") or uuid.uuid4()),
        "amount": decimal_amount(sale.get("amount") or sale.get("price")),
        "paid_at": aware_datetime(sale.get("paidAt")),
        "released_at": nullable_aware_datetime(sale.get("releasedAt")),
    }


def normalize_bed_payload(bed: dict) -> dict:
    number = int(bed.get("number") or 0)
    sales = bed.get("sales")
    if not isinstance(sales, list):
        sales = []

    return {
        "id": str(bed.get("id") or uuid.uuid4()),
        "number": number,
        "row": int(bed.get("row") or (((number - 1) // 6) + 1)),
        "sales": [normalize_sale_payload(sale) for sale in sales if isinstance(sale, dict)],
    }


def serialize_sale(sale: Sale) -> dict:
    return {
        "id": str(sale.id),
        "amount": float(sale.amount),
        "paidAt": sale.paid_at.isoformat(),
        "releasedAt": sale.released_at.isoformat() if sale.released_at else None,
    }


def serialize_bed(bed: Bed) -> dict:
    return {
        "id": str(bed.id),
        "number": bed.number,
        "row": bed.row,
        "sales": [serialize_sale(sale) for sale in bed.sales.all()],
    }


def ensure_day(date=None) -> Day:
    day, created = Day.objects.get_or_create(date=date or today_date())
    if created:
        create_beds_for_day(day, default_beds_payload())
    return day


def create_beds_for_day(day: Day, beds_payload: list[dict]) -> None:
    for raw_bed in beds_payload:
        bed_data = normalize_bed_payload(raw_bed)
        bed = Bed.objects.create(
            id=bed_data["id"],
            day=day,
            number=bed_data["number"],
            row=bed_data["row"],
        )
        Sale.objects.bulk_create(
            [
                Sale(
                    id=sale["id"],
                    bed=bed,
                    amount=sale["amount"],
                    paid_at=sale["paid_at"],
                    released_at=sale["released_at"],
                )
                for sale in bed_data["sales"]
            ]
        )


def get_beds_payload_for_date(value: str | None = None) -> list[dict]:
    date = parse_date(value) if value else today_date()
    if date == today_date():
        day = ensure_day(date)
    else:
        day = Day.objects.filter(date=date).first() if date else None

    if not day:
        return default_beds_payload()

    beds = day.beds.prefetch_related("sales").all()
    return [serialize_bed(bed) for bed in beds]


def no_store(response: HttpResponse) -> HttpResponse:
    response["Cache-Control"] = "no-store"
    return response


def user_role(user) -> str:
    if not user.is_authenticated:
        return ""
    if user.is_superuser or user.is_staff or user.groups.filter(name="admin").exists():
        return "admin"
    return "release"


def is_admin_user(user) -> bool:
    return user_role(user) == "admin"


def session_payload(request: HttpRequest) -> dict:
    user = request.user
    if not user.is_authenticated:
        return {"authenticated": False}
    return {
        "authenticated": True,
        "username": user.get_username(),
        "role": user_role(user),
    }


def require_authenticated_json(request: HttpRequest) -> JsonResponse | None:
    if request.user.is_authenticated:
        return None
    return JsonResponse({"error": "Authentication required"}, status=401)


def require_admin_json(request: HttpRequest) -> JsonResponse | None:
    auth_response = require_authenticated_json(request)
    if auth_response:
        return auth_response
    if is_admin_user(request.user):
        return None
    return JsonResponse({"error": "Admin permission required"}, status=403)


@ensure_csrf_cookie
def index(request: HttpRequest) -> HttpResponse:
    return no_store(render(request, "tracking/index.html"))


@require_GET
def session_api(request: HttpRequest) -> JsonResponse:
    return no_store(JsonResponse(session_payload(request)))


@require_http_methods(["POST"])
def login_api(request: HttpRequest) -> JsonResponse:
    try:
        payload = json.loads(request.body.decode("utf-8"))
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    username = str(payload.get("username") or "").strip()
    password = str(payload.get("password") or "")
    user = authenticate(request, username=username, password=password)
    if user is None or not user.is_active:
        return JsonResponse({"error": "Invalid credentials"}, status=401)

    login(request, user)
    return no_store(JsonResponse(session_payload(request)))


@require_http_methods(["POST"])
def logout_api(request: HttpRequest) -> JsonResponse:
    logout(request)
    return no_store(JsonResponse({"authenticated": False}))


@require_http_methods(["GET", "POST"])
def beds_api(request: HttpRequest) -> JsonResponse:
    auth_response = require_authenticated_json(request)
    if auth_response:
        return auth_response

    if request.method == "GET":
        day = ensure_day()
        beds = [serialize_bed(bed) for bed in day.beds.prefetch_related("sales").all()]
        return no_store(JsonResponse({"date": day.date.isoformat(), "beds": beds}))

    try:
        payload = json.loads(request.body.decode("utf-8"))
    except json.JSONDecodeError:
        return JsonResponse({"error": "Invalid JSON"}, status=400)

    beds = payload.get("beds") if isinstance(payload, dict) else payload
    if not isinstance(beds, list):
        return JsonResponse({"error": "Expected beds list"}, status=400)

    with transaction.atomic():
        day, _ = Day.objects.get_or_create(date=today_date())
        day.beds.all().delete()
        create_beds_for_day(day, beds)
        serialized = [serialize_bed(bed) for bed in day.beds.prefetch_related("sales").all()]

    return no_store(JsonResponse({"date": day.date.isoformat(), "beds": serialized}))


@require_GET
def report_api(request: HttpRequest) -> JsonResponse:
    auth_response = require_admin_json(request)
    if auth_response:
        return auth_response

    requested_date = request.GET.get("date") or today_date().isoformat()
    beds = get_beds_payload_for_date(requested_date)
    dates = list(Day.objects.order_by("-date").values_list("date", flat=True))
    return no_store(
        JsonResponse(
            {
                "date": requested_date,
                "beds": beds,
                "dates": [date.isoformat() for date in dates],
            }
        )
    )


@require_GET
def dates_api(request: HttpRequest) -> JsonResponse:
    auth_response = require_admin_json(request)
    if auth_response:
        return auth_response

    ensure_day()
    dates = list(Day.objects.order_by("-date").values_list("date", flat=True))
    return no_store(
        JsonResponse(
            {
                "dates": [date.isoformat() for date in dates],
                "currentDate": today_date().isoformat(),
            }
        )
    )
