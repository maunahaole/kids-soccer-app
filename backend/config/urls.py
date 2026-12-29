import unicodedata

from allauth.core import ratelimit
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


def slowed(login):
    """Django's own admin sign-in lets a script guess passwords forever. This counts each try against the same
    limits as a failed sign-in in the app: a few for one name, and a few more for one visitor's address."""

    def view(request, *args, **kwargs):
        # The sign-in form trims the name and folds look-alike letters before it looks for the account,
        # so the count has to as well, or "owner" and "owner " would each get their own tries.
        name = unicodedata.normalize("NFKC", request.POST.get("username", "")).strip().lower()
        if request.method == "POST" and not ratelimit.consume(request, action="login_failed", key=name):
            return HttpResponse("Too many tries. Wait five minutes, then try again.", status=429, content_type="text/plain")
        return login(request, *args, **kwargs)

    return view


admin.site.login = slowed(admin.site.login)

urlpatterns = [
    path("admin/", admin.site.urls),
    path("accounts/", include("allauth.urls")),
    path("_allauth/", include("allauth.headless.urls")),
    path("api/", include("library.urls")),
    path("api/", include("teams.urls")),
    re_path(r"^(?!api/|_allauth/|accounts/|admin/|static/|assets/).*$", app),
]
