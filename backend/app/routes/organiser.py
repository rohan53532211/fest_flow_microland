"""Organiser dashboard, event management, AI description writer, CSV export, and check-in routes."""

from __future__ import annotations

import csv
import io
import re
from datetime import datetime, timezone
from typing import Literal
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Response, status
from sqlalchemy import and_, case, func, select
from sqlalchemy.orm import Session, selectinload

from app.ai import generate_event_description
from app.config import Settings, get_settings
from app.database import get_db
from app.dependencies import require_organiser
from app.models import Event, Registration, RegistrationMember, User
from app.schemas import (
    CheckInRequest,
    EventCreateRequest,
    EventDescriptionGenerateRequest,
    EventDescriptionGenerateResponse,
    EventUpdateRequest,
    OrganiserEventListResponse,
    OrganiserEventOut,
    OrganiserEventRegistrationsResponse,
    OrganiserRegistrationOut,
    ParticipantSummary,
    RegistrationEventSummary,
)

router = APIRouter(prefix="/organiser", tags=["organiser"])

_FORMULA_PREFIXES = ("=", "+", "-", "@", "\t", "\r")


def sanitize_csv_cell(value: object) -> str:
    """Neutralize spreadsheet formula injection on exported CSV cells."""
    if value is None:
        return ""
    text = str(value)
    if not text:
        return ""
    if text[0] in _FORMULA_PREFIXES or text.lstrip().startswith(("=", "+", "-", "@")):
        return f"'{text}"
    return text


def _error(status_code: int, code: str, message: str) -> HTTPException:
    return HTTPException(
        status_code=status_code,
        detail={"code": code, "message": message},
    )


def _to_event_summary(event: Event) -> RegistrationEventSummary:
    return RegistrationEventSummary(
        event_id=event.event_id,
        event_name=event.event_name,
        category=event.category,
        date=event.date,
        start_time=event.start_time,
        end_time=event.end_time,
        venue=event.venue,
        capacity=event.capacity,
        team_size_min=event.team_size_min,
        team_size_max=event.team_size_max,
        fee_inr=event.fee_inr,
        capacity_unit="participant" if event.team_size_max == 1 else "team",
    )


def _to_organiser_event_out(
    event: Event,
    registration_count: int,
    checked_in_count: int,
    cancelled_count: int,
) -> OrganiserEventOut:
    seats_left = max(event.capacity - registration_count, 0)
    return OrganiserEventOut(
        event_id=event.event_id,
        event_name=event.event_name,
        category=event.category,
        date=event.date,
        start_time=event.start_time,
        end_time=event.end_time,
        venue=event.venue,
        capacity=event.capacity,
        team_size_min=event.team_size_min,
        team_size_max=event.team_size_max,
        fee_inr=event.fee_inr,
        description=event.description,
        social_post=event.social_post,
        created_at=event.created_at,
        registration_count=registration_count,
        seats_left=seats_left,
        is_full=seats_left == 0,
        capacity_unit="participant" if event.team_size_max == 1 else "team",
        checked_in_count=checked_in_count,
        cancelled_count=cancelled_count,
    )


def _load_organiser_event_out(db: Session, event_id: str) -> OrganiserEventOut:
    row = db.execute(
        select(
            Event,
            func.count(case((Registration.status == "active", 1))).label("registration_count"),
            func.count(
                case(
                    (
                        (Registration.status == "active")
                        & (Registration.checked_in_at.is_not(None)),
                        1,
                    )
                )
            ).label("checked_in_count"),
            func.count(case((Registration.status == "cancelled", 1))).label("cancelled_count"),
        )
        .outerjoin(Registration, Registration.event_id == Event.event_id)
        .where(Event.event_id == event_id)
        .group_by(Event.event_id)
    ).one()
    ev, reg_count, checked_count, cancelled_count = row
    return _to_organiser_event_out(
        ev,
        int(reg_count or 0),
        int(checked_count or 0),
        int(cancelled_count or 0),
    )


