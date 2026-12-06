"""Tests for health check endpoint and error handling."""

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.database import get_db


def test_health_ok(client: TestClient) -> None:
    """GET /health returns 200 when database connectivity check succeeds."""
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "database": "connected"}


def test_health_returns_503_without_leaking_connection_details(
    test_app: FastAPI,
) -> None:
    """GET /health returns 503 and hides internal DB connection strings on failure."""

    class FailingSession:
        def execute(self, _stmt):
            raise OperationalError(
                "SELECT 1",
                {},
                Exception("connection to postgres://secret:password@db.internal:5432 failed"),
            )

    def broken_db():
        yield FailingSession()

    test_app.dependency_overrides[get_db] = broken_db
    with TestClient(test_app) as test_client:
        response = test_client.get("/health")

    assert response.status_code == 503
    body = response.json()
    assert body == {
        "detail": {
            "code": "DATABASE_UNAVAILABLE",
            "message": "Database is unavailable.",
        }
    }
    assert "secret" not in response.text
    assert "db.internal" not in response.text
