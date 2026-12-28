from hashlib import sha256
from itertools import zip_longest

from sqlalchemy import select, update

from app.models import AIRecommendation, Finding
from app.services.llm import get_provider
from app.services.scoring import score_findings
from app.services.static_analysis import analyze_source


def llm_chunks(files: dict[str, str], limit: int = 20):
    """Visit every selected file before taking another chunk from the same file."""
    batches = []
    for path, source in files.items():
        lines = source.splitlines()
        batches.append(
            [
                (path, offset, "\n".join(lines[offset : offset + 80])[:6000])
                for offset in range(0, len(lines), 80)
            ]
        )
    count = 0
    for row in zip_longest(*batches):
        for chunk in row:
            if chunk is not None:
                if count >= limit:
                    return
                yield chunk
                count += 1


def analyze_repository(session, repo, provider, settings):
    llm = get_provider(settings)
    files, coverage = provider.source_snapshot(repo.default_branch)
    if not files:
        from app.services.github import ProviderError

        raise ProviderError("Depoda incelemeye uygun metin tabanlı kaynak dosyası bulunamadı.")
    items, warnings = [], []
    if llm.name == "mock":
        warnings.append(
            "Gerçek LLM incelemesi yapılmadı. MOCK_LLM=false yapın, "
            "Gemini, OpenAI uyumlu bir sunucu veya Ollama yapılandırın."
        )
    chunks = 0
    reviewed_files = set()
    for path, source in files.items():
        items.extend(analyze_source(path, source))
    if llm.name != "mock":
        for path, offset, snippet in llm_chunks(files):
            review, warning = llm.analyze_code(snippet)
            chunks += 1
            if warning:
                warnings.append(warning)
            else:
                reviewed_files.add(path)
            for finding in review.findings:
                if finding.line_number <= len(snippet.splitlines()):
                    items.append(
                        {
                            **finding.model_dump(),
                            "file_path": path,
                            "line_number": finding.line_number + offset,
                            "source": llm.name,
                        }
                    )
    # A bounded scan cannot declare an unscanned file's previous finding resolved.
    session.execute(
        update(Finding)
        .where(Finding.repository_id == repo.id, Finding.file_path.in_(list(files)))
        .values(active=False)
    )
    seen = set()
    for item in items:
        corrected_code = item.pop("corrected_code", "")
        key = sha256(
            f"{repo.id}:{coverage['commit_sha']}:{item['file_path']}:{item['line_number']}:{item['title']}".encode()
        ).hexdigest()
        if key in seen:
            continue
        seen.add(key)
        finding = session.scalar(select(Finding).where(Finding.fingerprint == key))
        if finding:
            finding.active = True
        else:
            finding = Finding(
                project_id=repo.project_id, repository_id=repo.id, fingerprint=key, **item
            )
            session.add(finding)
            session.flush()
            session.add(
                AIRecommendation(
                    finding_id=finding.id,
                    corrected_code=corrected_code,
                    explanation=llm.explain_finding(item),
                    provider=item["source"],
                    ai_generated=item["source"] != "static",
                )
            )
    session.commit()
    findings = session.scalars(
        select(Finding).where(Finding.repository_id == repo.id, Finding.active)
    ).all()
    return {
        **coverage,
        "finding_count": len(findings),
        "security_score": score_findings(findings, True),
        "quality_score": score_findings(findings, False),
        "llm_provider": llm.name,
        "llm_chunks": chunks,
        "llm_reviewed_files": len(reviewed_files),
        "warnings": list(set(warnings)),
        "summary": (
            f"{len(files)} dosyada statik kontrol yapıldı. "
            + (
                f"{llm.name} ile {len(reviewed_files)} dosyada LLM incelemesi yapıldı "
                f"({chunks} parça). "
                if llm.name != "mock"
                else "Gerçek LLM kullanılmadı (mock mod). "
            )
            + f"{len(findings)} aktif bulgu tespit edildi. "
        )
        + (
            "Sınırlı dosya örneklemi incelendi; sonuç tüm deponun güvenlik garantisi değildir."
            if coverage["partial"]
            else ""
        ),
    }
