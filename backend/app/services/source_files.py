from pathlib import PurePosixPath

# Exclude artifacts and documentation, rather than requiring a particular code language.
EXCLUDED_SUFFIXES = {
    ".png",
    ".jpg",
    ".jpeg",
    ".gif",
    ".webp",
    ".ico",
    ".svg",
    ".pdf",
    ".doc",
    ".docx",
    ".md",
    ".rst",
    ".mp3",
    ".mp4",
    ".wav",
    ".zip",
    ".gz",
    ".tar",
    ".7z",
    ".rar",
    ".exe",
    ".dll",
    ".so",
    ".dylib",
    ".o",
    ".obj",
    ".a",
    ".lib",
    ".class",
    ".jar",
    ".pyc",
    ".wasm",
    ".db",
    ".sqlite",
    ".lock",
    ".pem",
    ".key",
    ".pdb",
}
EXCLUDED_DIRECTORIES = {"node_modules", "vendor", ".venv", ".git", "dist", "build"}


def source_candidate(path: str) -> bool:
    file = PurePosixPath(path)
    if file.name.lower() in {"readme", "license", "copying", "notice", "authors"}:
        return False
    if file.name == ".env" or file.name.startswith(".env."):
        return False
    return file.suffix.lower() not in EXCLUDED_SUFFIXES and not any(
        part in EXCLUDED_DIRECTORIES or part.startswith("cmake-build-") for part in file.parts[:-1]
    )
