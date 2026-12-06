# FestFlow Backend (Phases 1–3 Complete)

FastAPI + PostgreSQL backend for **FestFlow**, managing campus fest events, participant registrations, teams, organiser event management & check-in, Grounded FestBot, and My Fest Planner.

---

## Implemented Features

### Phase 1 — Foundation, Auth & Event Catalogue
- FastAPI app with `/docs`, `/redoc`, CORS restricted to `FRONTEND_ORIGINS`, and `GET /health` PostgreSQL connectivity check.
- PostgreSQL + SQLAlchemy 2.x synchronous models (`users`, `events`, `registrations`, `registration_members`, `seed_imports`, `schema_migrations`).
- Idempotent CSV seed importer (`python -m app.seed`) using `pg_advisory_xact_lock` and `seed_imports`.
- Passwordless demo authentication (`GET /auth/users`, `POST /auth/login`, `GET /auth/me`) with `HS256` JWT tokens (`PyJWT`) and DB-backed role dependencies (`get_current_user`, `require_participant`, `require_organiser`).
- Participant directory (`GET /participants`, participant-only, no emails) and read-only event catalogue (`GET /events`, `GET /events/{event_id}`).

### Phase 2 — Registration-to-Check-In Flow
- Additive migrations (`python -m app.migrate`) adding `cancelled_at`, `checked_in_by`, and partial unique index `uq_registrations_active_event_leader` without deleting existing rows.
- Participant registration (`POST /registrations`): row-level `SELECT ... FOR UPDATE` locks on `Event` and sorted `User` rows, team size validation, captain auto-inclusion, duplicate/cross-team prevention, full-event rejection, and strict schedule overlap checks (`existing_start < new_end AND existing_end > new_start`) for every team member.
- My Registrations & tickets (`GET /registrations/my`, `GET /registrations/{registration_id}`) and captain-only atomic cancellation (`POST /registrations/{registration_id}/cancel`, blocked after check-in with `409 CANCEL_AFTER_CHECKIN`).
- Organiser Check-In Desk (`GET /organiser/events/{event_id}/registrations`, `POST /organiser/events/{event_id}/check-in`).

### Phase 3 — Organiser Management, AI Writer, FestBot & My Fest Planner
- **Organiser Event Management:** `GET /organiser/events`, `POST /organiser/events`, `PUT /organiser/events/{event_id}` (prevents reducing capacity below active registrations, invalidating active team sizes, or creating participant schedule conflicts), and `GET /organiser/events/{event_id}/export` (formula-injection-protected CSV export).
- **AI Event-Description Writer:** `POST /organiser/events/generate-description` using Gemini (`GEMINI_API_KEY`) with strict timeout and clearly labelled template fallback; drafts are never saved until explicit event submit.
- **Grounded FestBot:** `POST /assistant/chat` (rate-limited, 500-char bounded, untrusted-input isolated, strictly restricted to the authenticated user's own registrations) with Gemini + deterministic DB-backed fallback.
- **My Fest Planner (USP):** `POST /planner/suggest` using deterministic Weighted Interval Scheduling DP per day to suggest open, pairwise non-overlapping events around active bookings with explicit team eligibility and explanations.

---

## Environment Variables

Copy `.env.example` to `.env`:

| Variable | Required | Description |
| --- | --- | --- |
| `DATABASE_URL` | Yes | PostgreSQL URL (`postgres://` and `postgresql://` auto-normalize to `postgresql+psycopg://`). |
| `TEST_DATABASE_URL` | For tests | Dedicated PostgreSQL URL used only by `pytest` (never equal to `DATABASE_URL`). |
| `JWT_SECRET` | Yes | Signing secret for `HS256` tokens (32+ chars recommended). |
| `ACCESS_TOKEN_EXPIRE_MINUTES` | No (default `120`) | Access token lifetime in minutes. |
| `FRONTEND_ORIGINS` | No | Comma-separated CORS origins (wildcard `*` rejected). |
| `DATA_DIR` | No | Optional CSV directory override (defaults to `backend/data`). |
| `GEMINI_API_KEY` | No | Optional Gemini API key. If omitted or failing, AI Writer and FestBot fall back cleanly. |
| `GEMINI_MODEL` | No (default `gemini-2.5-flash`) | Gemini model name. |
| `AI_TIMEOUT_SECONDS` | No (default `10.0`) | HTTP timeout for Gemini API calls. |

---

## Local Commands

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env

# Initialize / migrate / seed PostgreSQL
python -m app.migrate
python -m app.seed

# Run development server
uvicorn app.main:app --reload --port 8000

# Run full test suite against TEST_DATABASE_URL
TEST_DATABASE_URL="postgresql+psycopg://postgres:password@localhost:5432/festflow_test" pytest -v
```

---

## Render Deployment

See [../render.yaml](../render.yaml) for the complete Render Blueprint (`rootDir: backend`):
- **Build Command:** `pip install -r requirements.txt`
- **Pre-Deploy / Setup:** `python -m app.migrate && python -m app.seed`
- **Start Command:** `uvicorn app.main:app --host 0.0.0.0 --port $PORT`
- **Health Check:** `/health`
