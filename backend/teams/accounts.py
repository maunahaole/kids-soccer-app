from allauth.account.adapter import DefaultAccountAdapter
from allauth.socialaccount.adapter import DefaultSocialAccountAdapter
from allauth.core import context as allauth
from django.conf import settings
from django.contrib.auth import logout
from django.http import JsonResponse

from . import demo
from .models import is_demo


def client_ip(request):
    """The visitor's address, or the proxy's if the host doesn't send one."""
    return request.headers.get(settings.CLIENT_IP_HEADER or "-") or request.META["REMOTE_ADDR"]


def refused(message):
    """Shaped like django-allauth's own answers, which is what the front end reads."""
    return JsonResponse({"status": 403, "errors": [{"message": message}]}, status=403)


def guard(get_response):
    """Middleware for what django-allauth would otherwise let through. It runs before allauth looks at what was
    sent, so a refusal says nothing about which addresses have accounts."""

    def middleware(request):
        # A demo is over after a day even if nobody else has visited since to clear it out.
        if request.session.get(demo.SESSION) and demo.is_over(request.user):
            logout(request)
            demo.purge()
        path = request.path.rstrip("/")
        if path.startswith("/_allauth/"):
            changing = request.method != "GET"
            if path.endswith("/auth/signup") and changing and not settings.SIGNUP_OPEN:
                return refused("New accounts are closed on this site.")
            # Everything under account/ changes how an account signs in: its password, its addresses, its Google link.
            if "/account/" in path + "/" and is_demo(request.user):
                return refused("A demo account can't be changed. Make your own account to keep a team.")
            # Without working email a new address can't be checked, so anyone could take someone else's.
            if "/account/email" in path and changing and not settings.EMAIL_WORKS:
                return refused("This site can't check a new email address, so yours can't be changed here.")
        return get_response(request)

    return middleware


class AccountAdapter(DefaultAccountAdapter):
    def get_client_ip(self, request):
        """Without this, sign-in would stop on a host that sends no address."""
        return client_ip(request)

    def send_mail(self, template_prefix, email, context):
        """A demo account belongs to nobody, so nothing is ever mailed for one: not to its own made-up address,
        and not to an address its visitor types in, which would let anyone send mail from this site."""
        people = [context.get("user"), getattr(allauth.request, "user", None)]
        if email.endswith("@" + demo.DOMAIN) or any(is_demo(p) for p in people):
            return
        super().send_mail(template_prefix, email, context)

    def is_open_for_signup(self, request):
        """Signing up with a password. This only guards the sign-up form: an account the server makes itself,
        like a demo account or one made with createsuperuser, never comes through here."""
        return settings.SIGNUP_OPEN


class SocialAccountAdapter(DefaultSocialAccountAdapter):
    def is_open_for_signup(self, request, sociallogin):
        """Google has already checked the address, so this doesn't need the site's own email to work."""
        return settings.SIGNUP == "open"
