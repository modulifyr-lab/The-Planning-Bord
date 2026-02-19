[FROM rust:1.75-bookworm AS builder

WORKDIR /app

RUN apt-get update && apt-get install -y \
    pkg-config \
    libssl-dev \
    libpq-dev \
    clang \
    && rm -rf /var/lib/apt/lists/*

COPY Cargo.toml ./
COPY src-tauri/src ./src-tauri/src
COPY src-tauri/Cargo.toml ./src-tauri/
COPY src-tauri/build.rs ./src-tauri/
COPY src ./src
COPY src-tauri/tauri.conf.json ./

RUN cargo build --release --manifest-path=src-tauri/Cargo.toml

FROM debian:bookworm-slim

RUN apt-get update && apt-get install -y \
    libssl3 \
    libpq5 \
    ca-certificates \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

COPY --from=builder /app/src-tauri/target/release/the-planning-bord /app/the-planning-bord
COPY --from=builder /app/src-tauri/target/release/*.so /app/ 2>/dev/null || true

ENV RUST_LOG=info
ENV DATABASE_URL=${DATABASE_URL}

EXPOSE 8080 5000

ENTRYPOINT ["/app/the-planning-bord"]
