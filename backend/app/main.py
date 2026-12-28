import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.auth import router as auth_router
from app.api.health import router as health_router
from app.api.integrations import router as integration_router
from app.api.jobs import router as job_router
from app.api.reports import router as report_router
from app.api.resources import router as resource_router
from app.api.webhooks import router as webhook_router
from app.api.workspace import router as workspace_router
from app.core.config import Settings, get_settings
from app.db.session import build_engine
from app.services.seed import seed_demo_data


def create_app(settings: Settings | None = None) -> FastAPI:
    config = settings or get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app.state.engine = build_engine(config)
        try:
            if config.demo_mode:
                try:
                    with Session(app.state.engine) as session:
                        seed_demo_data(session)
                except Exception as error:
                    logging.getLogger(__name__).warning(
                        "Demo verileri yüklenemedi (%s).", type(error).__name__
                    )
            yield
        finally:
            app.state.engine.dispose()

    app = FastAPI(
        title="ScopeGuard API",
        description="LLM destekli kod denetimi ve sprint sadakat analizi.",
        version="0.2.0",
        lifespan=lifespan,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=config.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
        allow_headers=["Content-Type", "Authorization"],
    )
    app.include_router(health_router)
    app.state.settings = config
    app.state.started_at = datetime.now(UTC)

    @app.exception_handler(RequestValidationError)
    async def validation_error(_request: Request, error: RequestValidationError) -> JSONResponse:
        # Raw validation errors include input values, including passwords and API tokens.
        return JSONResponse(
            status_code=422,
            content={
                "detail": [
                    {"loc": item["loc"], "msg": item["msg"], "type": item["type"]}
                    for item in error.errors()
                ]
            },
        )

    app.include_router(auth_router, prefix="/api/v1")
    app.include_router(webhook_router, prefix="/api/v1")
    app.include_router(workspace_router, prefix="/api/v1")
    app.include_router(resource_router, prefix="/api/v1")
    app.include_router(integration_router, prefix="/api/v1")
    app.include_router(job_router, prefix="/api/v1")
    app.include_router(report_router, prefix="/api/v1")
    return app
