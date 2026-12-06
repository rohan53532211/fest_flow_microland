# FestFlow Backend (Phases 1 & 2)

FastAPI + PostgreSQL backend for **FestFlow**, managing campus fest events, participant registrations, teams, and organiser check-in.

> **Status:** Phases 1 and 2 of 3 implemented on the backend (foundation, CSV seeding, demo auth/roles, event catalogue, participant registration & cancellation, and organiser check-in desk). Frontend UI integration awaits the separate frontend branch refresh, and Phase 3 features (AI/FestBot, AI event writer, personalised "My Fest Planner", and organiser event management/export) are deferred to the final third.

---

## Implemented in Phase 1 & Phase 2

### Phase 1
- **FastAPI application** with `/docs`, `/redoc`, CORS restricted to `FRONTEND_ORIGINS`, and `GET /health` PostgreSQL connectivity check.
- **PostgreSQL + SQLAlchemy 2.x synchronous models** (`users`, `events`, `registrations`, `registration_members`, `seed_imports`, `schema_migrations`).
- **Idempotent CSV seed importer** (`python -m app.seed`) using a PostgreSQL transaction advisory lock (`pg_advisory_xact_lock`) and `seed_imports` marker.
- **Passwordless demo authentication** (`GET /auth/users`, `POST /auth/login`, `GET /auth/me`) with signed `HS256` JWT tokens (`PyJWT`) and database-backed role checks (`get_current_user`, `require_participant`, `require_organiser`).
- **Participant directory** (`GET /participants`, participant-only, without exposing emails).
- **Read-only event catalogue** (`GET /events` with combined `q`, `date`, `category`, `available_only` filters, and `GET /events/{event_id}`) using an aggregate count query.

### Phase 2 (Registration-to-Check-In Flow)
- **Additive Schema Migrations** (`python -m app.migrate`, also invoked by `python -m app.seed`): safely adds `cancelled_at`, `checked_in_by`, and partial unique index `uq_registrations_active_event_leader` (`WHERE status = 'active'`) via `schema_migrations` without deleting existing data.
- **Participant Registration** (`POST /registrations`, participant-only):
  - Supports individual and team registrations according to `team_size_min` / `team_size_max`.
  - Automatically includes the authenticated captain once if omitted from `team_member_ids`, and rejects duplicate member IDs, nonexistent users, and organisers.
  - Prevents duplicate active registrations for the event (including joining through a different team).
  - Checks scheduling conflicts for **every team member** on the same date using strict overlap (`existing_start < new_end AND existing_end > new_start`), allowing back-to-back boundary-touching events.
  - Acquires row-level PostgreSQL locks (`SELECT ... FOR UPDATE` on `events` and sorted `users`) inside a single transaction to prevent concurrent overbooking or participant double-booking.
- **My Registrations & Tickets** (`GET /registrations/my`, `GET /registrations/{registration_id}`):
  - Shows both individual registrations and team memberships (active and cancelled history) with event details, `registration_id`/`ticket_id`, team roster, captain flag, and check-in/cancellation timestamps.
- **Atomic Cancellation** (`POST /registrations/{registration_id}/cancel`):
  - Only the registering participant / team captain may cancel (`403 FORBIDDEN` for teammates or strangers).
  - Cancels the entire team registration atomically, preserving the record for history, freeing capacity once, and excluding cancelled rows from future clash checks.
  - Repeated cancellations return `409 ALREADY_CANCELLED` without releasing capacity twice.
  - **Cancellation after check-in is blocked** (`409 CANCEL_AFTER_CHECKIN`): once an attendee/team is checked in at the desk, the ticket cannot be cancelled to preserve attendance integrity.
- **Organiser Check-In Desk** (`GET /organiser/events/{event_id}/registrations`, `POST /organiser/events/{event_id}/check-in`):
  - Protected by `require_organiser` (`403 FORBIDDEN` for participants).
  - Supports searching registrations by registration ID, participant/member name, or team name, plus status filtering (`active`, `cancelled`, `checked_in`).
  - Computes `registered_count`, `checked_in_count`, `cancelled_count`, and `seats_left` using database counts.
  - Atomically records `checked_in_at` and `checked_in_by` once per active registration belonging to that event, rejecting cancelled tickets (`409 REGISTRATION_CANCELLED`), duplicate check-ins (`409 ALREADY_CHECKED_IN`), and tickets for a different event (`422 EVENT_MISMATCH`).

---

## Deferred to Phase 3 (Final Third)

