"""Tests for deterministic clash-free My Fest Planner."""

from datetime import time

from fastapi.testclient import TestClient

from tests.helpers import login_headers


def _overlaps(a_start: str, a_end: str, b_start: str, b_end: str) -> bool:
    return a_start < b_end and a_end > b_start


def test_planner_rejects_organiser_and_invalid_window(client: TestClient) -> None:
    """Planner is participant-only and validates time_window_end > time_window_start."""
    org_headers = login_headers(client, "U01")
    part_headers = login_headers(client, "U14")

    assert client.post("/planner/suggest", json={}, headers=org_headers).status_code == 403

    bad_window = client.post(
        "/planner/suggest",
        json={"time_window_start": "16:00", "time_window_end": "14:00"},
        headers=part_headers,
    )
    assert bad_window.status_code == 422


def test_planner_excludes_full_registered_and_clashing_events(client: TestClient) -> None:
    """Planner excludes full events, existing registrations, and overlaps with active bookings."""
    # U10 is in EV01 (2027-02-12 10:00-16:00).
    # On 2027-02-12: EV02 (11-13), EV03 (14-17), EV11 (10:30-12:30, full), EV15 (15-17) ALL overlap EV01!
    # Only EV06 (18:00-21:00) on 2027-02-12 does NOT overlap EV01!
    u10_headers = login_headers(client, "U10")
    res = client.post(
        "/planner/suggest",
        json={"preferred_dates": ["2027-02-12"], "max_events": 10},
        headers=u10_headers,
    )
    assert res.status_code == 200, res.text
    data = res.json()

    assert [b["event_id"] for b in data["existing_bookings"]] == ["EV01"]
    suggested_ids = [ev["event_id"] for ev in data["suggested_events"]]
    assert suggested_ids == ["EV06"]
    assert data["suggested_events"][0]["requires_team"] is True
    assert "Team required" in data["suggested_events"][0]["participation_note"]


def test_planner_produces_pairwise_non_overlapping_schedule_and_filters(client: TestClient) -> None:
    """Suggested events never overlap each other and respect solo/free/time filters."""
    u14_headers = login_headers(client, "U14")

    # All days, solo-eligible only, free only
    res = client.post(
        "/planner/suggest",
        json={"solo_only": True, "free_only": True, "max_events": 10},
        headers=u14_headers,
    )
    assert res.status_code == 200
    items = res.json()["suggested_events"]
    assert len(items) >= 2

    # Check filters and zero pairwise overlaps
    for ev in items:
        assert ev["seats_left"] > 0
        assert ev["team_size_min"] <= 1
        assert float(ev["fee_inr"]) == 0.0
        assert ev["event_id"] != "EV11"  # EV11 is full

    for i in range(len(items)):
        for j in range(i + 1, len(items)):
            if items[i]["date"] == items[j]["date"]:
                assert not _overlaps(
                    items[i]["start_time"],
                    items[i]["end_time"],
                    items[j]["start_time"],
                    items[j]["end_time"],
                )

    # Impossible filter combination returns clean empty state
    empty_res = client.post(
        "/planner/suggest",
        json={
            "categories": ["Gaming"],
            "free_only": True,
        },
        headers=u14_headers,
    )
    assert empty_res.status_code == 200
    assert empty_res.json()["total_suggested"] == 0
    assert empty_res.json()["suggested_events"] == []
