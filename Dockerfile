# One small server for everything: Django answers the API and serves the built front end.
FROM node:24-slim AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
# The Privacy page's contact line is fixed when the front end is built, so it has to be handed in here:
# docker build --build-arg VITE_CONTACT=you@example.com (Render passes its own variable of that name).
ARG VITE_CONTACT
ENV VITE_CONTACT=$VITE_CONTACT
RUN npm run build

FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /app/dist /app/frontend/dist
# WhiteNoise only sends a smaller copy of a file if one is already sitting next to it.
RUN python -m whitenoise.compress /app/frontend/dist \
    && DEBUG=1 DATABASE_URL=postgres://build-only/none python manage.py collectstatic --noinput
RUN useradd --system app && chown app /app/backend
USER app
CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py createcachetable && python manage.py load_library && exec gunicorn config.wsgi --no-control-socket --access-logfile - --bind 0.0.0.0:${PORT:-8000} --workers 1 --threads 8 --timeout 60"]
