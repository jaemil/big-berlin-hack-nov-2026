FROM node:24-trixie-slim AS frontend
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run build

FROM ghcr.io/astral-sh/uv:0.13.7 AS uv

FROM node:24-trixie-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl ffmpeg python3 tini \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY --from=uv /uv /usr/local/bin/uv
COPY backend/pyproject.toml backend/uv.lock ./backend/
RUN uv sync --project backend --locked --no-dev --no-python-downloads
COPY backend/app ./backend/app
COPY data/demo ./data/demo
COPY data/reonic ./data/reonic
COPY --from=frontend /app/.next/standalone ./
COPY --from=frontend /app/.next/static ./.next/static
COPY --from=frontend /app/public ./public
COPY scripts/start-production.sh ./scripts/start-production.sh
RUN mkdir -p state .next/cache && chown node:node state .next/cache
ENV HOSTNAME=0.0.0.0 PORT=3000 \
    UPLOAD_DIR=/app/state/uploads CAPTURE_DIR=/app/state/captures
USER node
EXPOSE 3000
ENTRYPOINT ["/usr/bin/tini", "--"]
CMD ["/bin/bash", "scripts/start-production.sh"]
