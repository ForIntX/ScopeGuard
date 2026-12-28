from datetime import UTC, datetime

from sqlalchemy import select

from app.models import Commit, PullRequest, SprintTask


def parse_date(value):
    return datetime.fromisoformat(value.replace("Z", "+00:00"))


def upsert(session, model, keys, values):
    row = session.scalar(select(model).filter_by(**keys))
    if not row:
        row = model(**keys, **values)
        session.add(row)
    else:
        for name, value in values.items():
            setattr(row, name, value)


def sync_repository(session, repo, provider):
    metadata = provider.fetch_repository()
    commits = provider.fetch_commits()
    prs = provider.fetch_pull_requests()
    issues = provider.fetch_issues()
    for item in commits:
        author = item.get("author") or {}
        upsert(
            session,
            Commit,
            {"repository_id": repo.id, "sha": item["sha"]},
            {
                "author": author.get("login") or item["commit"]["author"].get("name", "Unknown"),
                "message": item["commit"]["message"],
                "timestamp": parse_date(item["commit"]["author"]["date"]),
                "additions": item.get("stats", {}).get("additions", 0),
                "deletions": item.get("stats", {}).get("deletions", 0),
                "changed_files": [
                    {
                        "path": f["filename"],
                        "status": f["status"],
                        "additions": f.get("additions", 0),
                        "deletions": f.get("deletions", 0),
                    }
                    for f in item.get("files", [])
                ],
            },
        )
    for item in prs:
        upsert(
            session,
            PullRequest,
            {"repository_id": repo.id, "external_id": str(item["number"])},
            {
                "title": item["title"],
                "description": item.get("body") or "",
                "author": (item.get("user") or {}).get("login", "Unknown"),
                "status": "merged" if item.get("merged_at") else item["state"],
                "url": item["html_url"],
                "created_at": parse_date(item["created_at"]),
                "merged_at": parse_date(item["merged_at"]) if item.get("merged_at") else None,
            },
        )
    for item in issues:
        upsert(
            session,
            SprintTask,
            {"repository_id": repo.id, "external_id": str(item["number"])},
            {
                "project_id": repo.project_id,
                "title": item["title"],
                "description": item.get("body") or "",
                "status": "completed" if item["state"] == "closed" else "open",
                "assignee": ", ".join(person["login"] for person in item.get("assignees", [])),
                "labels": [label["name"] for label in item.get("labels", [])],
            },
        )
    repo.default_branch = metadata.get("default_branch", repo.default_branch)
    repo.external_id = str(metadata["id"])
    repo.last_synced_at = datetime.now(UTC)
    session.commit()
    return {
        "commits": len(commits),
        "pull_requests": len(prs),
        "issues": len(issues),
        "window": "Son 10 commit, en fazla 100 PR ve 100 Issue.",
        "languages": [metadata.get("language")] if metadata.get("language") else [],
    }
