"""Organiser check-in desk routes."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import case, func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import require_organiser
from app.models import Event, Registration, RegistrationMember, User
from app.schemas import (
    CheckInRequest,
    OrganiserEventRegistrationsResponse,
    OrganiserRegistrationOut,
    ParticipantSummary,
    RegistrationEventSummary,
)

router = APIRouter(prefix="/organiser", tags=["organiser"])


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
