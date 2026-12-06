"""Tests for participant registration, capacity, clashes, concurrency, and cancellation."""

from concurrent.futures import ThreadPoolExecutor

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.models import Event, Registration
from tests.helpers import login_headers


def test_individual_and_team_registration_success(client: TestClient) -> None:
    """Participants can create solo and team registrations and view tickets."""
    # Individual registration on EV02 (team_size 1..1) by U14
    u14_headers = login_headers(client, "U14")
    solo_res = client.post(
        "/registrations",
        json={"event_id": "EV02", "team_member_ids": []},
        headers=u14_headers,
    )
    assert solo_res.status_code == 201, solo_res.text
    solo_data = solo_res.json()
    assert solo_data["event_id"] == "EV02"
    assert solo_data["user_id"] == "U14"
    assert solo_data["is_captain"] is True
    assert solo_data["status"] == "active"
    assert solo_data["is_checked_in"] is False
    assert [m["user_id"] for m in solo_data["members"]] == ["U14"]

    # Team registration on EV01 (team_size 2..4) by U15 with U16 and U17 (captain omitted -> auto-included)
    u15_headers = login_headers(client, "U15")
    team_res = client.post(
        "/registrations",
        json={
            "event_id": "EV01",
            "team_name": "Byte Squad",
            "team_member_ids": ["U16", "U17"],
        },
        headers=u15_headers,
    )
    assert team_res.status_code == 201, team_res.text
    team_data = team_res.json()
    assert team_data["team_name"] == "Byte Squad"
    assert {m["user_id"] for m in team_data["members"]} == {"U15", "U16", "U17"}

    # Teammate U16 sees the registration in /registrations/my as non-captain
    u16_headers = login_headers(client, "U16")
    my_res = client.get("/registrations/my", headers=u16_headers)
    assert my_res.status_code == 200
    assert my_res.json()["total"] == 1
    item = my_res.json()["items"][0]
    assert item["registration_id"] == team_data["registration_id"]
    assert item["is_captain"] is False

    # Ticket detail endpoint works for member U16 and forbids unrelated U14
    ticket_ok = client.get(f"/registrations/{team_data['registration_id']}", headers=u16_headers)
    assert ticket_ok.status_code == 200
    assert ticket_ok.json()["ticket_id"] == team_data["registration_id"]

    ticket_forbidden = client.get(
        f"/registrations/{team_data['registration_id']}",
        headers=u14_headers,
    )
    assert ticket_forbidden.status_code == 403


def test_ev11_full_event_rejected_without_changing_capacity(client: TestClient) -> None:
    """EV11 is seeded at full capacity (5/5) and must reject new registrations."""
    u14_headers = login_headers(client, "U14")

    before = client.get("/events/EV11", headers=u14_headers).json()
    assert before["registration_count"] == 5
    assert before["seats_left"] == 0
    assert before["is_full"] is True

    res = client.post(
        "/registrations",
        json={"event_id": "EV11", "team_member_ids": []},
        headers=u14_headers,
    )
    assert res.status_code == 409
    assert res.json()["detail"]["code"] == "EVENT_FULL"

    after = client.get("/events/EV11", headers=u14_headers).json()
    assert after["registration_count"] == 5
    assert after["seats_left"] == 0
    assert after["is_full"] is True


def test_concurrent_registration_for_last_seat_prevents_overbooking(
    test_app: FastAPI,
    seeded_engine: Engine,
) -> None:
    """Simultaneous requests for the last seat allow only one winner."""
    factory = sessionmaker(bind=seeded_engine)
    with factory() as session:
        # Reduce EV10 capacity to 1 so two concurrent users race for the last seat.
        event = session.get(Event, "EV10")
        assert event is not None
        event.capacity = 1
        session.commit()

    with TestClient(test_app) as client_setup:
        u14_headers = login_headers(client_setup, "U14")
        u15_headers = login_headers(client_setup, "U15")

    def attempt_register(headers: dict[str, str]) -> int:
        with TestClient(test_app) as thread_client:
            res = thread_client.post(
                "/registrations",
                json={"event_id": "EV10", "team_member_ids": []},
                headers=headers,
            )
            return res.status_code

    with ThreadPoolExecutor(max_workers=2) as pool:
        statuses = list(pool.map(attempt_register, [u14_headers, u15_headers]))

    assert sorted(statuses) == [201, 409]

    with factory() as session:
        active_count = session.scalar(
            select(func.count(Registration.registration_id)).where(
                Registration.event_id == "EV10",
                Registration.status == "active",
            )
        )
        assert active_count == 1


