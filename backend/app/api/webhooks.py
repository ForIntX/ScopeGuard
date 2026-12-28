import hashlib
import hmac
import json
from uuid import UUID

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.jobs import queue_job
from app.db.session import get_session
from app.models import Repository
from app.services.integrations import webhook_secret

router = APIRouter(prefix="/webhooks", tags=["Webhooks"])


def configured_secret(project_id: UUID, request: Request, session: Session = Depends(get_session)):
    secret = webhook_secret(session, project_id, request.app.state.settings)
    if not secret:
        raise HTTPException(404, "Webhook yapılandırılmadı.")
    return secret


def verify_signature(expected, supplied):
    if not hmac.compare_digest(expected, supplied.encode("latin-1")):
        raise HTTPException(401, "Webhook imzası doğrulanamadı.")


def handle_event(project_id, provider, request, body, session, tasks):
    events = (
        {"push", "pull_request", "issues"}
        if provider == "github"
        else {"Push Hook", "Merge Request Hook", "Issue Hook"}
    )
    try:
        payload = json.loads(body)
        if not isinstance(payload, dict):
            raise ValueError
    except ValueError:
        raise HTTPException(400, "Geçersiz JSON.") from None
    event = request.headers.get(f"X-{provider}-Event")
    if provider == "github" and event == "ping":
        return {"status": "pong"}
    if event not in events:
        return {"status": "ignored", "reason": "unsupported_event"}

    project = payload.get("repository" if provider == "github" else "project")
    project = project if isinstance(project, dict) else {}
    path = project.get("full_name" if provider == "github" else "path_with_namespace")
    if not path and provider == "github":
        owner = project.get("owner")
        if isinstance(owner, dict) and owner.get("login") and project.get("name"):
            path = f"{owner['login']}/{project['name']}"
    owner, _, name = path.rpartition("/") if isinstance(path, str) else ("", "", "")
    repo = session.scalar(
        select(Repository).where(
            Repository.project_id == project_id,
            Repository.provider == provider,
            func.lower(Repository.owner) == owner.lower(),
            func.lower(Repository.repo_name) == name.lower(),
        )
    )
    if repo is None:
        return {"status": "ignored", "reason": "repository_not_found"}
    job = queue_job(session, repo, "sync", request, tasks)
    if job is None:
        return {"status": "ignored", "reason": "job_already_running"}
    return {"status": "accepted", "job_id": str(job.id)}


async def github_body(request: Request, secret: str = Depends(configured_secret)):
    body = await request.body()
    expected = b"sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest().encode()
    verify_signature(expected, request.headers.get("X-Hub-Signature-256", ""))
    return body


async def gitlab_body(request: Request, secret: str = Depends(configured_secret)):
    verify_signature(secret.encode(), request.headers.get("X-Gitlab-Token", ""))
    return await request.body()


@router.post("/github/{project_id}", status_code=202)
def github(
    project_id: UUID,
    request: Request,
    tasks: BackgroundTasks,
    response: Response,
    session: Session = Depends(get_session),
    body: bytes = Depends(github_body),
):
    result = handle_event(project_id, "github", request, body, session, tasks)
    if result["status"] == "pong":
        response.status_code = 200
    return result


@router.post("/gitlab/{project_id}", status_code=202)
def gitlab(
    project_id: UUID,
    request: Request,
    tasks: BackgroundTasks,
    session: Session = Depends(get_session),
    body: bytes = Depends(gitlab_body),
):
    return handle_event(project_id, "gitlab", request, body, session, tasks)
