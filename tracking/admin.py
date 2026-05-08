from django.contrib import admin

from .models import Bed, Day, Sale


class SaleInline(admin.TabularInline):
    model = Sale
    extra = 0


class BedInline(admin.TabularInline):
    model = Bed
    extra = 0


@admin.register(Day)
class DayAdmin(admin.ModelAdmin):
    list_display = ["date"]
    inlines = [BedInline]


@admin.register(Bed)
class BedAdmin(admin.ModelAdmin):
    list_display = ["number", "row", "day"]
    list_filter = ["day"]
    search_fields = ["number"]
    inlines = [SaleInline]


@admin.register(Sale)
class SaleAdmin(admin.ModelAdmin):
    list_display = ["bed", "amount", "paid_at", "released_at"]
    list_filter = ["bed__day"]
