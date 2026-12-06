"""SQLAlchemy ORM models for FestFlow."""

from datetime import date, datetime, time
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    Time,
    func,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.database import Base


class User(Base):
    """Demo user account (organiser or participant)."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint("role IN ('organiser', 'participant')", name="ck_users_role"),
    )

    user_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False, index=True)
    role: Mapped[str] = mapped_column(String(32), nullable=False, index=True)

    led_registrations: Mapped[list["Registration"]] = relationship(
        back_populates="leader",
        foreign_keys="Registration.user_id",
        cascade="save-update, merge",
    )
    team_memberships: Mapped[list["RegistrationMember"]] = relationship(
        back_populates="user",
        cascade="save-update, merge",
    )


class Event(Base):
    """Campus fest event."""

    __tablename__ = "events"
    __table_args__ = (
        CheckConstraint("capacity > 0", name="ck_events_capacity_positive"),
        CheckConstraint("team_size_min > 0", name="ck_events_team_size_min_positive"),
        CheckConstraint("team_size_max >= team_size_min", name="ck_events_team_size_max_gte_min"),
        CheckConstraint("fee_inr >= 0", name="ck_events_fee_non_negative"),
        CheckConstraint("end_time > start_time", name="ck_events_time_order"),
    )

    event_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    event_name: Mapped[str] = mapped_column(String(200), nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False, index=True)
    date: Mapped[date] = mapped_column(Date, nullable=False, index=True)
    start_time: Mapped[time] = mapped_column(Time, nullable=False)
    end_time: Mapped[time] = mapped_column(Time, nullable=False)
    venue: Mapped[str] = mapped_column(String(200), nullable=False)
    capacity: Mapped[int] = mapped_column(Integer, nullable=False)
    team_size_min: Mapped[int] = mapped_column(Integer, nullable=False)
    team_size_max: Mapped[int] = mapped_column(Integer, nullable=False)
    fee_inr: Mapped[Decimal] = mapped_column(Numeric(10, 2), nullable=False)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    social_post: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    registrations: Mapped[list["Registration"]] = relationship(
        back_populates="event",
        cascade="save-update, merge",
    )


class Registration(Base):
    """Event registration (solo or team entry).

    No permanent unique constraint on (event_id, user_id) so a participant
    can register again in later phases after cancelling a prior registration.
    """

    __tablename__ = "registrations"
    __table_args__ = (
        CheckConstraint("status IN ('active', 'cancelled')", name="ck_registrations_status"),
        Index("ix_registrations_event_status", "event_id", "status"),
        Index(
            "uq_registrations_active_event_leader",
            "event_id",
            "user_id",
            unique=True,
            postgresql_where=text("status = 'active'"),
        ),
    )

    registration_id: Mapped[str] = mapped_column(String(32), primary_key=True)
    event_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("events.event_id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    user_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    team_name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    registered_on: Mapped[date] = mapped_column(Date, nullable=False)
    status: Mapped[str] = mapped_column(
        String(32),
        nullable=False,
        default="active",
        server_default="active",
        index=True,
    )
    checked_in_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    checked_in_by: Mapped[str | None] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        nullable=True,
    )
    cancelled_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    event: Mapped["Event"] = relationship(back_populates="registrations")
    leader: Mapped["User"] = relationship(
        back_populates="led_registrations",
        foreign_keys=[user_id],
    )
    checked_in_organiser: Mapped["User | None"] = relationship(
        foreign_keys=[checked_in_by],
    )
    members: Mapped[list["RegistrationMember"]] = relationship(
        back_populates="registration",
        cascade="all, delete-orphan",
    )


class RegistrationMember(Base):
    """Participant member belonging to a registration."""

    __tablename__ = "registration_members"

    registration_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("registrations.registration_id", ondelete="CASCADE"),
        primary_key=True,
    )
    user_id: Mapped[str] = mapped_column(
        String(32),
        ForeignKey("users.user_id", ondelete="RESTRICT"),
        primary_key=True,
        index=True,
    )

    registration: Mapped["Registration"] = relationship(back_populates="members")
    user: Mapped["User"] = relationship(back_populates="team_memberships")


class SeedImport(Base):
    """Tracks completed one-time CSV seed imports."""

    __tablename__ = "seed_imports"

    seed_key: Mapped[str] = mapped_column(String(64), primary_key=True)
    imported_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class SchemaMigration(Base):
    """Tracks applied additive schema migrations."""

    __tablename__ = "schema_migrations"

    version: Mapped[str] = mapped_column(String(64), primary_key=True)
    applied_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
