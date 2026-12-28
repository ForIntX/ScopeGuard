import hashlib
import hmac
import json
import os
from datetime import UTC, datetime, timedelta
from unittest.mock import Mock

import httpx
import pytest
from cryptography.fernet import Fernet
from fastapi.testclient import TestClient
from pydantic import SecretStr
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.core.security import passwords
from app.db.session import build_engine, get_session
from app.main import create_app
from app.models import (
    AIRecommendation,
    AnalysisJob,
    Commit,
    Finding,
    IntegrationConfig,
    PullRequest,
    Report,
    Repository,
    Sprint,
    SprintAnalysis,
    SprintTask,
    User,
)
from app.services.seed import seed_demo_data

pytestmark = pytest.mark.skipif(not os.getenv("TEST_DATABASE_URL"), reason="PostgreSQL required")


@pytest.fixture
def client():
    settings = Settings(
        _env_file=None,
        database_url=os.environ["TEST_DATABASE_URL"],
        jwt_secret="phase2-test-key-for-isolated-database-only-123456",
        integration_encryption_key=Fernet.generate_key().decode(),
    )
    engine = build_engine(settings)
    with engine.connect() as connection:
        transaction = connection.begin()
        session = Session(bind=connection, join_transaction_mode="create_savepoint")
        app = create_app(settings)
        app.dependency_overrides[get_session] = lambda: session
        with TestClient(app) as test_client:
            yield test_client, session
        session.close()
        transaction.rollback()
    engine.dispose()


def register(client, email="admin@example.com", name="Admin User"):
    response = client.post(
        "/api/v1/auth/register",
        json={"email": email, "name": name, "password": "Strong-test-password-123"},
    )
    assert response.status_code == 201, response.text
    data = response.json()
    return data, {"Authorization": f"Bearer {data['access_token']}"}


def test_bootstrap_register_login_and_secret_redaction(client):
    api, session = client
    assert api.get("/api/v1/auth/status").json()["setup_required"]
    first, headers = register(api)
    second, _ = register(api, "developer@example.com", "Developer")
    assert first["user"]["role"] == "admin"
    assert second["user"]["role"] == "developer"
    assert "password" not in str(first["user"])
    user = session.scalar(select(User).where(User.email == "admin@example.com"))
    assert user.password_hash != "Strong-test-password-123"
    assert passwords.verify("Strong-test-password-123", user.password_hash)
    assert api.get("/api/v1/auth/me", headers=headers).status_code == 200
    assert (
        api.post(
            "/api/v1/auth/login", json={"email": "admin@example.com", "password": "wrong"}
        ).status_code
        == 401
    )
    assert api.get("/api/v1/projects").status_code == 401
    assert (
        api.get("/api/v1/projects", headers={"Authorization": "Bearer invalid"}).status_code == 401
    )


def test_project_repository_permissions_and_membership(client):
    api, _ = client
    _, admin_headers = register(api)
    developer, developer_headers = register(api, "developer@example.com", "Developer")
    project = api.post(
        "/api/v1/projects", headers=admin_headers, json={"name": "Real project"}
    ).json()
    assert api.get("/api/v1/projects", headers=developer_headers).json() == []
    assert (
        api.post(
            "/api/v1/projects", headers=developer_headers, json={"name": "Forbidden"}
        ).status_code
        == 403
    )
    assert (
        api.get(f"/api/v1/projects/{project['id']}/members", headers=developer_headers).status_code
        == 404
    )
    assert (
        api.post(
            f"/api/v1/projects/{project['id']}/members",
            headers=admin_headers,
            json={"user_id": developer["user"]["id"]},
        ).status_code
        == 201
    )
    assert len(api.get("/api/v1/projects", headers=developer_headers).json()) == 1
    repo = {"project_id": project["id"], "owner": "scopeguard", "repo_name": "api"}
    assert api.post("/api/v1/repositories", headers=developer_headers, json=repo).status_code == 403
    created = api.post("/api/v1/repositories", headers=admin_headers, json=repo)
    assert created.status_code == 201
    assert api.post("/api/v1/repositories", headers=admin_headers, json=repo).status_code == 409
    assert len(api.get("/api/v1/repositories", headers=developer_headers).json()) == 1
    member_url = f"/api/v1/projects/{project['id']}/members/{developer['user']['id']}"
    assert api.delete(member_url, headers=developer_headers).status_code == 403
    assert api.delete(member_url, headers=admin_headers).status_code == 204
    assert api.delete(member_url, headers=admin_headers).status_code == 404
    assert api.get("/api/v1/projects", headers=developer_headers).json() == []
    assert api.delete(f"/api/v1/projects/{project['id']}", headers=admin_headers).status_code == 204
    assert api.get("/api/v1/repositories", headers=admin_headers).json() == []


