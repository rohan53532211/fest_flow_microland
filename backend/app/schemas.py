"""Pydantic request and response schemas for FestFlow."""

from datetime import date, datetime, time
from decimal import Decimal
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_serializer, field_validator, model_validator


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


class OrganiserEventOut(EventOut):
    """Organiser event summary including checked-in and cancelled counts."""

    checked_in_count: int
    cancelled_count: int


class OrganiserEventListResponse(BaseModel):
    """List of events for the organiser dashboard."""

    items: list[OrganiserEventOut]
    total: int


class _EventPayloadBase(BaseModel):
    """Shared validation for creating or editing an event."""

    event_name: str = Field(min_length=1, max_length=200)
    category: str = Field(min_length=1, max_length=100)
    date: date
    start_time: time
    end_time: time
    venue: str = Field(min_length=1, max_length=200)
    capacity: int = Field(gt=0, le=100000)
    team_size_min: int = Field(gt=0, le=100)
    team_size_max: int = Field(gt=0, le=100)
    fee_inr: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    description: str | None = Field(default=None, max_length=4000)
    social_post: str | None = Field(default=None, max_length=2000)

    @field_validator("event_name", "category", "venue")
    @classmethod
    def validate_non_empty_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be empty.")
        return cleaned

    @field_validator("description", "social_post")
    @classmethod
    def normalize_optional_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def validate_event_bounds(self) -> "_EventPayloadBase":
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time.")
        if self.team_size_max < self.team_size_min:
            raise ValueError("team_size_max must be greater than or equal to team_size_min.")
        return self


class EventCreateRequest(_EventPayloadBase):
    """Payload to create a new event."""

    event_id: str | None = Field(default=None, max_length=32)

    @field_validator("event_id")
    @classmethod
    def normalize_event_id(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class EventUpdateRequest(_EventPayloadBase):
    """Payload to update an existing event."""


class EventDescriptionGenerateRequest(BaseModel):
    """Input fields sent to the AI description writer."""

    event_name: str = Field(min_length=1, max_length=200)
    category: str = Field(min_length=1, max_length=100)
    date: date
    start_time: time
    end_time: time
    venue: str = Field(min_length=1, max_length=200)
    capacity: int = Field(gt=0, le=100000)
    team_size_min: int = Field(gt=0, le=100)
    team_size_max: int = Field(gt=0, le=100)
    fee_inr: Decimal = Field(ge=0, max_digits=10, decimal_places=2)
    notes: str | None = Field(default=None, max_length=500)

    @field_validator("event_name", "category", "venue")
    @classmethod
    def validate_required_fields(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field must not be empty.")
        return cleaned

    @model_validator(mode="after")
    def validate_bounds(self) -> "EventDescriptionGenerateRequest":
        if self.end_time <= self.start_time:
            raise ValueError("end_time must be after start_time.")
        if self.team_size_max < self.team_size_min:
            raise ValueError("team_size_max must be greater than or equal to team_size_min.")
        return self


class EventDescriptionGenerateResponse(BaseModel):
    """Drafted description returned for organiser review (not persisted until save)."""

    description: str
    source: Literal["gemini", "fallback"]
    model: str | None
    notice: str


class AssistantChatRequest(BaseModel):
    """Participant/organiser question for FestBot."""

    message: str = Field(min_length=1, max_length=500)

    @field_validator("message")
    @classmethod
    def validate_message(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("message must not be empty.")
        return cleaned


class AssistantEventRef(BaseModel):
    """Compact live event link card returned alongside FestBot replies."""

    event_id: str
    event_name: str
    date: date
    start_time: time
    end_time: time
    venue: str
    seats_left: int
    is_full: bool

    @field_serializer("start_time", "end_time")
    def serialize_time(self, value: time) -> str:
        return value.strftime("%H:%M")


class AssistantChatResponse(BaseModel):
    """Grounded FestBot response."""

    reply: str
    source: Literal["gemini", "fallback"]
    model: str | None
    notice: str
    referenced_events: list[AssistantEventRef]


class PlannerRequest(BaseModel):
    """Participant preferences for My Fest Planner."""

    categories: list[str] = Field(default_factory=list)
    preferred_dates: list[date] = Field(default_factory=list)
    time_window_start: time | None = None
    time_window_end: time | None = None
    solo_only: bool = False
    free_only: bool = False
    max_events: int = Field(default=6, ge=1, le=15)

    @model_validator(mode="after")
    def validate_time_window(self) -> "PlannerRequest":
        if (
            self.time_window_start is not None
            and self.time_window_end is not None
            and self.time_window_end <= self.time_window_start
        ):
            raise ValueError("time_window_end must be after time_window_start.")
        return self


class PlannerSuggestedEvent(EventOut):
    """Clash-free suggested event with explicit eligibility and reason."""

    requires_team: bool
    participation_note: str
    reason: str


class PlannerExistingBooking(BaseModel):
    """Confirmed active registration the planner worked around."""

    registration_id: str
    event_id: str
    event_name: str
    date: date
    start_time: time
    end_time: time
    venue: str

    @field_serializer("start_time", "end_time")
    def serialize_time(self, value: time) -> str:
        return value.strftime("%H:%M")


class PlannerResponse(BaseModel):
    """Personalised clash-free schedule plan."""

    suggested_events: list[PlannerSuggestedEvent]
    existing_bookings: list[PlannerExistingBooking]
    total_suggested: int
    note: str
