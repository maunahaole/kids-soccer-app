from django.urls import path
from rest_framework.routers import DefaultRouter

from . import views

router = DefaultRouter()
router.include_root_view = False
router.register("teams", views.TeamViewSet, basename="team")
router.register("players", views.PlayerViewSet, basename="player")
router.register("plans", views.TeamPlanViewSet, basename="plan")
router.register("drills", views.TeamDrillViewSet, basename="drill")
router.register("events", views.EventViewSet, basename="event")

urlpatterns = [
    path("start/", views.StartView.as_view(), name="start"),
    path("demo/", views.DemoView.as_view(), name="demo"),
    path("me/", views.MeView.as_view(), name="me"),
    path("join/", views.JoinView.as_view(), name="join"),
    path("calendar/<str:code>.ics", views.CalendarView.as_view(), name="calendar"),
    *router.urls,
]