def test_registration_cannot_request_privilege_and_last_admin_is_preserved(client):
    api, _ = client
    admin, headers = register(api)
    response = api.post(
        "/api/v1/auth/register",
        json={
            "name": "New User",
            "email": "new@example.com",
            "password": "Strong-test-password-123",
            "role": "admin",
        },
    )
    assert response.status_code == 201
    assert response.json()["user"]["role"] == "developer"
    assert (
        api.patch(
            f"/api/v1/users/{admin['user']['id']}", headers=headers, json={"role": "developer"}
        ).status_code
        == 409
    )


def test_real_sprint_task_workflow_and_empty_analysis(client):
    api, _ = client
    _, headers = register(api)
    project = api.post("/api/v1/projects", headers=headers, json={"name": "Sprint project"}).json()
    sprint = api.post(
        "/api/v1/sprints",
        headers=headers,
        json={
            "project_id": project["id"],
            "name": "Sprint 1",
            "goal": "Improve authentication security",
            "start_date": "2026-10-01",
            "end_date": "2026-10-14",
            "status": "active",
        },
    ).json()
    assert (
        api.post(f"/api/v1/sprints/{sprint['id']}/analyze", headers=headers).json()["score"] is None
    )
    task = api.post(
        "/api/v1/issues",
        headers=headers,
        json={
            "project_id": project["id"],
            "sprint_id": sprint["id"],
            "title": "Improve authentication security",
            "status": "completed",
        },
    )
    assert task.status_code == 201
    result = api.post(f"/api/v1/sprints/{sprint['id']}/analyze", headers=headers).json()
    assert result["completed_tasks"] == 1
    assert result["task_completion_score"] == 100
    assert result["semantic_alignment_score"] == 100
    assert result["score"] == 70
    report = api.post(f"/api/v1/reports/sprint/{sprint['id']}", headers=headers)
    assert report.status_code == 201
    assert "pdf" not in report.json()
    pdf = api.get(f"/api/v1/reports/{report.json()['id']}/download", headers=headers)
    assert pdf.status_code == 200 and pdf.content.startswith(b"%PDF")
    assert pdf.headers["content-type"] == "application/pdf"
    for path, item in [("reports", report.json()), ("issues", task.json()), ("sprints", sprint)]:
        url = f"/api/v1/{path}/{item['id']}"
        assert api.delete(url, headers=headers).status_code == 204
        assert api.delete(url, headers=headers).status_code == 404


def test_integration_tokens_are_encrypted_and_never_returned(client):
    api, session = client
    _, headers = register(api)
    project = api.post("/api/v1/projects", headers=headers, json={"name": "Token project"}).json()
    token = "private-github-token-for-test"
    saved = api.post(
        "/api/v1/integrations/github",
        headers=headers,
        json={"project_id": project["id"], "token": token},
    )
    assert saved.status_code == 201 and token not in saved.text
    config = session.scalar(select(IntegrationConfig))
    assert token not in config.encrypted_token
    assert (
        Fernet(api.app.state.settings.integration_encryption_key.get_secret_value().encode())
        .decrypt(config.encrypted_token.encode())
        .decode()
        == token
    )
    status = api.get(f"/api/v1/integrations?project_id={project['id']}", headers=headers)
    assert status.json()["github_configured"] and token not in status.text
    invalid = token * 100
    rejected = api.post(
        "/api/v1/integrations/github",
        headers=headers,
        json={"project_id": project["id"], "token": invalid},
    )
    assert rejected.status_code == 422
    assert invalid not in rejected.text and "input" not in rejected.text


def test_password_validation_does_not_echo_password(client):
    api, _ = client
    password = "private-password" * 20
    rejected = api.post(
        "/api/v1/auth/register",
        json={"name": "Validation User", "email": "validation@example.com", "password": password},
    )
    assert rejected.status_code == 422 and password not in rejected.text


