from django.conf import settings
from django.contrib import admin
from django.http import FileResponse, HttpResponse
from django.urls import include, path, re_path


def app(request, *args, **kwargs):
    """Every other address opens the front end, which has its own pages."""
    index = settings.FRONTEND / "index.html"
    if not index.is_file():
        return HttpResponse("Build the front end first: npm run build", status=503, content_type="text/plain")
    response = FileResponse(index.open("rb"), content_type="text/html")
    response["Cache-Control"] = "no-cache"
    return response


urlpatterns = [
    path("admin/", admin.site.urls),
    path("accounts/", include("allauth.urls")),
    path("_allauth/", include("allauth.headless.urls")),
    path("api/", include("library.urls")),
    path("api/", include("teams.urls")),
    re_path(r"^(?!api/|_allauth/|accounts/|admin/|static/|assets/).*$", app),
]
