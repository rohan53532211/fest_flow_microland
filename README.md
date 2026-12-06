# FestFlow (`fest_flow_microland`)

Campus fest event management platform built with **React (Vite + JavaScript)**, **FastAPI (Python)**, and **PostgreSQL**.

## Repository Structure

- [backend/](backend/): FastAPI + SQLAlchemy 2.x + PostgreSQL backend (JWT demo auth, CSV seeding & migrations, event catalogue, solo/team registrations with row-level locking and clash checks, captain cancellation, and organiser check-in desk). See [backend/README.md](backend/README.md).
- [frontend/](frontend/): React + Vite frontend wired to `backend/` via `frontend/src/services/festService.js` (login, event catalogue, event details & team registration, My Registrations & tickets, and protected Organiser Check-In Desk).

## Quick Start (Full Stack)

### 1. Start the Backend (`backend/`)
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env
# Set DATABASE_URL, TEST_DATABASE_URL, and JWT_SECRET in .env
python -m app.seed
uvicorn app.main:app --reload --port 8000
```

### 2. Start the Frontend (`frontend/`)
```bash
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://127.0.0.1:8000/*`.

## Demo Walkthrough

1. **Log in:** Pick a participant (e.g. `Rahul Joshi (U14)`) or organiser (`Fest Admin (U01)`) on `/login`.
2. **Browse events:** Filter by search (name/venue), date, category, or open seats on `/participant/events`.
3. **Register & view ticket:** Open an event on `/participant/events/:eventId`, register solo or pick teammates for a team event, receive a ticket ID, and manage active/cancelled tickets in `/participant/registrations`.
4. **Cancel or check in:** Captains can cancel an entire registration (before check-in) to release capacity; organisers log in to `/organiser/check-in` to search registrations by ID/name and record one-time check-ins.

## Verification

- Backend tests: `cd backend && TEST_DATABASE_URL="..." pytest -v`
- Frontend production build: `cd frontend && npm run build`
