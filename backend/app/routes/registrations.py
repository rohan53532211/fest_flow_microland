"""Participant registration, ticket view, and cancellation routes."""

from __future__ import annotations

from datetime import datetime, timezone
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import require_participant
from app.models import Event, Registration, RegistrationMember, User
from app.schemas import (
    ParticipantSummary,
    RegistrationCreateRequest,
    RegistrationEventSummary,
    RegistrationListResponse,
    RegistrationOut,
)

FEST_TIMEZONE = ZoneInfo("Asia/Kolkata")

router = APIRouter(prefix="/registrations", tags=["registrations"])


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


def _to_registration_out(
    registration: Registration,
    current_user_id: str,
) -> RegistrationOut:
    sorted_members = sorted(
        (m.user for m in registration.members),
        key=lambda u: (0 if u.user_id == registration.user_id else 1, u.user_id),
    )
    return RegistrationOut(
        registration_id=registration.registration_id,
        ticket_id=registration.registration_id,
        event_id=registration.event_id,
        user_id=registration.user_id,
        leader_name=registration.leader.name,
        is_captain=registration.user_id == current_user_id,
        team_name=registration.team_name,
        members=[
            ParticipantSummary(user_id=member.user_id, name=member.name)
            for member in sorted_members
        ],
        registered_on=registration.registered_on,
        status=registration.status,  # type: ignore[arg-type]
        is_checked_in=registration.checked_in_at is not None,
        checked_in_at=registration.checked_in_at,
        cancelled_at=registration.cancelled_at,
        event=_to_event_summary(registration.event),
    )


def _load_registration_full(db: Session, registration_id: str) -> Registration | None:
    stmt = (
        select(Registration)
        .options(
            selectinload(Registration.event),
            selectinload(Registration.leader),
            selectinload(Registration.members).selectinload(RegistrationMember.user),
        )
        .where(Registration.registration_id == registration_id)
    )
    return db.scalars(stmt).one_or_none()


@router.post("", response_model=RegistrationOut, status_code=status.HTTP_201_CREATED)
def create_registration(
    payload: RegistrationCreateRequest,
    current_user: User = Depends(require_participant),
    db: Session = Depends(get_db),
) -> RegistrationOut:
    """Register the authenticated participant (solo or as team captain) for an event."""
    cleaned_member_ids: list[str] = []
    for raw_id in payload.team_member_ids:
        cleaned = raw_id.strip()
        if not cleaned:
            raise _error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "INVALID_INPUT",
                "Team member IDs must not be empty.",
            )
        cleaned_member_ids.append(cleaned)

    if len(set(cleaned_member_ids)) != len(cleaned_member_ids):
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "DUPLICATE_TEAM_MEMBERS",
            "Duplicate team members are not allowed.",
        )

    captain_id = current_user.user_id
    all_member_ids = (
        cleaned_member_ids
        if captain_id in cleaned_member_ids
        else [captain_id, *cleaned_member_ids]
    )

    # Lock event row first, then lock all participant rows in deterministic sorted order
    # to prevent concurrent overbooking, double-booking, and deadlocks.
    event = db.scalars(
        select(Event).where(Event.event_id == payload.event_id).with_for_update()
    ).one_or_none()
    if event is None:
        raise _error(
            status.HTTP_404_NOT_FOUND,
            "EVENT_NOT_FOUND",
            "Event not found.",
        )

    locked_users = db.scalars(
        select(User)
        .where(User.user_id.in_(sorted(all_member_ids)))
        .order_by(User.user_id.asc())
        .with_for_update()
    ).all()
    users_by_id = {u.user_id: u for u in locked_users}

    for member_id in all_member_ids:
        member_user = users_by_id.get(member_id)
        if member_user is None:
            raise _error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "INVALID_PARTICIPANT",
                f"Participant '{member_id}' was not found.",
            )
        if member_user.role != "participant":
            raise _error(
                status.HTTP_422_UNPROCESSABLE_CONTENT,
                "INVALID_PARTICIPANT",
                f"{member_user.name} ({member_user.user_id}) is an organiser and cannot register as a participant.",
            )

    team_size = len(all_member_ids)
    if team_size < event.team_size_min or team_size > event.team_size_max:
        if event.team_size_min == 1 and event.team_size_max == 1:
            msg = f"{event.event_name} is an individual event (1 participant only)."
        elif event.team_size_min == event.team_size_max:
            msg = (
                f"{event.event_name} requires exactly {event.team_size_min} team members "
                f"(including captain), but got {team_size}."
            )
        else:
            msg = (
                f"{event.event_name} requires {event.team_size_min} to {event.team_size_max} "
                f"team members (including captain), but got {team_size}."
            )
        raise _error(status.HTTP_422_UNPROCESSABLE_CONTENT, "INVALID_TEAM_SIZE", msg)

    active_count = (
        db.scalar(
            select(func.count(Registration.registration_id)).where(
                Registration.event_id == event.event_id,
                Registration.status == "active",
            )
        )
        or 0
    )
    if active_count >= event.capacity:
        raise _error(
            status.HTTP_409_CONFLICT,
            "EVENT_FULL",
            f"{event.event_name} is full.",
        )

    duplicate_member_ids = db.scalars(
        select(RegistrationMember.user_id)
        .join(Registration, Registration.registration_id == RegistrationMember.registration_id)
        .where(
            Registration.event_id == event.event_id,
            Registration.status == "active",
            RegistrationMember.user_id.in_(all_member_ids),
        )
        .order_by(RegistrationMember.user_id.asc())
    ).all()
    if duplicate_member_ids:
        names = ", ".join(users_by_id[uid].name for uid in duplicate_member_ids)
        raise _error(
            status.HTTP_409_CONFLICT,
            "ALREADY_REGISTERED",
            f"{names} already has an active registration for {event.event_name}.",
        )

    # Check scheduling conflicts for EVERY team member using strict overlap:
    # existing_start < new_end AND existing_end > new_start (adjacent boundaries allowed).
    conflict = db.execute(
        select(RegistrationMember.user_id, Event)
        .join(Registration, Registration.registration_id == RegistrationMember.registration_id)
        .join(Event, Event.event_id == Registration.event_id)
        .where(
            Registration.status == "active",
            RegistrationMember.user_id.in_(all_member_ids),
            Event.date == event.date,
            Event.start_time < event.end_time,
            Event.end_time > event.start_time,
        )
        .order_by(Event.start_time.asc(), Event.event_id.asc(), RegistrationMember.user_id.asc())
        .limit(1)
    ).one_or_none()
    if conflict is not None:
        conflict_uid, conflict_event = conflict
        conflict_user = users_by_id[conflict_uid]
        raise _error(
            status.HTTP_409_CONFLICT,
            "SCHEDULE_CONFLICT",
            (
                f"Schedule conflict for {conflict_user.name}: overlaps with "
                f"{conflict_event.event_name} "
                f"({conflict_event.start_time.strftime('%H:%M')}–"
                f"{conflict_event.end_time.strftime('%H:%M')} on "
                f"{conflict_event.date.isoformat()})."
            ),
        )

    registration_id = f"R-{uuid4().hex[:8].upper()}"
    today_ist = datetime.now(FEST_TIMEZONE).date()
    registration = Registration(
        registration_id=registration_id,
        event_id=event.event_id,
        user_id=captain_id,
        team_name=payload.team_name,
        registered_on=today_ist,
        status="active",
        checked_in_at=None,
        checked_in_by=None,
        cancelled_at=None,
    )
    db.add(registration)
    db.flush()

    db.add_all(
        [
            RegistrationMember(registration_id=registration_id, user_id=member_id)
            for member_id in all_member_ids
        ]
    )
    db.commit()

    created = _load_registration_full(db, registration_id)
    assert created is not None
    return _to_registration_out(created, captain_id)


