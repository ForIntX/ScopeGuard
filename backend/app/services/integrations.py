import json

from cryptography.fernet import Fernet, InvalidToken
from fastapi import HTTPException
from sqlalchemy import select

from app.models import IntegrationConfig
from app.schemas.resources import LocalLLMInput


def cipher(settings):
    if not settings.integration_encryption_key:
        raise HTTPException(503, "INTEGRATION_ENCRYPTION_KEY ayarlanmalı.")
    try:
        return Fernet(settings.integration_encryption_key.get_secret_value().encode())
    except ValueError:
        raise HTTPException(503, "Entegrasyon şifreleme anahtarı geçersiz.") from None


def get_secret(session, project_id, provider, settings) -> str | None:
    config = session.scalar(
        select(IntegrationConfig).where(
            IntegrationConfig.project_id == project_id, IntegrationConfig.provider == provider
        )
    )
    if not config:
        return None
    try:
        return cipher(settings).decrypt(config.encrypted_token.encode()).decode()
    except (InvalidToken, UnicodeError):
        raise HTTPException(503, "Token çözülemedi. Ayarlar'dan yeniden kaydedin.") from None


def github_token(session, project_id, settings):
    return get_secret(session, project_id, "github", settings)


def gitlab_token(session, project_id, settings):
    return get_secret(session, project_id, "gitlab", settings)


def webhook_secret(session, project_id, settings):
    return get_secret(session, project_id, "webhook", settings)


def jira_config(session, project_id, settings):
    secret = get_secret(session, project_id, "jira", settings)
    if secret is None:
        return None
    try:
        data = json.loads(secret)
        keys = ("base_url", "email", "api_token", "project_key")
        if not all(isinstance(data[key], str) for key in keys):
            raise ValueError
        return {key: data[key] for key in keys}
    except (ValueError, KeyError, TypeError):
        raise HTTPException(503, "Jira ayarlarını yeniden kaydedin.") from None


def llm_config(session, project_id, settings) -> dict | None:
    try:
        secret = get_secret(session, project_id, "llm", settings)
        if secret is None:
            return None
        data = json.loads(secret)
        if not isinstance(data, dict) or not isinstance(data.get("enabled"), bool):
            raise ValueError
        config = LocalLLMInput(
            project_id=project_id,
            enabled=data["enabled"],
            provider=data["provider"],
            base_url=data["base_url"],
            model=data["model"],
        )
        return config.model_dump(exclude={"project_id"})
    except (ValueError, KeyError, HTTPException):
        raise HTTPException(503, "Yerel LLM ayarlarını yeniden kaydedin.") from None


def resolve_llm_settings(session, project_id, settings):
    if session is None or not getattr(settings, "integration_encryption_key", None):
        return settings
    cfg = llm_config(session, project_id, settings)
    if not cfg or not cfg["enabled"]:
        return settings
    update = {"mock_llm": False, "llm_provider": cfg["provider"]}
    if cfg["provider"] == "ollama":
        update.update(ollama_base_url=cfg["base_url"], ollama_model=cfg["model"])
    else:
        update.update(
            openai_base_url=cfg["base_url"], openai_model=cfg["model"], openai_api_key=None
        )
    return settings.model_copy(update=update)
