# One container for the phone app and the server, so both share one HTTPS address.

FROM node:26-slim AS web
WORKDIR /build
RUN npm install --global pnpm@12.30.1
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml tsconfig.base.json ./
COPY packages packages
COPY apps/web apps/web
RUN pnpm install --frozen-lockfile && pnpm build

FROM python:3.12-slim
COPY --from=ghcr.io/astral-sh/uv:0.13.0 /uv /usr/local/bin/uv
WORKDIR /app
COPY apps/api/pyproject.toml apps/api/uv.lock ./
RUN uv sync --frozen --no-dev --no-cache
COPY apps/api/main.py apps/api/db.py apps/api/schema.sql ./
COPY --from=web /build/apps/web/dist web
ENV WEB_DIR=/app/web PATH=/app/.venv/bin:$PATH
USER nobody
EXPOSE 8000
# One worker, because the live doorbell only knows the phones in its own process.
# The host's proxy sits on a private address, so only those may say who is calling.
CMD ["sh", "-c", "exec uvicorn main:app --host 0.0.0.0 --port ${PORT:-8000} --proxy-headers --forwarded-allow-ips 10.0.0.0/8,172.16.0.0/12,192.168.0.0/16"]
