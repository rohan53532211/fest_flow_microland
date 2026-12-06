"""Tests for protected organiser check-in desk APIs and role enforcement."""

from fastapi.testclient import TestClient

from tests.helpers import login_headers


def test_organiser_endpoints_reject_participants(client: TestClient) -> None:
    """Participants cannot access organiser registration lists or check-in endpoints."""
    part_headers = login_headers(client, "U08")

    list_res = client.get("/organiser/events/EV01/registrations", headers=part_headers)
    assert list_res.status_code == 403
    assert list_res.json()["detail"]["code"] == "FORBIDDEN"

    checkin_res = client.post(
        "/organiser/events/EV01/check-in",
        json={"registration_id": "R008"},
        headers=part_headers,
    )
    assert checkin_res.status_code == 403
    assert checkin_res.json()["detail"]["code"] == "FORBIDDEN"


def test_organiser_checkin_flow_search_and_counts(client: TestClient) -> None:
    """Organiser can list, search, and atomically check in registrations once."""
    org_headers = login_headers(client, "U01")
    u03_headers = login_headers(client, "U03")

    # Cancel R001 on EV11 so EV11 has 4 active and 1 cancelled
    cancel_res = client.post("/registrations/R001/cancel", headers=u03_headers)
    assert cancel_res.status_code == 200

    # Check-in R002 on EV11
    checkin_res = client.post(
        "/organiser/events/EV11/check-in",
        json={"registration_id": "R002"},
        headers=org_headers,
    )
    assert checkin_res.status_code == 200, checkin_res.text
    checked_item = checkin_res.json()
    assert checked_item["registration_id"] == "R002"
    assert checked_item["is_checked_in"] is True
    assert checked_item["checked_in_at"] is not None
    assert checked_item["checked_in_by"] == "U01"

    # Duplicate check-in must fail atomically
    dup_checkin = client.post(
        "/organiser/events/EV11/check-in",
        json={"registration_id": "R002"},
        headers=org_headers,
    )
    assert dup_checkin.status_code == 409
    assert dup_checkin.json()["detail"]["code"] == "ALREADY_CHECKED_IN"

    # Cancelled ticket check-in must fail
    cancelled_checkin = client.post(
        "/organiser/events/EV11/check-in",
        json={"registration_id": "R001"},
        headers=org_headers,
    )
    assert cancelled_checkin.status_code == 409
    assert cancelled_checkin.json()["detail"]["code"] == "REGISTRATION_CANCELLED"

    # Event-specific validation: R008 belongs to EV01, not EV11
    wrong_event_checkin = client.post(
        "/organiser/events/EV11/check-in",
        json={"registration_id": "R008"},
        headers=org_headers,
    )
    assert wrong_event_checkin.status_code == 422
    assert wrong_event_checkin.json()["detail"]["code"] == "EVENT_MISMATCH"

    # Verify DB counts on EV11 desk
    desk_res = client.get("/organiser/events/EV11/registrations", headers=org_headers)
    assert desk_res.status_code == 200
    desk = desk_res.json()
    assert desk["registered_count"] == 4
    assert desk["checked_in_count"] == 1
    assert desk["cancelled_count"] == 1
    assert desk["seats_left"] == 1
    assert desk["total"] == 5

    # Search by registration ID or participant name (including team members on EV01)
    search_id = client.get(
        "/organiser/events/EV11/registrations",
        params={"q": "r002"},
        headers=org_headers,
    )
    assert search_id.status_code == 200
    assert [i["registration_id"] for i in search_id.json()["items"]] == ["R002"]

    search_member = client.get(
        "/organiser/events/EV01/registrations",
        params={"q": "pooja"},
        headers=org_headers,
    )
    assert search_member.status_code == 200
    assert [i["registration_id"] for i in search_member.json()["items"]] == ["R008"]
