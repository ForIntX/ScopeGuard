import base64
import re
import time
from collections import OrderedDict
from copy import deepcopy
from hashlib import sha256
from threading import Lock
from urllib.parse import quote

import httpx

from app.services.github import ProviderError, RepositoryProvider
from app.services.source_files import source_candidate


def changed_file(item):
    status = "modified"
    for flag, label in [
        ("deleted_file", "removed"),
        ("new_file", "added"),
        ("renamed_file", "renamed"),
    ]:
        if item.get(flag):
            status = label
            break
    lines = (item.get("diff") or "").splitlines()
    return {
        "filename": item.get("new_path") or item["old_path"],
        "status": status,
        "additions": sum(line.startswith("+") and not line.startswith("+++ ") for line in lines),
        "deletions": sum(line.startswith("-") and not line.startswith("--- ") for line in lines),
    }


class GitLabProvider(RepositoryProvider):
    _cache = OrderedDict()
    _cache_lock = Lock()

    def __init__(
        self,
        owner: str,
        repo: str,
        token: str | None = None,
        base_url: str = "https://gitlab.com/api/v4",
    ):
        encoded = quote(f"{owner}/{repo}", safe="")
        self.path = f"/projects/{encoded}"
        self._scope = (base_url.rstrip("/"), sha256((token or "").encode()).digest())
        headers = {"PRIVATE-TOKEN": token} if token else {}
        self.client = httpx.Client(base_url=base_url.rstrip("/"), headers=headers, timeout=20)

    def close(self):
        self.client.close()

    def get(self, path, allow_missing: bool = False, **params):
        immutable = re.search(r"/repository/commits/[0-9a-fA-F]{40}(/diff)?$", path) or (
            "/repository/files/" in path and re.fullmatch(r"[0-9a-fA-F]{40}", params.get("ref", ""))
        )
        key = (self._scope, path, tuple(sorted(params.items())))
        if immutable:
            with self._cache_lock:
                cached = self._cache.get(key)
                if cached and time.monotonic() - cached[0] < 300:
                    self._cache.move_to_end(key)
                    return deepcopy(cached[1])
        try:
            response = self.client.get(path, params=params)
        except (httpx.HTTPError, httpx.InvalidURL, UnicodeError):
            raise ProviderError("GitLab'a ulaşılamadı. Daha sonra tekrar deneyin.") from None
        if response.status_code == 404 or (allow_missing and response.status_code == 410):
            if allow_missing:
                return []
            raise ProviderError("GitLab deposu veya kaynağı bulunamadı.")
        if response.status_code == 401:
            raise ProviderError("GitLab tokenı geçersiz.")
        if response.status_code in {403, 429}:
            if (
                response.status_code == 429
                or response.headers.get("retry-after")
                or response.headers.get("ratelimit-remaining") == "0"
                or response.headers.get("x-ratelimit-remaining") == "0"
            ):
                raise ProviderError("GitLab API kotası doldu. İstek sınırı için bekleyin.")
            raise ProviderError("GitLab erişimi reddetti. Token izinlerini kontrol edin.")
        if not response.is_success:
            raise ProviderError("GitLab isteği tamamlanamadı.")
        try:
            data = response.json()
        except ValueError:
            raise ProviderError("GitLab beklenen veri biçimini döndürmedi.") from None
        if immutable:
            with self._cache_lock:
                self._cache[key] = (time.monotonic(), deepcopy(data))
                self._cache.move_to_end(key)
                while len(self._cache) > 128:
                    self._cache.popitem(last=False)
        return data

    def fetch_repository(self):
        project = self.get(self.path)
        try:
            languages = self.get(self.path + "/languages")
            language = max(languages, key=languages.get, default=None)
        except (ProviderError, AttributeError, TypeError):
            language = None
        return {
            "id": project["id"],
            "default_branch": project.get("default_branch") or "main",
            "language": language,
        }

    def fetch_commits(self):
        path = self.path + "/repository/commits"
        results = []
        for item in self.get(path, per_page=10):
            sha = item["id"]
            url = path + "/" + quote(sha, safe="")
            details = {**item, **self.get(url, stats="true")}
            stats = details.get("stats") or {}
            author = details.get("author_name") or "Unknown"
            date = (
                details.get("authored_date")
                or details.get("committed_date")
                or details.get("created_at")
            )
            results.append(
                {
                    "sha": sha,
                    "author": {"login": author},
                    "commit": {
                        "author": {"name": author, "date": date},
                        "message": details.get("message") or details.get("title", ""),
                    },
                    "stats": {
                        "additions": stats.get("additions", 0),
                        "deletions": stats.get("deletions", 0),
                    },
                    "files": [changed_file(diff) for diff in self.get(url + "/diff")],
                }
            )
        return results

    def fetch_pull_requests(self):
        return [
            {
                "number": mr["iid"],
                "title": mr["title"],
                "body": mr.get("description") or "",
                "user": {"login": (mr.get("author") or {}).get("username", "Unknown")},
                "state": "closed" if mr.get("state") == "closed" else "open",
                "merged_at": mr.get("merged_at"),
                "html_url": mr.get("web_url") or "",
                "created_at": mr["created_at"],
            }
            for mr in self.get(
                self.path + "/merge_requests", allow_missing=True, state="all", per_page=100
            )
        ]

    def fetch_issues(self):
        return [
            {
                "number": issue["iid"],
                "title": issue["title"],
                "body": issue.get("description") or "",
                "state": "closed" if issue.get("state") == "closed" else "open",
                "assignees": [
                    {"login": a.get("username") or a.get("name", "")}
                    for a in issue.get("assignees") or []
                ],
                "labels": [{"name": label} for label in issue.get("labels") or []],
            }
            for issue in self.get(
                self.path + "/issues", allow_missing=True, state="all", per_page=100
            )
        ]

    def fetch_file_content(self, path, ref):
        data = self.get(self.path + "/repository/files/" + quote(path, safe=""), ref=ref)
        if not isinstance(data, dict) or data.get("size", 0) > 100_000:
            return None
        try:
            raw = base64.b64decode("".join(data["content"].split()), validate=True)
            if len(raw) > 100_000 or b"\x00" in raw:
                return None
            return raw.decode("utf-8-sig")
        except (ValueError, AttributeError, KeyError):
            return None

    def source_snapshot(self, branch):
        sha = self.get(self.path + "/repository/commits/" + quote(branch, safe=""))["id"]
        tree = self.get(self.path + "/repository/tree", ref=sha, recursive="true", per_page=100)
        candidates = [
            item["path"]
            for item in tree
            if item.get("type") == "blob"
            and item.get("mode") != "120000"
            and source_candidate(item["path"])
        ]
        files = {}
        for path in candidates[:40]:
            if len(files) >= 20:
                break
            content = self.fetch_file_content(path, sha)
            if content is not None:
                files[path] = content
        return files, {
            "commit_sha": sha,
            "scanned_files": len(files),
            "eligible_files": len(candidates),
            "partial": len(tree) >= 100 or len(files) < len(candidates),
        }
