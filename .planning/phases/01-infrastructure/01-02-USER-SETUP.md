# User Setup: Database Configuration

**Plan:** 01-infrastructure-02
**Created:** 2026-03-22

## External Services Required

This plan requires configuration of external services that need manual setup via dashboards.

---

## 1. Neon PostgreSQL Database

**Service:** Neon (Free tier - 0.5GB storage, serverless PostgreSQL)

### Setup Steps

1. Go to [Neon Console](https://console.neon.tech/)
2. Sign in / Create account
3. Click **Create a project**
4. Enter project name (e.g., "Payload CMS Blog")
5. Neon will auto-generate a database with connection string
6. Copy the **connection string** (shown immediately after creation)

### Add to apps/cms/.env

```bash
DATABASE_URL="postgresql://user:password@ep-xxx.region.aws.neon.tech/dbname?sslmode=require"
```

### Verification

```bash
# Test database connection (optional)
psql "$DATABASE_URL" -c "SELECT 1;"
```

### Verification

```bash
# Test database connection (optional)
psql "$DATABASE_URL" -c "SELECT 1;"
```

---

## 2. Payload Secret

**Purpose:** Encryption secret for Payload CMS sessions, tokens, and security

### Generate Secret

```bash
# Using openssl (macOS/Linux)
openssl rand -base64 32

# Or using Node.js
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

### Add to apps/cms/.env

```bash
PAYLOAD_SECRET="your-generated-secret-here-min-32-chars"
```

**Important:** Use a different secret for production vs development.

---

## Environment Variables Summary

Copy `apps/cms/.env.example` to `apps/cms/.env` and fill in:

| Variable | Source | Required |
|----------|--------|----------|
| `DATABASE_URL` | Neon Console -> Project -> Connection String | Yes |
| `PAYLOAD_SECRET` | Generate via openssl or Node.js | Yes |
| `PORT` | Local development (default: 3001) | Optional |
| `NEXT_PUBLIC_SERVER_URL` | Local: http://localhost:3001, Prod: Your Vercel URL | Yes |

---

## Verification Commands

After adding environment variables:

```bash
cd apps/cms

# Check if .env file is properly configured
cat .env | grep -v "your-\|user:\|http"

# Start Payload CMS (optional - requires valid DATABASE_URL)
pnpm dev
```

Expected output: Payload CMS should start without database connection errors.

---

*Setup guide for 01-infrastructure-02 plan*
