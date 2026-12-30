import os
from pathlib import Path

import dj_database_url
from django.core.exceptions import ImproperlyConfigured
from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

DEBUG = os.getenv("DEBUG", "0") == "1"
SECRET_KEY = os.getenv("SECRET_KEY") or ("only-for-development" if DEBUG else "")
if not SECRET_KEY:
    raise ImproperlyConfigured("Set SECRET_KEY, or copy .env.example to .env for local development.")
ALLOWED_HOSTS = [h.strip() for h in os.getenv("ALLOWED_HOSTS", "localhost,127.0.0.1").split(",") if h.strip()]
ON_VERCEL = bool(os.getenv("VERCEL"))
# Render and Vercel say which addresses they gave the app.
for name in ("RENDER_EXTERNAL_HOSTNAME", "VERCEL_PROJECT_PRODUCTION_URL", "VERCEL_BRANCH_URL", "VERCEL_URL"):
    if host := os.getenv(name):
        ALLOWED_HOSTS.append(host)

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "django.contrib.messages",
    "django.contrib.staticfiles",
    "rest_framework",
    "allauth",
    "allauth.account",
    "allauth.socialaccount",
    "allauth.socialaccount.providers.google",
    "allauth.socialaccount.providers.apple",
    "allauth.headless",
    "library",
    "teams",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "allauth.account.middleware.AccountMiddleware",
    "teams.accounts.guard",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# PostgreSQL everywhere, on a laptop too, so that what passes here behaves the same where the app is hosted.
if not os.getenv("DATABASE_URL"):
    raise ImproperlyConfigured("Set DATABASE_URL to a PostgreSQL address. The README says how to make a local database.")
DATABASES = {
    "default": dj_database_url.config(
        # A warm copy of the app keeps its connection for a minute instead of opening one for every request, and
        # the health check then notices one the database dropped while it slept. That suits Neon's pooled address
        # (with -pooler in its host), which apps.py warns about on Vercel: a direct one gives each copy a whole process.
        conn_max_age=60,
        conn_health_checks=True,
        disable_server_side_cursors=True,  # Neon's pooled address doesn't support them
    )
}
# Sign-in attempts and request rates are counted in the default cache. Each team's playing time plan is kept in
# "plans", a cache of its own: a full cache throws rows away without asking whose they are, and plans must never
# push out the counts that stop password guessing.
CACHES = {
    "default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "default"},
    "plans": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache", "LOCATION": "plans"},
}
if not DEBUG:
    # In the database, several copies of the app count together and a restart doesn't forget.
    # createcachetable makes both tables. Django's own limit is 300 rows, which a busy day would fill.
    CACHES = {
        "default": {
            "BACKEND": "django.core.cache.backends.db.DatabaseCache",
            "LOCATION": "cache",
            "OPTIONS": {"MAX_ENTRIES": 20000},
        },
        "plans": {
            "BACKEND": "django.core.cache.backends.db.DatabaseCache",
            "LOCATION": "cache_plans",
            "OPTIONS": {"MAX_ENTRIES": 1000},
        },
    }

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": f"django.contrib.auth.password_validation.{name}"}
    for name in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]

LANGUAGE_CODE = "en-us"
TIME_ZONE = os.getenv("TIME_ZONE", "UTC")
USE_TZ = True

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"
# The built front end. In the Docker image (Render) Django serves it, so the whole app is one free web service.
# On Vercel the front end is served on its own and this folder isn't there.
FRONTEND = BASE_DIR.parent / "frontend" / "dist"
if FRONTEND.is_dir():
    WHITENOISE_ROOT = FRONTEND

# The browser app and the API share one address. In development Vite forwards the API calls.
CSRF_TRUSTED_ORIGINS = ["http://localhost:5173"] if DEBUG else [f"https://{h}" for h in ALLOWED_HOSTS]
# Vite gives built files a new name whenever they change, so browsers may keep them for good.
def WHITENOISE_IMMUTABLE_FILE_TEST(path, url):
    return url.startswith("/assets/")


WHITENOISE_MIMETYPES = {".webmanifest": "application/manifest+json"}

