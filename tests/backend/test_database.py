"""Opt-in integration tests against a migrated PostgreSQL database.

All writes are rolled back; no demo records are left in the database.
"""

import os
from uuid import uuid4

import pytest
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.config import Settings
from app.db.session import build_engine
from app.models import Project, Repository

pytestmark = pytest.mark.skipif(
    not os.getenv("TEST_DATABASE_URL"),
    reason="Set TEST_DATABASE_URL to a migrated PostgreSQL database",
)


@pytest.fixture
def session():
    engine = build_engine(Settings(_env_file=None, database_url=os.environ["TEST_DATABASE_URL"]))
    with engine.connect() as connection:
        transaction = connection.begin()
        with Session(bind=connection, join_transaction_mode="create_savepoint") as db_session:
            yield db_session
        transaction.rollback()
    engine.dispose()


def make_repository(project_id):
    return Repository(project_id=project_id, provider="github", owner="test", repo_name="api")


def test_models_roundtrip_and_defaults(session):
    project = Project(name=f"integration-{uuid4()}")
    session.add(project)
    session.flush()
    repository = make_repository(project.id)
    session.add(repository)
    session.flush()
    session.expire_all()
    saved = session.get(Repository, repository.id)
    assert saved.project.id == project.id
    assert saved.default_branch == "main"
    assert saved.created_at.tzinfo is not None
    assert saved.project.description == ""


def test_repository_identity_is_unique_per_project(session):
    project = Project(name="duplicate-test")
    session.add(project)
    session.flush()
    session.add(make_repository(project.id))
    session.flush()
    with pytest.raises(IntegrityError), session.begin_nested():
        session.add(make_repository(project.id))
        session.flush()


def test_database_cascades_repository_deletion(session):
    project = Project(name="cascade-test")
    session.add(project)
    session.flush()
    repository = make_repository(project.id)
    session.add(repository)
    session.flush()
    repository_id = repository.id
    session.execute(delete(Project).where(Project.id == project.id))
    assert session.scalar(select(Repository.id).where(Repository.id == repository_id)) is None
