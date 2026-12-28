import httpx
from sqlalchemy import select

from app.models import Project, SprintTask
from app.services.github import ProviderError
from app.services.sync import upsert


def extract_adf_text(description):
    if isinstance(description, str):
        return description
    if not isinstance(description, dict):
        return ""
    kind = description.get("type")
    if kind == "hardBreak":
        return "\n"
    if kind == "text":
        return description.get("text", "")
    if kind == "mention":
        return (description.get("attrs") or {}).get("text", "")
    separator = "" if kind in {"paragraph", "heading", "codeBlock"} else "\n"
    return separator.join(extract_adf_text(node) for node in description.get("content") or [])


def normalize_issue(issue):
    fields = issue["fields"]
    category = (fields.get("status") or {}).get("statusCategory") or {}
    status = {"done": "completed", "indeterminate": "in_progress"}.get(category.get("key"), "open")
    return {
        "key": issue["key"],
        "title": fields["summary"],
        "description": extract_adf_text(fields.get("description")),
        "status": status,
        "assignee": (fields.get("assignee") or {}).get("displayName") or "",
        "labels": fields.get("labels") or [],
    }


class JiraProvider:
    def __init__(self, base_url: str, email: str, api_token: str, project_key: str):
        self.project_key = project_key
        try:
            self.client = httpx.Client(
                base_url=base_url.rstrip("/"),
                auth=(email, api_token),
                headers={"Accept": "application/json"},
                timeout=20,
            )
        except (httpx.InvalidURL, ValueError):
            raise ProviderError("Jira sunucu adresi geçersiz.") from None

    def close(self):
        self.client.close()

    def fetch_issues(self, max_results: int = 100):
        params = {
            "jql": f'project = "{self.project_key}" ORDER BY updated DESC',
            "maxResults": max_results,
            "fields": "summary,description,status,assignee,labels",
        }
        try:
            response = self.client.get("/rest/api/3/search/jql", params=params)
        except (httpx.HTTPError, httpx.InvalidURL):
            raise ProviderError("Jira'ya ulaşılamadı. Daha sonra tekrar deneyin.") from None
        if response.status_code == 401:
            raise ProviderError("Jira kimlik bilgileri geçersiz.")
        if response.status_code == 403:
            raise ProviderError("Jira erişimi reddetti. Proje izinlerini kontrol edin.")
        if response.status_code == 404:
            raise ProviderError("Jira projesi veya API adresi bulunamadı.")
        if not response.is_success:
            raise ProviderError("Jira isteği tamamlanamadı.")
        try:
            issues = response.json()["issues"]
            if not isinstance(issues, list):
                raise ValueError
            return [normalize_issue(issue) for issue in issues]
        except (KeyError, TypeError, ValueError, AttributeError):
            raise ProviderError("Jira beklenen veri biçimini döndürmedi.") from None


def sync_jira_issues(session, project_id, provider) -> dict:
    issues = provider.fetch_issues()
    # NULL repository IDs are distinct in the repository/external ID unique constraint.
    session.execute(select(Project.id).where(Project.id == project_id).with_for_update())
    for issue in issues:
        upsert(
            session,
            SprintTask,
            {"project_id": project_id, "repository_id": None, "external_id": issue["key"]},
            {key: issue[key] for key in ("title", "description", "status", "assignee", "labels")},
        )
    session.commit()
    return {"synced": len(issues), "project_key": provider.project_key}
