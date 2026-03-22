# User Setup: Database Configuration

**Plan:** 01-infrastructure-02
**Created:** 2026-03-22

## External Services Required

This plan requires configuration of external services that need manual setup via dashboards.

---

## 1. Vercel PostgreSQL Database

**Service:** Vercel PG (Free tier - 3GB storage)

### Setup Steps

1. Go to [Vercel Dashboard](https://vercel.com/dashboard)
2. Select your project
3. Navigate to **Storage** tab
4. Click **Create Database** -> **PostgreSQL**
5. Follow the prompts to create a new database
6. Once created, click **Connect** to link it to your project
7. Copy the **DATABASE_URL** connection string

### Add to apps/cms/.env

```bash
DATABASE_URL="postgresql://user:password@host.region.postgres.vercel-storage.com:5432/dbname?sslmode=required"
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
| `DATABASE_URL` | Vercel Dashboard -> Storage -> PostgreSQL | Yes |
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
