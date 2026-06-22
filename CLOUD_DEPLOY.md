# Cloud Deployment Guide

## Overview

This document outlines how to deploy The Planning Bord to the cloud using free tier services.

## Quick Deploy Options

### Option 1: Render (Recommended)

1. Create account at [render.com](https://render.com)
2. Connect your GitHub repository
3. Create a new Web Service with these settings:
   - Build Command: `docker build -t the-planning-bord .`
   - Start Command: `./the-planning-bord`
   - Environment Variables:
     - `DATABASE_URL`: Your PostgreSQL connection string
     - `RUST_LOG`: `info`

### Option 2: Railway

1. Create account at [railway.app](https://railway.app)
2. Connect your GitHub repository
3. Add PostgreSQL plugin
4. Deploy with Dockerfile

### Option 3: Fly.io

1. Install flyctl: `curl -L https://fly.io/install.sh | sh`
2. Login: `flyctl auth login`
3. Launch: `flyctl launch`
4. Add database: `flyctl postgres create`
5. Deploy: `flyctl deploy`

## Free PostgreSQL Options

| Service | Free Tier | URL |
|---------|-----------|-----|
| Neon | 0.5GB | neon.tech |
| Supabase | 500MB | supabase.com |
| ElephantSQL | 20MB | elephantsql.com |

## SSL Configuration (Let's Encrypt)

### Using Caddy (Automatic HTTPS)

```dockerfile
# Add to docker-compose.yml
caddy:
  image: caddy:2
  ports:
    - "80:80"
    - "443:443"
  volumes:
    - ./Caddyfile:/etc/caddy/Caddyfile
    - caddy_data:/data
  depends_on:
    - app
```

Create `Caddyfile`:
```
:80 {
    reverse_proxy app:5000
}
```

## Environment Variables

| Variable | Required | Description |
|----------|----------|-------------|
| DATABASE_URL | Yes | PostgreSQL connection string |
| RUST_LOG | No | Log level (info, debug, warn) |
| API_PORT | No | API server port (default: 5000) |
| JWT_SECRET | No | Secret for JWT tokens |
| DB_POOL_SIZE | No | Max DB connections (default: 10) |

## API Documentation

Once deployed, access Swagger UI at:
- `https://your-domain/swagger`

## Embedded REST API

The desktop app includes an embedded Axum REST API for mobile companion app connectivity and third-party integrations. To enable it:

1. Set `API_PORT` (default: 5000)
2. Start the API server from within the app (Settings → Integrations → Start API Server)
3. Access endpoints at `http://your-host:API_PORT/`

> **Note:** Secure the API with `JWT_SECRET` in production. The embedded API is disabled by default and must be started manually.

## Health Check

```
GET /health
```

Response:
```json
{
  "status": "healthy",
  "service": "The Planning Bord API",
  "version": "1.0.0"
}
```