if not DEBUG:
    # Django only shows errors on the console while DEBUG is on. Hosts keep what is written to stderr,
    # so warnings and the full traceback of every error go there.
    LOGGING = {
        "version": 1,
        "disable_existing_loggers": False,
        "formatters": {"plain": {"format": "%(levelname)s %(name)s: %(message)s"}},
        "handlers": {"stderr": {"class": "logging.StreamHandler", "formatter": "plain"}},
        "root": {"handlers": ["stderr"], "level": "WARNING"},
        "loggers": {"django": {"handlers": ["stderr"], "level": "INFO", "propagate": False}},
    }
    SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")
    SECURE_SSL_REDIRECT = True
    SECURE_REDIRECT_EXEMPT = [r"^app\.webmanifest$"]  # the host's health check
    SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30
    SESSION_COOKIE_SECURE = True
    CSRF_COOKIE_SECURE = True
SESSION_COOKIE_AGE = 60 * 60 * 24 * 120  # A season, so families stay signed in.

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["rest_framework.authentication.SessionAuthentication"],
    # Everything needs an account unless a view says otherwise.
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    # Everyone signed in gets the "user" rate. Making things and importing files have tighter ones.
    "DEFAULT_THROTTLE_CLASSES": [
        "rest_framework.throttling.UserRateThrottle",
        "rest_framework.throttling.ScopedRateThrottle",
    ],
    "DEFAULT_THROTTLE_RATES": {
        "user": "120/min", "join": "10/min", "create": "30/min", "import": "6/min", "demo": "10/hour",
    },
}


def _number(name, default):
    return int(os.getenv(name) or default)


# How much one team or person can hold. A free database and a small server stay usable for everyone.
MAX_TEAMS_PER_COACH = _number("MAX_TEAMS_PER_COACH", 10)
MAX_PLAYERS_PER_TEAM = _number("MAX_PLAYERS_PER_TEAM", 30)
MAX_EVENTS_PER_TEAM = _number("MAX_EVENTS_PER_TEAM", 200)
MAX_DRILLS_PER_TEAM = _number("MAX_DRILLS_PER_TEAM", 50)
MAX_PLANS_PER_TEAM = _number("MAX_PLANS_PER_TEAM", 30)
# A family member picks their own children. A coach can pick more for them.
MAX_CHILDREN_PER_FAMILY = _number("MAX_CHILDREN_PER_FAMILY", 4)

# DEMO=1 adds "Try the demo": a visitor gets a throwaway account and their own copy of the sample team, with no
# sign-up. Each visit makes two accounts (the visitor and a made-up parent), deleted after DEMO_HOURS.
DEMO = os.getenv("DEMO", "0") == "1"
DEMO_HOURS = _number("DEMO_HOURS", 24)
MAX_DEMO_ACCOUNTS = _number("MAX_DEMO_ACCOUNTS", 400)

# Claude and OpenAI can write drill cards too. Each use costs the owner of the key money, so they stay off without a key,
# and online only the teams listed in AI_TEAMS can use them.
ANTHROPIC_API_KEY = os.getenv("ANTHROPIC_API_KEY", "").strip()
ANTHROPIC_MODEL = os.getenv("ANTHROPIC_MODEL") or "claude-opus-5-5"
OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL") or "gpt-6.3-astra"
AI_TEAMS = {int(n) for n in os.getenv("AI_TEAMS", "").replace(",", " ").split() if n.isdigit()}
# Paid cards a team may ask for in one day, counted in the database so a restart doesn't forget.
DRAFTS_PER_TEAM_PER_DAY = _number("DRAFTS_PER_TEAM_PER_DAY", 20)

# Email. Free hosts often block mail ports, so this uses Brevo's web API.
BREVO_API_KEY = os.getenv("BREVO_API_KEY", "")
DEFAULT_FROM_EMAIL = os.getenv("FROM_EMAIL") or "soccer@localhost"
if BREVO_API_KEY:
    INSTALLED_APPS.append("anymail")
    EMAIL_BACKEND = "anymail.backends.brevo.EmailBackend"
    ANYMAIL = {"BREVO_API_KEY": BREVO_API_KEY}
