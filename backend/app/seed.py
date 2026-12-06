"""Idempotent first-run CSV importer and database table initializer.

Run explicitly via:
    python -m app.seed
"""

from __future__ import annotations

import csv
from dataclasses import dataclass
from datetime import date, time
from decimal import Decimal, InvalidOperation
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict
from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

from app.config import normalize_database_url
from app.database import Base, create_engine_for_url
from app.migrations import apply_migrations
from app.models import Event, Registration, RegistrationMember, SeedImport, User

SEED_KEY = "initial_csv_v1"
SEED_ADVISORY_LOCK_ID = 420771001
VALID_ROLES = {"organiser", "participant"}


class SeedSettings(BaseSettings):
    """Minimal settings required to run the database seed CLI."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str
    data_dir: Path | None = None

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        return normalize_database_url(value)

    @property
    def resolved_data_dir(self) -> Path:
        if self.data_dir is not None:
            return self.data_dir
        return Path(__file__).resolve().parent.parent / "data"


@dataclass(frozen=True)
class SeedSummary:
    """Summary returned by a seed run."""

    skipped: bool
    users_count: int
    events_count: int
    registrations_count: int
    members_count: int


def _read_csv_rows(path: Path) -> list[dict[str, str]]:
    if not path.is_file():
        raise FileNotFoundError(f"Required CSV file not found: {path}")
    with path.open("r", encoding="utf-8", newline="") as handle:
        reader = csv.DictReader(handle)
        return list(reader)


def _require_non_empty(value: str | None, field_name: str, row_label: str) -> str:
    cleaned = (value or "").strip()
    if not cleaned:
        raise ValueError(f"Missing required field '{field_name}' in {row_label}.")
    return cleaned


def _parse_users(rows: list[dict[str, str]]) -> tuple[list[User], dict[str, User]]:
    users: list[User] = []
    users_by_id: dict[str, User] = {}
    seen_emails: set[str] = set()

    for idx, row in enumerate(rows, start=1):
        label = f"users.csv row {idx}"
        user_id = _require_non_empty(row.get("user_id"), "user_id", label)
        if user_id in users_by_id:
            raise ValueError(f"Duplicate user_id '{user_id}' in {label}.")

        name = _require_non_empty(row.get("name"), "name", label)
        email = _require_non_empty(row.get("email"), "email", label)
        email_lower = email.lower()
        if email_lower in seen_emails:
            raise ValueError(f"Duplicate email '{email}' in {label}.")
        seen_emails.add(email_lower)

        raw_role = _require_non_empty(row.get("role"), "role", label)
        role = raw_role.lower()
        if role not in VALID_ROLES:
            raise ValueError(f"Invalid role '{raw_role}' in {label}.")

        user = User(user_id=user_id, name=name, email=email, role=role)
        users.append(user)
        users_by_id[user_id] = user

    return users, users_by_id


def _parse_events(rows: list[dict[str, str]]) -> tuple[list[Event], dict[str, Event]]:
    events: list[Event] = []
    events_by_id: dict[str, Event] = {}

    for idx, row in enumerate(rows, start=1):
        label = f"events.csv row {idx}"
        event_id = _require_non_empty(row.get("event_id"), "event_id", label)
        if event_id in events_by_id:
            raise ValueError(f"Duplicate event_id '{event_id}' in {label}.")

        event_name = _require_non_empty(row.get("event_name"), "event_name", label)
        category = _require_non_empty(row.get("category"), "category", label)
        venue = _require_non_empty(row.get("venue"), "venue", label)

        try:
            event_date = date.fromisoformat(_require_non_empty(row.get("date"), "date", label))
            start_time = time.fromisoformat(
                _require_non_empty(row.get("start_time"), "start_time", label)
            )
            end_time = time.fromisoformat(
                _require_non_empty(row.get("end_time"), "end_time", label)
            )
        except ValueError as exc:
            raise ValueError(f"Invalid date or time in {label}: {exc}") from exc

        if end_time <= start_time:
            raise ValueError(f"end_time must be after start_time in {label}.")

        try:
            capacity = int(_require_non_empty(row.get("capacity"), "capacity", label))
            team_size_min = int(
                _require_non_empty(row.get("team_size_min"), "team_size_min", label)
            )
            team_size_max = int(
                _require_non_empty(row.get("team_size_max"), "team_size_max", label)
            )
        except ValueError as exc:
            raise ValueError(f"Invalid integer value in {label}: {exc}") from exc

        if capacity <= 0 or team_size_min <= 0 or team_size_max < team_size_min:
            raise ValueError(f"Invalid capacity or team size bounds in {label}.")

        try:
            fee_inr = Decimal(_require_non_empty(row.get("fee_inr"), "fee_inr", label))
        except InvalidOperation as exc:
            raise ValueError(f"Invalid fee_inr in {label}: {exc}") from exc

        if fee_inr < 0:
            raise ValueError(f"fee_inr must be non-negative in {label}.")

        description = (row.get("description") or "").strip() or None
        social_post = (row.get("social_post") or "").strip() or None

        event = Event(
            event_id=event_id,
            event_name=event_name,
            category=category,
            date=event_date,
            start_time=start_time,
            end_time=end_time,
            venue=venue,
            capacity=capacity,
            team_size_min=team_size_min,
            team_size_max=team_size_max,
            fee_inr=fee_inr,
            description=description,
            social_post=social_post,
        )
        events.append(event)
        events_by_id[event_id] = event

    return events, events_by_id


def _parse_registrations(
    rows: list[dict[str, str]],
    users_by_id: dict[str, User],
    events_by_id: dict[str, Event],
) -> tuple[list[Registration], list[RegistrationMember]]:
    registrations: list[Registration] = []
    members: list[RegistrationMember] = []
    seen_reg_ids: set[str] = set()

    for idx, row in enumerate(rows, start=1):
        label = f"registrations.csv row {idx}"
        reg_id = _require_non_empty(row.get("registration_id"), "registration_id", label)
        if reg_id in seen_reg_ids:
            raise ValueError(f"Duplicate registration_id '{reg_id}' in {label}.")
        seen_reg_ids.add(reg_id)

        event_id = _require_non_empty(row.get("event_id"), "event_id", label)
        event = events_by_id.get(event_id)
        if event is None:
            raise ValueError(f"Unknown event_id '{event_id}' in {label}.")

        leader_id = _require_non_empty(row.get("user_id"), "user_id", label)
        leader = users_by_id.get(leader_id)
        if leader is None:
            raise ValueError(f"Unknown user_id '{leader_id}' in {label}.")
        if leader.role != "participant":
            raise ValueError(
                f"Registration leader '{leader_id}' must have role 'participant' in {label}."
            )

        try:
            registered_on = date.fromisoformat(
                _require_non_empty(row.get("registered_on"), "registered_on", label)
            )
        except ValueError as exc:
            raise ValueError(f"Invalid registered_on in {label}: {exc}") from exc

        team_name = (row.get("team_name") or "").strip() or None
        raw_member_ids = (row.get("team_member_ids") or "").strip()

        if not raw_member_ids:
            member_ids = [leader_id]
        else:
            parsed_ids = [part.strip() for part in raw_member_ids.split(";")]
            if any(not part for part in parsed_ids):
                raise ValueError(f"Empty member ID in team_member_ids in {label}.")
            if len(set(parsed_ids)) != len(parsed_ids):
                raise ValueError(f"Duplicate member ID in team_member_ids in {label}.")
            member_ids = parsed_ids if leader_id in parsed_ids else [leader_id, *parsed_ids]

        for member_id in member_ids:
            member_user = users_by_id.get(member_id)
            if member_user is None:
                raise ValueError(f"Unknown team member '{member_id}' in {label}.")
            if member_user.role != "participant":
                raise ValueError(
                    f"Team member '{member_id}' must have role 'participant' in {label}."
                )

        if not (event.team_size_min <= len(member_ids) <= event.team_size_max):
            raise ValueError(
                f"Member count {len(member_ids)} out of range "
                f"[{event.team_size_min}, {event.team_size_max}] for {event_id} in {label}."
            )

        registrations.append(
            Registration(
                registration_id=reg_id,
                event_id=event_id,
                user_id=leader_id,
                team_name=team_name,
                registered_on=registered_on,
                status="active",
                checked_in_at=None,
            )
        )
        for member_id in member_ids:
            members.append(
                RegistrationMember(
                    registration_id=reg_id,
                    user_id=member_id,
                )
            )

    return registrations, members


def seed_database(engine: Engine, data_dir: Path) -> SeedSummary:
    """Create tables if needed, apply migrations, and import CSV seed data idempotently."""
    Base.metadata.create_all(bind=engine)
    apply_migrations(engine)
    session_factory = sessionmaker(
        bind=engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )

    with session_factory() as session:
        with session.begin():
            if engine.dialect.name == "postgresql":
                session.execute(
                    text("SELECT pg_advisory_xact_lock(:lock_id)"),
                    {"lock_id": SEED_ADVISORY_LOCK_ID},
                )

            existing = session.get(SeedImport, SEED_KEY)
            if existing is not None:
                return SeedSummary(
                    skipped=True,
                    users_count=0,
                    events_count=0,
                    registrations_count=0,
                    members_count=0,
                )

            users_rows = _read_csv_rows(data_dir / "users.csv")
            events_rows = _read_csv_rows(data_dir / "events.csv")
            registrations_rows = _read_csv_rows(data_dir / "registrations.csv")

            users, users_by_id = _parse_users(users_rows)
            events, events_by_id = _parse_events(events_rows)
            registrations, members = _parse_registrations(
                registrations_rows,
                users_by_id=users_by_id,
                events_by_id=events_by_id,
            )

            session.add_all(users)
            session.add_all(events)
            session.flush()

            session.add_all(registrations)
            session.flush()

            session.add_all(members)
            session.flush()

            session.add(SeedImport(seed_key=SEED_KEY))

            return SeedSummary(
                skipped=False,
                users_count=len(users),
                events_count=len(events),
                registrations_count=len(registrations),
                members_count=len(members),
            )


def main() -> None:
    """CLI entry point for `python -m app.seed`."""
    settings = SeedSettings()
    engine = create_engine_for_url(settings.database_url)
    try:
        summary = seed_database(engine=engine, data_dir=settings.resolved_data_dir)
    finally:
        engine.dispose()

    if summary.skipped:
        print(f"Seed '{SEED_KEY}' already imported; skipping.")
    else:
        print(
            f"Seed '{SEED_KEY}' completed: "
            f"{summary.users_count} users, "
            f"{summary.events_count} events, "
            f"{summary.registrations_count} registrations, "
            f"{summary.members_count} registration members."
        )


if __name__ == "__main__":
    main()
