from django.contrib import admin
from django.urls import path

from tracking import views

urlpatterns = [
    path("", views.index, name="index"),
    path("api/session", views.session_api, name="session_api"),
    path("api/login", views.login_api, name="login_api"),
    path("api/logout", views.logout_api, name="logout_api"),
    path("api/beds", views.beds_api, name="beds_api"),
    path("api/report", views.report_api, name="report_api"),
    path("api/dates", views.dates_api, name="dates_api"),
    path("admin/", admin.site.urls),
]
