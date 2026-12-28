from datetime import date
from typing import Literal
from urllib.parse import urlsplit
from uuid import UUID

from pydantic import BaseModel, EmailStr, Field, field_validator, model_validator


class SprintInput(BaseModel):
    project_id: UUID
    name: str = Field(min_length=2, max_length=200)
    goal: str = Field(min_length=3, max_length=5000)
    start_date: date
    end_date: date
    status: Literal["planned", "active", "completed"] = "planned"

    @model_validator(mode="after")
    def dates(self):
        if self.end_date < self.start_date:
            raise ValueError("Bitiş tarihi başlangıç tarihinden önce olamaz")
        if not self.name.strip() or not self.goal.strip():
            raise ValueError("Sprint adı ve hedefi boş olamaz")
        return self


class TaskInput(BaseModel):
    project_id: UUID
    title: str = Field(min_length=2, max_length=500)
    description: str = Field(default="", max_length=5000)
    status: Literal["open", "in_progress", "completed"] = "open"
    assignee: str = Field(default="", max_length=200)
    sprint_id: UUID | None = None


class FindingStatusInput(BaseModel):
    status: Literal["open", "accepted", "resolved", "false_positive"]


class GitHubInput(BaseModel):
    project_id: UUID
    token: str = Field(min_length=1, max_length=1000)


class ServerInput(BaseModel):
    project_id: UUID
    base_url: str

    @field_validator("base_url")
    @classmethod
    def validate_url(cls, value: str) -> str:
        url = urlsplit(value)
        if (
            not value.startswith(("https://", "http://"))
            or not url.hostname
            or url.username is not None
            or url.query
            or url.fragment
            or any(char.isspace() for char in value)
        ):
            raise ValueError("Geçerli bir HTTP veya HTTPS sunucu adresi girin.")
        return value.rstrip("/")


class JiraInput(ServerInput):
    email: EmailStr
    api_token: str = Field(min_length=1, max_length=1000)
    project_key: str = Field(pattern=r"^[A-Za-z][A-Za-z0-9_]{0,29}$")


class LocalLLMTestInput(ServerInput):
    provider: Literal["ollama", "local"] = "ollama"
    base_url: str = Field(min_length=7, max_length=500)
    model: str = Field(default="", max_length=200)

    @field_validator("model", mode="before")
    @classmethod
    def strip_model(cls, value):
        return value.strip() if isinstance(value, str) else value


class LocalLLMInput(LocalLLMTestInput):
    enabled: bool = True
    model: str = Field(min_length=1, max_length=200)


class WebhookSecretInput(BaseModel):
    project_id: UUID
    secret: str = Field(min_length=16, max_length=500)
