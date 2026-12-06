"""Pydantic request and response schemas for FestFlow."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, field_serializer, field_validator


class ErrorDetail(BaseModel):
    """Structured error detail payload."""

    code: str
    message: str


class ErrorResponse(BaseModel):
    """Top-level error response shape."""

    detail: ErrorDetail


class UserSummary(BaseModel):
    """Public/login user summary without email."""

    model_config = ConfigDict(from_attributes=True)

    user_id: str
    name: str
    role: Literal["organiser", "participant"]


class UserDetail(BaseModel):
    """Authenticated user profile returned by /auth/me."""

    model_config = ConfigDict(from_attributes=True)

    user_id: str
    name: str
    email: str
    role: Literal["organiser", "participant"]


class ParticipantSummary(BaseModel):
    """Participant directory item for team selection."""

    model_config = ConfigDict(from_attributes=True)

    user_id: str
    name: str


class LoginRequest(BaseModel):
    """Passwordless demo login request."""

    user_id: str

    @field_validator("user_id")
    @classmethod
    def validate_user_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("user_id must not be empty.")
        return cleaned


class LoginResponse(BaseModel):
    """JWT login response."""

    access_token: str
    token_type: Literal["bearer"] = "bearer"
    user: UserSummary


class EventOut(BaseModel):
    """Event details with calculated availability."""

    model_config = ConfigDict(from_attributes=True)

    event_id: str
    event_name: str
    category: str
    date: date
    start_time: time
    end_time: time
    venue: str
    capacity: int
    team_size_min: int
    team_size_max: int
    fee_inr: Decimal
    description: str | None
    social_post: str | None
    created_at: datetime
    registration_count: int
    seats_left: int
    is_full: bool
    capacity_unit: Literal["participant", "team"]

    @field_serializer("start_time", "end_time")
    def serialize_time(self, value: time) -> str:
        """Serialize times consistently as HH:MM."""
        return value.strftime("%H:%M")


class EventListResponse(BaseModel):
    """Paginated/filtered event catalogue response."""

    items: list[EventOut]
    total: int
