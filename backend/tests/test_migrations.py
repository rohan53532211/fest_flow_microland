"""Tests for idempotent Phase 2 schema migrations preserving existing data."""

from sqlalchemy import Engine, text

from app.migrations import apply_migrations


def test_migration_upgrades_phase1_schema_without_deleting_data(pg_engine: Engine) -> None:
    """Simulate a Phase 1 database and verify Phase 2 migration preserves rows."""
    with pg_engine.begin() as conn:
        # Revert schema to Phase 1 shape and insert existing Phase 1 rows.
        conn.execute(text("DROP TABLE IF EXISTS schema_migrations"))
        conn.execute(text("DROP INDEX IF EXISTS uq_registrations_active_event_leader"))
        conn.execute(text("ALTER TABLE registrations DROP COLUMN IF EXISTS cancelled_at"))
        conn.execute(text("ALTER TABLE registrations DROP COLUMN IF EXISTS checked_in_by"))

        conn.execute(
            text(
                """
                INSERT INTO users (user_id, name, email, role)
                VALUES ('U03', 'Ananya Sharma', 'ananya3@student.test', 'participant')
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO events (
                    event_id, event_name, category, date, start_time, end_time,
                    venue, capacity, team_size_min, team_size_max, fee_inr
                )
                VALUES (
                    'EV11', 'Cloud 101 Workshop', 'Workshop', '2027-02-12', '10:30', '12:30',
                    'Seminar Hall B', 5, 1, 1, 0
                )
                """
            )
        )
        conn.execute(
            text(
                """
                INSERT INTO registrations (
                    registration_id, event_id, user_id, team_name, registered_on, status
                )
                VALUES ('R001', 'EV11', 'U03', NULL, '2027-01-20', 'active')
                """
            )
        )

    applied_first = apply_migrations(pg_engine)
    assert "002_phase2_registration_lifecycle" in applied_first

    # Repeated migration is a safe no-op
    applied_second = apply_migrations(pg_engine)
    assert applied_second == []

    with pg_engine.connect() as conn:
        reg_row = conn.execute(
            text(
                """
                SELECT registration_id, status, cancelled_at, checked_in_by
                FROM registrations
                WHERE registration_id = 'R001'
                """
            )
        ).one()
        assert reg_row.registration_id == "R001"
        assert reg_row.status == "active"
        assert reg_row.cancelled_at is None
        assert reg_row.checked_in_by is None