def test_duplicate_registration_different_team_and_repeated_members_rejected(
    client: TestClient,
) -> None:
    """Prevent duplicate active registrations across teams and repeated member IDs."""
    # U08 is already registered on EV02 (R006)
    u08_headers = login_headers(client, "U08")
    dup_self = client.post(
        "/registrations",
        json={"event_id": "EV02", "team_member_ids": []},
        headers=u08_headers,
    )
    assert dup_self.status_code == 409
    assert dup_self.json()["detail"]["code"] == "ALREADY_REGISTERED"

    # U11 is already a member of R008 on EV01; U14 trying to add U11 to another EV01 team fails
    u14_headers = login_headers(client, "U14")
    dup_member_team = client.post(
        "/registrations",
        json={
            "event_id": "EV01",
            "team_name": "Team Two",
            "team_member_ids": ["U11"],
        },
        headers=u14_headers,
    )
    assert dup_member_team.status_code == 409
    assert dup_member_team.json()["detail"]["code"] == "ALREADY_REGISTERED"

    # Repeated team member IDs in request payload are rejected
    repeated_members = client.post(
        "/registrations",
        json={
            "event_id": "EV01",
            "team_name": "Echoes",
            "team_member_ids": ["U15", "U15"],
        },
        headers=u14_headers,
    )
    assert repeated_members.status_code == 422
    assert repeated_members.json()["detail"]["code"] == "DUPLICATE_TEAM_MEMBERS"


def test_invalid_team_size_and_invalid_participant_rejected(client: TestClient) -> None:
    """Validate team size bounds, nonexistent users, and organiser exclusion."""
    u14_headers = login_headers(client, "U14")

    # Too few members for EV01 (min 2, max 4)
    too_small = client.post(
        "/registrations",
        json={"event_id": "EV01", "team_member_ids": []},
        headers=u14_headers,
    )
    assert too_small.status_code == 422
    assert too_small.json()["detail"]["code"] == "INVALID_TEAM_SIZE"

    # Too many members for EV01 (captain + 4 = 5 > max 4)
    too_large = client.post(
        "/registrations",
        json={"event_id": "EV01", "team_member_ids": ["U15", "U16", "U17", "U18"]},
        headers=u14_headers,
    )
    assert too_large.status_code == 422
    assert too_large.json()["detail"]["code"] == "INVALID_TEAM_SIZE"

    # Nonexistent participant ID
    unknown_member = client.post(
        "/registrations",
        json={"event_id": "EV01", "team_member_ids": ["U999"]},
        headers=u14_headers,
    )
    assert unknown_member.status_code == 422
    assert unknown_member.json()["detail"]["code"] == "INVALID_PARTICIPANT"

    # Organiser U01 cannot be added to a participant team
    organiser_member = client.post(
        "/registrations",
        json={"event_id": "EV01", "team_member_ids": ["U01"]},
        headers=u14_headers,
    )
    assert organiser_member.status_code == 422
    assert organiser_member.json()["detail"]["code"] == "INVALID_PARTICIPANT"


def test_schedule_conflict_checks_every_team_member(client: TestClient) -> None:
    """Conflict on any teammate blocks registration and names the clashing event."""
    # U14 has no registrations, but U11 is in EV01 (2027-02-12 10:00-16:00).
    # EV03 is on 2027-02-12 14:00-17:00 (overlaps EV01).
    u14_headers = login_headers(client, "U14")
    res = client.post(
        "/registrations",
        json={
            "event_id": "EV03",
            "team_name": "Robo Crew",
            "team_member_ids": ["U11"],
        },
        headers=u14_headers,
    )
    assert res.status_code == 409
    detail = res.json()["detail"]
    assert detail["code"] == "SCHEDULE_CONFLICT"
    assert "Pooja Kulkarni" in detail["message"]
    assert "CodeSprint 6-Hour Hackathon" in detail["message"]


