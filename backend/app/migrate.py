"""CLI entry point to run additive database migrations safely.

Run via:
    python -m app.migrate
"""

from app.database import Base, create_engine_for_url
from app.migrations import apply_migrations
from app.seed import SeedSettings


def main() -> None:
    """Ensure base tables exist and apply any pending migrations."""
    settings = SeedSettings()
    engine = create_engine_for_url(settings.database_url)
    try:
        Base.metadata.create_all(bind=engine)
        applied = apply_migrations(engine)
    finally:
        engine.dispose()

    if applied:
        print(f"Applied migrations: {', '.join(applied)}")
    else:
        print("Database schema is already up to date.")


if __name__ == "__main__":
    main()
