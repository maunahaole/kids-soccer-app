from allauth.account.adapter import DefaultAccountAdapter
from django.conf import settings


class AccountAdapter(DefaultAccountAdapter):
    def get_client_ip(self, request):
        """The visitor's address, or the proxy's if the host doesn't send one. Without this, sign-in would stop."""
        return request.headers.get(settings.CLIENT_IP_HEADER or "-") or request.META["REMOTE_ADDR"]
