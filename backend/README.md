# FestFlow Backend (Phase 1)

FastAPI + PostgreSQL backend for **FestFlow**, managing campus fest events, participant registrations, teams, and organiser check-in.

> **Status:** Phase 1 of 3 implemented. Registration creation/cancellation, organiser event editing, check-in actions, and AI integrations are intentionally deferred to Phases 2 and 3.

---

## Implemented in Phase 1

- **FastAPI application** with `/docs`, `/redoc`, CORS restricted to `FRONTEND_ORIGINS`, and `GET /health` PostgreSQL connectivity check.
- **PostgreSQL + SQLAlchemy 2.x synchronous models** (`users`, `events`, `registrations`, `registration_members`, `seed_imports`).
- **Idempotent CSV seed importer** (`python -m app.seed`) using a PostgreSQL transaction advisory lock (`pg_advisory_xact_lock`) and `seed_imports` marker.
- **Passwordless demo authentication** (`GET /auth/users`, `POST /auth/login`, `GET /auth/me`) with signed `HS256` JWT tokens (`PyJWT`) and database-backed role checks (`get_current_user`, `require_participant`, `require_organiser`).
- **Participant directory** (`GET /participants`, participant-only, without exposing emails).
- **Read-only event catalogue** (`GET /events` with combined `q`, `date`, `category`, `available_only` filters, and `GET /events/{event_id}`) using an aggregate count query.

## Deferred to Phase 2 & Phase 3

- **Phase 2 (Deferred):** Participant solo/team registration creation, registration cancellation and re-registration, participant "My Registrations" view, and organiser event create/edit endpoints.
- **Phase 3 (Deferred):** Organiser QR/desk check-in actions (`checked_in_at`), AI-assisted event descriptions/social posts, and **Planned USP: "My Fest Planner"** (planned, **not implemented** yet — will suggest available, mutually non-clashing events around a participant's existing bookings).

---

## Assumptions & Limitations

- **Capacity Interpretation:** For this MVP, **one active registration consumes one capacity slot**:
  - When `team_size_max == 1`, `capacity_unit` is `"participant"` (one solo participant slot).
  - When `team_size_max > 1`, `capacity_unit` is `"team"` (one team/entry slot).
  - `status = 'cancelled'` registrations consume **0** slots.
  - Seat counts (`registration_count`, `seats_left`, `is_full`) are calculated dynamically from PostgreSQL, never stored as mutable counters.
- **Timezone:** Event `date`, `start_time`, and `end_time` values represent local fest times in **`Asia/Kolkata`**.
- **Demo Authentication Limitation:** Passwordless user-selection login (`POST /auth/login` with `user_id`) is intended strictly for hackathon demo workflows and is **not** suitable for production identity verification. Tokens are signed with `HS256` using `JWT_SECRET`, and the user's existence and `role` are loaded from PostgreSQL on every authenticated request.
- **Schema Migrations:** For Phase 1, tables are created via `Base.metadata.create_all` during `python -m app.seed`. Alembic/SQL schema migrations are not implemented yet.
- **Validation Errors:** Application errors use `{"detail": {"code": "...", "message": "..."}}`. Request schema/query validation errors (`422`) use FastAPI's standard `{"detail": [...]}` format.

---

## Local Setup

All commands below assume `backend/` is your working directory:

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
```

Edit `.env` with your local PostgreSQL connection strings and a random `JWT_SECRET` (at least 32 characters recommended):

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL URL for the application database (e.g. `postgresql+psycopg://postgres:password@localhost:5432/festflow`). `postgres://` and `postgresql://` are automatically normalized to `postgresql+psycopg://`. |
| `TEST_DATABASE_URL` | For tests | Separate PostgreSQL URL used only by `pytest` (never set equal to `DATABASE_URL`). |
| `JWT_SECRET` | Yes | Signing secret for `HS256` access tokens. Never commit real secrets. |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No (default `120`) | Access token lifetime in minutes. |
| `FRONTEND_ORIGINS` | No | Comma-separated CORS origins (default `http://localhost:5173,http://localhost:3000`). Wildcard `*` is rejected. |
| `DATA_DIR` | No | Optional path override for `events.csv`, `users.csv`, and `registrations.csv` (defaults to `backend/data`). |

### Seed the Database

Run the explicit setup/seed command once against your PostgreSQL database:

```bash
python -m app.seed
```

Re-running `python -m app.seed` is a safe no-op once `seed_imports` records `initial_csv_v1`.

### Run the Development Server

```bash
uvicorn app.main:app --reload --port 8000
```

Interactive Swagger docs are available at `http://localhost:8000/docs`.

---

## Running Tests

Tests run against a dedicated PostgreSQL database specified by `TEST_DATABASE_URL`:

```bash
TEST_DATABASE_URL="postgresql+psycopg://postgres:password@localhost:5432/festflow_test" pytest -v
```

---

## Render Deployment Configuration

Configure the Render Web Service with:

- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **One-Time Database Setup:** After provisioning Render PostgreSQL and setting `DATABASE_URL`, run `python -m app.seed` once in the Render Shell (or as a one-off setup command) before serving traffic.

### Where Environment Variables Go on Render

In the Render Dashboard, open your Web Service -> **Environment** -> **Environment Variables**, and set:
- `DATABASE_URL` (Internal Database URL from your Render PostgreSQL instance)
- `JWT_SECRET` (generate a strong random secret in Render)
- `ACCESS_TOKEN_EXPIRE_MINUTES` (e.g., `120`)
- `FRONTEND_ORIGINS` (your deployed React app origin(s), comma-separated, e.g., `https://festflow-ui.onrender.com`)

---

## Frontend JavaScript API Examples

```javascript
const API_BASE = "http://localhost:8000";

// 1. Load demo users for the login selector
const usersRes = await fetch(`${API_BASE}/auth/users`);
const users = await usersRes.json();

// 2. Log in as a chosen user (no password)
const loginRes = await fetch(`${API_BASE}/auth/login`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ user_id: "U08" }),
});
const { access_token, user } = await loginRes.json();

// 3. Fetch filtered events with Bearer token
const params = new URLSearchParams({
  q: "hack",
  date: "2027-02-12",
  category: "Technical",
  available_only: "true",
});
const eventsRes = await fetch(`${API_BASE}/events?${params}`, {
  headers: { Authorization: `Bearer ${access_token}` },
});
const { items, total } = await eventsRes.json();

// 4. Fetch a single event
const detailRes = await fetch(`${API_BASE}/events/EV01`, {
  headers: { Authorization: `Bearer ${access_token}` },
});
const eventDetail = await detailRes.json();
```

---

## Team Ownership (5 Members)

| Member | Role / Area | Ownership |
| --- | --- | --- |
| Rohan (`rohan53532211`) | Backend Lead | FastAPI app, PostgreSQL models, CSV seed, auth, event catalogue |
| TBD | Frontend | JavaScript / React UI |
| TBD | AI | AI features & integration (Phase 3) |
| TBD | QA / Integration | TBD |
| TBD | Product / Presentation | TBD |