def _next_event_id(db: Session) -> str:
    existing_ids = set(db.scalars(select(Event.event_id)).all())
    max_num = 0
    for eid in existing_ids:
        match = re.fullmatch(r"EV(\d+)", eid)
        if match:
            max_num = max(max_num, int(match.group(1)))
    candidate = f"EV{max_num + 1:02d}"
    if candidate not in existing_ids:
        return candidate
    return f"EV-{uuid4().hex[:6].upper()}"


def _to_organiser_registration_out(registration: Registration) -> OrganiserRegistrationOut:
    sorted_members = sorted(
        (m.user for m in registration.members),
        key=lambda u: (0 if u.user_id == registration.user_id else 1, u.user_id),
    )
    return OrganiserRegistrationOut(
        registration_id=registration.registration_id,
        ticket_id=registration.registration_id,
        event_id=registration.event_id,
        user_id=registration.user_id,
        leader_name=registration.leader.name,
        team_name=registration.team_name,
        members=[
            ParticipantSummary(user_id=member.user_id, name=member.name)
            for member in sorted_members
        ],
        registered_on=registration.registered_on,
        status=registration.status,  # type: ignore[arg-type]
        is_checked_in=registration.checked_in_at is not None,
        checked_in_at=registration.checked_in_at,
        checked_in_by=registration.checked_in_by,
        cancelled_at=registration.cancelled_at,
    )


@router.get("/events", response_model=OrganiserEventListResponse)
def list_organiser_events(
    _current_user: User = Depends(require_organiser),
    db: Session = Depends(get_db),
) -> OrganiserEventListResponse:
    """List all events with live active, seat, check-in, and cancellation counts."""
    stmt = (
        select(
            Event,
            func.count(case((Registration.status == "active", 1))).label("registration_count"),
            func.count(
                case(
                    (
                        (Registration.status == "active")
                        & (Registration.checked_in_at.is_not(None)),
                        1,
                    )
                )
            ).label("checked_in_count"),
            func.count(case((Registration.status == "cancelled", 1))).label("cancelled_count"),
        )
        .outerjoin(Registration, Registration.event_id == Event.event_id)
        .group_by(Event.event_id)
        .order_by(Event.date.asc(), Event.start_time.asc(), Event.event_id.asc())
    )
    rows = db.execute(stmt).all()
    items = [
        _to_organiser_event_out(
            ev,
            int(reg_count or 0),
            int(checked_count or 0),
            int(cancelled_count or 0),
        )
        for ev, reg_count, checked_count, cancelled_count in rows
    ]
    return OrganiserEventListResponse(items=items, total=len(items))


@router.post("/events", response_model=OrganiserEventOut, status_code=status.HTTP_201_CREATED)
def create_event(
    payload: EventCreateRequest,
    _current_user: User = Depends(require_organiser),
    db: Session = Depends(get_db),
) -> OrganiserEventOut:
    """Create a new campus fest event."""
    if payload.event_id:
        existing = db.get(Event, payload.event_id)
        if existing is not None:
            raise _error(
                status.HTTP_409_CONFLICT,
                "EVENT_ALREADY_EXISTS",
                f"Event ID '{payload.event_id}' already exists.",
            )
        event_id = payload.event_id
    else:
        event_id = _next_event_id(db)

    event = Event(
        event_id=event_id,
        event_name=payload.event_name,
        category=payload.category,
        date=payload.date,
        start_time=payload.start_time,
        end_time=payload.end_time,
        venue=payload.venue,
        capacity=payload.capacity,
        team_size_min=payload.team_size_min,
        team_size_max=payload.team_size_max,
        fee_inr=payload.fee_inr,
        description=payload.description,
        social_post=payload.social_post,
    )
    db.add(event)
    db.commit()
    return _load_organiser_event_out(db, event_id)


