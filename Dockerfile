# Build static assets natively, even when targeting a different CPU.
FROM --platform=$BUILDPLATFORM node:24-bookworm-slim@sha256:57701ab7c5e907b8a28c043c4ae5dad66156fc2016bc05602f07d688cf2c0202 AS source
WORKDIR /app
COPY package.json package-lock.json ./
RUN --mount=type=cache,target=/root/.npm \
    ELECTRON_SKIP_BINARY_DOWNLOAD=1 npm ci --no-audit --no-fund
COPY index.html tsconfig.json vite.config.ts ./
COPY scripts/offline.mjs scripts/client-build.mjs ./scripts/
COPY public ./public
COPY src ./src

FROM source AS test
COPY tests ./tests
COPY mac/server.cjs mac/library.cjs ./mac/
RUN npm test

FROM source AS build
RUN npm run build

FROM caddy:2.11.9-alpine@sha256:003a97808e781aa9f7e75cc2f43d34d461099031faf5e20faefb9f61126836f0 AS web
ENV XDG_DATA_HOME=/tmp/data XDG_CONFIG_HOME=/tmp/config
COPY Caddyfile /etc/caddy/Caddyfile
COPY --from=build /app/dist/ /srv/
USER 10001:10001
EXPOSE 8080
HEALTHCHECK --interval=15s --timeout=3s --start-period=3s --retries=3 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/ || exit 1
