# One small server for everything: Django answers the API and serves the built front end.
FROM node:24-slim AS frontend
WORKDIR /app
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM python:3.13-slim
ENV PYTHONUNBUFFERED=1 PYTHONDONTWRITEBYTECODE=1
WORKDIR /app/backend
COPY backend/requirements.txt ./
RUN pip install --no-cache-dir -r requirements.txt
COPY backend/ ./
COPY --from=frontend /app/dist /app/frontend/dist
RUN DEBUG=1 python manage.py collectstatic --noinput
RUN useradd --system app && chown app /app/backend
USER app
CMD ["sh", "-c", "python manage.py migrate --noinput && python manage.py load_library && exec gunicorn config.wsgi --no-control-socket --bind 0.0.0.0:${PORT:-8000} --workers 1 --threads 8 --timeout 60"]
