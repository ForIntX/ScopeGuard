import re
from collections import Counter

PENALTIES = {"critical": 25, "high": 15, "medium": 7, "low": 2, "info": 0}
STOPWORDS = {
    "the",
    "and",
    "for",
    "with",
    "this",
    "that",
    "bir",
    "ve",
    "ile",
    "için",
    "olan",
    "add",
    "fix",
    "update",
}


def score_findings(findings, security: bool) -> int:
    return max(
        0,
        100
        - sum(
            PENALTIES.get(f.severity, 0)
            for f in findings
            if f.active
            and f.status in {"open", "accepted"}
            and (f.category == "security") == security
        ),
    )


def keywords(text: str) -> set[str]:
    return {word for word in re.findall(r"[\w]+", text.lower()) if len(word) > 2} - STOPWORDS


def similarity(first: str, second: str) -> float:
    left, right = keywords(first), keywords(second)
    return len(left & right) / len(left | right) if left and right else 0.0


def references_task(external_id, content):
    if not external_id:
        return False
    key = re.escape(external_id)
    pattern = (
        rf"#{key}\b"
        if external_id.isdigit()
        else rf"(?i)(?:^|[^A-Za-z0-9_]){key}(?:$|[^A-Za-z0-9_])"
    )
    return bool(re.search(pattern, content))


def sprint_score(goal, tasks, commits, pull_requests, llm_provider=None) -> dict:
    if not tasks:
        return {
            "score": None,
            "explanation": "Sprint'e görev ekledikten sonra uyum hesaplanabilir.",
            "planned_tasks": 0,
            "completed_tasks": 0,
            "linked_commits": 0,
            "linked_prs": 0,
            "task_completion_score": 0,
            "code_alignment_score": 0,
            "semantic_alignment_score": 0,
            "unplanned_work_penalty": 0,
            "aligned_work": [],
            "unrelated_work": [],
            "incomplete_tasks": [],
        }
    texts = [(f"commit:{commit.sha[:8]}", commit.message, "commit") for commit in commits]
    texts += [
        (f"PR #{pr.external_id}", pr.title + " " + pr.description, "pr") for pr in pull_requests
    ]
    aligned, unrelated = [], []
    kinds = Counter()
    for identifier, content, kind in texts:
        relevant = any(
            references_task(task.external_id, content)
            or similarity(content, task.title + " " + task.description) >= 0.12
            for task in tasks
        )
        if relevant:
            aligned.append(identifier)
            kinds[kind] += 1
        else:
            unrelated.append(identifier)
    completion = sum(task.status == "completed" for task in tasks) / len(tasks) * 100
    alignment = len(aligned) / len(texts) * 100 if texts else 0
    # Normalize overlap against goal vocabulary; this is deterministic, not an AI judgment.
    goal_words = keywords(goal)
    output_words = keywords(
        " ".join(task.title + " " + task.description for task in tasks)
        + " "
        + " ".join(content for _, content, _ in texts)
    )
    semantic = len(goal_words & output_words) / len(goal_words) * 100 if goal_words else 0
    review, warning = None, None
    if llm_provider and llm_provider.name != "mock":
        review, warning = llm_provider.evaluate_sprint_alignment(
            goal,
            [
                {
                    "id": t.external_id or "",
                    "title": t.title,
                    "description": t.description,
                    "status": t.status,
                }
                for t in tasks
            ],
            [{"id": identifier, "content": content} for identifier, content, _ in texts],
        )
        if review:
            semantic = review.semantic_alignment_score
    penalty = len(unrelated) / len(texts) * 10 if texts else 0
    score = round(
        min(100, max(0, 0.4 * completion + 0.3 * alignment + 0.2 * semantic + 10 - penalty))
    )
    return {
        "score": score,
        "task_completion_score": round(completion, 1),
        "code_alignment_score": round(alignment, 1),
        "semantic_alignment_score": round(semantic, 1),
        "unplanned_work_penalty": round(penalty, 1),
        "planned_tasks": len(tasks),
        "completed_tasks": sum(task.status == "completed" for task in tasks),
        "linked_commits": kinds["commit"],
        "linked_prs": kinds["pr"],
        "aligned_work": aligned,
        "unrelated_work": unrelated,
        "incomplete_tasks": [task.title for task in tasks if task.status != "completed"],
        "weights": {
            "task_completion": 0.4,
            "code_alignment": 0.3,
            "semantic_alignment": 0.2,
            "scope": 0.1,
        },
        "provider": llm_provider.name if review else "deterministic",
        "ai_generated": bool(review),
        **({"warnings": [warning]} if warning else {}),
        "explanation": f"{len(tasks)} görevin "
        f"{sum(t.status == 'completed' for t in tasks)} tanesi tamamlandı. "
        f"{len(texts)} kod çıktısının {len(aligned)} tanesi sprint görevleriyle eşleşti. "
        + (
            review.summary
            if review
            else "Semantik uyum deterministik kelime karşılaştırmasıyla hesaplandı."
        ),
    }
