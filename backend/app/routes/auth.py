"""Demo authentication routes."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.config import Settings, get_settings
from app.database import get_db
from app.dependencies import create_access_token, get_current_user
from app.models import User
from app.schemas import LoginRequest, LoginResponse, UserDetail, UserSummary

router = APIRouter(prefix="/auth", tags=["auth"])


@router.get("/users", response_model=list[UserSummary])
def list_demo_users(db: Session = Depends(get_db)) -> list[User]:
    """Return the public demo user list (user_id, name, role only)."""
    stmt = select(User).order_by(User.user_id.asc())
    return list(db.scalars(stmt).all())


@router.post("/login", response_model=LoginResponse)
def demo_login(
    payload: LoginRequest,
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> LoginResponse:
    """Issue a signed JWT for an existing demo user without a password."""
    user = db.get(User, payload.user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail={
                "code": "USER_NOT_FOUND",
                "message": "User not found.",
            },
        )

    token = create_access_token(user.user_id, settings)
    return LoginResponse(
        access_token=token,
        token_type="bearer",
        user=UserSummary.model_validate(user),
    )


@router.get("/me", response_model=UserDetail)
def get_me(current_user: User = Depends(get_current_user)) -> User:
    """Return details for the currently authenticated user."""
    return current_user
