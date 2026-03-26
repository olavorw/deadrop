# deadrop

Zero-knowledge encrypted file and text sharing. Encryption happens entirely client-side — the server never sees your plaintext data.

## Architecture

```
                    ┌─────────────────────────────────┐
                    │         Client (Browser)         │
                    │                                  │
                    │  ┌──────────┐    ┌────────────┐  │
                    │  │ Generate │───▶│  Encrypt    │  │
                    │  │ AES Key  │    │  AES-256-GCM│  │
                    │  └──────────┘    └─────┬──────┘  │
                    │       │                │         │
                    │       ▼                ▼         │
                    │   URL #fragment    Ciphertext    │
                    │   (never sent)    (uploaded)     │
                    └───────┬────────────────┬─────────┘
                            │                │
                            │         ┌──────▼───────┐
                            │         │   Hono API   │
                            │         │  :3001       │
                            │         │              │
                            │         │ Rate Limit   │
                            │         │ Security Hdr │
                            │         │ CORS         │
                            │         └──────┬───────┘
                            │                │
                            │         ┌──────▼───────┐
                            │         │  PostgreSQL  │
                            │         │  (encrypted  │
                            │         │   blobs only)│
                            │         └──────────────┘
                            │
                    ┌───────▼─────────────────────────┐
                    │       Recipient (Browser)        │
                    │                                  │
                    │  Key from URL ─▶ Decrypt locally │
                    └──────────────────────────────────┘
```

```
deadrop/
├── apps/
│   ├── api/           # Hono API server (port 3001)
│   └── web/           # Next.js 15 frontend (App Router, Tailwind v4)
├── packages/
│   ├── crypto/        # AES-256-GCM encryption (browser + Node.js)
│   ├── types/         # Shared Zod schemas and TypeScript types
│   └── cli/           # CLI tool for terminal-based drops
├── docker-compose.yml # PostgreSQL + MinIO + app containers
└── turbo.json         # Turborepo task config
```

## Security Model

### Zero-Knowledge Design

The server **never** has access to:
- Plaintext content
- Encryption keys
- Passwords (only a PBKDF2 hash for pre-check)

### Encryption Flow

1. **Key generation**: Random AES-256-GCM key via Web Crypto API
2. **Encryption**: Content encrypted client-side before upload
3. **Key transport**: Key placed in URL fragment (`#key`) — fragments are never sent in HTTP requests
4. **Optional password**: PBKDF2 (600k iterations, SHA-256) derives a wrapping key that encrypts the AES data key
5. **Decryption**: Recipient's browser fetches ciphertext, decrypts locally

### Password Protection (E2E)

When a password is set:
1. AES data key is generated normally
2. PBKDF2 derives a wrapping key from the password + random salt
3. Wrapping key encrypts the data key (AES-GCM key wrap)
4. Wrapped key + wrap IV go into the URL fragment
5. Server stores a PBKDF2 hash of the password for pre-validation
6. Recipient enters password → server pre-checks → client unwraps key → decrypts content

### Chunked File Upload

Files over 1MB are split into chunks, each encrypted separately:
- Each chunk gets its own IV for AES-GCM
- Chunks uploaded sequentially with progress tracking
- Reassembled and decrypted on the recipient side
- Max file size: 100MB

### Security Hardening

- **Rate limiting**: 10 creates/min, 30 reads/min per IP
- **Security headers**: CSP, X-Frame-Options DENY, HSTS, X-Content-Type-Options
- **CORS**: Restricted to configured frontend origin
- **Constant-time comparison** for password verification (timing-safe)
- **Input validation**: Zod schemas on all API endpoints
- **Automatic cleanup**: Expired drops deleted on access

## Features

- **Text & file drops** with end-to-end encryption
- **Password protection** with key wrapping
- **Chunked uploads** for large files (up to 100MB) with progress
- **Expiry options**: 1h, 24h, 7d, 30d
- **View limits**: Self-destruct after N views
- **Burn after read**: Single-view mode
- **QR codes** for in-person sharing
- **CLI** for terminal-based workflows
- **Rate limiting** and security headers