- **AI / FestBot** and **AI event writer** (descriptions and social posts).
- **Planned USP: "My Fest Planner"** (planned, **not implemented** yet — will suggest available, mutually non-clashing events around a participant's existing bookings).
- **Organiser event management & export** (creating/editing events, CSV export).
- **Frontend integration** (connecting the separate React frontend once updated on GitHub).

---

## Assumptions & Limitations

- **Capacity Interpretation:** For this MVP, **one active registration consumes one capacity slot**:
  - When `team_size_max == 1`, `capacity_unit` is `"participant"` (one solo participant slot).
  - When `team_size_max > 1`, `capacity_unit` is `"team"` (one team/entry slot).
  - `status = 'cancelled'` registrations consume **0** slots.
  - Seat counts (`registration_count`, `seats_left`, `is_full`) are calculated dynamically from PostgreSQL, never stored as mutable counters.
- **Cancel After Check-In Rule:** Cancellation is explicitly blocked once `checked_in_at` is set (`409 CANCEL_AFTER_CHECKIN`).
- **Timezone:** Event `date`, `start_time`, and `end_time` values represent local fest times in **`Asia/Kolkata`**.
- **Demo Authentication Limitation:** Passwordless user-selection login (`POST /auth/login` with `user_id`) is intended strictly for hackathon demo workflows and is **not** suitable for production identity verification. Tokens are signed with `HS256` using `JWT_SECRET`, and the user's existence and `role` are loaded from PostgreSQL on every authenticated request.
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

### Migrate and Seed the Database

For a brand-new database (runs table creation, additive migrations, and idempotent CSV import):

```bash
python -m app.seed
```

To upgrade an already-seeded Phase 1 database without deleting existing rows:

```bash
python -m app.migrate
```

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

## Demo Walkthrough (Log In → Browse → Register → Ticket → Cancel / Check-In)

1. **Log in as participant `U14` (Rahul Joshi):**
   ```bash
   curl -s -X POST http://localhost:8000/auth/login \
     -H "Content-Type: application/json" \
     -d '{"user_id":"U14"}'
   ```
2. **Browse available events:**
   ```bash
   curl -s "http://localhost:8000/events?available_only=true" \
     -H "Authorization: Bearer $PARTICIPANT_TOKEN"
   ```
3. **Register for an event (`EV01` team with `U15` and `U16`):**
   ```bash
   curl -s -X POST http://localhost:8000/registrations \
     -H "Authorization: Bearer $PARTICIPANT_TOKEN" \
     -H "Content-Type: application/json" \
     -d '{"event_id":"EV01","team_name":"Byte Squad","team_member_ids":["U15","U16"]}'
   ```
4. **View your tickets (`GET /registrations/my` and `GET /registrations/{registration_id}`):**
   ```bash
   curl -s http://localhost:8000/registrations/my \
     -H "Authorization: Bearer $PARTICIPANT_TOKEN"
   ```
5. **Either cancel (captain only) OR check in as organiser `U01`:**
   - **Cancel:**
     ```bash
     curl -s -X POST http://localhost:8000/registrations/$REG_ID/cancel \
       -H "Authorization: Bearer $PARTICIPANT_TOKEN"
     ```
   - **Organiser check-in:**
     ```bash
     curl -s -X POST http://localhost:8000/auth/login \
       -H "Content-Type: application/json" \
       -d '{"user_id":"U01"}'
     curl -s "http://localhost:8000/organiser/events/EV01/registrations?q=Byte" \
       -H "Authorization: Bearer $ORGANISER_TOKEN"
     curl -s -X POST http://localhost:8000/organiser/events/EV01/check-in \
       -H "Authorization: Bearer $ORGANISER_TOKEN" \
       -H "Content-Type: application/json" \
       -d "{\"registration_id\":\"$REG_ID\"}"
     ```

---

## Render Deployment Configuration

Configure the Render Web Service with:

- **Root Directory:** `backend`
- **Build Command:** `pip install -r requirements.txt`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Database Setup / Upgrade:** Run `python -m app.migrate && python -m app.seed` in the Render Shell after setting `DATABASE_URL`.

In the Render Dashboard, open your Web Service -> **Environment** -> **Environment Variables**, and set `DATABASE_URL`, `JWT_SECRET`, `ACCESS_TOKEN_EXPIRE_MINUTES`, and `FRONTEND_ORIGINS`.

---

## Team Ownership (5 Members)

| Member | Role / Area | Ownership |
| --- | --- | --- |
| Rohan (`rohan53532211`) | Backend Lead | FastAPI app, PostgreSQL models & migrations, CSV seed, auth, event catalogue, registrations, cancellation, organiser check-in desk |
| TBD | Frontend | JavaScript / React UI |
| TBD | AI | AI features & integration (Phase 3) |
| TBD | QA / Integration | TBD |
| TBD | Product / Presentation | TBD |