@router.get("/my", response_model=RegistrationListResponse)
def list_my_registrations(
    current_user: User = Depends(require_participant),
    db: Session = Depends(get_db),
) -> RegistrationListResponse:
    """Return all active and cancelled registrations where user is captain or team member."""
    member_reg_ids = select(RegistrationMember.registration_id).where(
        RegistrationMember.user_id == current_user.user_id
    )
    stmt = (
        select(Registration)
        .join(Event, Event.event_id == Registration.event_id)
        .options(
            selectinload(Registration.event),
            selectinload(Registration.leader),
            selectinload(Registration.members).selectinload(RegistrationMember.user),
        )
        .where(
            or_(
                Registration.user_id == current_user.user_id,
                Registration.registration_id.in_(member_reg_ids),
            )
        )
        .order_by(Event.date.asc(), Event.start_time.asc(), Registration.registration_id.asc())
    )
    registrations = db.scalars(stmt).all()
    items = [_to_registration_out(reg, current_user.user_id) for reg in registrations]
    return RegistrationListResponse(items=items, total=len(items))


@router.get("/{registration_id}", response_model=RegistrationOut)
def get_registration_detail(
    registration_id: str,
    current_user: User = Depends(require_participant),
    db: Session = Depends(get_db),
) -> RegistrationOut:
    """Return ticket/detail view for a registration accessible to the participant."""
    registration = _load_registration_full(db, registration_id)
    if registration is None:
        raise _error(
            status.HTTP_404_NOT_FOUND,
            "REGISTRATION_NOT_FOUND",
            "Registration not found.",
        )

    member_ids = {m.user_id for m in registration.members}
    if current_user.user_id != registration.user_id and current_user.user_id not in member_ids:
        raise _error(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "You do not have access to this registration.",
        )

    return _to_registration_out(registration, current_user.user_id)


@router.post("/{registration_id}/cancel", response_model=RegistrationOut)
def cancel_registration(
    registration_id: str,
    current_user: User = Depends(require_participant),
    db: Session = Depends(get_db),
) -> RegistrationOut:
    """Atomically cancel an entire registration (captain/owner only; blocked after check-in)."""
    registration = db.scalars(
        select(Registration)
        .where(Registration.registration_id == registration_id)
        .with_for_update()
    ).one_or_none()
    if registration is None:
        raise _error(
            status.HTTP_404_NOT_FOUND,
            "REGISTRATION_NOT_FOUND",
            "Registration not found.",
        )

    if registration.user_id != current_user.user_id:
        raise _error(
            status.HTTP_403_FORBIDDEN,
            "FORBIDDEN",
            "Only the registering participant or team captain can cancel this registration.",
        )

    if registration.status == "cancelled":
        raise _error(
            status.HTTP_409_CONFLICT,
            "ALREADY_CANCELLED",
            "This registration is already cancelled.",
        )

    if registration.checked_in_at is not None:
        raise _error(
            status.HTTP_409_CONFLICT,
            "CANCEL_AFTER_CHECKIN",
            "Checked-in registrations cannot be cancelled.",
        )

    registration.status = "cancelled"
    registration.cancelled_at = datetime.now(timezone.utc)
    db.commit()

    updated = _load_registration_full(db, registration_id)
    assert updated is not None
    return _to_registration_out(updated, current_user.user_id)
