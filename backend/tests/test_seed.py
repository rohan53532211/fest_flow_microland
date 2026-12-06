"""Tests for idempotent CSV seeding and relational integrity."""

from pathlib import Path

import pytest
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.models import Event, Registration, RegistrationMember, SeedImport, User
from app.seed import SEED_KEY, seed_database


def test_seed_imports_expected_counts(seeded_engine: Engine) -> None:
    """Verify initial CSV import creates exact user, event, and registration counts."""
    factory = sessionmaker(bind=seeded_engine)
    with factory() as session:
        user_count = session.scalar(select(func.count()).select_from(User))
        organiser_count = session.scalar(
            select(func.count()).select_from(User).where(User.role == "organiser")
        )
        participant_count = session.scalar(
            select(func.count()).select_from(User).where(User.role == "participant")
        )
        event_count = session.scalar(select(func.count()).select_from(Event))
        reg_count = session.scalar(select(func.count()).select_from(Registration))
        seed_marker = session.get(SeedImport, SEED_KEY)

    assert user_count == 20
    assert organiser_count == 2
    assert participant_count == 18
    assert event_count == 15
    assert reg_count == 9
    assert seed_marker is not None


def test_seed_is_idempotent_and_preserves_changes(
    seeded_engine: Engine,
    data_dir: Path,
) -> None:
    """Running seed twice creates no duplicates and preserves later DB edits."""
    factory = sessionmaker(bind=seeded_engine)
    with factory() as session:
        event = session.get(Event, "EV02")
        assert event is not None
        event.venue = "Updated Main Lab"

        reg = session.get(Registration, "R006")
        assert reg is not None
        reg.status = "cancelled"
        session.commit()

    second_run = seed_database(seeded_engine, data_dir)
    assert second_run.skipped is True

    with factory() as session:
        assert session.scalar(select(func.count()).select_from(User)) == 20
        assert session.scalar(select(func.count()).select_from(Event)) == 15
        assert session.scalar(select(func.count()).select_from(Registration)) == 9

        event_after = session.get(Event, "EV02")
        reg_after = session.get(Registration, "R006")
        assert event_after is not None and event_after.venue == "Updated Main Lab"
        assert reg_after is not None and reg_after.status == "cancelled"


def test_r008_team_membership(db_session: Session) -> None:
    """Verify R008 belongs to EV01 with leader U10 and members U10, U11, U12."""
    reg = db_session.get(Registration, "R008")
    assert reg is not None
    assert reg.event_id == "EV01"
    assert reg.user_id == "U10"
    assert reg.team_name == "Null Pointers"
    assert reg.status == "active"

    member_ids = set(
        db_session.scalars(
            select(RegistrationMember.user_id).where(
                RegistrationMember.registration_id == "R008"
            )
        ).all()
    )
    assert member_ids == {"U10", "U11", "U12"}


def test_seed_rolls_back_on_invalid_csv(pg_engine: Engine, tmp_path: Path) -> None:
    """Invalid seed data must roll back and not record SeedImport."""
    (tmp_path / "users.csv").write_text(
        "user_id,role,name,email\nU01,Organiser,Admin,admin@test\n",
        encoding="utf-8",
    )
    (tmp_path / "events.csv").write_text(
        "event_id,event_name,category,date,start_time,end_time,venue,capacity,team_size_min,team_size_max,fee_inr\n"
        "EV01,Test Event,Technical,2027-02-12,10:00,12:00,Hall,10,1,1,0\n",
        encoding="utf-8",
    )
    # Invalid: U01 is an organiser, not a participant.
    (tmp_path / "registrations.csv").write_text(
        "registration_id,event_id,user_id,team_name,team_member_ids,registered_on\n"
        "R001,EV01,U01,,,2027-01-20\n",
        encoding="utf-8",
    )

    with pytest.raises(ValueError, match="participant"):
        seed_database(pg_engine, tmp_path)

    factory = sessionmaker(bind=pg_engine)
    with factory() as session:
        assert session.scalar(select(func.count()).select_from(User)) == 0
        assert session.scalar(select(func.count()).select_from(Event)) == 0
        assert session.get(SeedImport, SEED_KEY) is None
