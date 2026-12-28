from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Response
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.security import current_user, require_admin, require_manager
from app.db.session import get_session
from app.models import Project, ProjectMember, Repository, User
from app.schemas.workspace import (
    MemberInput,
    ProjectInput,
    ProjectResponse,
    RepositoryInput,
    RepositoryResponse,
    RoleInput,
    UserResponse,
)
from app.services.access import accessible_projects, get_project

router = APIRouter(tags=["Workspace"])


@router.get("/projects", response_model=list[ProjectResponse])
def projects(user: User = Depends(current_user), session: Session = Depends(get_session)):
    return session.scalars(accessible_projects(user).order_by(Project.created_at.desc())).all()


@router.post("/projects", response_model=ProjectResponse, status_code=201)
def create_project(
    data: ProjectInput,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    project = Project(**data.model_dump())
    session.add(project)
    session.flush()
    session.add(ProjectMember(project_id=project.id, user_id=user.id))
    session.commit()
    return project


@router.put("/projects/{project_id}", response_model=ProjectResponse)
def update_project(
    project_id: UUID,
    data: ProjectInput,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    project = get_project(session, project_id, user)
    project.name, project.description = data.name, data.description
    session.commit()
    return project


@router.delete("/projects/{project_id}", status_code=204)
def delete_project(
    project_id: UUID, user: User = Depends(require_manager), session: Session = Depends(get_session)
):
    session.delete(get_project(session, project_id, user))
    session.commit()
    return Response(status_code=204)


@router.get("/projects/{project_id}/members", response_model=list[UserResponse])
def members(
    project_id: UUID, user: User = Depends(current_user), session: Session = Depends(get_session)
):
    get_project(session, project_id, user)
    return session.scalars(
        select(User).join(ProjectMember).where(ProjectMember.project_id == project_id)
    ).all()


@router.post("/projects/{project_id}/members", status_code=201)
def add_member(
    project_id: UUID,
    data: MemberInput,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    get_project(session, project_id, user)
    if not session.get(User, data.user_id):
        raise HTTPException(404, "Kullanıcı bulunamadı.")
    existing = session.scalar(
        select(ProjectMember).where(
            ProjectMember.project_id == project_id, ProjectMember.user_id == data.user_id
        )
    )
    if not existing:
        session.add(ProjectMember(project_id=project_id, user_id=data.user_id))
        session.commit()
    return {"status": "added"}


@router.get("/repositories", response_model=list[RepositoryResponse])
def repositories(
    project_id: UUID | None = None,
    user: User = Depends(current_user),
    session: Session = Depends(get_session),
):
    query = select(Repository).where(
        Repository.project_id.in_(accessible_projects(user).with_only_columns(Project.id))
    )
    if project_id:
        get_project(session, project_id, user)
        query = query.where(Repository.project_id == project_id)
    return session.scalars(query.order_by(Repository.created_at.desc())).all()


@router.post("/repositories", response_model=RepositoryResponse, status_code=201)
def create_repository(
    data: RepositoryInput,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    get_project(session, data.project_id, user)
    repository = Repository(**data.model_dump())
    session.add(repository)
    try:
        session.commit()
    except IntegrityError:
        session.rollback()
        raise HTTPException(409, "Bu depo projeye zaten eklenmiş.") from None
    return repository


@router.delete("/repositories/{repository_id}", status_code=204)
def delete_repository(
    repository_id: UUID,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    repository = session.get(Repository, repository_id)
    if not repository:
        raise HTTPException(404, "Depo bulunamadı.")
    get_project(session, repository.project_id, user)
    session.delete(repository)
    session.commit()
    return Response(status_code=204)


@router.get("/users", response_model=list[UserResponse])
def users(user: User = Depends(require_admin), session: Session = Depends(get_session)):
    return session.scalars(select(User).order_by(User.created_at)).all()


@router.patch("/users/{user_id}", response_model=UserResponse)
def set_role(
    user_id: UUID,
    data: RoleInput,
    user: User = Depends(require_admin),
    session: Session = Depends(get_session),
):
    target = session.get(User, user_id)
    if not target:
        raise HTTPException(404, "Kullanıcı bulunamadı.")
    session.execute(select(User).where(User.role == "admin").with_for_update())
    if (
        target.role == "admin"
        and data.role != "admin"
        and session.scalar(select(func.count()).select_from(User).where(User.role == "admin")) == 1
    ):
        raise HTTPException(409, "Son admin kullanıcısının rolü değiştirilemez.")
    target.role = data.role
    session.commit()
    return target


@router.delete("/projects/{project_id}/members/{user_id}", status_code=204)
def remove_member(
    project_id: UUID,
    user_id: UUID,
    user: User = Depends(require_manager),
    session: Session = Depends(get_session),
):
    get_project(session, project_id, user)
    member = session.scalar(select(ProjectMember).filter_by(project_id=project_id, user_id=user_id))
    if not member:
        raise HTTPException(404, "Proje üyesi bulunamadı.")
    session.delete(member)
    session.commit()
    return Response(status_code=204)
