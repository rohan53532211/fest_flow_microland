"""Tests for read-only event catalogue, filters, and capacity calculations."""

from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.models import Registration
from tests.helpers import login_headers


def test_events_list_returns_all_sorted_and_formatted(client: TestClient) -> None:
    """GET /events returns all 15 events sorted by date, start_time, event_id."""
    headers = login_headers(client, "U08")
    response = client.get("/events", headers=headers)
    assert response.status_code == 200
    payload = response.json()
    assert payload["total"] == 15
    assert len(payload["items"]) == 15

    # First day starts with EV01 at 10:00 on 2027-02-12
    first = payload["items"][0]
    assert first["event_id"] == "EV01"
    assert first["date"] == "2027-02-12"
    assert first["start_time"] == "10:00"
    assert first["end_time"] == "16:00"

    # Verify ordering invariant across all items
    sort_keys = [(e["date"], e["start_time"], e["event_id"]) for e in payload["items"]]
    assert sort_keys == sorted(sort_keys)


def test_ev11_is_full_and_ev01_has_59_seats_left(client: TestClient) -> None:
    """Verify capacity math for solo full event EV11 and team event EV01."""
    headers = login_headers(client, "U01")

    ev11_res = client.get("/events/EV11", headers=headers)
    assert ev11_res.status_code == 200
    ev11 = ev11_res.json()
    assert ev11["capacity"] == 5
    assert ev11["registration_count"] == 5
    assert ev11["seats_left"] == 0
    assert ev11["is_full"] is True
    assert ev11["capacity_unit"] == "participant"

    ev01_res = client.get("/events/EV01", headers=headers)
    assert ev01_res.status_code == 200
    ev01 = ev01_res.json()
    assert ev01["capacity"] == 60
    assert ev01["registration_count"] == 1
    assert ev01["seats_left"] == 59
    assert ev01["is_full"] is False
    assert ev01["capacity_unit"] == "team"


def test_cancelled_registrations_consume_zero_slots(
    client: TestClient,
    db_session: Session,
) -> None:
    """Cancelling a registration frees its slot in capacity calculations."""
    headers = login_headers(client, "U08")

    reg = db_session.get(Registration, "R001")
    assert reg is not None
    reg.status = "cancelled"
    db_session.commit()

    ev11 = client.get("/events/EV11", headers=headers).json()
    assert ev11["registration_count"] == 4
    assert ev11["seats_left"] == 1
    assert ev11["is_full"] is False


def test_event_filters_work_together(client: TestClient) -> None:
    """q, date, category, and available_only combine as AND filters."""
    headers = login_headers(client, "U08")

    # available_only=true excludes EV11 (full)
    avail_res = client.get("/events", params={"available_only": "true"}, headers=headers)
    assert avail_res.status_code == 200
    avail_ids = {item["event_id"] for item in avail_res.json()["items"]}
    assert "EV11" not in avail_ids
    assert avail_res.json()["total"] == 14

    # Workshop events on 2027-02-12 in Seminar Hall B: EV11 is excluded when available_only=true
    filtered_full = client.get(
        "/events",
        params={
            "q": "seminar hall b",
            "date": "2027-02-12",
            "category": "workshop",
            "available_only": "true",
        },
        headers=headers,
    )
    assert filtered_full.status_code == 200
    assert filtered_full.json() == {"items": [], "total": 0}

    # Without available_only=true, EV11 matches
    filtered_all = client.get(
        "/events",
        params={
            "q": "seminar hall b",
            "date": "2027-02-12",
            "category": "workshop",
        },
        headers=headers,
    )
    assert filtered_all.status_code == 200
    assert filtered_all.json()["total"] == 1
    assert filtered_all.json()["items"][0]["event_id"] == "EV11"

    # Search by event name + date
    coding_res = client.get(
        "/events",
        params={"q": "codesprint", "date": "2027-02-12", "category": "Technical"},
        headers=headers,
    )
    assert coding_res.status_code == 200
    assert coding_res.json()["total"] == 1
    assert coding_res.json()["items"][0]["event_id"] == "EV01"


def test_missing_event_returns_404(client: TestClient) -> None:
    """GET /events/{unknown} returns structured 404."""
    headers = login_headers(client, "U08")
    response = client.get("/events/EV999", headers=headers)
    assert response.status_code == 404
    assert response.json()["detail"] == {
        "code": "EVENT_NOT_FOUND",
        "message": "Event not found.",
    }
