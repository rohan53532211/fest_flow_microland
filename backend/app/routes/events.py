"""Read-only event catalogue and event detail routes."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import get_current_user
from app.models import Event, Registration, User
from app.schemas import EventListResponse, EventOut

router = APIRouter(prefix="/events", tags=["events"])


def _escape_like(term: str) -> str:
    return term.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def _to_event_out(event: Event, registration_count: int) -> EventOut:
    seats_left = max(event.capacity - registration_count, 0)
    return EventOut(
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
    )


def _event_with_counts_query():
    active_count = func.count(Registration.registration_id).label("registration_count")
    return (
        select(Event, active_count)
        .outerjoin(
            Registration,
            and_(
                Registration.event_id == Event.event_id,
                Registration.status == "active",
            ),
        )
        .group_by(Event.event_id)
    )


@router.get("", response_model=EventListResponse)
def list_events(
    q: str | None = Query(default=None, description="Case-insensitive search by event name or venue"),
    event_date: date | None = Query(default=None, alias="date", description="Filter by YYYY-MM-DD date"),
    category: str | None = Query(default=None, description="Case-insensitive exact category filter"),
    available_only: bool = Query(default=False, description="Only return events with seats left"),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventListResponse:
    """List events with combined filters and computed seat availability."""
    stmt = _event_with_counts_query()

    if q is not None and q.strip():
        pattern = f"%{_escape_like(q.strip())}%"
        stmt = stmt.where(
            or_(
                Event.event_name.ilike(pattern, escape="\\"),
                Event.venue.ilike(pattern, escape="\\"),
            )
        )

    if event_date is not None:
        stmt = stmt.where(Event.date == event_date)

    if category is not None and category.strip():
        stmt = stmt.where(func.lower(Event.category) == category.strip().lower())

    if available_only:
        stmt = stmt.having(func.count(Registration.registration_id) < Event.capacity)

    stmt = stmt.order_by(Event.date.asc(), Event.start_time.asc(), Event.event_id.asc())

    rows = db.execute(stmt).all()
    items = [_to_event_out(event, int(reg_count)) for event, reg_count in rows]
    return EventListResponse(items=items, total=len(items))


@router.get("/{event_id}", response_model=EventOut)
def get_event_detail(
    event_id: str,
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> EventOut:
    """Return a single event with calculated availability or 404."""
    stmt = _event_with_counts_query().where(Event.event_id == event_id)
    row = db.execute(stmt).one_or_none()
    if row is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "EVENT_NOT_FOUND",
                "message": "Event not found.",
            },
        )
    event, reg_count = row
    return _to_event_out(event, int(reg_count))
