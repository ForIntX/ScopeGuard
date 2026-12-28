import base64

import httpx
import pytest

from app.services.github import GitHubProvider, ProviderError


def test_issues_exclude_pull_requests_and_file_content_is_decoded():
    provider = GitHubProvider("test", "repo")
    provider.client.close()

    def respond(request):
        if request.url.path.endswith("/issues"):
            return httpx.Response(200, json=[{"number": 1}, {"number": 2, "pull_request": {}}])
        return httpx.Response(200, json={"type": "file", "size": 3, "content": "YWJj"})

    provider.client = httpx.Client(
        base_url="https://api.github.com", transport=httpx.MockTransport(respond)
    )
    assert provider.fetch_issues() == [{"number": 1}]
    assert provider.fetch_file_content("main.py", "commit") == "abc"
    provider.close()


def test_github_errors_do_not_include_secret_response_body():
    provider = GitHubProvider("test", "repo", "private-token")
    provider.client.close()
    provider.client = httpx.Client(
        base_url="https://api.github.com",
        transport=httpx.MockTransport(
            lambda request: httpx.Response(401, json={"message": "private-token"})
        ),
    )
    with pytest.raises(ProviderError) as error:
        provider.fetch_repository()
    assert "private-token" not in str(error.value)
    provider.close()


def test_snapshot_accepts_cpp_and_other_languages_but_skips_artifacts():
    provider = GitHubProvider("test", "repo")
    provider.client.close()
    paths = [
        "src/main.cpp",
        "include/main.hpp",
        "src/main.rs",
        "src/program.custom",
        "README.md",
        "assets/logo.png",
        "build/generated.cpp",
        ".env",
        "data/unknown.dat",
    ]

    def respond(request):
        if "/commits/" in request.url.path:
            return httpx.Response(200, json={"sha": "snapshot"})
        if "/git/trees/" in request.url.path:
            return httpx.Response(
                200,
                json={
                    "tree": [
                        {"path": path, "type": "blob", "mode": "100644", "size": 50}
                        for path in paths
                    ]
                },
            )
        content = b"\x00binary" if request.url.path.endswith("unknown.dat") else b"source text"
        return httpx.Response(
            200,
            json={
                "type": "file",
                "size": len(content),
                "content": base64.b64encode(content).decode(),
            },
        )

    provider.client = httpx.Client(
        base_url="https://api.github.com", transport=httpx.MockTransport(respond)
    )
    files, coverage = provider.source_snapshot("main")
    assert set(files) == {"src/main.cpp", "include/main.hpp", "src/main.rs", "src/program.custom"}
    assert coverage["scanned_files"] == 4 and coverage["partial"]
    provider.close()


@pytest.mark.parametrize(
    "status,headers,body,expected",
    [
        (
            403,
            {"x-ratelimit-remaining": "0", "x-ratelimit-reset": "1791378000"},
            {},
            "API kotası doldu",
        ),
        (429, {"retry-after": "60"}, {}, "60 saniye"),
        (
            403,
            {"x-ratelimit-remaining": "4999"},
            {"message": "Resource not accessible"},
            "okuma izni",
        ),
    ],
)
def test_rate_limit_and_permissions_are_distinguished(status, headers, body, expected):
    provider = GitHubProvider("test", "repo")
    provider.client.close()
    provider.client = httpx.Client(
        base_url="https://api.github.com",
        transport=httpx.MockTransport(
            lambda request: httpx.Response(status, headers=headers, json=body)
        ),
    )
    with pytest.raises(ProviderError, match=expected):
        provider.fetch_repository()
    provider.close()


def test_immutable_cache_reuses_content_but_isolates_tokens_and_refreshes_branches():
    with GitHubProvider._cache_lock:
        GitHubProvider._cache.clear()
    calls = []

    def respond(request):
        calls.append(request.url.path)
        return httpx.Response(200, json={"value": len(calls)})

    def make(token):
        provider = GitHubProvider("test", "repo", token)
        provider.client.close()
        provider.client = httpx.Client(
            base_url="https://api.github.com", transport=httpx.MockTransport(respond)
        )
        return provider

    first, second = make("token-one"), make("token-two")
    path = first.path + "/contents/main.cpp"
    ref = "a" * 40
    first.get(path, ref=ref)
    first.get(path, ref=ref)
    assert len(calls) == 1
    second.get(path, ref=ref)
    assert len(calls) == 2
    first.get(first.path + "/commits/main")
    first.get(first.path + "/commits/main")
    assert len(calls) == 4
    first.close()
    second.close()


def test_disabled_pull_requests_or_issues_return_empty_while_missing_repo_raises():
    provider = GitHubProvider("test", "repo")
    provider.client.close()
    provider.client = httpx.Client(
        base_url="https://api.github.com",
        transport=httpx.MockTransport(lambda request: httpx.Response(404, json={})),
    )
    assert provider.fetch_pull_requests() == []
    assert provider.fetch_issues() == []
    with pytest.raises(ProviderError):
        provider.fetch_repository()
    provider.close()


def test_unauthenticated_fetch_commits_makes_single_request():
    provider = GitHubProvider("test", "repo")
    provider.client.close()
    calls = []

    def respond(request):
        calls.append(request.url.path)
        return httpx.Response(200, json=[{"sha": "a" * 40}, {"sha": "b" * 40}])

    provider.client = httpx.Client(
        base_url="https://api.github.com", transport=httpx.MockTransport(respond)
    )
    commits = provider.fetch_commits()
    assert len(commits) == 2
    assert len(calls) == 1
    provider.close()


def test_unauthenticated_fetch_file_content_uses_raw_and_enforces_limits():
    provider = GitHubProvider("test", "repo")
    provider.client.close()
    seen_hosts = []

    def respond(request):
        seen_hosts.append(request.url.host)
        if request.url.path.endswith("app.py"):
            return httpx.Response(200, content=b"print('ok')\n")
        if request.url.path.endswith("cfg.json"):
            return httpx.Response(
                200,
                content=b'{"hello": "world"}',
                headers={"content-type": "application/json"},
            )
        if request.url.path.endswith("bin.dat"):
            return httpx.Response(200, content=b"abc\x00def")
        if request.url.path.endswith("big.txt"):
            return httpx.Response(200, content=b"x" * 100_001)
        return httpx.Response(404)

    provider.client = httpx.Client(
        base_url="https://api.github.com", transport=httpx.MockTransport(respond)
    )
    assert provider.fetch_file_content("app.py", "main") == "print('ok')\n"
    assert provider.fetch_file_content("cfg.json", "main") == '{"hello": "world"}'
    assert provider.fetch_file_content("bin.dat", "main") is None
    assert provider.fetch_file_content("big.txt", "main") is None
    assert provider.fetch_file_content("missing.py", "main") is None
    assert all(host == "raw.githubusercontent.com" for host in seen_hosts)
    provider.close()
