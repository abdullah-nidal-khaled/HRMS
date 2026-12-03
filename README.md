# Mini HR System (REST API)

Back-end for a small HR system: users with hand-written authentication and authorization,
a hierarchy of organizational units, and attendance tracking.

**Stack:** Node.js, Express, PostgreSQL, Prisma 6.

## Run locally

```bash
npm install
cp .env.example .env          # set DATABASE_URL and JWT_SECRET (>= 32 chars)
npx prisma migrate dev        # creates the tables
node prisma/seed.js           # creates the first ADMIN from SEED_ADMIN_* in .env
node src/server.js            # http://localhost:3000
```

Import `postman/hr-system.postman_collection.json` into Postman and run it with the
Collection Runner (folders are ordered; it needs the seeded admin).

> The migration must also contain the two raw SQL statements described in
> "Database design" (partial unique index and CHECK constraint); Prisma cannot express them.

## Project structure

```
prisma/            schema, migrations, seed
src/
  config/          env validation, Prisma client
  middlewares/     authenticate, authorize, validate, errorHandler
  modules/         auth | users | org-units | attendance
                   each: routes -> controller -> service (+ zod schemas)
  utils/           password hashing, token, AppError, org tree helpers, pagination
```

Prisma is only called from services. Controllers only translate HTTP.

## Database users (least privilege)

Two PostgreSQL users are used:

- `postgres` (owner) runs migrations only, via `MIGRATE_DATABASE_URL` (Prisma `directUrl`).
- `hr_app` is what the running app connects with (`DATABASE_URL`). It can read and write data only:
  no `DROP`/`ALTER`, and no `DELETE` on `User` or `Attendance` (users are deactivated, not deleted).

Setup: run the migrations first, then run `prisma/db-roles.sql` once as `postgres`.
After adding a new table in a later migration, grant `hr_app` access to it.

## Authentication and authorization (hand-written)

- **Passwords:** `crypto.scrypt` with a random 16-byte salt per password, compared with `timingSafeEqual`.
- **Tokens:** HS256 JWT implemented with `crypto.createHmac` (`src/utils/token.js`).
  Only our own header is accepted (blocks `alg: none`), signature is compared in constant time, `exp` is enforced.
- **Authentication middleware:** verifies the token, then loads the user from the database on every request,
  so deactivation and role changes take effect immediately.
- **Authorization:** role based (`ADMIN`, `MANAGER`, `EMPLOYEE`) via `authorize(...roles)`, plus resource-level
  checks in services (an employee only sees themselves, a manager only users inside their unit tree).
- **Login:** one generic error for wrong email or wrong password, a dummy hash is verified for unknown emails
  to keep response time similar, and login is rate limited.

## Endpoints

All routes except `POST /api/auth/login` and `GET /health` require `Authorization: Bearer <token>`.

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | /api/auth/login | public | Sign in, returns token |
| GET | /api/auth/me | any | Current user |
| POST | /api/users | ADMIN | Create user |
| GET | /api/users | ADMIN, MANAGER (own tree) | List, filters: `orgUnitId, role, isActive, search, page, limit` |
| GET | /api/users/:id | self, MANAGER (own tree), ADMIN | Get one |
| PATCH | /api/users/:id | ADMIN (all fields), self (name, password) | Update |
| DELETE | /api/users/:id | ADMIN | Deactivate (soft delete) |
| POST | /api/org-units | ADMIN | Create unit (`parentId` optional) |
| GET | /api/org-units/tree | any (scoped) | Nested tree |
| GET | /api/org-units/:id | any (scoped) | One unit with counts |
| PATCH | /api/org-units/:id | ADMIN | Rename or move |
| DELETE | /api/org-units/:id | ADMIN | Delete empty unit |
| POST | /api/attendance/check-in | any | Start a work session |
| POST | /api/attendance/check-out | any | End the open session |
| GET | /api/attendance/me | any | Own records, filters `from, to` (YYYY-MM-DD) |
| GET | /api/attendance | ADMIN, MANAGER (own tree) | Team records, filters `from, to, userId` |

## Database design

- `User` -> optional `OrgUnit`; `OrgUnit` -> optional parent (self relation); `Attendance` -> `User`.
- UUID primary keys; unique email; unique `(parentId, name)` for sibling names.
- All relations use `onDelete: Restrict`, so the database itself refuses to delete units with children or users,
  and users with attendance history. Users are deactivated, not deleted.
- Raw SQL added to the migration:
  - `UNIQUE INDEX ... ON "Attendance"("userId") WHERE "checkOutAt" IS NULL` -> only one open check-in per user,
    even under concurrent requests.
  - `CHECK ("checkOutAt" IS NULL OR "checkOutAt" >= "checkInAt")`.

## Edge cases handled

- **Users:** duplicate email (409), unknown org unit (400), non-admins cannot change role, email, status or unit,
  admin cannot change own role or deactivate self, changing own password requires the current one,
  inactive users cannot log in and their tokens stop working.
- **Org units:** no self-parent, no cycles (recursive CTE over the subtree), duplicate sibling names
  (also for root units), delete blocked while the unit has children or users.
- **Attendance:** no second check-in while one is open, no check-out without check-in, race conditions covered
  by the partial unique index and a conditional update, date filters validated (real calendar dates, `from <= to`).

## Security measures

`helmet`, CORS, 10 kb body limit, rate limit on login, strict zod validation on every input
(unknown fields are rejected, which prevents mass assignment), UUID validation on path params,
Prisma parameterized queries (the one raw query uses a tagged template, so it is parameterized too),
password hashes never selected in responses, internal errors never leaked (single error format
`{ "error": { "code", "message", "details" } }`).

## Assumptions and known limitations

- Work date and timestamps are UTC.
- HTTPS is not terminated by the app. In production it must run behind a TLS-terminating reverse proxy (e.g. Caddy or Nginx) with `NODE_ENV=production` and `PUBLIC_HOST` set; the app then trusts the proxy and redirects any plain HTTP request to HTTPS.
- A forgotten check-out stays open until the user checks out; there is no automatic closing.
- Tokens are not revocable individually (short TTL, plus the per-request user check covers deactivation).
- Two concurrent moves of org units could theoretically create a cycle; a serializable transaction would be the next step.
- No automated tests; the Postman collection contains assertions for the main flows and edge cases.
