from uuid import UUID

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Project, ProjectMember, User


def accessible_projects(user: User):
    query = select(Project)
    if user.role != "admin":
        query = query.where(
            Project.id.in_(select(ProjectMember.project_id).where(ProjectMember.user_id == user.id))
        )
    return query


def get_project(session: Session, project_id: UUID, user: User) -> Project:
    project = session.scalar(accessible_projects(user).where(Project.id == project_id))
    if not project:
        raise HTTPException(404, "Proje bulunamadı.")
    return project