@router.put("/events/{event_id}", response_model=OrganiserEventOut)
def update_event(
    event_id: str,
    payload: EventUpdateRequest,
    _current_user: User = Depends(require_organiser),
    db: Session = Depends(get_db),
) -> OrganiserEventOut:
    """Edit an existing event while protecting active registrations from invalidation or clashes."""
    event = db.scalars(
        select(Event).where(Event.event_id == event_id).with_for_update()
    ).one_or_none()
    if event is None:
        raise _error(status.HTTP_404_NOT_FOUND, "EVENT_NOT_FOUND", "Event not found.")

    active_count = (
        db.scalar(
            select(func.count(Registration.registration_id)).where(
                Registration.event_id == event_id,
                Registration.status == "active",
            )
        )
        or 0
    )
    if payload.capacity < active_count:
        raise _error(
            status.HTTP_409_CONFLICT,
            "CAPACITY_TOO_LOW",
            (
                f"Cannot reduce capacity to {payload.capacity}: "
                f"{active_count} active registration(s) already exist."
            ),
        )

    member_counts = db.execute(
        select(
            Registration.registration_id,
            func.count(RegistrationMember.user_id).label("member_count"),
        )
        .join(RegistrationMember, RegistrationMember.registration_id == Registration.registration_id)
        .where(
            Registration.event_id == event_id,
            Registration.status == "active",
        )
        .group_by(Registration.registration_id)
        .order_by(Registration.registration_id.asc())
    ).all()
    for reg_id, count in member_counts:
        if count < payload.team_size_min or count > payload.team_size_max:
            raise _error(
                status.HTTP_409_CONFLICT,
                "INVALIDATES_REGISTRATIONS",
                (
                    f"Cannot change team size to {payload.team_size_min}–{payload.team_size_max}: "
                    f"active registration {reg_id} has {count} member(s)."
                ),
            )

    schedule_changed = (
        payload.date != event.date
        or payload.start_time != event.start_time
        or payload.end_time != event.end_time
    )
    if schedule_changed and active_count > 0:
        active_member_ids = select(RegistrationMember.user_id).join(
            Registration,
            Registration.registration_id == RegistrationMember.registration_id,
        ).where(
            Registration.event_id == event_id,
            Registration.status == "active",
        )

        conflict = db.execute(
            select(User.name, Event.event_name, Event.date, Event.start_time, Event.end_time)
            .join(RegistrationMember, RegistrationMember.user_id == User.user_id)
            .join(Registration, Registration.registration_id == RegistrationMember.registration_id)
            .join(Event, Event.event_id == Registration.event_id)
            .where(
                RegistrationMember.user_id.in_(active_member_ids),
                Registration.status == "active",
                Registration.event_id != event_id,
                Event.date == payload.date,
                Event.start_time < payload.end_time,
                Event.end_time > payload.start_time,
            )
            .order_by(User.user_id.asc(), Event.start_time.asc())
            .limit(1)
        ).one_or_none()
        if conflict is not None:
            user_name, other_name, other_date, other_start, other_end = conflict
            raise _error(
                status.HTTP_409_CONFLICT,
                "SCHEDULE_CONFLICT",
                (
                    f"Cannot reschedule to {payload.date.isoformat()} "
                    f"{payload.start_time.strftime('%H:%M')}–{payload.end_time.strftime('%H:%M')}: "
                    f"{user_name} has an active registration for {other_name} "
                    f"({other_start.strftime('%H:%M')}–{other_end.strftime('%H:%M')} on {other_date.isoformat()})."
                ),
            )

    event.event_name = payload.event_name
    event.category = payload.category
    event.date = payload.date
    event.start_time = payload.start_time
    event.end_time = payload.end_time
    event.venue = payload.venue
    event.capacity = payload.capacity
    event.team_size_min = payload.team_size_min
    event.team_size_max = payload.team_size_max
    event.fee_inr = payload.fee_inr
    event.description = payload.description
    event.social_post = payload.social_post

    db.commit()
    return _load_organiser_event_out(db, event_id)