def test_back_to_back_events_are_allowed(client: TestClient) -> None:
    """Events touching at boundaries (14:00 end and 14:00 start) must not clash."""
    # EV10: 2027-02-14 10:00-14:00; EV13: 2027-02-14 14:00-17:00
    u14_headers = login_headers(client, "U14")

    res1 = client.post(
        "/registrations",
        json={"event_id": "EV10", "team_member_ids": []},
        headers=u14_headers,
    )
    assert res1.status_code == 201, res1.text

    res2 = client.post(
        "/registrations",
        json={"event_id": "EV13", "team_member_ids": []},
        headers=u14_headers,
    )
    assert res2.status_code == 201, res2.text


def test_cancellation_releases_capacity_once_and_clears_clashes(client: TestClient) -> None:
    """Captain cancellation releases 1 slot once, preserves history, and removes clashes."""
    u10_headers = login_headers(client, "U10")
    u11_headers = login_headers(client, "U11")

    # EV01 initially has 59 seats left (1 active team R008 with U10, U11, U12)
    assert client.get("/events/EV01", headers=u10_headers).json()["seats_left"] == 59

    # Captain U10 cancels R008
    cancel_res = client.post("/registrations/R008/cancel", headers=u10_headers)
    assert cancel_res.status_code == 200, cancel_res.text
    cancelled = cancel_res.json()
    assert cancelled["status"] == "cancelled"
    assert cancelled["cancelled_at"] is not None

    # Capacity released by exactly 1
    assert client.get("/events/EV01", headers=u10_headers).json()["seats_left"] == 60

    # Repeated cancellation is rejected and does NOT release extra seats
    repeat_res = client.post("/registrations/R008/cancel", headers=u10_headers)
    assert repeat_res.status_code == 409
    assert repeat_res.json()["detail"]["code"] == "ALREADY_CANCELLED"
    assert client.get("/events/EV01", headers=u10_headers).json()["seats_left"] == 60

    # History is preserved for both captain and teammate
    u11_history = client.get("/registrations/my", headers=u11_headers).json()
    assert u11_history["total"] == 1
    assert u11_history["items"][0]["status"] == "cancelled"

    # Teammate U11 no longer clashes with EV03 (14:00-17:00) and can register with U14
    u14_headers = login_headers(client, "U14")
    ev03_res = client.post(
        "/registrations",
        json={"event_id": "EV03", "team_name": "Freed Bots", "team_member_ids": ["U11"]},
        headers=u14_headers,
    )
    assert ev03_res.status_code == 201, ev03_res.text


def test_unauthorised_cancellation_and_cancel_after_checkin_blocked(
    client: TestClient,
    db_session: Session,
) -> None:
    """Teammates/strangers cannot cancel; checked-in tickets cannot be cancelled."""
    u11_headers = login_headers(client, "U11")  # teammate on R008, not captain
    u14_headers = login_headers(client, "U14")  # unrelated participant

    teammate_cancel = client.post("/registrations/R008/cancel", headers=u11_headers)
    assert teammate_cancel.status_code == 403
    assert teammate_cancel.json()["detail"]["code"] == "FORBIDDEN"

    stranger_cancel = client.post("/registrations/R008/cancel", headers=u14_headers)
    assert stranger_cancel.status_code == 403

    # Check in R006 (U08 on EV02) via organiser U01, then verify U08 cannot cancel R006
    org_headers = login_headers(client, "U01")
    checkin = client.post(
        "/organiser/events/EV02/check-in",
        json={"registration_id": "R006"},
        headers=org_headers,
    )
    assert checkin.status_code == 200

    u08_headers = login_headers(client, "U08")
    cancel_checked = client.post("/registrations/R006/cancel", headers=u08_headers)
    assert cancel_checked.status_code == 409
    assert cancel_checked.json()["detail"]["code"] == "CANCEL_AFTER_CHECKIN"

    # Verify DB still shows R006 active
    reg = db_session.get(Registration, "R006")
    assert reg is not None and reg.status == "active"
