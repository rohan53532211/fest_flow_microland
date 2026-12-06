"""Pydantic request and response schemas for FestFlow."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator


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


class RegistrationCreateRequest(BaseModel):
    """Request payload to register a participant or team for an event."""

    event_id: str
    team_name: str | None = Field(default=None, max_length=120)
    team_member_ids: list[str] = Field(default_factory=list)

    @field_validator("event_id")
    @classmethod
    def validate_event_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("event_id must not be empty.")
        return cleaned

    @field_validator("team_name")
    @classmethod
    def normalize_team_name(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class RegistrationEventSummary(BaseModel):
    """Compact event info embedded inside registration and ticket views."""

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
    capacity_unit: Literal["participant", "team"]

    @field_serializer("start_time", "end_time")
    def serialize_time(self, value: time) -> str:
        return value.strftime("%H:%M")


class RegistrationOut(BaseModel):
    """Participant registration and ticket view."""

    registration_id: str
    ticket_id: str
    event_id: str
    user_id: str
    leader_name: str
    is_captain: bool
    team_name: str | None
    members: list[ParticipantSummary]
    registered_on: date
    status: Literal["active", "cancelled"]
    is_checked_in: bool
    checked_in_at: datetime | None
    cancelled_at: datetime | None
    event: RegistrationEventSummary


class RegistrationListResponse(BaseModel):
    """List of registrations for the authenticated participant."""

    items: list[RegistrationOut]
    total: int


class CheckInRequest(BaseModel):
    """Organiser check-in request for a specific registration."""

    registration_id: str

    @field_validator("registration_id")
    @classmethod
    def validate_registration_id(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("registration_id must not be empty.")
        return cleaned


class OrganiserRegistrationOut(BaseModel):
    """Registration row shown on the organiser check-in desk."""

    registration_id: str
    ticket_id: str
    event_id: str
    user_id: str
    leader_name: str
    team_name: str | None
    members: list[ParticipantSummary]
    registered_on: date
    status: Literal["active", "cancelled"]
    is_checked_in: bool
    checked_in_at: datetime | None
    checked_in_by: str | None
    cancelled_at: datetime | None


class OrganiserEventRegistrationsResponse(BaseModel):
    """Event summary, accurate DB counts, and registrations for organiser check-in."""

    event: RegistrationEventSummary
    registered_count: int
    checked_in_count: int
    cancelled_count: int
    seats_left: int
    items: list[OrganiserRegistrationOut]
    total: int
