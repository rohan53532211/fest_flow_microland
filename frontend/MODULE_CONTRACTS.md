# FestFlow: Module Contracts (v0.3)

> **Status:** Integrated React frontend + FastAPI/PostgreSQL backend (`backend/`).

## 0. Running the app locally

The React frontend proxies `/api/*` directly to the FastAPI backend (`backend/`). You need **two terminals**:

```bash
# Terminal 1: FastAPI + PostgreSQL backend
cd backend
source .venv/bin/activate
python -m app.seed   # once against your PostgreSQL DATABASE_URL
uvicorn app.main:app --reload --port 8000

# Terminal 2: React dev server
cd frontend
npm install          # first time only
npm run dev          # http://localhost:5173 (proxies /api/* -> http://127.0.0.1:8000/*)
```

For production (e.g. Render Static Site), set `VITE_API_BASE_URL` to your deployed FastAPI URL.

## 1. Ownership

| Area | Owner | Files |
|---|---|---|
| Login & role selection, My Registrations, Event Catalogue, Event Details & registration UI, participant design system | **Member 1** | `frontend/src/pages/Login.jsx`, `EventCatalogue.jsx`, `EventDetails.jsx`, `MyRegistrations.jsx`, `frontend/src/components/**`, `frontend/src/styles/**` |
| Backend API, PostgreSQL models & migrations, capacity/clash engine, frontend service adapter | **Member 2** | `backend/**`, `frontend/src/services/festService.js`, `frontend/src/context/SessionContext.jsx` |
| Organiser Check-In Desk, AI Event Writer, FestBot | **Member 3 / Phase 2–3** | `frontend/src/pages/organiser/OrganiserCheckIn.jsx`, `frontend/src/components/layout/OrganiserLayout.jsx` |
| Shared files: **tell the team before changing** | All | `frontend/src/App.jsx` (routes), `frontend/src/context/SessionContext.jsx`, `frontend/src/styles/theme.css` (design tokens) |

## 2. The one rule

**UI code never does seat maths, clash checks or team-size checks.** Pages only call the functions exported from
`frontend/src/services/festService.js`, which talks directly to the FastAPI backend with Bearer JWT authentication.

```
React page ──► festService.js ──fetch /api──► Vite proxy ──► FastAPI (backend/) ──► PostgreSQL
```

## 3. FastAPI endpoints used (`backend/app/routes/`)

The bridge contains no rules. Each route calls one `backend.py` function and returns its result as JSON.

| Method & path | Calls |
|---|---|
| `GET /api/users` | `get_users()` |
| `GET /api/events` | `get_events()` |
| `GET /api/events/<event_id>` | `get_event(event_id)` (`null` if missing) |
| `GET /api/users/<user_id>/registrations` | `get_my_registrations(user_id)` |
| `POST /api/registrations` `{event_id, user_id, members, team_name}` | `register(...)` |
| `POST /api/registrations/<ticket_id>/cancel` `{user_id}` | `cancel(ticket_id, user_id)` |

Organiser functions (`create_event`, `update_event`, `check_in`, `get_attendance`) are **not exposed**. Member 2's
`INTEGRATION.md` says they are trusted in-process calls with no authentication of their own. If Member 3 builds the
organiser area in React, we need to agree on how to protect those routes before adding them. The bridge listens on
`127.0.0.1` only.

## 4. Data shapes the UI uses

`festService.js` converts engine rows into these:

```js
// User      ← users row
{ id: 'U03', name: 'Ananya Sharma', email: '…', role: 'participant' | 'organiser' }

// Event     ← get_events() row
{
  id: 'EV01', name: 'CodeSprint 6-Hour Hackathon', category: 'Technical', description: '',
  date: '2027-02-12', startTime: '10:00', endTime: '16:00', venue: 'Lecture Hall Complex',
  fee: 200,                 // fee_inr
  capacity: 60,
  seatsAvailable: 57,       // seats_left, calculated by the engine (counts PEOPLE, not teams)
  minTeamSize: 2, maxTeamSize: 4
}

// Registration ← get_my_registrations() row
{
  id: 'R008', ticketId: 'R008',        // the engine uses registration_id as the ticket ID
  eventId: 'EV01', userId: 'U10',      // userId = ticket owner (team leader)
  teamName: 'Null Pointers',
  teamMemberIds: ['U11', 'U12'],       // OTHER members (the engine's team_member_ids includes the leader)
  status: 'confirmed' | 'cancelled' | 'attended',   // active / cancelled / checked_in = 1
  createdAt: '2027-01-22'
}
```

## 5. Service functions (`frontend/src/services/festService.js`)

| Function | Returns |
|---|---|
| `getUsers()` | `User[]` |
| `getEvents()` | `Event[]` |
| `getEventById(eventId)` | `Event \| null` |
| `getRegistrationsForUser(userId)` | `Registration[]` where the user is the leader **or** a team member |
| `registerForEvent({ eventId, userId, teamMemberIds, teamName })` | `{ success: true, registration }` or `{ success: false, error }` |
| `cancelRegistration({ registrationId, userId })` | `{ success: true }` or `{ success: false, error }` |
| `subscribe(callback)` | `unsubscribe()`. Fires after our own register/cancel, every 15 s while the tab is visible, and when the tab regains focus (to pick up organiser edits) |

`error` is the engine's `message`, **shown to the user exactly as written**, e.g. `Schedule clash with Cloud 101 Workshop`.
Network problems throw an `Error`, and pages show it in their error state.

## 6. Session and routes

`SessionContext` stores the logged-in user's id in `localStorage` (`festflow.session.userId`), so refreshing keeps
you signed in. `RequireRole` keeps organisers out of participant pages and vice versa (as `INTEGRATION.md` asks).

| Path | Screen | Owner |
|---|---|---|
| `/login` | Login & role selection | M1 |
| `/participant/events` | Event Catalogue | M1 |
| `/participant/events/:eventId` | Event Details & registration | M1 |
| `/participant/registrations` | My Registrations | M1 |
| `/organiser/*` | Organiser area | M3 |

## 7. Design tokens

Colours, radii, shadows and fonts are CSS variables in `frontend/src/styles/theme.css`. Member 3: please reuse them
and the shared components (`StatusBadge`, `StatCard`, `EmptyState`, `LoadingState`, `Alert`) so the organiser screens match.

## 8. Notes for Member 2

1. `test_backend.py` passes, but on Windows it then crashes while deleting the temp folder: `connect()` connections are
   never closed (`with sqlite3.connect()` commits but does not close), so the `.db` file stays locked. Closing the
   connection (e.g. `contextlib.closing`) would fix it, and it also matters for a long-running server.
2. The data pack has no event descriptions; the UI shows a fallback until organisers add one.