elif DEBUG:
    EMAIL_BACKEND = "django.core.mail.backends.console.EmailBackend"
else:
    EMAIL_BACKEND = "django.core.mail.backends.dummy.EmailBackend"
EMAIL_WORKS = DEBUG or bool(BREVO_API_KEY)
# Who may make an account. SIGNUP=closed turns it off for everyone. Otherwise signing up with a password needs
# working email, so an address is checked with a code before it is used and a forgotten password can be reset.
# ALLOW_UNVERIFIED_SIGNUP=1 lets people sign up without that check, which you have to ask for.
SIGNUP = (os.getenv("SIGNUP") or "open").strip().lower()
if SIGNUP not in ("open", "closed"):
    raise ImproperlyConfigured("SIGNUP must be open or closed.")
ALLOW_UNVERIFIED_SIGNUP = os.getenv("ALLOW_UNVERIFIED_SIGNUP", "0") == "1"
SIGNUP_OPEN = SIGNUP == "open" and (EMAIL_WORKS or ALLOW_UNVERIFIED_SIGNUP)

# Accounts, by django-allauth. Codes instead of links: a link in an email would open the
# browser, not the app on the home screen.
AUTHENTICATION_BACKENDS = [
    "django.contrib.auth.backends.ModelBackend",
    "allauth.account.auth_backends.AuthenticationBackend",
]
HEADLESS_ONLY = True
HEADLESS_CLIENTS = ("browser",)
HEADLESS_FRONTEND_URLS = {"socialaccount_login_error": "/sign-in?problem=1"}
ACCOUNT_LOGIN_METHODS = {"email"}
ACCOUNT_SIGNUP_FIELDS = ["email*", "password1*"]
ACCOUNT_EMAIL_VERIFICATION = "mandatory" if EMAIL_WORKS else "none"
ACCOUNT_EMAIL_VERIFICATION_BY_CODE_ENABLED = EMAIL_WORKS
ACCOUNT_EMAIL_VERIFICATION_SUPPORTS_RESEND = EMAIL_WORKS
ACCOUNT_PASSWORD_RESET_BY_CODE_ENABLED = True
ACCOUNT_PASSWORD_RESET_BY_CODE_TIMEOUT = 15 * 60
# Asking to reset the password of an address with no account sends nothing. The answer is the same either way,
# so nobody learns who has an account, and the site can't be used to mail strangers.
ACCOUNT_EMAIL_UNKNOWN_ACCOUNTS = False
ACCOUNT_EMAIL_SUBJECT_PREFIX = ""
ACCOUNT_ADAPTER = "teams.accounts.AccountAdapter"
SOCIALACCOUNT_ADAPTER = "teams.accounts.SocialAccountAdapter"
# The header your host puts the visitor's address in, used to slow down password guessing.
CLIENT_IP_HEADER = os.getenv("CLIENT_IP_HEADER") or ("X-Real-IP" if ON_VERCEL else "")

# A sign-in button shows up once its keys are set.
SOCIALACCOUNT_PROVIDERS = {}
if os.getenv("GOOGLE_CLIENT_ID"):
    SOCIALACCOUNT_PROVIDERS["google"] = {
        "SCOPE": ["profile", "email"],
        "OAUTH_PKCE_ENABLED": True,
        "APPS": [{"client_id": os.environ["GOOGLE_CLIENT_ID"], "secret": os.environ["GOOGLE_CLIENT_SECRET"]}],
    }
if os.getenv("APPLE_CLIENT_ID"):  # needs the paid Apple Developer Program
    SOCIALACCOUNT_PROVIDERS["apple"] = {
        "APPS": [
            {
                "client_id": os.environ["APPLE_CLIENT_ID"],
                "secret": os.environ["APPLE_KEY_ID"],
                "key": os.environ["APPLE_TEAM_ID"],
                "settings": {"certificate_key": os.environ["APPLE_PRIVATE_KEY"].replace("\\n", "\n")},
            }
        ]
    }
