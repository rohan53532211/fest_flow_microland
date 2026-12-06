"""Tests for demo authentication, JWT validation, and role dependencies."""

from datetime import datetime, timedelta, timezone

import jwt
from fastapi.testclient import TestClient
from sqlalchemy.orm import Session

from app.config import Settings
from app.dependencies import JWT_ALGORITHM
from app.models import User
from tests.helpers import login_headers


def test_list_demo_users_returns_minimal_fields(client: TestClient) -> None:
    """GET /auth/users returns 20 users with only user_id, name, and role."""
    response = client.get("/auth/users")
    assert response.status_code == 200
    users = response.json()
    assert len(users) == 20
    assert set(users[0].keys()) == {"user_id", "name", "role"}
    roles = {u["role"] for u in users}
    assert roles == {"organiser", "participant"}


def test_valid_login_and_me(client: TestClient) -> None:
    """POST /auth/login issues a valid bearer token and /auth/me returns the DB user."""
    response = client.post("/auth/login", json={"user_id": "U08"})
    assert response.status_code == 200
    body = response.json()
    assert body["token_type"] == "bearer"
    assert body["user"] == {
        "user_id": "U08",
        "name": "Vikram Menon",
        "role": "participant",
    }

    me_response = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me_response.status_code == 200
    assert me_response.json() == {
        "user_id": "U08",
        "name": "Vikram Menon",
        "email": "vikram8@student.test",
        "role": "participant",
    }


def test_unknown_user_login_fails(client: TestClient) -> None:
    """POST /auth/login rejects unknown user_id with structured 404."""
    response = client.post("/auth/login", json={"user_id": "U999"})
    assert response.status_code == 404
    assert response.json()["detail"]["code"] == "USER_NOT_FOUND"


def test_missing_invalid_and_expired_tokens_rejected(
    client: TestClient,
    test_settings: Settings,
) -> None:
    """Missing, malformed, wrong-secret, and expired tokens all return 401."""
    # Missing token
    res_missing = client.get("/auth/me")
    assert res_missing.status_code == 401
    assert res_missing.json()["detail"]["code"] == "UNAUTHORIZED"

    # Malformed token
    res_bad = client.get(
        "/auth/me",
        headers={"Authorization": "Bearer not-a-valid-jwt"},
    )
    assert res_bad.status_code == 401
    assert res_bad.json()["detail"]["code"] == "INVALID_TOKEN"

    # Token signed with wrong secret
    wrong_secret_token = jwt.encode(
        {"sub": "U08", "exp": datetime.now(timezone.utc) + timedelta(minutes=10)},
        "wrong-secret-key-that-is-at-least-32-bytes",
        algorithm=JWT_ALGORITHM,
    )
    res_wrong_sig = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {wrong_secret_token}"},
    )
    assert res_wrong_sig.status_code == 401
    assert res_wrong_sig.json()["detail"]["code"] == "INVALID_TOKEN"

    # Expired token
    expired_token = jwt.encode(
        {"sub": "U08", "exp": datetime.now(timezone.utc) - timedelta(minutes=1)},
        test_settings.jwt_secret,
        algorithm=JWT_ALGORITHM,
    )
    res_expired = client.get(
        "/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert res_expired.status_code == 401
    assert res_expired.json()["detail"]["code"] == "TOKEN_EXPIRED"


def test_role_permissions_enforced_from_database(
    client: TestClient,
    db_session: Session,
    test_settings: Settings,
) -> None:
    """Role checks use the database role and enforce participant/organiser boundaries."""
    participant_headers = login_headers(client, "U08")
    organiser_headers = login_headers(client, "U01")

    # Participant directory: participant allowed, organiser forbidden
    part_ok = client.get("/participants", headers=participant_headers)
    assert part_ok.status_code == 200
    participants = part_ok.json()
    assert len(participants) == 18
    assert set(participants[0].keys()) == {"user_id", "name"}

    part_forbidden = client.get("/participants", headers=organiser_headers)
    assert part_forbidden.status_code == 403
    assert part_forbidden.json()["detail"]["code"] == "FORBIDDEN"

    # Test-only organiser route: organiser allowed, participant forbidden
    org_ok = client.get("/__test/organiser-only", headers=organiser_headers)
    assert org_ok.status_code == 200
    assert org_ok.json() == {"user_id": "U01", "role": "organiser"}

    org_forbidden = client.get("/__test/organiser-only", headers=participant_headers)
    assert org_forbidden.status_code == 403
    assert org_forbidden.json()["detail"]["code"] == "FORBIDDEN"

    # Forged role claim in JWT is ignored; DB role is authoritative
    forged_token = jwt.encode(
        {
            "sub": "U08",
            "role": "organiser",
            "exp": datetime.now(timezone.utc) + timedelta(minutes=10),
        },
        test_settings.jwt_secret,
        algorithm=JWT_ALGORITHM,
    )
    forged_res = client.get(
        "/__test/organiser-only",
        headers={"Authorization": f"Bearer {forged_token}"},
    )
    assert forged_res.status_code == 403

    # Updating DB role immediately changes authorization on next request
    user = db_session.get(User, "U08")
    assert user is not None
    user.role = "organiser"
    db_session.commit()

    promoted_res = client.get("/__test/organiser-only", headers=participant_headers)
    assert promoted_res.status_code == 200
    assert promoted_res.json() == {"user_id": "U08", "role": "organiser"}
