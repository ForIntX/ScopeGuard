from datetime import datetime, timedelta
from hashlib import sha256
from zoneinfo import ZoneInfo

from sqlalchemy import select, text

from app.core.security import passwords
from app.models import (
    AIRecommendation,
    AnalysisJob,
    Commit,
    Finding,
    Project,
    ProjectMember,
    PullRequest,
    Report,
    Repository,
    Sprint,
    SprintAnalysis,
    SprintTask,
    User,
)
from app.services.pdf import build_pdf
from app.services.scoring import score_findings, sprint_score


def seed_demo_data(session) -> dict:
    if session.get_bind().dialect.name == "postgresql":
        # Share the registration lock so multiple workers cannot bootstrap concurrently.
        session.execute(text("SELECT pg_advisory_xact_lock(73462120)"))
    if session.scalar(select(Project.id).limit(1)):
        return {"seeded": False, "reason": "already_populated"}

    now = datetime.now(ZoneInfo("Europe/Istanbul"))
    members = []
    if not session.scalar(select(User.id).limit(1)):
        for name, account, role in [
            ("Deniz Yılmaz", "demo", "admin"),
            ("Ece Kaya", "dev", "developer"),
        ]:
            members.append(
                User(
                    name=name,
                    email=f"{account}@scopeguard.local",
                    role=role,
                    password_hash=passwords.hash("ScopeGuardDemo2026!"),
                )
            )
        session.add_all(members)
    project = Project(
        name="Kampüs Kütüphanesi", description="Öğrenciler için çalışma odası rezervasyon sistemi."
    )
    session.add(project)
    session.flush()
    session.add_all(ProjectMember(project_id=project.id, user_id=user.id) for user in members)
    repo = Repository(
        project_id=project.id,
        owner="kampus-demo",
        repo_name="rezervasyon-api",
        provider="github",
        last_synced_at=now,
    )
    sprint = Sprint(
        project_id=project.id,
        name="Sprint 3 · Oda rezervasyonu",
        goal="Oda müsaitliğini göster ve çakışan rezervasyonları engelle.",
        start_date=now.date() - timedelta(days=10),
        end_date=now.date() + timedelta(days=3),
        status="active",
    )
    session.add_all([repo, sprint])
    session.flush()
    tasks, commits, prs = [], [], []
    for number, title, status in [
        (41, "Oda müsaitliğini göster", "completed"),
        (42, "Çakışan rezervasyonları engelle", "completed"),
        (43, "İptal bildirimlerini gönder", "in_progress"),
    ]:
        tasks.append(
            SprintTask(
                project_id=project.id,
                repository_id=repo.id,
                sprint_id=sprint.id,
                external_id=str(number),
                title=title,
                status=status,
                assignee="Ece Kaya",
                labels=["API"],
            )
        )
        if status == "completed":
            when = now - timedelta(days=44 - number)
            commits.append(
                Commit(
                    repository_id=repo.id,
                    sha=sha256(title.encode()).hexdigest()[:40],
                    author="ece",
                    message=f"{title} (#{number})",
                    timestamp=when,
                    additions=36,
                    deletions=7,
                    changed_files=[
                        {
                            "path": "api/rooms.py",
                            "status": "modified",
                            "additions": 36,
                            "deletions": 7,
                        }
                    ],
                )
            )
            prs.append(
                PullRequest(
                    repository_id=repo.id,
                    external_id=str(number + 10),
                    title=title,
                    description=f"Closes #{number}",
                    status="merged",
                    author="ece",
                    created_at=when,
                    merged_at=when + timedelta(hours=2),
                )
            )
    session.add_all(tasks + commits + prs)
    findings = []
    for severity, category, line, title, description, advice, code in [
        (
            "high",
            "security",
            24,
            "Günlükte öğrenci bilgisi",
            "Rezervasyon günlüğünde öğrenci e-postası yer alıyor.",
            "Yalnızca işlem kimliğini kaydedin.",
            'logger.info("Rezervasyon %s", booking.id)',
        ),
        (
            "medium",
            "performance",
            58,
            "Sınırsız oda sorgusu",
            "Tek istekte tüm odalar belleğe alınıyor.",
            "Sonuçları sayfalara bölün.",
            "rows = session.scalars(select(Room).order_by(Room.id).limit(50).offset(offset)).all()",
        ),
    ]:
        finding = Finding(
            project_id=project.id,
            repository_id=repo.id,
            fingerprint=sha256(f"{repo.id}:{line}".encode()).hexdigest(),
            severity=severity,
            category=category,
            file_path="api/rooms.py",
            line_number=line,
            title=title,
            description=description,
            recommendation=advice,
            source="demo",
        )
        session.add(finding)
        session.flush()
        findings.append(finding)
        session.add(
            AIRecommendation(
                finding_id=finding.id, provider="demo", explanation=advice, corrected_code=code
            )
        )

    result = sprint_score(sprint.goal, tasks, commits, prs)
    session.add(SprintAnalysis(sprint_id=sprint.id, result=result))
    scores = {
        "security_score": score_findings(findings, True),
        "quality_score": score_findings(findings, False),
    }
    session.add(
        AnalysisJob(
            project_id=project.id,
            repository_id=repo.id,
            kind="analyze",
            status="completed",
            created_at=now - timedelta(minutes=1),
            finished_at=now,
            result={
                **scores,
                "finding_count": len(findings),
                "scanned_files": 1,
                "summary": "Oda rezervasyonu API'sinde iki bulgu tespit edildi.",
            },
        )
    )
    snapshot = {
        **scores,
        "project_name": project.name,
        "sprint_name": sprint.name,
        "goal": sprint.goal,
        "generated_at": now.strftime("%d.%m.%Y %H:%M"),
        "analysis": result,
        "findings": [
            {
                field: getattr(f, field)
                for field in (
                    "severity",
                    "title",
                    "description",
                    "file_path",
                    "line_number",
                    "recommendation",
                )
            }
            for f in findings
        ],
    }
    session.add(
        Report(
            project_id=project.id,
            sprint_id=sprint.id,
            name=f"{sprint.name} · Sprint Raporu",
            snapshot=snapshot,
            pdf=build_pdf(snapshot),
        )
    )
    project_id = str(project.id)
    session.commit()
    return {"seeded": True, "project_id": project_id}
