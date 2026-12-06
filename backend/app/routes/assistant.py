"""Grounded read-only FestBot assistant routes."""

from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.ai import answer_festbot_question
from app.config import Settings, get_settings
from app.database import get_db
from app.dependencies import get_current_user
from app.models import Event, Registration, RegistrationMember, User
from app.schemas import AssistantChatRequest, AssistantChatResponse, AssistantEventRef

router = APIRouter(prefix="/assistant", tags=["assistant"])

RATE_LIMIT_MAX_REQUESTS = 20
RATE_LIMIT_WINDOW_SECONDS = 60.0

_rate_lock = threading.Lock()
_user_request_times: dict[str, deque[float]] = defaultdict(deque)


def reset_rate_limits() -> None:
    """Clear in-memory FestBot rate limits (used in tests)."""
    with _rate_lock:
        _user_request_times.clear()


def _enforce_rate_limit(user_id: str) -> None:
    now = time.monotonic()
    with _rate_lock:
        window = _user_request_times[user_id]
        while window and now - window[0] > RATE_LIMIT_WINDOW_SECONDS:
            window.popleft()
        if len(window) >= RATE_LIMIT_MAX_REQUESTS:
            raise HTTPException(
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
                detail={
                    "code": "RATE_LIMITED",
                    "message": "Too many FestBot requests. Please wait a minute before asking again.",
                },
            )
        window.append(now)


@router.post("/chat", response_model=AssistantChatResponse)
def chat_with_festbot(
    payload: AssistantChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> AssistantChatResponse:
    """Answer participant/organiser questions strictly from live PostgreSQL records."""
    _enforce_rate_limit(current_user.user_id)

    event_rows = db.execute(
        select(Event, func.count(Registration.registration_id).label("registration_count"))
        .outerjoin(
            Registration,
            and_(
                Registration.event_id == Event.event_id,
                Registration.status == "active",
            ),
        )
        .group_by(Event.event_id)
        .order_by(Event.date.asc(), Event.start_time.asc(), Event.event_id.asc())
    ).all()

    events_context: list[dict] = []
    event_refs_by_id: dict[str, AssistantEventRef] = {}
    for ev, reg_count in event_rows:
        active_count = int(reg_count or 0)
        seats_left = max(ev.capacity - active_count, 0)
        is_full = seats_left == 0
        capacity_unit = "participant" if ev.team_size_max == 1 else "team"
        events_context.append(
            {
                "event_id": ev.event_id,
                "event_name": ev.event_name,
                "category": ev.category,
                "date": ev.date.isoformat(),
                "start_time": ev.start_time.strftime("%H:%M"),
                "end_time": ev.end_time.strftime("%H:%M"),
                "venue": ev.venue,
                "capacity": ev.capacity,
                "registration_count": active_count,
                "seats_left": seats_left,
                "is_full": is_full,
                "capacity_unit": capacity_unit,
                "team_size_min": ev.team_size_min,
                "team_size_max": ev.team_size_max,
                "fee_inr": str(ev.fee_inr),
                "description": ev.description or "",
            }
        )
        event_refs_by_id[ev.event_id] = AssistantEventRef(
            event_id=ev.event_id,
            event_name=ev.event_name,
            date=ev.date,
            start_time=ev.start_time,
            end_time=ev.end_time,
            venue=ev.venue,
            seats_left=seats_left,
            is_full=is_full,
        )

    my_regs_context: list[dict] = []
    if current_user.role == "participant":
        member_reg_ids = select(RegistrationMember.registration_id).where(
            RegistrationMember.user_id == current_user.user_id
        )
        my_regs = db.scalars(
            select(Registration)
            .options(selectinload(Registration.event))
            .where(
                or_(
                    Registration.user_id == current_user.user_id,
                    Registration.registration_id.in_(member_reg_ids),
                )
            )
            .order_by(Registration.registration_id.asc())
        ).all()
        for reg in my_regs:
            my_regs_context.append(
                {
                    "registration_id": reg.registration_id,
                    "event_id": reg.event_id,
                    "event_name": reg.event.event_name,
                    "date": reg.event.date.isoformat(),
                    "start_time": reg.event.start_time.strftime("%H:%M"),
                    "end_time": reg.event.end_time.strftime("%H:%M"),
                    "venue": reg.event.venue,
                    "team_name": reg.team_name,
                    "status": reg.status,
                    "is_checked_in": reg.checked_in_at is not None,
                    "is_captain": reg.user_id == current_user.user_id,
                }
            )

    ai_result, referenced_dicts = answer_festbot_question(
        question=payload.message,
        events=events_context,
        my_registrations=my_regs_context,
        user_role=current_user.role,
        settings=settings,
    )

    referenced_models = [
        event_refs_by_id[item["event_id"]]
        for item in referenced_dicts
        if item["event_id"] in event_refs_by_id
    ]

    return AssistantChatResponse(
        reply=ai_result.text,
        source=ai_result.source,  # type: ignore[arg-type]
        model=ai_result.model,
        notice=ai_result.notice,
        referenced_events=referenced_models,
    )