def test_repository_analysis_persists_findings_and_preserves_review_status(client):
    from app.services.analysis import analyze_repository

    api, session = client
    _, headers = register(api)
    project = api.post(
        "/api/v1/projects", headers=headers, json={"name": "Analysis project"}
    ).json()
    repo_data = api.post(
        "/api/v1/repositories",
        headers=headers,
        json={"project_id": project["id"], "owner": "test", "repo_name": "repo"},
    ).json()
    repo = session.get(Repository, repo_data["id"])

    class SourceProvider:
        def source_snapshot(self, branch):
            return {"app.py": "eval(user_input)\n"}, {
                "commit_sha": "abcdef",
                "scanned_files": 1,
                "eligible_files": 1,
                "partial": False,
            }

    result = analyze_repository(session, repo, SourceProvider(), api.app.state.settings)
    assert result["finding_count"] >= 1 and result["security_score"] < 100
    finding = session.scalar(select(Finding).where(Finding.category == "security"))
    assert (
        api.patch(
            f"/api/v1/findings/{finding.id}", headers=headers, json={"status": "resolved"}
        ).status_code
        == 200
    )
    analyze_repository(session, repo, SourceProvider(), api.app.state.settings)
    session.refresh(finding)
    assert finding.status == "resolved"

    class PartialProvider:
        def source_snapshot(self, branch):
            return {"safe.py": "answer = 42\n"}, {
                "commit_sha": "new-commit",
                "scanned_files": 1,
                "eligible_files": 2,
                "partial": True,
            }

    analyze_repository(session, repo, PartialProvider(), api.app.state.settings)
    session.refresh(finding)
    assert finding.active
    previous_quality = session.scalar(select(Finding).where(Finding.category == "bug-risk"))
    assert previous_quality.active


def test_interrupted_background_job_is_failed_after_restart(client):
    api, session = client
    _, headers = register(api)
    project = api.post("/api/v1/projects", headers=headers, json={"name": "Job project"}).json()
    repository = api.post(
        "/api/v1/repositories",
        headers=headers,
        json={"project_id": project["id"], "owner": "test", "repo_name": "repo"},
    ).json()
    row = AnalysisJob(
        project_id=project["id"],
        repository_id=repository["id"],
        kind="sync",
        status="running",
        created_at=datetime.now(UTC) - timedelta(days=1),
    )
    session.add(row)
    session.commit()
    result = api.get(f"/api/v1/jobs/{row.id}", headers=headers)
    assert result.status_code == 200
    assert result.json()["status"] == "failed"
    assert "yeniden" in result.json()["error"]


def test_extended_integrations_and_jira_sync(client, monkeypatch):
    api, session = client
    _, headers = register(api)
    project_id = api.post("/api/v1/projects", headers=headers, json={"name": "Tools"}).json()["id"]
    url = "/api/v1/integrations"
    params = {"project_id": project_id}
    configs = {
        "gitlab": {"token": "gitlab-private-token"},
        "jira": {
            "base_url": "https://jira.example.com/",
            "email": "jira@example.com",
            "api_token": "jira-private-token",
            "project_key": "PROJ",
        },
        "webhook": {"secret": "webhook-private-token"},
    }
    assert api.post(url + "/jira/sync", headers=headers, params=params).status_code == 404
    for name, config in configs.items():
        response = api.post(f"{url}/{name}", json={**params, **config}, headers=headers)
        assert response.status_code == 201
        assert response.json() == {f"{name}_configured": True}
    status = api.get(url, params=params, headers=headers)
    assert status.json()["jira_project_key"] == "PROJ"
    assert status.json()["jira_base_url"] == "https://jira.example.com"
    rows = session.scalars(select(IntegrationConfig)).all()
    assert len(rows) == 3
    key = api.app.state.settings.integration_encryption_key
    for row in rows:
        assert status.json()[row.provider + "_configured"]
        secret = row.provider + "-private-token"
        assert secret in Fernet(key.get_secret_value()).decrypt(row.encrypted_token).decode()
        for value in [secret, "jira@example.com"]:
            assert value not in row.encrypted_token and value not in status.text
    issue = {
        "key": "PROJ-42",
        "title": "Audit",
        "description": "Security",
        "assignee": "Ece",
        "status": "open",
        "labels": ["api"],
    }
    monkeypatch.setattr("app.services.jira.JiraProvider.fetch_issues", lambda self: [issue])
    assert api.post(url + "/jira/sync", headers=headers, params=params).json() == {
        "synced": 1,
        "project_key": "PROJ",
    }
    task = session.scalars(select(SprintTask)).one()
    sprint = Sprint(
        project_id=task.project_id,
        name="Sprint",
        goal="Audit",
        start_date=datetime.now(UTC).date(),
        end_date=datetime.now(UTC).date(),
    )
    session.add(sprint)
    session.flush()
    task.sprint_id = sprint.id
    session.commit()
    issue["status"] = "completed"
    assert api.post(url + "/jira/sync", headers=headers, params=params).status_code == 200
    task = session.scalars(select(SprintTask)).one()
    assert task.sprint_id == sprint.id and task.status == "completed"
    for invalid in [None, SecretStr(Fernet.generate_key().decode())]:
        api.app.state.settings.integration_encryption_key = invalid
        status = api.get(url, params=params, headers=headers).json()
        assert status["jira_configured"]
        assert status["jira_base_url"] is None and status["jira_project_key"] is None
    for name in configs:
        assert api.delete(f"{url}/{name}", headers=headers, params=params).status_code == 204
    status = api.get(url, params=params, headers=headers).json()
    assert all(not status[name + "_configured"] for name in configs)


