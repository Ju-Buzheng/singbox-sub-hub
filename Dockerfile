# --- Frontend build ---
FROM node:22-alpine AS web
WORKDIR /app/web
ENV COREPACK_ENABLE_DOWNLOAD_PROMPT=0
RUN corepack enable
COPY web/package.json web/pnpm-lock.yaml web/pnpm-workspace.yaml ./
RUN pnpm install --frozen-lockfile
COPY web/ ./
RUN pnpm build

# --- Rust build (frontend embedded via rust-embed) ---
FROM rust:1-slim-bookworm AS build
WORKDIR /app
# Tolerate slow/flaky networks when fetching the crates.io index.
ENV CARGO_NET_RETRY=10 \
    CARGO_HTTP_TIMEOUT=120 \
    CARGO_HTTP_LOW_SPEED_LIMIT=1
COPY Cargo.toml Cargo.lock build.rs ./
COPY migrations migrations
COPY src src
COPY --from=web /app/web/dist web/dist
RUN cargo build --release --locked

# --- Runtime ---
FROM debian:bookworm-slim
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --home /data --shell /usr/sbin/nologin sbh
COPY --from=build /app/target/release/singbox-sub-hub /usr/local/bin/singbox-sub-hub
ENV BIND=0.0.0.0:8080 \
    DATABASE_PATH=/data/singbox-sub-hub.db
RUN mkdir -p /data && chown sbh:sbh /data
USER sbh
VOLUME /data
EXPOSE 8080
ENTRYPOINT ["singbox-sub-hub"]