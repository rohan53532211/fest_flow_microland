"""My Fest Planner route for clash-free personalised participant schedules."""

from fastapi import APIRouter, Depends
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.dependencies import require_participant
from app.models import Event, Registration, RegistrationMember, User
from app.planner import build_clash_free_plan
from app.schemas import PlannerRequest, PlannerResponse

router = APIRouter(prefix="/planner", tags=["planner"])


@router.post("/suggest", response_model=PlannerResponse)
def suggest_fest_plan(
    payload: PlannerRequest,
    current_user: User = Depends(require_participant),
    db: Session = Depends(get_db),
) -> PlannerResponse:
    """Return a deterministic clash-free schedule around active registrations."""
    events_rows = db.execute(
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
    events_with_counts = [(ev, int(cnt or 0)) for ev, cnt in events_rows]

    member_reg_ids = select(RegistrationMember.registration_id).where(
        RegistrationMember.user_id == current_user.user_id
    )
    active_registrations = list(
        db.scalars(
            select(Registration)
            .options(selectinload(Registration.event))
            .where(
                Registration.status == "active",
                or_(
                    Registration.user_id == current_user.user_id,
                    Registration.registration_id.in_(member_reg_ids),
                ),
            )
        ).all()
    )

    return build_clash_free_plan(
        events_with_counts=events_with_counts,
        active_registrations=active_registrations,
        preferences=payload,
    )
