import logging
from datetime import UTC, datetime
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.resources import public_row, resource
from app.core.security import current_user
from app.db.session import get_session
from app.models import AnalysisJob, Repository, User
from app.services.analysis import analyze_repository
from app.services.github import GitHubProvider, ProviderError
from app.services.gitlab import GitLabProvider
from app.services.integrations import github_token, gitlab_token, resolve_llm_settings
from app.services.llm import LLMConfigurationError
from app.services.sync import sync_repository

router = APIRouter(tags=["Repository jobs"])
logger = logging.getLogger(__name__)


def run_job(engine, settings, identifier):
    with Session(engine) as session:
        job = session.get(AnalysisJob, identifier)
        if not job:
            return
        job.status = "running"
        session.commit()
        provider = None
        try:
            repo = session.get(Repository, job.repository_id)
            if repo.provider == "gitlab":
                provider = GitLabProvider(
                    repo.owner,
                    repo.repo_name,
                    gitlab_token(session, repo.project_id, settings),
                    settings.gitlab_base_url,
                )
            else:
                provider = GitHubProvider(
                    repo.owner, repo.repo_name, github_token(session, repo.project_id, settings)
                )
            if job.kind == "sync":
                result = sync_repository(session, repo, provider)
            else:
                effective_settings = resolve_llm_settings(session, repo.project_id, settings)
                result = analyze_repository(session, repo, provider, effective_settings)
            job.result = result
            job.status = "completed"
        except Exception as error:
            session.rollback()
            job = session.get(AnalysisJob, identifier)
            if not job:
                return
            job.status = "failed"
            job.error = (
                str(error)
                if isinstance(error, (ProviderError, LLMConfigurationError))
                else "İşlem tamamlanamadı. Bağlantı ve entegrasyon ayarlarını kontrol edin."
            )
            logger.warning("Repository job failed (%s)", type(error).__name__)
        finally:
            if provider:
                provider.close()
        job.finished_at = datetime.now(UTC)
        session.commit()


def start_job(identifier, kind, request, tasks, user, session):
    repo = resource(session, Repository, identifier, user)
    job = queue_job(session, repo, kind, request, tasks)
    if job is None:
        raise HTTPException(409, "Bu depoda devam eden bir işlem var.")
    return public_row(job)


def queue_job(session, repo, kind, request, tasks):
    identifier = repo.id
    session.execute(select(Repository).where(Repository.id == identifier).with_for_update())
    active = session.scalars(
        select(AnalysisJob).where(
            AnalysisJob.repository_id == identifier, AnalysisJob.status.in_(["pending", "running"])
        )
    ).all()
    for previous in active:
        if previous.created_at < request.app.state.started_at:
            previous.status = "failed"
            previous.error = "Sunucu yeniden başlatıldığı için işlem kesildi."
            previous.finished_at = datetime.now(UTC)
        else:
            return None
    job = AnalysisJob(
        project_id=repo.project_id, repository_id=repo.id, kind=kind, created_at=datetime.now(UTC)
    )
    session.add(job)
    session.commit()
    tasks.add_task(run_job, request.app.state.engine, request.app.state.settings, job.id)
    return job


@router.post("/repositories/{identifier}/sync", status_code=202)
def sync(
    identifier: UUID,
    request: Request,
    tasks: BackgroundTasks,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    return start_job(identifier, "sync", request, tasks, user, session)


@router.post("/repositories/{identifier}/analyze", status_code=202)
def analyze(
    identifier: UUID,
    request: Request,
    tasks: BackgroundTasks,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    return start_job(identifier, "analyze", request, tasks, user, session)
