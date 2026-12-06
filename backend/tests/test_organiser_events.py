"""Tests for organiser event management, validation, and CSV export."""

import csv
import io

from fastapi.testclient import TestClient

from app.routes.organiser import sanitize_csv_cell
from tests.helpers import login_headers


def test_organiser_events_overview_and_role_protection(client: TestClient) -> None:
    """Organiser event list returns real DB counts; participants get 403."""
    part_headers = login_headers(client, "U08")
    org_headers = login_headers(client, "U01")

    assert client.get("/organiser/events", headers=part_headers).status_code == 403
    assert (
        client.post(
            "/organiser/events",
            json={
                "event_name": "Unauthorized Event",
                "category": "Fun",
                "date": "2027-02-14",
                "start_time": "10:00",
                "end_time": "11:00",
                "venue": "Lawn",
                "capacity": 10,
                "team_size_min": 1,
                "team_size_max": 1,
                "fee_inr": 0,
            },
            headers=part_headers,
        ).status_code
        == 403
    )
    assert client.get("/organiser/events/EV01/export", headers=part_headers).status_code == 403

    # Check in R002 and cancel R001 on EV11 to verify counts match DB
    u03_headers = login_headers(client, "U03")
    assert client.post("/registrations/R001/cancel", headers=u03_headers).status_code == 200
    assert (
        client.post(
            "/organiser/events/EV11/check-in",
            json={"registration_id": "R002"},
            headers=org_headers,
        ).status_code
        == 200
    )

    res = client.get("/organiser/events", headers=org_headers)
    assert res.status_code == 200
    items = {ev["event_id"]: ev for ev in res.json()["items"]}
    assert res.json()["total"] == 15
    assert items["EV11"]["registration_count"] == 4
    assert items["EV11"]["seats_left"] == 1
    assert items["EV11"]["checked_in_count"] == 1
    assert items["EV11"]["cancelled_count"] == 1


def test_organiser_create_and_edit_event_validations(client: TestClient) -> None:
    """Organiser can create/edit events, while invalidating or clashing edits are rejected."""
    org_headers = login_headers(client, "U01")
    u08_headers = login_headers(client, "U08")

    # Create new event
    create_res = client.post(
        "/organiser/events",
        json={
            "event_name": "Design Jam",
            "category": "Technical",
            "date": "2027-02-14",
            "start_time": "17:00",
            "end_time": "19:00",
            "venue": "Design Studio",
            "capacity": 25,
            "team_size_min": 1,
            "team_size_max": 2,
            "fee_inr": 50,
            "description": "Two-hour product design sprint.",
        },
        headers=org_headers,
    )
    assert create_res.status_code == 201, create_res.text
    created = create_res.json()
    assert created["event_id"] == "EV16"
    assert created["seats_left"] == 25

    # Reject reducing capacity below active registrations on EV11 (5 active)
    cap_err = client.put(
        "/organiser/events/EV11",
        json={
            "event_name": "Cloud 101 Workshop",
            "category": "Workshop",
            "date": "2027-02-12",
            "start_time": "10:30",
            "end_time": "12:30",
            "venue": "Seminar Hall B",
            "capacity": 4,
            "team_size_min": 1,
            "team_size_max": 1,
            "fee_inr": 0,
        },
        headers=org_headers,
    )
    assert cap_err.status_code == 409
    assert cap_err.json()["detail"]["code"] == "CAPACITY_TOO_LOW"

    # Reject changing team_size_max below R008's 3 active members on EV01
    team_err = client.put(
        "/organiser/events/EV01",
        json={
            "event_name": "CodeSprint 6-Hour Hackathon",
            "category": "Technical",
            "date": "2027-02-12",
            "start_time": "10:00",
            "end_time": "16:00",
            "venue": "Lecture Hall Complex",
            "capacity": 60,
            "team_size_min": 2,
            "team_size_max": 2,
            "fee_inr": 200,
        },
        headers=org_headers,
    )
    assert team_err.status_code == 409
    assert team_err.json()["detail"]["code"] == "INVALIDATES_REGISTRATIONS"

    # U08 is already registered on EV02 (2027-02-12 11:00-13:00).
    # Register U08 on EV16 (2027-02-14 17:00-19:00), then try moving EV16 to overlap EV02.
    reg_res = client.post(
        "/registrations",
        json={"event_id": "EV16", "team_member_ids": []},
        headers=u08_headers,
    )
    assert reg_res.status_code == 201

    clash_edit = client.put(
        "/organiser/events/EV16",
        json={
            "event_name": "Design Jam",
            "category": "Technical",
            "date": "2027-02-12",
            "start_time": "12:00",
            "end_time": "14:00",
            "venue": "Design Studio",
            "capacity": 25,
            "team_size_min": 1,
            "team_size_max": 2,
            "fee_inr": 50,
        },
        headers=org_headers,
    )
    assert clash_edit.status_code == 409
    detail = clash_edit.json()["detail"]
    assert detail["code"] == "SCHEDULE_CONFLICT"
    assert "Vikram Menon" in detail["message"]
    assert "Competitive Programming Duel" in detail["message"]


def test_csv_export_and_formula_injection_protection(client: TestClient) -> None:
    """Exported CSV includes participant/team/check-in data and neutralizes formulas."""
    assert sanitize_csv_cell("=CMD('calc')") == "'=CMD('calc')"
    assert sanitize_csv_cell("+SUM(1,2)") == "'+SUM(1,2)"
    assert sanitize_csv_cell("-1+1") == "'-1+1"
    assert sanitize_csv_cell("@SUM(A1)") == "'@SUM(A1)"
    assert sanitize_csv_cell("\t=1") == "'\t=1"
    assert sanitize_csv_cell("  =HYPERLINK()") == "'  =HYPERLINK()"
    assert sanitize_csv_cell("Null Pointers") == "Null Pointers"

    u14_headers = login_headers(client, "U14")
    org_headers = login_headers(client, "U01")

    # Register a team with a spreadsheet-formula team_name on EV01
    reg_res = client.post(
        "/registrations",
        json={
            "event_id": "EV01",
            "team_name": "=CMD('calc')",
            "team_member_ids": ["U15"],
        },
        headers=u14_headers,
    )
    assert reg_res.status_code == 201
    new_reg_id = reg_res.json()["registration_id"]

    export_res = client.get("/organiser/events/EV01/export", headers=org_headers)
    assert export_res.status_code == 200
    assert "text/csv" in export_res.headers["content-type"]
    assert "EV01_registrations.csv" in export_res.headers["content-disposition"]

    rows = list(csv.DictReader(io.StringIO(export_res.text)))
    by_id = {row["registration_id"]: row for row in rows}
    assert "R008" in by_id
    assert by_id["R008"]["team_name"] == "Null Pointers"
    assert by_id["R008"]["member_ids"] == "U10;U11;U12"
    assert by_id[new_reg_id]["team_name"] == "'=CMD('calc')"
