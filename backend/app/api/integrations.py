from contextlib import closing
from uuid import UUID

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import current_user, require_admin, require_manager
from app.db.session import get_session
from app.models import IntegrationConfig, User
from app.schemas.resources import (
    GitHubInput,
    JiraInput,
    LocalLLMInput,
    LocalLLMTestInput,
    WebhookSecretInput,
)
from app.services.access import get_project
from app.services.github import ProviderError
from app.services.integrations import cipher, jira_config, llm_config
from app.services.jira import JiraProvider, sync_jira_issues
from app.services.sync import upsert

router = APIRouter(tags=["Integrations"])


def llm_status(settings, llm):
    enabled = bool(llm.get("enabled"))
    default = "mock" if settings.mock_llm else settings.llm_provider
    return {
        "llm_provider": llm["provider"] if enabled else default,
        "local_llm_enabled": enabled,
        "local_llm_provider": llm.get("provider", "ollama"),
        "local_llm_base_url": llm.get("base_url") or settings.ollama_base_url,
        "local_llm_model": llm.get("model") or settings.ollama_model,
    }


@router.get("/integrations")
def integrations(
    project_id: UUID,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    get_project(session, project_id, user)
    providers = set(
        session.scalars(select(IntegrationConfig.provider).filter_by(project_id=project_id))
    )
    settings = request.app.state.settings

    def read_config(provider, loader):
        if provider in providers and settings.integration_encryption_key:
            try:
                return loader(session, project_id, settings) or {}
            except HTTPException as error:
                if error.status_code != 503:
                    raise
        return {}

    jira = read_config("jira", jira_config)
    status = llm_status(settings, read_config("llm", llm_config))
    effective_provider = status["llm_provider"]
    return {
        "github_configured": "github" in providers,
        "gitlab_configured": "gitlab" in providers,
        "jira_configured": "jira" in providers,
        "jira_project_key": jira.get("project_key"),
        "jira_base_url": jira.get("base_url"),
        "webhook_configured": "webhook" in providers,
        **status,
        "gemini_configured": bool(
            settings.gemini_api_key and settings.gemini_api_key.get_secret_value()
        ),
        "openai_configured": bool(
            (settings.openai_api_key and settings.openai_api_key.get_secret_value())
            or (
                settings.openai_base_url
                and settings.openai_base_url.rstrip("/") != "https://api.openai.com/v1"
            )
            or effective_provider in {"openai", "openai-compatible", "local"}
        ),
        "ollama_configured": bool(
            effective_provider == "ollama"
            and (
                status["local_llm_enabled"] or (settings.ollama_base_url and settings.ollama_model)
            )
        ),
    }


def save_secret(session, user, settings, project_id, provider, secret):
    get_project(session, project_id, user)
    encrypted = cipher(settings).encrypt(secret.encode()).decode()
    upsert(
        session,
        IntegrationConfig,
        {"project_id": project_id, "provider": provider},
        {"encrypted_token": encrypted},
    )
    session.commit()
    return {f"{provider}_configured": True}


def delete_secret(session, user, project_id, provider):
    get_project(session, project_id, user)
    config = session.scalar(
        select(IntegrationConfig).filter_by(project_id=project_id, provider=provider)
    )
    if config:
        session.delete(config)
        session.commit()
    return Response(status_code=204)


@router.post("/integrations/github", status_code=201)
def save_github(
    data: GitHubInput,
    request: Request,
    user: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    return save_secret(
        session, user, request.app.state.settings, data.project_id, "github", data.token
    )


@router.delete("/integrations/github", status_code=204)
def delete_github(
    project_id: UUID, user: User = Depends(require_admin), session: Session = Depends(get_session)
):
    return delete_secret(session, user, project_id, "github")


@router.post("/integrations/gitlab", status_code=201)
def save_gitlab(
    data: GitHubInput,
    request: Request,
    user: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    return save_secret(
        session, user, request.app.state.settings, data.project_id, "gitlab", data.token
    )


@router.delete("/integrations/gitlab", status_code=204)
def delete_gitlab(
    project_id: UUID, user: User = Depends(require_admin), session: Session = Depends(get_session)
):
    return delete_secret(session, user, project_id, "gitlab")


@router.post("/integrations/jira", status_code=201)
def save_jira(
    data: JiraInput,
    request: Request,
    user: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    return save_secret(
        session,
        user,
        request.app.state.settings,
        data.project_id,
        "jira",
        data.model_dump_json(exclude={"project_id"}),
    )


@router.delete("/integrations/jira", status_code=204)
def delete_jira(
    project_id: UUID, user: User = Depends(require_admin), session: Session = Depends(get_session)
):
    return delete_secret(session, user, project_id, "jira")


@router.post("/integrations/webhook", status_code=201)
def save_webhook(
    data: WebhookSecretInput,
    request: Request,
    user: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    return save_secret(
        session, user, request.app.state.settings, data.project_id, "webhook", data.secret
    )


@router.delete("/integrations/webhook", status_code=204)
def delete_webhook(
    project_id: UUID, user: User = Depends(require_admin), session: Session = Depends(get_session)
):
    return delete_secret(session, user, project_id, "webhook")


@router.post("/integrations/jira/sync")
def sync_jira(
    project_id: UUID,
    request: Request,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    get_project(session, project_id, user)
    config = jira_config(session, project_id, request.app.state.settings)
    if not config:
        raise HTTPException(404, "Jira yapılandırılmadı.")
    try:
        with closing(JiraProvider(**config)) as provider:
            return sync_jira_issues(session, project_id, provider)
    except ProviderError as error:
        raise HTTPException(502, str(error)) from None


@router.post("/integrations/llm")
def save_llm(
    data: LocalLLMInput,
    request: Request,
    user: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    settings = request.app.state.settings
    save_secret(
        session,
        user,
        settings,
        data.project_id,
        "llm",
        data.model_dump_json(exclude={"project_id"}),
    )
    return llm_status(settings, data.model_dump())


@router.delete("/integrations/llm", status_code=204)
def delete_llm(
    project_id: UUID, user: User = Depends(require_admin), session: Session = Depends(get_session)
):
    return delete_secret(session, user, project_id, "llm")


@router.post("/integrations/llm/test")
def discover_models(
    data: LocalLLMTestInput,
    user: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    get_project(session, data.project_id, user)
    path, collection, field = (
        ("/api/tags", "models", "name") if data.provider == "ollama" else ("/models", "data", "id")
    )
    try:
        response = httpx.get(data.base_url + path, timeout=5)
        response.raise_for_status()
        payload = response.json()
        if not isinstance(payload, dict) or not isinstance(payload.get(collection, []), list):
            raise ValueError
        models = [
            item[field]
            for item in payload.get(collection, [])
            if isinstance(item, dict) and isinstance(item.get(field), str)
        ]
    except (httpx.HTTPError, httpx.InvalidURL, ValueError):
        return {
            "reachable": False,
            "models": [],
            "model_available": False,
            "error": (
                "Yerel LLM sunucusuna ulaşılamadı. "
                "Sunucunun çalıştığını ve adresi kontrol edin."
            ),
        }
    return {
        "reachable": True,
        "models": models,
        "model_available": data.model in models if data.model else bool(models),
    }
