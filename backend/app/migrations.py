"""Idempotent additive schema migrations for existing PostgreSQL databases."""

from __future__ import annotations

from collections.abc import Callable

from sqlalchemy import Engine, text
from sqlalchemy.orm import Session, sessionmaker

MIGRATION_ADVISORY_LOCK_ID = 420771002


def _migrate_001_initial_schema(_session: Session) -> None:
    """Baseline marker for Phase 1 schema created via metadata.create_all."""


def _migrate_002_phase2_registration_lifecycle(session: Session) -> None:
    """Add Phase 2 audit columns and active-leader partial unique index."""
    session.execute(
        text(
            """
            ALTER TABLE registrations
            ADD COLUMN IF NOT EXISTS cancelled_at TIMESTAMPTZ NULL
            """
        )
    )
    session.execute(
        text(
            """
            ALTER TABLE registrations
            ADD COLUMN IF NOT EXISTS checked_in_by VARCHAR(32) NULL
            REFERENCES users(user_id) ON DELETE RESTRICT
            """
        )
    )
    session.execute(
        text(
            """
            CREATE UNIQUE INDEX IF NOT EXISTS uq_registrations_active_event_leader
            ON registrations (event_id, user_id)
            WHERE status = 'active'
            """
        )
    )


MIGRATIONS: tuple[tuple[str, Callable[[Session], None]], ...] = (
    ("001_initial_schema", _migrate_001_initial_schema),
    ("002_phase2_registration_lifecycle", _migrate_002_phase2_registration_lifecycle),
)


def apply_migrations(engine: Engine) -> list[str]:
    """Apply any pending additive migrations without deleting existing data."""
    if engine.dialect.name != "postgresql":
        raise RuntimeError("FestFlow migrations require PostgreSQL.")

    factory = sessionmaker(bind=engine, autocommit=False, autoflush=False)
    newly_applied: list[str] = []

    with factory() as session:
        with session.begin():
            session.execute(
                text("SELECT pg_advisory_xact_lock(:lock_id)"),
                {"lock_id": MIGRATION_ADVISORY_LOCK_ID},
            )
            session.execute(
                text(
                    """
                    CREATE TABLE IF NOT EXISTS schema_migrations (
                        version VARCHAR(64) PRIMARY KEY,
                        applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                    )
                    """
                )
            )
            existing_versions = {
                row[0]
                for row in session.execute(text("SELECT version FROM schema_migrations")).all()
            }

            for version, fn in MIGRATIONS:
                if version in existing_versions:
                    continue
                fn(session)
                session.execute(
                    text("INSERT INTO schema_migrations (version) VALUES (:version)"),
                    {"version": version},
                )
                newly_applied.append(version)

    return newly_applied
