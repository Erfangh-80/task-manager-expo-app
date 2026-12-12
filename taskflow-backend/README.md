# TaskFlow Backend

Node.js + Express 5 + TypeScript API for TaskFlow. This directory is an
independent npm project inside the repository-level Git checkout. The API
currently contains health, authentication, category, and task/Trash modules;
product-level choices that remain open are documented as provisional in
`../taskflow-docs/docs/features/`.

## Requirements

- Node.js 24 (see `.nvmrc`)
- npm 11+
- Docker + Docker Compose (for the local PostgreSQL instance)

## Getting started

```bash
npm install
cp .env.example .env
docker compose up -d postgres
npm run db:check
npm run dev
```

The API listens on `0.0.0.0:3000` by default, so it is reachable from the
development computer at `http://localhost:3000` and from a physical phone on the
same network at `http://<dev-computer-lan-ip>:3000`. The server logs the exact
LAN URL(s) at startup.

## Environment

Copy `.env.example` to `.env` and adjust values. `.env` is ignored by Git.

Runtime settings:

```
NODE_ENV=development
HOST=0.0.0.0
PORT=3000
```

`HOST=0.0.0.0` binds the API to all interfaces so a physical Android/iOS device
on the same LAN can reach it. Set `HOST=127.0.0.1` to restrict the API to the
development computer only. The startup log prints each reachable LAN URL.

### Physical Android device through Expo Go

Native React Native requests do not need CORS. The phone must be on the same
Wi-Fi/LAN as the computer, and the computer firewall must allow inbound TCP
port `3000`. Verify from another device before debugging the app:

```bash
curl http://<dev-computer-lan-ip>:3000/health
```

If the phone cannot open that URL in its browser, the problem is the network or
firewall, not the app. A `localhost`/`127.0.0.1` URL on the phone points at the
phone itself.

Required authentication settings:

```
AUTH_ACCESS_TOKEN_SECRET=<at least 32 characters, different from the refresh secret>
AUTH_REFRESH_TOKEN_SECRET=<at least 32 characters>
AUTH_ACCESS_TOKEN_TTL=15m
```

The TTL accepts an integer followed by `s`, `m`, or `h` and is capped at 15
minutes. Access JWTs use HS256; refresh tokens are opaque 256-bit values stored
only as HMAC-SHA256 hashes. Never commit real secrets.

Public register, login, and refresh routes currently have a **provisional**
per-process IP limit of 10 requests per 60 seconds per route. Excess requests
receive `429 TOO_MANY_REQUESTS` and `Retry-After`; there is no account lockout.
This is not a finalized production policy: the threshold, per-identifier
controls, shared storage, and trusted-proxy deployment behavior remain open
under `taskflow-docs/docs/features/01-authentication/product-decisions.md`
(`OQ-21`). The application source does not configure Express `trust proxy`; a
reverse-proxy deployment must explicitly validate how the client IP is
resolved before relying on this limiter.

Browser access uses an explicit CORS allowlist:

```
CORS_ALLOWED_ORIGINS="http://localhost:8081,http://127.0.0.1:8081"
```

Values are exact origins separated by commas; wildcards are rejected. The Expo
web development server defaults to `http://localhost:8081`. If it starts on a
different port, add that exact origin (for example
`http://localhost:8082`). If you open Expo Web through the computer's LAN IP,
add that origin too (for example `http://<dev-computer-lan-ip>:8081`). When
`CORS_ALLOWED_ORIGINS` is omitted, development and test use the two localhost
origins above; production requires an explicit allowlist. Native mobile requests
do not send an `Origin` header, so CORS is not the cause of native connectivity
failures.

## PostgreSQL

```bash
# Start the local database (host port 5433)
docker compose up -d postgres

# Stop it, keeping data
docker compose down

# Stop it and delete the data volume (destructive)
docker compose down -v
```

Connection string used by the example environment:

```
postgresql://taskflow:taskflow_dev_password@localhost:5433/taskflow?schema=public
```

## Scripts

| Script | Purpose |
| --- | --- |
| `npm run dev` | Start the API with file watching (tsx) |
| `npm run build` | Generate Prisma Client and compile to `dist/` |
| `npm start` | Run the compiled API |
| `npm run lint` | Lint TypeScript sources |
| `npm run typecheck` | Generate Prisma Client and type-check |
| `npm test` | Run unit and integration tests (requires a separately provisioned safe local `taskflow_test`) |
| `npm run test:unit` | Run unit tests without a database |
| `npm run test:integration` | Run HTTP/integration tests against the verified local `taskflow_test` |
| `npm run test:watch` | Run tests in watch mode |
| `npm run prisma:generate` | Generate Prisma Client |
| `npm run prisma:validate` | Validate the Prisma schema |
| `npm run db:up` / `db:down` | Start/stop PostgreSQL via Docker Compose |
| `npm run db:check` | Verify PostgreSQL connectivity |

### Integration-test database safety

The test runner resolves `TEST_DATABASE_URL` (or its checked-in local default); it
never inherits the runtime `DATABASE_URL`. Before migration, and again before
each destructive reset, guards require a PostgreSQL URL on `localhost`/loopback,
an explicit port, a database ending in `_test`, and the `public` schema. The live
connection must report the expected database, role, schema, and loopback server
address, and Prisma's `DATABASE_URL` must exactly match the verified test URL.

Docker Compose creates only the development database `taskflow`, not
`taskflow_test`. Provision a separate local test database before running
`npm test` or `npm run test:integration`; no migration or reset should run
against the development database. Compatibility with a Docker-published
PostgreSQL server is unverified because its reported server address may not be
loopback. The unit test config does not run database setup; the health suite
currently cannot load without a generated Prisma client, so a nonzero unit-test
exit may reflect that missing build prerequisite rather than a database issue.

## Structure

```
src/
  app.ts                 Express application factory
  server.ts              Process entry point and graceful shutdown
  config/env.ts          Validated environment configuration
  db/prisma.ts           Single Prisma Client instance and database ping
  db/check-connection.ts Standalone connectivity check
  middleware/            CORS, auth/rate-limit, not-found and error handling
  modules/auth/          Registration, login, refresh rotation/reuse detection, logout
  modules/categories/    Owner-scoped CRUD, search, pagination and canonicalization
  modules/health/        Health endpoints
  modules/tasks/         Task CRUD, filters, dates, completion, Trash and restore
  shared/                Small shared primitives
  generated/prisma/      Generated Prisma Client (ignored by Git)
prisma/
  schema.prisma          Users, sessions, refresh tokens, categories, tasks, assignments
  migrations/            Six committed auth, category and task migrations
tests/                   Vitest + Supertest unit and integration tests
```

Route handlers stay thin: routing, HTTP mapping, business logic, and database
access live in separate files. New product modules should follow the same
`routes -> controller -> service -> db` direction.
