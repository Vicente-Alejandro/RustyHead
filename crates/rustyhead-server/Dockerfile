# Multi-stage production Dockerfile for `rustyhead-server`
# Build from repository root: docker build -f crates/rustyhead-server/Dockerfile -t rustyhead-server .

FROM rust:1.85-slim-bookworm AS builder
WORKDIR /app

COPY Cargo.toml Cargo.loc[k] ./
COPY crates ./crates

RUN cargo build --release -p rustyhead-server --bin rustyhead-server

FROM debian:bookworm-slim AS runtime
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates curl \
    && rm -rf /var/lib/apt/lists/* \
    && useradd --system --uid 10001 --create-home rustyhead

WORKDIR /app
COPY --from=builder /app/target/release/rustyhead-server /usr/local/bin/rustyhead-server

USER rustyhead
ENV PORT=8080
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD curl -fsS http://127.0.0.1:8080/healthz || exit 1

ENTRYPOINT ["/usr/local/bin/rustyhead-server"]