@router.post("/events/generate-description", response_model=EventDescriptionGenerateResponse)
def generate_description_draft(
    payload: EventDescriptionGenerateRequest,
    _current_user: User = Depends(require_organiser),
    settings: Settings = Depends(get_settings),
) -> EventDescriptionGenerateResponse:
    """Draft an event description from supplied details without saving to the database."""
    event_data = {
        "event_name": payload.event_name,
        "category": payload.category,
        "date": payload.date.isoformat(),
        "start_time": payload.start_time.strftime("%H:%M"),
        "end_time": payload.end_time.strftime("%H:%M"),
        "venue": payload.venue,
        "capacity": payload.capacity,
        "team_size_min": payload.team_size_min,
        "team_size_max": payload.team_size_max,
        "fee_inr": str(payload.fee_inr),
    }
    if payload.notes and payload.notes.strip():
        event_data["notes"] = payload.notes.strip()

    result = generate_event_description(event_data=event_data, settings=settings)
    return EventDescriptionGenerateResponse(
        description=result.text,
        source=result.source,  # type: ignore[arg-type]
        model=result.model,
        notice=result.notice,
    )


@router.get("/events/{event_id}/export")
def export_event_registrations_csv(
    event_id: str,
    _current_user: User = Depends(require_organiser),
    db: Session = Depends(get_db),
) -> Response:
    """Export an event's registrations as a formula-safe CSV file."""
    event = db.get(Event, event_id)
    if event is None:
        raise _error(status.HTTP_404_NOT_FOUND, "EVENT_NOT_FOUND", "Event not found.")

    registrations = db.scalars(
        select(Registration)
        .options(
            selectinload(Registration.leader),
            selectinload(Registration.members).selectinload(RegistrationMember.user),
        )
        .where(Registration.event_id == event_id)
        .order_by(
            case((Registration.status == "active", 0), else_=1),
            Registration.registration_id.asc(),
        )
    ).all()

    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(
        [
            "registration_id",
            "event_id",
            "event_name",
            "status",
            "captain_id",
            "captain_name",
            "captain_email",
            "team_name",
            "member_ids",
            "member_names",
            "member_count",
            "registered_on",
            "checked_in",
            "checked_in_at",
            "checked_in_by",
            "cancelled_at",
        ]
    )

    for reg in registrations:
        sorted_members = sorted(
            (m.user for m in reg.members),
            key=lambda u: (0 if u.user_id == reg.user_id else 1, u.user_id),
        )
        row = [
            reg.registration_id,
            event.event_id,
            event.event_name,
            reg.status,
            reg.user_id,
            reg.leader.name,
            reg.leader.email,
            reg.team_name or "",
            ";".join(m.user_id for m in sorted_members),
            "; ".join(m.name for m in sorted_members),
            len(sorted_members),
            reg.registered_on.isoformat(),
            "yes" if reg.checked_in_at is not None else "no",
            reg.checked_in_at.isoformat() if reg.checked_in_at is not None else "",
            reg.checked_in_by or "",
            reg.cancelled_at.isoformat() if reg.cancelled_at is not None else "",
        ]
        writer.writerow([sanitize_csv_cell(cell) for cell in row])

    safe_filename = re.sub(r"[^A-Za-z0-9_-]", "_", event_id)
    return Response(
        content=buf.getvalue(),
        media_type="text/csv; charset=utf-8",
        headers={
            "Content-Disposition": f'attachment; filename="{safe_filename}_registrations.csv"'
        },
    )


