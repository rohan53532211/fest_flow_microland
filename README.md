# FestFlow (`fest_flow_microland`)

**FestFlow** is a web app for running a college fest. Participants browse events, register alone or as a team and
keep their tickets in one place. Organisers create and edit events, export registrations and check people in at the
door. An AI writer drafts event descriptions, **FestBot** answers questions about the fest, and **My Fest Planner**
suggests a clash-free schedule.

Built with **React 19 (Vite)**, **FastAPI (Python)** and **PostgreSQL**.

> **App URL (local):** [http://localhost:5173/login](http://localhost:5173/login)
>
> Works on your machine once the backend and frontend are running (see [Quick Start](#quick-start-local-development)).
>
> Demo sign-in: pick **Rahul Joshi (U14)** for the participant view or **Fest Admin (U01)** for the organiser view; no password needed.

---

## Features

| For participants | For organisers |
|---|---|
| Sign in by picking a demo profile (JWT session, survives refresh) | Manage Events: create / edit events, capacity and team rules |
| Event Catalogue: search by name or venue, filter by date, category and open places, grouped by fest day | AI Event-Description Writer (Gemini, with a safe template fallback) |
| Event Details: solo or team registration with a member picker | Export registrations as CSV (formula-safe) |
| Live seat / team-slot meter; full events clearly marked | Check-In Desk: search by name, team or ticket ID and record a one-time check-in |
| Clash, capacity and team-size errors shown exactly as the backend words them | Live counts: active, checked in, cancelled, remaining slots |
| My Registrations: tickets, team members, captain-only cancellation | |
| My Fest Planner and FestBot | |

All business rules (capacity, time clashes, team sizes, ticket IDs) live in the **backend**. The frontend never
recalculates them; it shows what the API returns.

---

## How it fits together

```
Browser (React app, frontend/)
   │  every page calls frontend/src/services/festService.js
   ▼
fetch /api/...  ──►  Vite dev proxy (or VITE_API_BASE_URL in production)
   ▼
FastAPI (backend/app)  ──►  PostgreSQL
   (JWT auth, registration rules, organiser tools, FestBot, planner)
```

---

## Registration rules (enforced by the backend)

| Rule | How it works |
|---|---|
| Capacity | Solo events count **seats** (one per person). Team events count **team slots** (one per registered team). Full events reject new registrations. |
| Team size | Each event has a minimum and maximum team size; the count **includes the captain**. |
| Time clashes | A registration is rejected if **any** team member already has an active registration whose time overlaps. The error names the person and the clashing event. |
| One registration per event | A person can't be registered for the same event twice (as captain or member). |
| Cancellation | Only the team captain (or the solo registrant) can cancel; cancelling frees the slot immediately. |
| Tickets | Each registration gets a ticket ID (e.g. `R-5A446A99`) that the Check-In Desk uses; check-in is one-time. |

---

## Repository map

| Path | What it is |
|---|---|
| [backend/](backend/) | **The app's API.** FastAPI + SQLAlchemy 2.x + PostgreSQL: JWT demo auth, CSV seeding & additive migrations, event catalogue, solo/team registrations with row-level locking and clash checks, captain cancellation, organiser event management + CSV export + check-in, AI writer, FestBot and My Fest Planner. See [backend/README.md](backend/README.md). |
| [frontend/](frontend/) | **The web app** (React + Vite). Explained file by file below. |
| [render.yaml](render.yaml) | Render Blueprint: PostgreSQL + FastAPI web service (`backend/`) + React static site (`frontend/`). |
| [backend-festbot/](backend-festbot/) | Earlier Python + SQLite prototype of the engine and FestBot. Kept for reference; **the web app does not use it.** |
| `events.csv`, `users.csv`, `registrations.csv`, `README.txt` | The official data pack: 15 events over 3 days, 2 organisers + 18 participants, 9 starting registrations. The backend seeds from its own copy in `backend/data/`. |

### Backend at a glance (`backend/app/`)

| File | Purpose |
|---|---|
| `main.py` | Creates the FastAPI app, CORS, `/health`, mounts the routers |
| `config.py`, `database.py` | Settings from environment variables; SQLAlchemy engine and sessions |
| `models.py`, `schemas.py` | Database tables; request/response shapes |
| `migrate.py`, `migrations.py`, `seed.py` | Create/upgrade tables; import the CSV data pack once |
| `routes/auth.py` | `GET /auth/users`, `POST /auth/login`, `GET /auth/me` |
| `routes/events.py`, `routes/participants.py` | Event list/details; participant list for team pickers |
| `routes/registrations.py` | Register, my registrations, cancel (all capacity/clash/team rules) |
| `routes/organiser.py` | Create/edit events, AI description, CSV export, registrations list, check-in |
| `routes/assistant.py`, `ai.py` | FestBot (`POST /assistant/chat`) and the Gemini calls + fallbacks |
| `routes/planner.py`, `planner.py` | My Fest Planner (`POST /planner/suggest`) |

### Frontend file guide (`frontend/`)

| Path | Purpose |
|---|---|
| `index.html`, `public/favicon.svg` | Page shell and icon |
| `vite.config.js` | Dev server; proxies `/api/*` to FastAPI on `127.0.0.1:8000` |
| `.env.example` | `VITE_API_BASE_URL` for production builds |
| `MODULE_CONTRACTS.md` | Team contract: endpoints, data shapes, service functions, routes, ownership |
| `src/main.jsx`, `src/App.jsx` | Entry point and all routes (participant + organiser), wrapped in an error boundary |
| `src/services/festService.js` | **The only file that talks to the backend.** Adds the JWT, converts API fields into UI shapes, turns errors into friendly messages, auto-refreshes every 15 s |
| `src/context/SessionContext.jsx` | Who is signed in: stores the JWT, restores it via `/auth/me`, logs out on `401` |
| `src/hooks/useServiceData.js` | Loads data for a page, refreshes it after changes, keeps the last good data if a refresh fails, offers `reload()` for "Try again" |
| **Pages** (`src/pages/`) | |
| `Login.jsx` | Profile picker and sign-in |
| `EventCatalogue.jsx` | Search, filters, events grouped by fest day, skeleton loading |
| `EventDetails.jsx` | Event hero, info tiles and the registration panel |
| `MyRegistrations.jsx` | Ticket cards with tabs (All / Upcoming / Attended / Cancelled) and captain-only cancellation |
| `MyFestPlanner.jsx`, `FestBot.jsx` | Clash-free schedule suggestions; chat assistant |
| `organiser/OrganiserEvents.jsx`, `organiser/OrganiserCheckIn.jsx` | Organiser dashboard and check-in desk |
| **Components** (`src/components/`) | |
| `layout/` | `Navbar`, `Sidebar`, `ParticipantLayout`, `OrganiserLayout`, `RequireRole` (keeps each role in its own area), `ErrorBoundary` |
| `events/` | `EventCard`, `EventCardSkeleton`, `FilterPanel`, `SeatMeter`, `EventHero`, `EventInfoGrid` |
| `registration/` | `RegistrationPanel` (form / confirmation / already registered / closed), `RegistrationTypeToggle`, `TeamMemberPicker`, `RegistrationConfirmation`, `RegistrationCard` |
| `ui/` | Shared building blocks: `Alert`, `StatusBadge`, `StatCard`, `EmptyState`, `ErrorState`, `LoadingState`, `RetryButton`, `SearchBar`, `CategoryPill`, `DateTile`, `TicketBox`, `Logo` |
| `src/utils/` | `eventFilters.js` (search/filter/group), `format.js` (dates, fees, team sizes, "seats" vs "team slots"), `categories.js` (category colours/icons) |
| `src/styles/` | `theme.css` (design tokens: navy/purple palette, violet + orange accents), `base.css`, `components.css`, `layout.css`, and one file per page in `pages/`; `global.css` imports them in order |
| `tests/` | `npm test`: filters, formatting and the API adapter, run with Node's built-in test runner (no extra packages) |

---

## Team

| Member | Name | Contribution |
|---|---|---|
| Member 1 | **Shantanu** | Participant web app: Login, Event Catalogue, Event Details & registration UI, My Registrations; design system, component structure, loading/error states, frontend tests |
| Member 2 | **Rohan** | FastAPI + PostgreSQL backend (auth, registration engine, organiser APIs), frontend ↔ API integration, organiser pages, AI writer, FestBot, My Fest Planner, Render deployment config |
| Member 3 | **Roushan** | Original Python + SQLite registration engine and FestBot prototype (`backend-festbot/`) |

---

## Quick Start (Local Development)

### 0. Prerequisites

- **Python 3.10+**
- **Node.js 20.19+** (required by Vite 8) and npm
- **PostgreSQL** running locally, with an empty database for the app:

```bash
createdb festflow            # or, in psql:  CREATE DATABASE festflow;
```

### 1. Backend Setup (`backend/`)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate          # Windows (PowerShell): .venv\Scripts\Activate.ps1
pip install -r requirements.txt
cp .env.example .env               # Windows: copy .env.example .env
# Edit .env: set DATABASE_URL (pointing at the festflow database), TEST_DATABASE_URL,
# and JWT_SECRET (use a long random string)
```

Run migrations and initial CSV seed once:

```bash
python -m app.migrate
python -m app.seed
```

Start the FastAPI server:

```bash
uvicorn app.main:app --reload --port 8000
```

Check it is up: http://127.0.0.1:8000/health should return `{"status":"ok","database":"connected"}`.

### 2. Frontend Setup (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

Open [http://localhost:5173/login](http://localhost:5173/login). Vite proxies `/api/*` directly to `http://127.0.0.1:8000/*`.

### 3. Tests & Build Checks

```bash
# Backend integration & unit tests (requires a separate TEST_DATABASE_URL)
cd backend
TEST_DATABASE_URL="postgresql+psycopg://postgres:password@localhost:5432/festflow_test" pytest -v

# Frontend unit tests and production bundle check
cd frontend
npm test
npm run build
```

---

## AI Provider Configuration & Fallback Behaviour

Both the organiser **AI Event-Description Writer** (`POST /organiser/events/generate-description`) and participant **Grounded FestBot** (`POST /assistant/chat`) optionally use Google Gemini via `GEMINI_API_KEY` (default model `GEMINI_MODEL=gemini-2.5-flash`, timeout `AI_TIMEOUT_SECONDS=10.0`).

- **When `GEMINI_API_KEY` is unset or the provider times out / fails:**
  - **Event Description Writer** returns a clearly labelled deterministic template draft built strictly from the entered event fields, placed in an editable textarea and only saved when the organiser explicitly submits the form.
  - **FestBot** returns a clearly labelled database-backed response answering supported queries (event timings, venues, categories, fees, open seats, team sizes, and the authenticated user's own registrations) from live PostgreSQL records.
- **My Fest Planner** (`POST /planner/suggest`) uses a deterministic Weighted Interval Scheduling algorithm and works with zero AI credentials.

---

## Demo Script

1. **Participant Flow:**
   - Log in as `Rahul Joshi (U14)` on `/login`.
   - Browse events on `/participant/events`; filter by category/date/open seats.
   - Open `CodeSprint 6-Hour Hackathon (EV01)` and register a team with `U15` & `U16` (or verify `Cloud 101 Workshop (EV11)` rejects registration as full, and adding `Pooja Kulkarni (U11)` to an overlapping event triggers a schedule conflict naming `CodeSprint 6-Hour Hackathon`).
   - View the ticket on `/participant/registrations` and cancel as captain to see capacity restored.
2. **My Fest Planner (USP):**
   - Open `/participant/planner`, pick preferred categories/days/window or toggle solo/free filters, and click **Suggest clash-free schedule**.
   - Review confirmed bookings vs clearly badged **Suggested** events with reasons and team-requirement notes, then click **View & register** to book normally.
3. **Grounded FestBot:**
   - Open `/participant/assistant`, ask *"What are my active registrations?"* or *"How many seats are left in EV11?"*, and click the linked event cards.
4. **Organiser Flow:**
   - Log out and sign in as `Fest Admin (U01)` -> lands on `/organiser/events`.
   - Click **New event**, enter details, click **Generate description**, review/edit the draft, and submit **Create event**.
   - Click **Export CSV** on `EV01` to download `EV01_registrations.csv` (formula-safe), then click **Check-in** -> `/organiser/check-in` to search by name or ID and record a one-time check-in.

---

## Deployment Readiness (Render)

1. Push to GitHub and deploy using [render.yaml](render.yaml) (or create the PostgreSQL database, `festflow-api` web service with `rootDir: backend`, and `festflow-ui` static site with `rootDir: frontend`).
2. Set on `festflow-api`: `DATABASE_URL`, `JWT_SECRET`, `FRONTEND_ORIGINS=https://<your-frontend>.onrender.com`, and optionally `GEMINI_API_KEY`.
3. Set on `festflow-ui`: `VITE_API_BASE_URL=https://<your-backend>.onrender.com`.
4. Ensure `/* -> /index.html` rewrite is configured on the Render Static Site for React Router deep links.

---

## Known Limitations

- **Demo authentication:** Passwordless user selection (`POST /auth/login` with `user_id`) is designed for hackathon demonstration, not production identity verification.
- **In-memory FestBot rate limit:** Rate limiting (`20` requests / `60s` per user) is process-local in memory rather than distributed across multiple replicas.
- **Live Gemini API calls:** Automated tests mock HTTP responses to Gemini and test fallback paths; live Gemini responses depend on supplying a valid `GEMINI_API_KEY` at runtime.
