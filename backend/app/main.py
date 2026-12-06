"""FastAPI application entry point for FestFlow."""

from fastapi import Depends, FastAPI, HTTPException, status
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.config import get_settings
from app.database import get_db
from app.routes.assistant import router as assistant_router
from app.routes.auth import router as auth_router
from app.routes.events import router as events_router
from app.routes.organiser import router as organiser_router
from app.routes.participants import router as participants_router
from app.routes.planner import router as planner_router
from app.routes.registrations import router as registrations_router


def create_app() -> FastAPI:
    """Build and configure the FastAPI application instance."""
    settings = get_settings()

    application = FastAPI(
        title="FestFlow API",
        version="0.1.0",
        description="Backend API for FestFlow campus fest management (Phase 1).",
        docs_url="/docs",
        redoc_url="/redoc",
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.allowed_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["Content-Disposition"],
    )

    @application.get("/health", tags=["health"])
    def health_check(db: Session = Depends(get_db)) -> dict[str, str]:
        """Verify database connectivity without exposing connection details."""
        try:
            db.execute(text("SELECT 1"))
        except SQLAlchemyError as exc:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail={
                    "code": "DATABASE_UNAVAILABLE",
                    "message": "Database is unavailable.",
                },
            ) from exc
        return {"status": "ok", "database": "connected"}

    application.include_router(auth_router)
    application.include_router(participants_router)
    application.include_router(events_router)
    application.include_router(registrations_router)
    application.include_router(organiser_router)
    application.include_router(planner_router)
    application.include_router(assistant_router)

    return application


app = create_app()
