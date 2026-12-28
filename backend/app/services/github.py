import base64
import re
import time
from abc import ABC, abstractmethod
from collections import OrderedDict
from copy import deepcopy
from datetime import datetime
from hashlib import sha256
from threading import Lock
from urllib.parse import quote
from zoneinfo import ZoneInfo

import httpx

from app.services.source_files import source_candidate


class ProviderError(Exception):
    pass


class RepositoryProvider(ABC):
    @abstractmethod
    def fetch_repository(self): ...

    @abstractmethod
    def fetch_commits(self): ...

    @abstractmethod
    def fetch_pull_requests(self): ...

    @abstractmethod
    def fetch_issues(self): ...

    @abstractmethod
    def fetch_file_content(self, path, ref): ...

    @abstractmethod
    def source_snapshot(self, branch): ...


class GitHubProvider(RepositoryProvider):
    _cache = OrderedDict()
    _cache_lock = Lock()

    def __init__(self, owner: str, repo: str, token: str | None = None):
        self.owner = owner
        self.repo = repo
        self.authenticated = bool(token)
        self._token_digest = sha256((token or "").encode()).hexdigest()
        self.path = f"/repos/{quote(owner, safe='')}/{quote(repo, safe='')}"
        headers = {"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        self.client = httpx.Client(base_url="https://api.github.com", headers=headers, timeout=20)

    def close(self):
        self.client.close()

    def get(self, path, allow_missing: bool = False, **params):
        # Cache immutable objects only; branch heads, PRs and Issues remain fresh.
        immutable = bool(re.search(r"/(?:commits|git/trees)/[0-9a-fA-F]{40}$", path)) or (
            "/contents/" in path
            and bool(re.fullmatch(r"[0-9a-fA-F]{40}", str(params.get("ref", ""))))
        )
        key = (self._token_digest, path, tuple(sorted(params.items())))
        if immutable:
            with self._cache_lock:
                cached = self._cache.get(key)
                if cached and time.monotonic() - cached[0] < 300:
                    self._cache.move_to_end(key)
                    return deepcopy(cached[1])
        try:
            response = self.client.get(path, params=params)
        except httpx.HTTPError:
            raise ProviderError("GitHub'a ulaşılamadı. Daha sonra tekrar deneyin.") from None
        if response.status_code == 404 or (allow_missing and response.status_code == 410):
            if allow_missing:
                return []
            raise ProviderError("GitHub deposu bulunamadı veya tokenın bu depoya erişimi yok.")
        if response.status_code == 401:
            raise ProviderError("GitHub tokenı geçersiz. Ayarlar'dan güncelleyin.")
        if response.status_code in {403, 429}:
            if response.headers.get("x-ratelimit-remaining") == "0":
                reset = response.headers.get("x-ratelimit-reset", "")
                renewal = ""
                if reset.isdigit():
                    try:
                        when = datetime.fromtimestamp(int(reset), ZoneInfo("Europe/Istanbul"))
                        renewal = f" Yenilenme: {when:%d.%m.%Y %H:%M:%S} (Türkiye saati)."
                    except (ValueError, OverflowError, OSError):
                        pass
                advice = (
                    " Bu projeye GitHub tokenı ekleyin; anonim kota saatte 60 istektir."
                    if not self.authenticated
                    else " Token kotası yenilenene kadar bekleyin."
                )
                raise ProviderError("GitHub API kotası doldu." + renewal + advice)
            retry = response.headers.get("retry-after", "")
            try:
                message = str(response.json().get("message", "")).lower()
            except (ValueError, AttributeError):
                message = ""
            if retry or response.status_code == 429 or "rate limit" in message:
                delay = (
                    f" {retry} saniye bekleyin."
                    if retry.isdigit()
                    else " Daha sonra tekrar deneyin."
                )
                raise ProviderError("GitHub geçici istek sınırı uyguladı." + delay)
            if "saml" in message or "sso" in message:
                raise ProviderError(
                    "GitHub organizasyonu SSO yetkilendirmesi istiyor. "
                    "Tokenı organizasyon için yetkilendirin."
                )
            raise ProviderError(
                "GitHub erişimi reddetti. Tokenın bu depoya Contents, Issues ve "
                "Pull requests okuma izni olduğunu kontrol edin."
            )
        if not response.is_success:
            raise ProviderError("GitHub isteği tamamlanamadı.")
        try:
            data = response.json()
        except ValueError:
            raise ProviderError("GitHub beklenen veri biçimini döndürmedi.") from None
        if immutable:
            with self._cache_lock:
                self._cache[key] = (time.monotonic(), deepcopy(data))
                self._cache.move_to_end(key)
                while len(self._cache) > 128:
                    self._cache.popitem(last=False)
        return data

    def fetch_repository(self):
        return self.get(self.path)

    def fetch_commits(self):
        # A bounded MVP sync window keeps public-repository usage below typical API limits.
        commits = self.get(self.path + "/commits", per_page=10)
        if not self.authenticated:
            return commits
        return [self.get(self.path + "/commits/" + item["sha"]) for item in commits]

    def fetch_pull_requests(self):
        return self.get(self.path + "/pulls", allow_missing=True, state="all", per_page=100)

    def fetch_issues(self):
        return [
            issue
            for issue in self.get(
                self.path + "/issues", allow_missing=True, state="all", per_page=100
            )
            if "pull_request" not in issue
        ]

    def fetch_file_content(self, path, ref):
        if not self.authenticated:
            # Public raw downloads avoid exhausting GitHub's 60 req/hour anonymous REST quota.
            raw_url = (
                "https://raw.githubusercontent.com/"
                f"{quote(self.owner, safe='')}/{quote(self.repo, safe='')}/"
                f"{quote(ref, safe='')}/{quote(path, safe='/')}"
            )
            immutable = bool(re.fullmatch(r"[0-9a-fA-F]{40}", str(ref)))
            key = (self._token_digest, "raw", raw_url)
            if immutable:
                with self._cache_lock:
                    cached = self._cache.get(key)
                    if cached and time.monotonic() - cached[0] < 300:
                        self._cache.move_to_end(key)
                        return cached[1]
            try:
                response = self.client.get(raw_url)
            except httpx.HTTPError:
                return None
            if not response.is_success:
                return None
            decoded: str | None = None
            content_type = response.headers.get("content-type", "")
            if "json" in content_type.lower():
                try:
                    data = response.json()
                except ValueError:
                    data = None
                if isinstance(data, dict) and data.get("type") == "file" and "content" in data:
                    if data.get("size", 0) > 100_000:
                        return None
                    try:
                        text = base64.b64decode(data.get("content", "")).decode("utf-8-sig")
                        decoded = None if "\x00" in text else text
                    except (ValueError, UnicodeDecodeError):
                        return None
                else:
                    raw = response.content
                    if len(raw) <= 100_000:
                        try:
                            text = raw.decode("utf-8-sig")
                            decoded = None if "\x00" in text else text
                        except UnicodeDecodeError:
                            decoded = None
            else:
                raw = response.content
                if len(raw) <= 100_000:
                    try:
                        text = raw.decode("utf-8-sig")
                        decoded = None if "\x00" in text else text
                    except UnicodeDecodeError:
                        decoded = None
            if immutable:
                with self._cache_lock:
                    self._cache[key] = (time.monotonic(), decoded)
                    self._cache.move_to_end(key)
                    while len(self._cache) > 128:
                        self._cache.popitem(last=False)
            return decoded

        result = self.get(self.path + "/contents/" + quote(path, safe="/"), ref=ref)
        if (
            not isinstance(result, dict)
            or result.get("type") != "file"
            or result.get("size", 0) > 100_000
        ):
            return None
        try:
            content = base64.b64decode(result.get("content", "")).decode("utf-8-sig")
            return None if "\x00" in content else content
        except (ValueError, UnicodeDecodeError):
            return None

    def source_snapshot(self, branch):
        head = self.get(self.path + "/commits/" + quote(branch, safe=""))
        sha = head["sha"]
        tree = self.get(self.path + "/git/trees/" + sha, recursive=1)
        candidates = [
            item["path"]
            for item in tree.get("tree", [])
            if item.get("type") == "blob"
            and item.get("size", 0) <= 100_000
            and item.get("mode") != "120000"
            and source_candidate(item["path"])
        ]
        files = {}
        # Decode candidates to verify text, with bounded requests for unknown binary formats.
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
            "partial": bool(tree.get("truncated")) or len(files) < len(candidates),
        }
