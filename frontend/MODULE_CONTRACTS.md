# FestFlow: Module Contracts (v0.2)

> **Status:** Written by Member 1 (participant frontend) to match Member 2's engine on the `backend-festbot` branch
> (`backend.py`, `INTEGRATION.md`). Member 2 and Member 3: please review, and raise changes in the team chat.

## 0. Running the app locally

The React frontend talks to Member 2's Python engine through a small HTTP bridge. You need **two terminals**:

```bash
# Terminal 1: API bridge (Python standard library only, nothing to pip install)
cd frontend
npm run api          # http://127.0.0.1:8000, imports ../backend.py

# Terminal 2: React dev server
cd frontend
npm install          # first time only
npm run dev          # http://localhost:5173 (forwards /api/* to the bridge)
```

The bridge looks for `backend.py` in `backend-festbot/` (then the repo root), so merge the `backend-festbot`
branch first, or set `FESTFLOW_BACKEND_DIR` to the folder that contains `backend.py`.
The engine creates `festflow.db` from the CSV data pack on first run. To start again from the original data,
stop the bridge and delete `festflow.db`.

### Tests (no extra packages needed)

```bash
cd frontend
npm test              # JS unit tests: filters, formatting, engine ↔ UI field mapping (node:test)
npm run test:bridge   # API bridge tests against a fake backend.py (unittest)
cd ../backend-festbot && python test_backend.py   # Member 2's engine tests
```

## 1. Ownership

| Area | Owner | Files |
|---|---|---|
| Login & role selection, My Registrations, Event Catalogue, Event Details & registration UI, participant design system, frontend ↔ engine adapter | **Member 1** | `frontend/src/**` except `pages/organiser/`, plus `frontend/server/api_bridge.py` |
| Registration engine: capacity, clash detection, team rules, ticket IDs, persistence | **Member 2** | `backend-festbot/` (`backend.py`, `database.py`, `test_backend.py`, CSV data pack) |
| Organiser Dashboard, Check-in Desk, AI Event Writer, FestBot | **Member 3** | `frontend/src/pages/organiser/*` (replace `OrganiserPlaceholder.jsx`), `festbot.py` integration |
| Shared files: **tell the team before changing** | All | `frontend/src/App.jsx` (routes), `frontend/src/context/SessionContext.jsx`, `frontend/src/styles/theme.css` (design tokens) |

## 2. The one rule

**UI code never does seat maths, clash checks or team-size checks.** Pages only call the functions exported from
`frontend/src/services/festService.js`, which forwards to `backend.py` and translates field names. If the engine's
rules change, no page needs to change.

```
React page ──► festService.js ──fetch /api──► server/api_bridge.py ──import──► backend.py ──► SQLite
```

## 3. Bridge endpoints (`frontend/server/api_bridge.py`)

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
