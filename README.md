# Support Ticket & SLA Tracker

A support ticket system with an automated SLA engine that calculates deadlines using 
business hours only (weekdays, 9am-6pm, excluding configured holidays).

## Tech Stack

- **Backend:** Node.js, TypeScript (strict mode), GraphQL Yoga (schema-first)
- **Database:** PostgreSQL, Prisma ORM
- **Frontend:** React, TypeScript
- **Testing:** Vitest (unit + integration)
- **Auth:** JWT, bcrypt password hashing

## Architecture

- **GraphQL API** — schema-first design (`backend/schema.graphql` defines the 
  contract, resolvers in `backend/resolvers/` implement it separately)
- **SLA engine** — isolated in `backend/sla.ts`, not embedded in resolvers. Given a 
  ticket's `createdAt` and priority, it walks forward through business hours only, 
  skipping nights, weekends, and configured holidays, to calculate first-response 
  and resolution deadlines.
- **SLA state** (`ON_TRACK`/`AT_RISK`/`BREACHED`) is computed live on every request 
  based on current time vs. deadline — never stored, since it changes continuously.
- **SLA clock freezing** — once a ticket's `firstResponseAt`/`resolvedAt` is set (or 
  it reaches `RESOLVED`/`CLOSED` status), that SLA is permanently `ON_TRACK`.

## Database Schema

- **User** — reporters and agents, distinguished by `role`
- **Ticket** — has a required `reporter` and optional `assignee` (both relations to User)
- **Comment** — belongs to a ticket and an author; the first comment from a non-reporter 
  sets `firstResponseAt`
- **Holiday** — configured dates excluded from SLA business-hour calculations

## Status Transition Rules

OPEN -> IN_PROGRESS -> RESOLVED -> CLOSED
|
v
IN_PROGRESS (reopen)


Any other transition is rejected with an `INVALID_STATUS_TRANSITION` error.

## Authentication & Authorization

- JWT-based auth; passwords hashed with bcrypt
- Two roles: `REPORTER` (create tickets, comment) and `AGENT` (additionally assign, 
  change status, resolve tickets)
- Authorization enforced server-side via GraphQL context on every resolver

## Environment Variables

See `backend/.env.example`:
- `DATABASE_URL` — Postgres connection string
- `JWT_SECRET` — secret for signing JWTs

## Setup

```bash
# 1. Start Postgres via Docker
cd backend
docker compose up -d

# 2. Install backend dependencies
npm install

# 3. Copy environment file and fill in values
cp .env.example .env

# 4. Run migrations
npx prisma migrate dev

# 5. Seed sample data
npx prisma db seed

# 6. Start the backend
npx tsx watch server.ts

# 7. In a separate terminal, start the frontend
cd ../frontend
npm install
npm run dev
```

Backend: `http://localhost:4000/graphql` — Frontend: `http://localhost:5173`

## Seed Credentials

- Reporter: `reporter@example.com` / `password123`
- Agent: `agent@example.com` / `password123`

## Running Tests

```bash
cd backend
npx vitest run
```

Unit tests cover the SLA business-hours engine (weekday, weekend, before/after hours, 
completed-SLA-stays-completed). One integration test runs against real PostgreSQL 
(first-response tracking).

## Example GraphQL Queries

**Login:**
```graphql
mutation {
  login(email: "agent@example.com", password: "password123") {
    token
    user { name role }
  }
}
```

**Create a ticket:**
```graphql
mutation {
  createTicket(title: "Payment failed", description: "Card declined", priority: URGENT) {
    id
    sla { firstResponseDueAt resolutionDueAt firstResponseState }
  }
}
```

## Known Limitations / How I'd Extend This

- `BUSINESS_TIMEZONE` isn't yet wired into SLA calculations — currently uses the 
  server's local time zone.
- SLA state can't be used as a `tickets` query filter since it's computed at request 
  time rather than stored.
- `assignTicket` doesn't verify the assignee actually has the `AGENT` role.
- With more time: SLA pause while waiting on customer, audit trail for status/assignee 
  changes, escalation notifications, properly typing Prisma `where` clauses instead 
  of `any`.