from unittest.mock import MagicMock

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError

from app.core.config import Settings
from app.db.session import get_session
from app.main import create_app


@pytest.fixture
def client():
    settings = Settings(
        _env_file=None,
        database_url="postgresql+psycopg://test:test@localhost:1/test",
        cors_origins=["http://localhost:5173"],
    )
    app = create_app(settings)
    with TestClient(app) as test_client:
        yield test_client


def test_liveness_is_independent_of_database(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json() == {"status": "ok", "service": "scopeguard-api"}


def test_ready_when_database_connects(client):
    session = MagicMock()
    client.app.dependency_overrides[get_session] = lambda: session
    response = client.get("/health/ready")
    assert response.status_code == 200
    assert response.json() == {"status": "ready", "database": "connected"}
    assert str(session.execute.call_args.args[0]) == "SELECT 1"


def test_readiness_failure_does_not_expose_secrets(client, caplog):
    session = MagicMock()
    session.execute.side_effect = OperationalError("secret-token", {}, Exception("private-host"))
    client.app.dependency_overrides[get_session] = lambda: session
    response = client.get("/health/ready")
    assert response.status_code == 503
    assert response.json() == {"status": "unavailable", "database": "unavailable"}
    for secret in ["secret-token", "private-host"]:
        assert secret not in response.text
        assert secret not in caplog.text


def test_openapi_includes_health_contract(client):
    schema = client.get("/openapi.json").json()
    assert "/health" in schema["paths"]
    assert "503" in schema["paths"]["/health/ready"]["get"]["responses"]


def test_cors_only_allows_configured_origin(client):
    allowed = client.get("/health", headers={"Origin": "http://localhost:5173"})
    denied = client.get("/health", headers={"Origin": "https://untrusted.example"})
    assert allowed.headers["access-control-allow-origin"] == "http://localhost:5173"
    assert "access-control-allow-origin" not in denied.headers