@pytest.mark.parametrize("provider", ["github", "gitlab"])
def test_signed_webhooks(client, monkeypatch, provider):
    api, session = client
    _, headers = register(api)
    pid = api.post("/api/v1/projects", headers=headers, json={"name": "Events"}).json()["id"]
    secret = "shared-webhook-secret"
    url = f"/api/v1/webhooks/{provider}/{pid}"
    assert api.post(url).status_code == 404
    assert (
        api.post(
            "/api/v1/integrations/webhook",
            headers=headers,
            json={"project_id": pid, "secret": secret},
        ).status_code
        == 201
    )
    owner = "Team" if provider == "github" else "Team/Sub"
    repo = api.post(
        "/api/v1/repositories",
        headers=headers,
        json={"project_id": pid, "provider": provider, "owner": owner, "repo_name": "Backend"},
    ).json()
    run_job = Mock()
    monkeypatch.setattr("app.api.jobs.run_job", run_job)
    path = owner.lower() + "/backend"
    if provider == "github":
        body = json.dumps({"repository": {"full_name": path}}).encode()
        event = "push"
        auth = "X-Hub-Signature-256"
    else:
        body = json.dumps({"project": {"path_with_namespace": path}}).encode()
        event = "Push Hook"
        auth = "X-Gitlab-Token"

    def send(event, content=body, valid=True):
        signature = (
            "sha256=" + hmac.new(secret.encode(), content, hashlib.sha256).hexdigest()
            if provider == "github"
            else secret
        )
        return api.post(
            url,
            content=content,
            headers={auth: signature if valid else "wrong", f"X-{provider}-Event": event},
        )

    assert send(event, valid=False).status_code == 401
    assert send(event, b"invalid").status_code == 400
    assert send(event, b"{}").json()["reason"] == "repository_not_found"
    assert send("unsupported").json()["reason"] == "unsupported_event"
    if provider == "github":
        ping = send("ping")
        assert ping.status_code == 200 and ping.json() == {"status": "pong"}
    result = send(event)
    assert result.status_code == 202 and result.json()["status"] == "accepted"
    job = session.get(AnalysisJob, result.json()["job_id"])
    assert job.kind == "sync" and str(job.repository_id) == repo["id"]
    assert send(event).json()["reason"] == "job_already_running"
    run_job.assert_called_once_with(api.app.state.engine, api.app.state.settings, job.id)


def test_demo_persistence(client):
    api, session = client
    assert seed_demo_data(session)["seeded"]
    session.expire_all()
    assert not seed_demo_data(session)["seeded"]
    assert len(session.scalars(select(User)).all()) == 2
    assert session.scalars(select(Report)).one().pdf.startswith(b"%PDF")
    assert session.scalars(select(SprintAnalysis)).one().result["score"] > 0
    assert session.scalars(select(AnalysisJob)).one().status == "completed"
    for model in [AIRecommendation, Commit, PullRequest, SprintTask]:
        assert len(session.scalars(select(model)).all()) >= 2
    assert session.scalar(select(AIRecommendation.corrected_code))
    for account in ["demo", "dev"]:
        response = api.post(
            "/api/v1/auth/login",
            json={"email": account + "@scopeguard.local", "password": "ScopeGuardDemo2026!"},
        )
        assert response.status_code == 200
        headers = {"Authorization": "Bearer " + response.json()["access_token"]}
        results = api.get(
            "/api/v1/findings",
            headers=headers,
            params={"severity": "high", "category": "security", "status": "open"},
        ).json()
        assert len(results) == 1 and results[0]["severity"] == "high"


