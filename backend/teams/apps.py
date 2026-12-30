import logging

from django.apps import AppConfig
from django.conf import settings

log = logging.getLogger(__name__)


class TeamsConfig(AppConfig):
    name = "teams"

    def ready(self):
        if not settings.DEBUG and not settings.CLIENT_IP_HEADER:
            log.warning(
                "CLIENT_IP_HEADER is not set. Behind a proxy every visitor then shares one address, so one person's "
                "wrong passwords slow down sign-in for everyone. Set it to the header your host puts the visitor's "
                "address in."
            )
        # Only whether it is the pooled address, never the address itself: it holds the database password.
        if settings.ON_VERCEL and "-pooler" not in (settings.DATABASES["default"].get("HOST") or ""):
            log.warning(
                "DATABASE_URL is not Neon's pooled address (no -pooler in its host). Each copy of the app then keeps "
                "its own database connection, and a busy day can use them all up. Copy the pooled one from Neon."
            )
