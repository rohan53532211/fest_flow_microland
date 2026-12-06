# FestFlow (`fest_flow_microland`)

Campus fest event management platform built with **React (Vite + JavaScript)**, **FastAPI (Python)**, and **PostgreSQL**.

## Repository Structure

- [backend/](backend/): FastAPI + SQLAlchemy 2.x + PostgreSQL backend (JWT demo auth, CSV seeding & additive migrations, event catalogue, solo/team registrations with row-level locking and clash checks, captain cancellation, organiser event management + formula-safe CSV export + check-in desk, AI event-description writer, Grounded FestBot, and deterministic My Fest Planner).
- [frontend/](frontend/): React + Vite frontend wired to `backend/` via `frontend/src/services/festService.js`.
- [render.yaml](render.yaml): Render Blueprint for PostgreSQL + FastAPI web service (`backend/`) + React static site (`frontend/`).

---

## Quick Start (Local Development)

### 1. Backend Setup (`backend/`)

```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Edit .env: set DATABASE_URL, TEST_DATABASE_URL, and a 32+ char JWT_SECRET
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

### 2. Frontend Setup (`frontend/`)

```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` directly to `http://127.0.0.1:8000/*`.

### 3. Tests & Build Checks

```bash
# Backend integration & unit tests (requires a separate TEST_DATABASE_URL)
cd backend
TEST_DATABASE_URL="postgresql+psycopg://postgres:password@localhost:5432/festflow_test" pytest -v

# Frontend production bundle check
cd frontend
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