def test_sprint_analysis_provider_and_configuration_fallback(client, monkeypatch):
    api, session = client
    seed_demo_data(session)
    login = api.post(
        "/api/v1/auth/login",
        json={"email": "demo@scopeguard.local", "password": "ScopeGuardDemo2026!"},
    )
    headers = {"Authorization": "Bearer " + login.json()["access_token"]}
    sprint = session.scalar(select(Sprint))
    settings = api.app.state.settings
    settings.mock_llm = False
    settings.llm_provider = "mock"
    result = api.post(f"/api/v1/sprints/{sprint.id}/analyze", headers=headers).json()
    assert result["provider"] == "deterministic" and result["warnings"]
    settings.llm_provider = "gemini"
    settings.gemini_api_key = SecretStr("test")
    monkeypatch.setattr(
        "app.services.llm.GeminiProvider.raw_review",
        lambda self, prompt: '{"semantic_alignment_score":80,"summary":"Uyumlu"}',
    )
    report = api.post(f"/api/v1/reports/sprint/{sprint.id}", headers=headers)
    assert report.status_code == 201
    result = report.json()["snapshot"]["analysis"]
    assert result["provider"] == "gemini" and result["ai_generated"]
    assert result["semantic_alignment_score"] == 80 and "Uyumlu" in result["explanation"]


def test_project_llm_toggle_and_reset(client):
    api, session = client
    _, headers = register(api)
    api.app.state.settings.mock_llm = True
    pid = api.post("/api/v1/projects", headers=headers, json={"name": "Local"}).json()["id"]
    other = api.post("/api/v1/projects", headers=headers, json={"name": "Other"}).json()["id"]
    url = "/api/v1/integrations"
    params = {"project_id": pid}
    payload = {
        **params,
        "enabled": True,
        "provider": "ollama",
        "base_url": "http://server:11434/",
        "model": " coder ",
    }
    result = api.post(url + "/llm", headers=headers, json=payload)
    assert result.status_code == 200
    assert result.json() == {
        "llm_provider": "ollama",
        "local_llm_enabled": True,
        "local_llm_provider": "ollama",
        "local_llm_base_url": "http://server:11434",
        "local_llm_model": "coder",
    }
    row = session.scalars(select(IntegrationConfig).filter_by(provider="llm")).one()
    assert "coder" not in row.encrypted_token
    status = api.get(url, headers=headers, params=params).json()
    assert status["ollama_configured"] and status["local_llm_enabled"]
    assert (
        api.get(url, headers=headers, params={"project_id": other}).json()["llm_provider"] == "mock"
    )
    assert (
        api.post(url + "/llm", headers=headers, json={**payload, "model": " "}).status_code == 422
    )
    payload["enabled"] = False
    result = api.post(url + "/llm", headers=headers, json=payload)
    assert result.json()["llm_provider"] == "mock"
    status = api.get(url, headers=headers, params=params).json()
    assert not status["local_llm_enabled"] and status["local_llm_model"] == "coder"
    assert api.delete(url + "/llm", headers=headers, params=params).status_code == 204
    assert session.scalar(select(IntegrationConfig)) is None
    assert api.get(url, headers=headers, params=params).json()["llm_provider"] == "mock"


@pytest.mark.parametrize("provider,path", [("ollama", "/api/tags"), ("local", "/models")])
def test_local_llm_discovery(client, monkeypatch, provider, path):
    api, session = client
    _, headers = register(api)
    pid = api.post("/api/v1/projects", headers=headers, json={"name": "Models"}).json()["id"]
    url = "/api/v1/integrations/llm/test"
    payload = {
        "project_id": pid,
        "provider": provider,
        "base_url": "http://server/",
        "model": "coder",
    }
    body = (
        {"models": [{"name": "coder"}, None, {}]}
        if provider == "ollama"
        else {"data": [{"id": "coder"}]}
    )
    request = httpx.Request("GET", "http://server" + path)
    get = Mock(
        side_effect=[
            httpx.Response(200, json=body, request=request),
            httpx.ConnectError("private"),
            httpx.Response(500, text="private", request=request),
            httpx.Response(200, text="private", request=request),
        ]
    )
    monkeypatch.setattr(httpx, "get", get)
    result = api.post(url, headers=headers, json=payload)
    assert result.status_code == 200
    assert result.json() == {"reachable": True, "model_available": True, "models": ["coder"]}
    get.assert_called_once_with("http://server" + path, timeout=5)
    for _ in range(3):
        result = api.post(url, headers=headers, json=payload)
        assert result.status_code == 200 and not result.json()["reachable"]
        assert result.json()["models"] == [] and not result.json()["model_available"]
        assert "private" not in result.text
    assert session.scalar(select(IntegrationConfig)) is None
