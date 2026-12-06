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

### Frontend tests (no extra packages needed)

```bash
cd frontend
npm test     # filters, formatting, and festService ↔ FastAPI field mapping (node:test, fake fetch)
```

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

`festService.js` sends every request to `/api/...`; Vite strips `/api` and forwards it to FastAPI. Every route
except the two marked *public* needs the `Authorization: Bearer <JWT>` header, which `festService.js` adds.

| Method & path | Used by |
|---|---|
| `GET /auth/users` (*public*) | Login: profile list |
| `POST /auth/login` `{user_id}` (*public*) | Login: returns `{access_token, user}` |
| `GET /auth/me` | `SessionContext`: restores the session after a refresh |
| `GET /participants` | Team member picker |
| `GET /events`, `GET /events/{event_id}` | Catalogue, Event Details, Planner |
| `GET /registrations/my`, `GET /registrations/{id}` | My Registrations, Event Details |
| `POST /registrations` `{event_id, team_name, team_member_ids}` | Register (solo or team) |
| `POST /registrations/{id}/cancel` | Cancel (team captain only) |
| `GET/POST /organiser/events`, `PUT /organiser/events/{id}`, `POST /organiser/events/generate-description`, `GET /organiser/events/{id}/export` | Manage Events, AI Event Writer |
| `GET /organiser/events/{id}/registrations`, `POST /organiser/events/{id}/check-in` | Check-In Desk |
| `POST /assistant/chat` | FestBot |
| `POST /planner/suggest` | My Fest Planner |

Errors come back as `{"detail": {"code": "...", "message": "..."}}` with a real HTTP status (e.g. `409
SCHEDULE_CONFLICT`, `404`). A `401` clears the stored token and signs the user out.

## 4. Data shapes the UI uses

`festService.js` converts API rows into these:

```js
// User      ← /auth/users, /auth/me, /participants
{ id: 'U03', name: 'Ananya Sharma', email: '…', role: 'participant' | 'organiser' }

// Event     ← /events item
{
  id: 'EV01', name: 'CodeSprint 6-Hour Hackathon', category: 'Technical', description: '',
  date: '2027-02-12', startTime: '10:00', endTime: '16:00', venue: 'Lecture Hall Complex',
  fee: 200,                 // fee_inr
  capacity: 60,
  seatsAvailable: 59,       // seats_left, calculated by the backend
  capacityUnit: 'team',     // 'team': one slot per registered team; 'participant': one seat per person
  isFull: false,
  minTeamSize: 2, maxTeamSize: 4
}

// Registration ← /registrations/my item
{
  id: 'R008', ticketId: 'R008',
  eventId: 'EV01', userId: 'U10',      // userId = team captain
  leaderName: 'Siddharth Rao', isCaptain: false,
  teamName: 'Null Pointers',
  members: [{ id: 'U10', name: '…' }, …],
  teamMemberIds: ['U11', 'U12'],       // members other than the captain
  status: 'confirmed' | 'cancelled' | 'attended',   // active / cancelled / checked in
  isCheckedIn: false, checkedInAt: null,
  event: { … }                         // embedded event summary
}
```

The UI shows `capacityUnit` as wording only ("team slots left" vs "seats left"); it never recalculates seats.

## 5. Service functions (`frontend/src/services/festService.js`)

| Function | Returns |
|---|---|
| `getUsers()` | `User[]` (public) |
| `loginUser(userId)` / `getCurrentUser()` | `{ accessToken, user }` / `User` (used by `SessionContext`) |
| `getParticipants()` | `User[]` |
| `getEvents(filters?)` | `Event[]` |
| `getEventById(eventId)` | `Event \| null` (`null` on 404) |
| `getRegistrationsForUser()` | `Registration[]` for the signed-in user (captain **or** member) |
| `registerForEvent({ eventId, teamMemberIds, teamName })` | `{ success: true, registration }` or `{ success: false, code, error }` |
| `cancelRegistration({ registrationId })` | `{ success: true, registration }` or `{ success: false, code, error }` |
| `subscribe(callback)` | `unsubscribe()`. Fires after our own register/cancel, every 15 s while the tab is visible, and when the tab regains focus |

Organiser, FestBot and Planner functions are listed in the file itself. `error` is the backend's `message`,
**shown to the user exactly as written**. Network problems throw an `Error`, and pages show it in their error state.

## 6. Session and routes

`SessionContext` stores the JWT in `localStorage` (`festflow.session.token`) and checks it with `GET /auth/me` on
load, so refreshing keeps you signed in. `RequireRole` keeps organisers out of participant pages and vice versa.

| Path | Screen | Owner |
|---|---|---|
| `/login` | Login & role selection | M1 |
| `/participant/events` | Event Catalogue | M1 |
| `/participant/events/:eventId` | Event Details & registration | M1 |
| `/participant/registrations` | My Registrations | M1 |
| `/participant/planner` | My Fest Planner | M2/M3 |
| `/participant/assistant` | FestBot | M2/M3 |
| `/organiser/events` | Manage Events + AI Event Writer | M3 |
| `/organiser/check-in` | Check-In Desk | M3 |

## 7. Design tokens

Colours, radii, shadows and fonts are CSS variables in `frontend/src/styles/theme.css`. Member 3: please reuse them
and the shared components (`StatusBadge`, `StatCard`, `EmptyState`, `LoadingState`, `Alert`) so the organiser screens match.

## 8. Notes

1. `backend-festbot/` (Python + SQLite) is kept in the repo but the React app does not use it; FastAPI is the
   app's backend. Its `test_backend.py` also leaves SQLite connections open, which crashes cleanup on Windows.
2. The data pack has no event descriptions; the UI shows a fallback until organisers add one.
