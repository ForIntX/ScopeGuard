from datetime import UTC, datetime, time
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.encoders import jsonable_encoder
from sqlalchemy import inspect, select
from sqlalchemy.orm import Session

from app.core.security import current_user, require_manager
from app.db.session import get_session
from app.models import (
    AIRecommendation,
    AnalysisJob,
    Commit,
    Finding,
    Project,
    PullRequest,
    Repository,
    Sprint,
    SprintAnalysis,
    SprintTask,
    User,
)
from app.schemas.resources import FindingStatusInput, SprintInput, TaskInput
from app.services.access import accessible_projects, get_project
from app.services.integrations import resolve_llm_settings
from app.services.llm import LLMConfigurationError, get_provider
from app.services.scoring import score_findings, sprint_score

router = APIRouter(tags=["Project resources"])


def public_row(row):
    excluded = {"password_hash", "encrypted_token", "pdf"}
    return jsonable_encoder(
        {
            col.key: getattr(row, col.key)
            for col in inspect(type(row)).columns
            if col.key not in excluded
        }
    )


def project_ids(user):
    return accessible_projects(user).with_only_columns(Project.id)


def resource(session, model, identifier, user):
    row = session.get(model, identifier)
    if not row:
        raise HTTPException(404, "Kayıt bulunamadı.")
    get_project(session, row.project_id, user)
    return row


def scoped_query(session, model, user, project_id=None):
    query = select(model).where(model.project_id.in_(project_ids(user)))
    if project_id:
        get_project(session, project_id, user)
        query = query.where(model.project_id == project_id)
    return query


def scoped_rows(session, model, user, project_id=None):
    return session.scalars(scoped_query(session, model, user, project_id)).all()


@router.get("/repositories/{identifier}")
def repository_detail(
    identifier: UUID, user: User = Depends(current_user), session: Session = Depends(get_session)
):
    repo = resource(session, Repository, identifier, user)
    commits = session.scalars(
        select(Commit).where(Commit.repository_id == identifier).order_by(Commit.timestamp.desc())
    ).all()
    prs = session.scalars(select(PullRequest).where(PullRequest.repository_id == identifier)).all()
    findings = session.scalars(
        select(Finding).where(Finding.repository_id == identifier, Finding.active)
    ).all()
    jobs = session.scalars(
        select(AnalysisJob)
        .where(AnalysisJob.repository_id == identifier)
        .order_by(AnalysisJob.created_at.desc())
        .limit(20)
    ).all()
    return {
        "repository": public_row(repo),
        "commits": [public_row(c) for c in commits[:20]],
        "commit_count": len(commits),
        "pr_count": len(prs),
        "findings": [public_row(f) for f in findings],
        "jobs": [public_row(j) for j in jobs],
    }