@router.get("/events/{event_id}/registrations", response_model=OrganiserEventRegistrationsResponse)
def list_event_registrations(
    event_id: str,
    q: str | None = Query(
        default=None,
        description="Search by registration ID, participant/member name, or team name",
    ),
    status_filter: Literal["active", "cancelled", "checked_in"] | None = Query(
        default=None,
        alias="status",
        description="Filter registrations by status",
    ),
    _current_user: User = Depends(require_organiser),
    db: Session = Depends(get_db),
) -> OrganiserEventRegistrationsResponse:
    """List registrations and DB-computed counts for an event's check-in desk."""
    event = db.get(Event, event_id)
    if event is None:
        raise _error(status.HTTP_404_NOT_FOUND, "EVENT_NOT_FOUND", "Event not found.")

    counts_row = db.execute(
        select(
            func.count(case((Registration.status == "active", 1))).label("registered_count"),
            func.count(
                case(
                    (
                        (Registration.status == "active")
                        & (Registration.checked_in_at.is_not(None)),
                        1,
                    )
                )
            ).label("checked_in_count"),
            func.count(case((Registration.status == "cancelled", 1))).label("cancelled_count"),
        ).where(Registration.event_id == event_id)
    ).one()

    registered_count = int(counts_row.registered_count or 0)
    checked_in_count = int(counts_row.checked_in_count or 0)
    cancelled_count = int(counts_row.cancelled_count or 0)
    seats_left = max(event.capacity - registered_count, 0)

    stmt = (
        select(Registration)
        .options(
            selectinload(Registration.leader),
            selectinload(Registration.members).selectinload(RegistrationMember.user),
        )
        .where(Registration.event_id == event_id)
        .order_by(
            case((Registration.status == "active", 0), else_=1),
            Registration.registration_id.asc(),
        )
    )

    if status_filter == "active":
        stmt = stmt.where(Registration.status == "active")
    elif status_filter == "cancelled":
        stmt = stmt.where(Registration.status == "cancelled")
    elif status_filter == "checked_in":
        stmt = stmt.where(
            Registration.status == "active",
            Registration.checked_in_at.is_not(None),
        )

    registrations = db.scalars(stmt).all()

    if q is not None and q.strip():
        needle = q.strip().lower()
        filtered: list[Registration] = []
        for reg in registrations:
            searchable_parts = [
                reg.registration_id.lower(),
                reg.leader.name.lower(),
                *(m.user.name.lower() for m in reg.members),
            ]
            if reg.team_name:
                searchable_parts.append(reg.team_name.lower())
            if any(needle in part for part in searchable_parts):
                filtered.append(reg)
        registrations = filtered

    items = [_to_organiser_registration_out(reg) for reg in registrations]
    return OrganiserEventRegistrationsResponse(
        event=_to_event_summary(event),
        registered_count=registered_count,
        checked_in_count=checked_in_count,
        cancelled_count=cancelled_count,
        seats_left=seats_left,
        items=items,
        total=len(items),
    )


@router.post("/events/{event_id}/check-in", response_model=OrganiserRegistrationOut)
def check_in_registration(
    event_id: str,
    payload: CheckInRequest,
    current_user: User = Depends(require_organiser),
    db: Session = Depends(get_db),
) -> OrganiserRegistrationOut:
    """Atomically check in a valid active registration belonging to the selected event."""
    event = db.get(Event, event_id)
    if event is None:
        raise _error(status.HTTP_404_NOT_FOUND, "EVENT_NOT_FOUND", "Event not found.")

    registration = db.scalars(
        select(Registration)
        .where(Registration.registration_id == payload.registration_id)
        .with_for_update()
    ).one_or_none()
    if registration is None:
        raise _error(
            status.HTTP_404_NOT_FOUND,
            "REGISTRATION_NOT_FOUND",
            "Registration not found.",
        )

    if registration.event_id != event_id:
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "EVENT_MISMATCH",
            (
                f"Registration '{registration.registration_id}' belongs to event "
                f"'{registration.event_id}', not '{event_id}'."
            ),
        )

    if registration.status == "cancelled":
        raise _error(
            status.HTTP_409_CONFLICT,
            "REGISTRATION_CANCELLED",
            "Cancelled registrations cannot be checked in.",
        )

    if registration.checked_in_at is not None:
        raise _error(
            status.HTTP_409_CONFLICT,
            "ALREADY_CHECKED_IN",
            f"Registration '{registration.registration_id}' is already checked in.",
        )

    registration.checked_in_at = datetime.now(timezone.utc)
    registration.checked_in_by = current_user.user_id
    db.commit()

    updated = db.scalars(
        select(Registration)
        .options(
            selectinload(Registration.leader),
            selectinload(Registration.members).selectinload(RegistrationMember.user),
        )
        .where(Registration.registration_id == registration.registration_id)
    ).one()
    return _to_organiser_registration_out(updated)
