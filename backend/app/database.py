"""SQLAlchemy engine, session factory, and FastAPI DB dependency."""

from collections.abc import Generator
from functools import lru_cache

from sqlalchemy import Engine, create_engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings, normalize_database_url


class Base(DeclarativeBase):
    """Declarative base class for all FestFlow ORM models."""


def create_engine_for_url(database_url: str) -> Engine:
    """Create a synchronous SQLAlchemy engine for the given PostgreSQL URL."""
    return create_engine(
        normalize_database_url(database_url),
        pool_pre_ping=True,
    )


@lru_cache
def get_engine() -> Engine:
    """Return the cached SQLAlchemy engine configured from Settings."""
    settings = get_settings()
    return create_engine_for_url(settings.database_url)


@lru_cache
def get_session_factory() -> sessionmaker[Session]:
    """Return the cached synchronous session factory."""
    return sessionmaker(
        bind=get_engine(),
        autocommit=False,
        autoflush=False,
        expire_on_commit=False,
    )


def get_db() -> Generator[Session, None, None]:
    """Yield a synchronous SQLAlchemy session per request."""
    session_factory = get_session_factory()
    db = session_factory()
    try:
        yield db
    finally:
        db.close()
