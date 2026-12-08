# ReconShield Web

Next.js 16 administration dashboard for the final-year project **“Penerapan Algoritme Random Forest dan Dynamic Tarpit dalam Mitigasi Serangan Reconnaissance.”**

## Architecture

The web repository is intentionally separate from model training and privileged network operations:

`MikroTik hAP lite 6.48.6 → NetFlow/IPFIX → Python preprocessing → Random Forest API → mitigation decision → RouterOS binary API (8728) → database → ReconShield Web`

- **Browser:** renders dashboards and submits administrator intent.
- **Next.js:** App Router pages and server-side integration.
- **Python service:** owns preprocessing and Random Forest inference. Model training does not run in the browser.
- **Backend integration:** owns database access, RouterOS credentials, and privileged commands.
- **Mock data:** lives in `src/data/mock-security.ts` and is visibly labeled throughout the interface.
- **Service boundary:** server-only calls live in `src/services/security-service.ts`.

Data flow: `route/Server Component → src/services/security-service.ts → src/db/repositories/* and/or remote clients → ApiResult<T>`. Every result carries a `source` (`database` | `remote` | `mock`) so mock data stays clearly labeled.

## Stack

- Next.js 16 with App Router
- React 19 and TypeScript
- Tailwind CSS 4
- Recharts
- Lucide React
- MySQL 8.4 (kompatibel MariaDB 10.11+) with Prisma 7 (`@prisma/adapter-mariadb` driver adapter)

## Prerequisites

- Node.js 22.
- pnpm **10.34.3** — pinned via the `packageManager` field in `package.json`. If `pnpm` is not on your `PATH`, run it through Corepack (`corepack pnpm ...`).

## Local development

1. Install dependencies:

   ```bash
   pnpm install
   # or, if pnpm is not installed globally:
   corepack pnpm install
   ```

2. Configure the environment: copy `.env.example` to `.env` and fill in the values. All variables are **server-only** — never prefix a secret with `NEXT_PUBLIC_`.

   ```bash
   DATABASE_URL="mysql://USER:PASSWORD@localhost:3306/reconshield"
   PYTHON_ML_API_URL=""
   MIKROTIK_API_URL=""
   MIKROTIK_USERNAME=""
   MIKROTIK_PASSWORD=""
   RECONSHIELD_USE_MOCK_DATA="true"
   RECONSHIELD_ENABLE_ROUTER_WRITES="false"
   RECONSHIELD_MAX_ROUTER_WRITES_PER_MINUTE="5"
   RECONSHIELD_PROTECTED_NETWORKS="10.10.30.2"
   RECONSHIELD_ENABLE_LEGACY_WORKER="false"
   RECONSHIELD_WORKER_INTERVAL_MS="10000"
   ```

   Mock data is used unless `RECONSHIELD_USE_MOCK_DATA` is exactly `"false"`.

3. Generate the Prisma Client (required after install and after schema edits):

   ```bash
   pnpm db:generate
   ```

4. Start development:

   ```bash
   pnpm dev
   ```

5. Open `http://localhost:3000`.

The database is optional for local UI work: with no `DATABASE_URL` (or no reachable database) the app falls back to clearly-labeled mock data.

## Commands

```bash
pnpm dev          # Next.js development server
pnpm build        # Production build
pnpm start        # Run the production build
pnpm lint         # TypeScript validation (tsc --noEmit)
pnpm format       # Format source files with oxfmt

pnpm db:generate  # Generate the Prisma Client into src/generated/prisma
pnpm db:push      # Push the schema to the database (no migration file)
pnpm db:migrate   # Create and apply a migration
pnpm db:studio    # Open Prisma Studio
```

## Dynamic Tarpit write path (A2)

Automatic mitigation is owned by the Python pipeline (`reconshield-ml/pipeline/responder.py`); the web app is the control plane plus the manual write path. Both sides use the same guard (`src/lib/tarpit-guard.ts` / `pipeline/responder.py`): classification, confidence, protected networks, active cap, source `auto`/`manual`, and idempotent `claim` before writing.

`applyTarpitForDetection` claims the IP in the database, writes the address-list entry through `src/services/mikrotik-service.ts` (`timeout` + `ReconShield tarpit source=manual ...` comment), then marks it applied. `releaseTarpitIp` removes the entry and marks it Released; `verifyTarpitIp` reads the real list name instead of a hardcode.

Writes are gated by `RECONSHIELD_ENABLE_ROUTER_WRITES` and rate-limited by `RECONSHIELD_MAX_ROUTER_WRITES_PER_MINUTE` (`src/lib/rate-limit.ts`). When the router is absent or writes are disabled, the entry stays `Pending` with an honest detail — never claimed as applied. `RECONSHIELD_PROTECTED_NETWORKS` is a comma-separated IP/CIDR allowlist.

Database state: the `init` migration (`20261016123221_init`) and seed have been applied, and the approval-unique migration `20261202000000_approval_unique_detection` **has been applied** (verified 2 Des 2026: 2 approvals, 0 duplicates, unique `detectionId`, FK intact).

## Realtime + legacy worker

Views poll through `useApiResult(path, { refreshMs })` — Dashboard, Threat Logs,
Active Tarpit, Approvals and the topbar notifications refresh every 5–10 s without a
page reload. There is no SSE/WebSocket; polling is the agreed mechanism.

Automatic tarpit execution now belongs to the Python pipeline; the old web worker is
**legacy and off by default**. Set `RECONSHIELD_ENABLE_LEGACY_WORKER="true"` only as a
rollback to start `src/services/tarpit-worker.ts` from `src/instrumentation.ts`.
`RECONSHIELD_WORKER_INTERVAL_MS` (default 10000, clamped 2000–300000) sets its cadence.
The legacy worker still obeys the shared guard, approval uniqueness, router gate, and
per-minute write limit.

## Security

Never add MikroTik credentials, API secrets, or privileged router commands to `NEXT_PUBLIC_*` variables or Client Components. All backend calls belong in `src/services/security-service.ts`, which is server-only.

## Admin authentication

The console is protected by a stateless signed session (HMAC-SHA256 over a compact
token, `src/lib/session.ts`) so there is no extra dependency and the same verifier runs
in middleware and route handlers.

- `GET /login` — sign-in form (public).
- `POST /api/auth/login` — bcrypt check against `users`, sets an `HttpOnly`,
  `SameSite=Lax` cookie; 5 attempts/minute per IP.
- `POST /api/auth/logout` — clears the cookie.
- `GET /api/auth/session` — returns `{ username, role }` or `null`.
- `POST /api/auth/change-password` — verifies the current password, re-hashes the
  new one (min 10 chars), and ends the current session. The form opens as a pop-up
  from the account menu (top-right) → **Ganti password**. Re-running
  `pnpm db:seed:admin` overwrites the password with `RECONSHIELD_ADMIN_PASSWORD`
  from `.env`.

Console pages redirect to `/login?next=...` without a valid session. Read APIs stay
public (lab decision); every write API (`POST /api/tarpit`, `DELETE /api/tarpit/[ip]`,
`PATCH /api/approvals/[id]`, `PUT /api/settings`) rejects unauthenticated calls with
401 and records the real administrator in `audit_entries`. Session lifetime is
`AUTH_SESSION_TTL_HOURS` (default 48).

Create the account once (set `AUTH_SECRET`, `RECONSHIELD_ADMIN_USERNAME`, and
`RECONSHIELD_ADMIN_PASSWORD` in `.env` first):

```bash
pnpm db:seed:admin
```
