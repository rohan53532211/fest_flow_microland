"""Application configuration loaded from environment variables."""

from functools import lru_cache
from pathlib import Path

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


def normalize_database_url(url: str) -> str:
    """Ensure PostgreSQL URLs use the psycopg v3 SQLAlchemy dialect."""
    cleaned = url.strip()
    if not cleaned:
        raise ValueError("DATABASE_URL must not be empty.")
    if cleaned.startswith("postgres://"):
        return "postgresql+psycopg://" + cleaned[len("postgres://") :]
    if cleaned.startswith("postgresql://"):
        return "postgresql+psycopg://" + cleaned[len("postgresql://") :]
    return cleaned


class Settings(BaseSettings):
    """Runtime settings for the FestFlow FastAPI backend."""

    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str
    jwt_secret: str
    access_token_expire_minutes: int = 120
    frontend_origins: str = "http://localhost:5173,http://localhost:3000"
    data_dir: Path | None = None
    gemini_api_key: str | None = None
    gemini_model: str = "gemini-2.5-flash"
    ai_timeout_seconds: float = 10.0

    @field_validator("database_url")
    @classmethod
    def validate_database_url(cls, value: str) -> str:
        return normalize_database_url(value)

    @field_validator("jwt_secret")
    @classmethod
    def validate_jwt_secret(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("JWT_SECRET must not be empty.")
        return cleaned

    @field_validator("access_token_expire_minutes")
    @classmethod
    def validate_expiry(cls, value: int) -> int:
        if value <= 0:
            raise ValueError("ACCESS_TOKEN_EXPIRE_MINUTES must be positive.")
        return value

    @field_validator("frontend_origins")
    @classmethod
    def validate_frontend_origins(cls, value: str) -> str:
        origins = [item.strip() for item in value.split(",") if item.strip()]
        if "*" in origins:
            raise ValueError("Wildcard '*' is not allowed in FRONTEND_ORIGINS.")
        return value

    @field_validator("ai_timeout_seconds")
    @classmethod
    def validate_ai_timeout(cls, value: float) -> float:
        if value <= 0:
            raise ValueError("AI_TIMEOUT_SECONDS must be positive.")
        return value

    @property
    def resolved_gemini_api_key(self) -> str | None:
        if not self.gemini_api_key:
            return None
        cleaned = self.gemini_api_key.strip()
        return cleaned or None

    @property
    def allowed_origins(self) -> list[str]:
        """Return normalized CORS origin strings without trailing slashes."""
        return [
            origin.strip().rstrip("/")
            for origin in self.frontend_origins.split(",")
            if origin.strip()
        ]

    @property
    def resolved_data_dir(self) -> Path:
        """Return configured CSV directory or default backend/data path."""
        if self.data_dir is not None:
            return self.data_dir
        return Path(__file__).resolve().parent.parent / "data"


@lru_cache
def get_settings() -> Settings:
    """Return cached application settings."""
    return Settings()
