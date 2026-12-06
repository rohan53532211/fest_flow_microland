"""Shared test helper functions."""

from fastapi.testclient import TestClient


def login_headers(client: TestClient, user_id: str) -> dict[str, str]:
    """Authenticate as a demo user and return Bearer authorization headers."""
    response = client.post("/auth/login", json={"user_id": user_id})
    assert response.status_code == 200, response.text
    token = response.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}
