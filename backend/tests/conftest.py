"""Pytest configuration and PostgreSQL fixtures for FestFlow tests."""

from __future__ import annotations

import os
from collections.abc import Generator
from pathlib import Path

import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.orm import Session, sessionmaker

TEST_JWT_SECRET = "pytest-festflow-secret-key-not-for-production-use"


def _require_test_database_url() -> str:
    test_url = os.getenv("TEST_DATABASE_URL", "").strip()
    if not test_url:
        raise RuntimeError(
            "TEST_DATABASE_URL must be set to a dedicated PostgreSQL database for tests."
        )
    app_url = os.getenv("DATABASE_URL", "").strip()
    if app_url and app_url == test_url:
        raise RuntimeError(
            "TEST_DATABASE_URL must be separate from DATABASE_URL so app data is never dropped."
        )
    return test_url


# Ensure Settings validation can construct test settings without touching prod secrets.
_TEST_DB_URL = _require_test_database_url()
os.environ.setdefault("DATABASE_URL", _TEST_DB_URL)
os.environ.setdefault("JWT_SECRET", TEST_JWT_SECRET)

from app.config import Settings, get_settings  # noqa: E402
from app.database import Base, create_engine_for_url, get_db  # noqa: E402
from app.dependencies import require_organiser  # noqa: E402
from app.main import create_app  # noqa: E402
from app.models import User  # noqa: E402
from app.seed import seed_database  # noqa: E402


@pytest.fixture(scope="session")
def data_dir() -> Path:
    """Return the path to backend/data CSV files."""
    return Path(__file__).resolve().parent.parent / "data"


@pytest.fixture(scope="session")
def test_settings(data_dir: Path) -> Settings:
    """Return deterministic settings pointing strictly at TEST_DATABASE_URL."""
    return Settings(
        database_url=_TEST_DB_URL,
        jwt_secret=TEST_JWT_SECRET,
        access_token_expire_minutes=60,
        frontend_origins="http://localhost:5173,http://localhost:3000",
        data_dir=data_dir,
    )


@pytest.fixture(scope="function")
def pg_engine() -> Generator[Engine, None, None]:
    """Create a clean PostgreSQL schema on TEST_DATABASE_URL for each test."""
    engine = create_engine_for_url(_TEST_DB_URL)
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    try:
        yield engine
    finally:
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture(scope="function")
def seeded_engine(pg_engine: Engine, data_dir: Path) -> Engine:
    """PostgreSQL engine seeded with the initial CSV dataset."""
    seed_database(pg_engine, data_dir)
    return pg_engine


@pytest.fixture(scope="function")
def db_session(seeded_engine: Engine) -> Generator[Session, None, None]:
    """Provide a synchronous SQLAlchemy session bound to the seeded test DB."""
    factory = sessionmaker(
        bind=seeded_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )
    session = factory()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(scope="function")
def test_app(seeded_engine: Engine, test_settings: Settings) -> FastAPI:
    """Build FastAPI app wired to the seeded test DB plus a test-only organiser route."""
    get_settings.cache_clear()
    application = create_app()

    factory = sessionmaker(
        bind=seeded_engine,
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )

    def override_get_db() -> Generator[Session, None, None]:
        session = factory()
        try:
            yield session
        finally:
            session.close()

    def override_get_settings() -> Settings:
        return test_settings

    application.dependency_overrides[get_db] = override_get_db
    application.dependency_overrides[get_settings] = override_get_settings

    # Test-only endpoint for verifying require_organiser without polluting production routes.
    @application.get("/__test/organiser-only")
    def organiser_only_probe(user: User = Depends(require_organiser)) -> dict[str, str]:
        return {"user_id": user.user_id, "role": user.role}

    return application


@pytest.fixture(scope="function")
def client(test_app: FastAPI) -> Generator[TestClient, None, None]:
    """Return a FastAPI TestClient backed by the seeded test database."""
    with TestClient(test_app) as test_client:
        yield test_client
