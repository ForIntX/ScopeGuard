import ast
import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path


def finding(path, line, severity, category, title, description, recommendation):
    return {
        "file_path": path,
        "line_number": line,
        "severity": severity,
        "category": category,
        "title": title,
        "description": description,
        "recommendation": recommendation,
        "source": "static",
    }


def analyze_source(path: str, source: str) -> list[dict]:
    suffix = Path(path).suffix.lower()
    findings = []

    def add(line, severity, category, title, description, fix):
        findings.append(finding(path, line, severity, category, title, description, fix))

    for number, line in enumerate(source.splitlines(), 1):
        if re.search(r"(?i)\b(password|api_key|secret|token)\s*[:=]\s*['\"][^'\"]{8,}['\"]", line):
            add(
                number,
                "high",
                "security",
                "Kod içinde hassas değer",
                "Bir parola veya token doğrudan kaynak koda atanmış olabilir.",
                "Değeri ortam değişkenine taşıyın ve ifşa edilen gerçek anahtarı yenileyin.",
            )
    if suffix == ".py":
        try:
            tree = ast.parse(source)
        except SyntaxError as error:
            return findings + [
                finding(
                    path,
                    error.lineno or 1,
                    "high",
                    "bug-risk",
                    "Python sözdizimi hatası",
                    "Dosya Python ayrıştırıcısı tarafından okunamadı.",
                    "Sözdizimini düzeltip analizi yeniden çalıştırın.",
                )
            ]
        for node in ast.walk(tree):
            if isinstance(node, (ast.For, ast.AsyncFor)):
                repeated_queries = [
                    call
                    for call in ast.walk(node)
                    if isinstance(call, ast.Call)
                    and isinstance(call.func, ast.Attribute)
                    and call.func.attr in {"execute", "query", "filter"}
                ]
                if repeated_queries:
                    add(
                        repeated_queries[0].lineno,
                        "medium",
                        "performance",
                        "Olası N+1 sorgusu",
                        "Bir döngü içinde veritabanı sorgusu çalıştırılıyor olabilir.",
                        "Sorgu sayısını ölçün; toplu sorgu veya eager loading kullanın.",
                    )
            if isinstance(node, ast.Call):
                name = (
                    node.func.id
                    if isinstance(node.func, ast.Name)
                    else node.func.attr
                    if isinstance(node.func, ast.Attribute)
                    else ""
                )
                if name in {"eval", "exec"}:
                    add(
                        node.lineno,
                        "high",
                        "security",
                        "Dinamik kod çalıştırma",
                        "eval/exec kullanımı güvenilmeyen girdileri çalıştırabilir.",
                        "Girdileri ayrıştırın; dinamik kod çalıştırmayı kaldırın.",
                    )
                if (
                    name in {"execute", "executemany"}
                    and node.args
                    and isinstance(node.args[0], (ast.JoinedStr, ast.BinOp))
                ):
                    add(
                        node.lineno,
                        "high",
                        "security",
                        "SQL injection riski",
                        "SQL ifadesi dinamik string birleştirmeyle oluşturuluyor.",
                        "Parametreli sorgu ve sürücünün placeholder mekanizmasını kullanın.",
                    )
                if any(
                    k.arg == "shell" and isinstance(k.value, ast.Constant) and k.value.value is True
                    for k in node.keywords
                ):
                    add(
                        node.lineno,
                        "high",
                        "security",
                        "Güvensiz shell kullanımı",
                        "shell=True komut enjeksiyonu riski yaratabilir.",
                        "shell=False ve ayrı argüman listesi kullanın.",
                    )
            if (
                isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef))
                and (node.end_lineno or node.lineno) - node.lineno > 80
            ):
                add(
                    node.lineno,
                    "medium",
                    "maintainability",
                    "Uzun fonksiyon",
                    "Fonksiyon 80 satırı aşıyor; bakım ve test zorlaşabilir.",
                    "Fonksiyonu küçük, tek sorumlu parçalara ayırın.",
                )
        with tempfile.TemporaryDirectory(prefix="scopeguard-analysis-") as directory:
            target = Path(directory) / "source.py"
            target.write_text(source)
            result = subprocess.run(
                [
                    str(Path(sys.executable).with_name("ruff")),
                    "check",
                    "--isolated",
                    "--select",
                    "F401,F841,F821",
                    "--output-format",
                    "json",
                    str(target),
                ],
                capture_output=True,
                text=True,
                timeout=10,
                check=False,
            )
            for item in json.loads(result.stdout or "[]"):
                add(
                    item["location"]["row"],
                    "low" if item["code"] != "F821" else "medium",
                    "code-smell" if item["code"] != "F821" else "bug-risk",
                    item["message"],
                    f"Ruff {item['code']} kontrolü.",
                    "Değişken ve import kullanımını gözden geçirin.",
                )
    elif suffix in {".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs"}:
        for number, line in enumerate(source.splitlines(), 1):
            stripped = line.strip()
            if stripped.startswith(("//", "/*", "*")):
                continue
            if re.search(r"\beval\s*\(", line):
                add(
                    number,
                    "high",
                    "security",
                    "JavaScript eval kullanımı",
                    "Girdi JavaScript kodu olarak çalıştırılabilir.",
                    "JSON.parse veya açık bir işlem haritası kullanın.",
                )
            if re.search(r"\.innerHTML\s*=|dangerouslySetInnerHTML", line):
                add(
                    number,
                    "medium",
                    "security",
                    "HTML enjeksiyonu riski",
                    "HTML içeriği güvenilmeyen girdilerle kullanılıyorsa XSS oluşabilir.",
                    "textContent veya doğrulanmış HTML temizleme kullanın.",
                )
            if re.search(r"\b(query|execute)\s*\(\s*`.*\$\{", line):
                add(
                    number,
                    "high",
                    "security",
                    "Dinamik SQL sorgusu",
                    "SQL template literal içinde dinamik değer kullanılıyor.",
                    "Parametreli SQL sorguları kullanın.",
                )
    elif suffix in {".c", ".cc", ".cpp", ".cxx", ".c++", ".h", ".hh", ".hpp", ".hxx"}:
        for number, line in enumerate(source.splitlines(), 1):
            if line.strip().startswith(("//", "/*", "*")):
                continue
            if re.search(r"\b(strcpy|strcat|gets|sprintf)\s*\(", line):
                add(
                    number,
                    "high",
                    "security",
                    "C/C++ tampon taşması riski",
                    "Sınır kontrolü olmayan bir C/C++ kütüphane çağrısı kullanılıyor olabilir.",
                    "Tampon boyutunu doğrulayın; güvenli string/container "
                    "veya boyut sınırlı API kullanın.",
                )
    return findings
