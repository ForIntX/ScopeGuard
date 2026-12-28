from datetime import datetime
from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class ORMResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class RegisterInput(BaseModel):
    name: str = Field(min_length=2, max_length=100)
    email: EmailStr
    password: str = Field(min_length=10, max_length=128)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("En az iki karakter gerekli")
        return value


class LoginInput(BaseModel):
    email: EmailStr | Literal["demo@scopeguard.local", "dev@scopeguard.local"]
    password: str = Field(min_length=1, max_length=128)


class UserResponse(ORMResponse):
    id: UUID
    name: str
    email: str
    role: str
    is_active: bool


class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserResponse


class ProjectInput(BaseModel):
    name: str = Field(min_length=2, max_length=200)
    description: str = Field(default="", max_length=4000)

    @field_validator("name")
    @classmethod
    def clean_name(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("En az iki karakter gerekli")
        return value


class ProjectResponse(ORMResponse):
    id: UUID
    name: str
    description: str
    created_at: datetime


class RepositoryInput(BaseModel):
    project_id: UUID
    provider: Literal["github", "gitlab"] = "github"
    owner: str = Field(
        pattern=r"^[A-Za-z0-9][A-Za-z0-9_.-]{0,38}(?:/[A-Za-z0-9][A-Za-z0-9_.-]{0,38}){0,4}$",
        max_length=150,
    )
    repo_name: str = Field(pattern=r"^[A-Za-z0-9_.-]{1,100}$")
    default_branch: str = Field(default="main", min_length=1, max_length=200)


class RepositoryResponse(ORMResponse):
    id: UUID
    project_id: UUID
    provider: str
    owner: str
    repo_name: str
    default_branch: str
    last_synced_at: datetime | None
    created_at: datetime


class RoleInput(BaseModel):
    role: Literal["admin", "manager", "developer"]


class MemberInput(BaseModel):
    user_id: UUID
