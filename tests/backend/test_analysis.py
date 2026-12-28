from types import SimpleNamespace

import pytest
from pydantic import ValidationError

from app.services.analysis import llm_chunks
from app.services.llm import (
    CodeReview,
    LLMConfigurationError,
    LLMProvider,
    get_provider,
    mask_secrets,
)
from app.services.scoring import score_findings, sprint_score
from app.services.static_analysis import analyze_source


def test_python_security_and_ruff_normalization():
    findings = analyze_source(
        "app.py",
        "import os\npassword = 'very-private-password'\ndef execute(cursor, user):\n"
        "    cursor.execute(f'SELECT * FROM users WHERE name={user}')\n    eval(user)\n",
    )
    assert any(f["title"] == "SQL injection riski" for f in findings)
    assert any(f["title"] == "Dinamik kod çalıştırma" for f in findings)
    assert any(f["category"] == "code-smell" for f in findings)
    assert "very-private-password" not in str(findings)


def test_javascript_security_patterns():
    findings = analyze_source("app.ts", "eval(userInput);\nelement.innerHTML = input;\n")
    assert len(findings) == 2
    assert all(f["category"] == "security" for f in findings)


def test_cpp_has_cpp_rules_instead_of_javascript_rules():
    assert analyze_source("main.cpp", "int eval(int value) { return value; }\n") == []
    findings = analyze_source("main.cpp", "strcpy(destination, input);\n")
    assert len(findings) == 1 and findings[0]["title"] == "C/C++ tampon taşması riski"


def test_other_languages_receive_generic_security_checks():
    findings = analyze_source("main.go", 'password = "private-password"\n')
    assert len(findings) == 1 and findings[0]["category"] == "security"


def test_repeated_queries_in_loop_are_flagged_as_potential_performance_risk():
    source = "def load(cursor, ids):\n    for item in ids:\n"
    source += "        cursor.execute('SELECT * FROM users WHERE id=%s', [item])\n"
    assert any(f["category"] == "performance" for f in analyze_source("queries.py", source))


def test_severity_scores_ignore_resolved_and_false_positives():
    findings = [
        SimpleNamespace(severity="high", category="security", active=True, status="open"),
        SimpleNamespace(severity="critical", category="security", active=True, status="resolved"),
    ]
    assert score_findings(findings, True) == 85
    findings *= 20
    assert score_findings(findings, True) == 0


def test_llm_validation_and_retry_fallback():
    class BrokenProvider(LLMProvider):
        calls = 0

        def raw_review(self, prompt):
            self.calls += 1
            return "not-json"

    provider = BrokenProvider()
    result, warning = provider.analyze_code("print('hello')")
    assert provider.calls == 2 and warning
    assert result.findings == []
    with pytest.raises(ValidationError):
        CodeReview.model_validate({"summary": "x", "findings": [{"severity": "invalid"}]})


def test_secrets_are_masked_before_llm():
    assert "private-password" not in mask_secrets("password='private-password'")
    assert "ghp_privateToken123" not in mask_secrets("token: ghp_privateToken123")
    assert "private-password" not in mask_secrets("DATABASE_PASSWORD='private-password'")


def test_sprint_empty_and_perfect_alignment():
    assert sprint_score("authentication", [], [], [])["score"] is None
    task = SimpleNamespace(
        title="authentication security", description="", status="completed", external_id="1"
    )
    commit = SimpleNamespace(sha="abcdef1234", message="Complete authentication security #1")
    result = sprint_score("authentication security", [task], [commit], [])
    assert result["score"] == 100
    assert result["linked_commits"] == 1


def test_llm_reviews_all_languages_before_revisiting_a_long_file():
    files = {
        "main.cpp": "int x;\n" * 240,
        "main.rs": "fn main() {}",
        "main.go": "package main",
        "main.custom": "custom source",
    }
    chunks = list(llm_chunks(files, limit=4))
    assert [path for path, _, _ in chunks] == list(files)


def test_real_llm_without_key_is_reported_as_configuration_error():
    settings = SimpleNamespace(mock_llm=False, llm_provider="gemini", gemini_api_key=None)
    with pytest.raises(LLMConfigurationError):
        get_provider(settings)
