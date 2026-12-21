# WIJAHA image: Node server + embedded PostgreSQL (pgvector).
# The database lives in the container and is restored from / saved to the STATE_BUCKET snapshot (deploy/entrypoint.sh).
FROM node:22-bookworm
RUN apt-get update && apt-get install -y --no-install-recommends ca-certificates curl gnupg \
 && curl -fsSL https://www.postgresql.org/media/keys/ACCC4CF8.asc | gpg --dearmor -o /usr/share/keyrings/pgdg.gpg \
 && echo "deb [signed-by=/usr/share/keyrings/pgdg.gpg] http://apt.postgresql.org/pub/repos/apt bookworm-pgdg main" > /etc/apt/sources.list.d/pgdg.list \
 && apt-get update && apt-get install -y --no-install-recommends postgresql-16 postgresql-16-pgvector \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
# Public Firebase web config (not secret) for Google sign-in on the preview project.
ENV VITE_FIREBASE_API_KEY=AIzaSyATxjS7mHTDGG9K7QDH3alG6QKNKdd55yI \
    VITE_FIREBASE_AUTH_DOMAIN=wijaha.firebaseapp.com \
    VITE_FIREBASE_PROJECT_ID=wijaha \
    VITE_FIREBASE_APP_ID=1:269097828743:web:60a9862ec5db4bda1f9322
RUN npm run build && npm run build:server
# Start-up work done once here instead of on every cold start: an empty database cluster, the compiled server code,
# and a fingerprint of everything that migrations and the reference seed depend on (deploy/entrypoint.sh).
RUN sh deploy/prepare-image.sh
# The server runs in production mode: strict CSP (no eval, no websockets), Secure cookies, mock payment and
# demo-login switched off. No payment provider is connected, so checkout is refused (BILLING_PROVIDER=disabled);
# email codes are off (EMAIL_PROVIDER=disabled), sign-in is Google / Apple / email link through Firebase.
# AI_PROVIDER and its key come from the Cloud Run service (a missing key falls back to the deterministic answer).
ENV NODE_ENV=production \
    SERVE_STATIC=true \
    COOKIE_BRIDGE=true \
    ENABLE_DEMO_LOGIN=false \
    ALLOW_DEV_PREVIEW_CODE=false \
    SEED_DEMO_ACCOUNTS=false \
    SANDBOX_ENABLED=true \
    AI_PROVIDER=claude \
    BILLING_PROVIDER=disabled \
    EMAIL_PROVIDER=disabled \
    SQL_HOST=127.0.0.1 \
    SQL_DB_NAME=wijaha \
    SQL_USER=app_user \
    SQL_PASSWORD=preview \
    SQL_ADMIN_USER=postgres \
    SQL_ADMIN_PASSWORD=preview
EXPOSE 3000
CMD ["sh", "deploy/entrypoint.sh"]
