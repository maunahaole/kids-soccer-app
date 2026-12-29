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
