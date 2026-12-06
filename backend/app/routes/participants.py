"""Participant directory routes."""

from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.dependencies import require_participant
from app.models import User
from app.schemas import ParticipantSummary

router = APIRouter(prefix="/participants", tags=["participants"])


@router.get("", response_model=list[ParticipantSummary])
def list_participants(
    _current_user: User = Depends(require_participant),
    db: Session = Depends(get_db),
) -> list[User]:
    """Return participant IDs and names for later team selection."""
    stmt = (
        select(User)
        .where(User.role == "participant")
        .order_by(User.user_id.asc())
    )
    return list(db.scalars(stmt).all())