@router.get("/pull-requests")
def pull_requests(
    project_id: UUID | None = None,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    repos = select(Repository.id).where(Repository.project_id.in_(project_ids(user)))
    if project_id:
        get_project(session, project_id, user)
        repos = repos.where(Repository.project_id == project_id)
    rows = session.scalars(
        select(PullRequest)
        .where(PullRequest.repository_id.in_(repos))
        .order_by(PullRequest.created_at.desc())
    ).all()
    return [public_row(row) for row in rows]


@router.get("/issues")
def issues(
    project_id: UUID | None = None,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    return [public_row(row) for row in scoped_rows(session, SprintTask, user, project_id)]


def validate_task_refs(session, data, user):
    get_project(session, data.project_id, user)
    if data.sprint_id:
        sprint = resource(session, Sprint, data.sprint_id, user)
        if sprint.project_id != data.project_id:
            raise HTTPException(422, "Görev ve sprint aynı projede olmalı.")


@router.post("/issues", status_code=201)
def create_task(
    data: TaskInput, user: User = Depends(require_manager), session: Session = Depends(get_session)
):
    validate_task_refs(session, data, user)
    task = SprintTask(**data.model_dump())
    session.add(task)
    session.commit()
    return public_row(task)


@router.put("/issues/{identifier}")
def update_task(
    identifier: UUID,
    data: TaskInput,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    task = resource(session, SprintTask, identifier, user)
    if task.project_id != data.project_id:
        raise HTTPException(422, "Görev başka projeye taşınamaz.")
    validate_task_refs(session, data, user)
    for name, value in data.model_dump().items():
        setattr(task, name, value)
    session.commit()
    return public_row(task)


@router.get("/sprints")
def sprints(
    project_id: UUID | None = None,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    return [public_row(row) for row in scoped_rows(session, Sprint, user, project_id)]


@router.post("/sprints", status_code=201)
def create_sprint(
    data: SprintInput,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    get_project(session, data.project_id, user)
    sprint = Sprint(**data.model_dump())
    session.add(sprint)
    session.commit()
    return public_row(sprint)


@router.put("/sprints/{identifier}")
def update_sprint(
    identifier: UUID,
    data: SprintInput,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    sprint = resource(session, Sprint, identifier, user)
    if sprint.project_id != data.project_id:
        raise HTTPException(422, "Sprint başka projeye taşınamaz.")
    for name, value in data.model_dump().items():
        setattr(sprint, name, value)
    session.commit()
    return public_row(sprint)


def analyze_sprint(session, sprint, settings=None):
    tasks = session.scalars(select(SprintTask).where(SprintTask.sprint_id == sprint.id)).all()
    repo_ids = select(Repository.id).where(Repository.project_id == sprint.project_id)
    start = datetime.combine(sprint.start_date, time.min, ZoneInfo("Europe/Istanbul"))
    end = datetime.combine(sprint.end_date, time.max, ZoneInfo("Europe/Istanbul"))
    commits = session.scalars(
        select(Commit).where(
            Commit.repository_id.in_(repo_ids), Commit.timestamp >= start, Commit.timestamp <= end
        )
    ).all()
    prs = session.scalars(
        select(PullRequest).where(
            PullRequest.repository_id.in_(repo_ids),
            PullRequest.created_at >= start,
            PullRequest.created_at <= end,
        )
    ).all()
    provider, warning = None, None
    effective_settings = (
        resolve_llm_settings(session, sprint.project_id, settings) if settings is not None else None
    )
    if effective_settings and not effective_settings.mock_llm:
        try:
            provider = get_provider(effective_settings)
        except LLMConfigurationError as error:
            warning = f"{error} Deterministik skor kullanıldı."
    result = sprint_score(sprint.goal, tasks, commits, prs, provider)
    if warning:
        result["warnings"] = [warning]
    session.add(SprintAnalysis(sprint_id=sprint.id, result=result))
    session.commit()
    return result


@router.post("/sprints/{identifier}/analyze")
def run_sprint_analysis(
    request: Request,
    identifier: UUID,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    return analyze_sprint(
        session, resource(session, Sprint, identifier, user), request.app.state.settings
    )


@router.get("/sprints/{identifier}")
def sprint_detail(
    identifier: UUID, user: User = Depends(current_user), session: Session = Depends(get_session)
):
    sprint = resource(session, Sprint, identifier, user)
    analysis = session.scalar(
        select(SprintAnalysis)
        .where(SprintAnalysis.sprint_id == identifier)
        .order_by(SprintAnalysis.created_at.desc())
        .limit(1)
    )
    tasks = session.scalars(select(SprintTask).where(SprintTask.sprint_id == identifier)).all()
    return {
        "sprint": public_row(sprint),
        "tasks": [public_row(t) for t in tasks],
        "analysis": public_row(analysis) if analysis else None,
    }


@router.get("/findings")
def findings(
    project_id: UUID | None = None,
    severity: str | None = None,
    category: str | None = None,
    status: str | None = None,
    repository_id: UUID | None = None,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    query = scoped_query(session, Finding, user, project_id).where(Finding.active.is_(True))
    for column, value in [
        (Finding.severity, severity),
        (Finding.category, category),
        (Finding.status, status),
        (Finding.repository_id, repository_id),
    ]:
        if value is not None:
            query = query.where(column == value)
    return [public_row(row) for row in session.scalars(query.order_by(Finding.created_at.desc()))]


@router.get("/findings/{identifier}")
def finding_detail(
    identifier: UUID, user: User = Depends(current_user), session: Session = Depends(get_session)
):
    finding = resource(session, Finding, identifier, user)
    recommendation = session.scalar(
        select(AIRecommendation).where(AIRecommendation.finding_id == identifier)
    )
    return {
        "finding": public_row(finding),
        "recommendation": public_row(recommendation) if recommendation else None,
    }


@router.patch("/findings/{identifier}")
def finding_status(
    identifier: UUID,
    data: FindingStatusInput,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    finding = resource(session, Finding, identifier, user)
    finding.status = data.status
    session.commit()
    return public_row(finding)


@router.get("/jobs/{identifier}")
def job(
    identifier: UUID,
    request: Request,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    item = resource(session, AnalysisJob, identifier, user)
    if item.status in {"pending", "running"} and item.created_at < request.app.state.started_at:
        item.status = "failed"
        item.error = "Sunucu yeniden başlatıldığı için işlem kesildi. İşlemi yeniden başlatın."
        item.finished_at = datetime.now(UTC)
        session.commit()
    return public_row(item)


@router.get("/dashboard")
def dashboard(
    project_id: UUID | None = None,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    repos = scoped_rows(session, Repository, user, project_id)
    findings = scoped_rows(session, Finding, user, project_id)
    jobs = scoped_rows(session, AnalysisJob, user, project_id)
    sprint_rows = scoped_rows(session, Sprint, user, project_id)
    analyses = session.scalars(
        select(SprintAnalysis)
        .where(SprintAnalysis.sprint_id.in_([s.id for s in sprint_rows]))
        .order_by(SprintAnalysis.created_at.desc())
    ).all()
    has_code = any(j.kind == "analyze" and j.status == "completed" for j in jobs)
    latest = {}
    for analysis in analyses:
        latest.setdefault(str(analysis.sprint_id), analysis.result)
    return {
        "security_score": score_findings(findings, True) if has_code else None,
        "quality_score": score_findings(findings, False) if has_code else None,
        "sprint_score": analyses[0].result.get("score") if analyses else None,
        "open_findings": sum(f.active and f.status == "open" for f in findings)
        if has_code
        else None,
        "repositories": [public_row(r) for r in repos],
        "findings": [public_row(f) for f in findings if f.active and f.status == "open"][:5],
        "sprint_history": [
            {
                "name": s.name,
                "planned": latest.get(str(s.id), {}).get("planned_tasks", 0),
                "completed": latest.get(str(s.id), {}).get("completed_tasks", 0),
            }
            for s in sprint_rows
            if str(s.id) in latest
        ],
    }


@router.delete("/issues/{identifier}", status_code=204)
def delete_issue(
    identifier: UUID, user: User = Depends(require_manager), session: Session = Depends(get_session)
):
    session.delete(resource(session, SprintTask, identifier, user))
    session.commit()
    return Response(status_code=204)


@router.delete("/sprints/{identifier}", status_code=204)
def delete_sprint(
    identifier: UUID, user: User = Depends(require_manager), session: Session = Depends(get_session)
):
    session.delete(resource(session, Sprint, identifier, user))
    session.commit()
    return Response(status_code=204)
