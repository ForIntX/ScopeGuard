from datetime import datetime
from uuid import UUID
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.resources import analyze_sprint, public_row, resource, scoped_rows
from app.core.security import current_user, require_manager
from app.db.session import get_session
from app.models import AnalysisJob, Finding, Project, Report, Sprint, User
from app.services.pdf import build_pdf
from app.services.scoring import PENALTIES, score_findings

router = APIRouter(tags=["Reports"])


@router.get("/reports")
def reports(
    project_id: UUID | None = None,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    return [public_row(report) for report in scoped_rows(session, Report, user, project_id)]


@router.post("/reports/sprint/{identifier}", status_code=201)
def create_report(
    request: Request,
    identifier: UUID,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    sprint = resource(session, Sprint, identifier, user)
    analysis = analyze_sprint(session, sprint, request.app.state.settings)
    if analysis["score"] is None:
        raise HTTPException(422, "Rapor oluşturmadan önce sprint'e görev ekleyin.")
    project = session.get(Project, sprint.project_id)
    findings = session.scalars(
        select(Finding).where(
            Finding.project_id == project.id,
            Finding.active,
            Finding.status.in_(["open", "accepted"]),
        )
    ).all()
    analyzed = (
        session.scalar(
            select(AnalysisJob)
            .where(
                AnalysisJob.project_id == project.id,
                AnalysisJob.kind == "analyze",
                AnalysisJob.status == "completed",
            )
            .limit(1)
        )
        is not None
    )
    findings.sort(key=lambda finding: PENALTIES.get(finding.severity, 0), reverse=True)
    snapshot = {
        "project_name": project.name,
        "sprint_name": sprint.name,
        "goal": sprint.goal,
        "generated_at": datetime.now(ZoneInfo("Europe/Istanbul")).strftime("%d.%m.%Y %H:%M"),
        "analysis": analysis,
        "security_score": score_findings(findings, True) if analyzed else None,
        "quality_score": score_findings(findings, False) if analyzed else None,
        "findings": [public_row(finding) for finding in findings],
    }
    report = Report(
        project_id=project.id,
        sprint_id=sprint.id,
        name=f"{sprint.name} · Sprint Raporu",
        snapshot=snapshot,
        pdf=build_pdf(snapshot),
    )
    session.add(report)
    session.commit()
    return public_row(report)


@router.get("/reports/{identifier}/download")
def download(
    identifier: UUID, user: User = Depends(current_user), session: Session = Depends(get_session)
):
    report = resource(session, Report, identifier, user)
    return Response(
        content=report.pdf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="scopeguard-{identifier}.pdf"'},
    )


@router.delete("/reports/{identifier}", status_code=204)
def delete_report(
    identifier: UUID, user: User = Depends(require_manager), session: Session = Depends(get_session)
):
    session.delete(resource(session, Report, identifier, user))
    session.commit()
    return Response(status_code=204)