## Quick Start

### Prerequisites

- Node.js 20+
- pnpm 10+
- Docker (for PostgreSQL)

### Development Setup

```bash
# Install dependencies
pnpm install

# Start infrastructure (PostgreSQL + MinIO)
docker compose up -d postgres minio

# Push database schema
cd apps/api && pnpm db:push && cd ../..

# Start all services in dev mode
pnpm dev
```

This boots:
- **Frontend** at http://localhost:3000
- **API** at http://localhost:3001
- **PostgreSQL** at localhost:5432
- **MinIO** at localhost:9000 (console at 9001)

### Docker Deployment

```bash
# Build and start everything
docker compose up -d --build

# Or build individually
docker compose build api web
docker compose up -d
```

## Self-Hosting Guide

### With Docker Compose (Recommended)

1. Clone the repository
2. Copy and configure environment:
   ```bash
   cp .env.example .env
   # Edit .env with your settings
   ```
3. Start all services:
   ```bash
   docker compose up -d
   ```
4. The app will be available at `http://localhost:3000`

### Environment Variables

| Variable | Default | Description |
|----------|---------|-------------|
| `DATABASE_URL` | `postgres://deadrop:deadrop@localhost:5432/deadrop` | PostgreSQL connection string |
| `PORT` | `3001` | API server port |
| `CORS_ORIGIN` | `http://localhost:3000` | Allowed CORS origin(s), comma-separated |
| `NEXT_PUBLIC_API_URL` | `http://localhost:3001` | API URL for the frontend |
| `POSTGRES_USER` | `deadrop` | PostgreSQL username |
| `POSTGRES_PASSWORD` | `deadrop` | PostgreSQL password |
| `POSTGRES_DB` | `deadrop` | PostgreSQL database name |

### Manual Setup

```bash
# 1. Start PostgreSQL (any method)
# 2. Install deps
pnpm install
# 3. Build all packages
pnpm build
# 4. Push schema
cd apps/api && DATABASE_URL=your_url pnpm db:push
# 5. Start API
PORT=3001 DATABASE_URL=your_url CORS_ORIGIN=https://your-domain.com node apps/api/dist/index.js
# 6. Start frontend
NEXT_PUBLIC_API_URL=https://api.your-domain.com npx next start apps/web
```

## CLI Usage

```bash
# Install globally (or use pnpm --filter @deadrop/cli dev --)
pnpm --filter @deadrop/cli build
npm link packages/cli

# Send encrypted text
deadrop send "my secret API key"

# Send with options
deadrop send "one-time secret" --burn --expiry 1h

# Password-protect a drop
deadrop send "classified" --password mysecretpassword

# Send a file
deadrop send-file ./credentials.json --expiry 7d

# Send a large file (chunked automatically)
deadrop send-file ./database-backup.sql --max-views 1

# Retrieve a text drop
deadrop get "http://localhost:3000/d/abc123#keyhere"

# Retrieve a file drop
deadrop get "http://localhost:3000/d/abc123#keyhere" --output ./downloaded.pdf

# Retrieve a password-protected drop
deadrop get "http://localhost:3000/d/abc123#wrappedkey.iv" --password mysecretpassword

# Configure API endpoint
export DEADROP_API_URL=https://api.deadrop.example.com
export DEADROP_WEB_URL=https://deadrop.example.com
```

## Testing

```bash
# Run all tests
pnpm test

# Run specific package tests
pnpm --filter @deadrop/crypto test
pnpm --filter @deadrop/api test

# Watch mode
pnpm --filter @deadrop/crypto test:watch
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Monorepo | Turborepo + pnpm workspaces |
| Frontend | Next.js 15, React 19, Tailwind CSS v4 |
| Backend | Hono (lightweight, fast) |
| Database | PostgreSQL 17 + Drizzle ORM |
| Encryption | AES-256-GCM via Web Crypto API / node:crypto |
| Validation | Zod schemas (shared between client and server) |
| Testing | Vitest |
| CI/CD | GitHub Actions |

## License

MIT
