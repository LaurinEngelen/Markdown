"""File system operations, classification, and local asset resolution."""

from __future__ import annotations

import mimetypes
import os
import tempfile
import urllib.parse
from pathlib import Path
from typing import Any

MARKDOWN_EXTENSIONS = {".md", ".markdown", ".mdown", ".mkd"}
CSV_EXTENSIONS = {".csv"}
PDF_EXTENSIONS = {".pdf"}
IMAGE_EXTENSIONS = {".png", ".jpg", ".jpeg", ".gif", ".webp", ".svg", ".bmp", ".ico"}
TEXT_EXTENSIONS = {
    ".txt", ".json", ".js", ".mjs", ".cjs", ".css", ".html", ".htm", ".xml",
    ".py", ".java", ".c", ".cpp", ".h", ".hpp", ".ts", ".tsx", ".jsx",
    ".sql", ".yaml", ".yml", ".log", ".ini", ".toml", ".bat", ".ps1", ".sh",
    ".cfg", ".conf", ".env",
}

IGNORED_DIRS = {
    ".git", ".hg", ".svn", "node_modules", "__pycache__", ".venv", "venv",
    "dist", "build", ".mypy_cache", ".pytest_cache", ".idea", ".vscode",
}

SAFE_ASSET_MIME_MAP = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".gif": "image/gif",
    ".webp": "image/webp",
    ".svg": "image/svg+xml",
    ".bmp": "image/bmp",
    ".ico": "image/x-icon",
    ".pdf": "application/pdf",
}

MAX_TEXT_BYTES = 25 * 1024 * 1024  # 25 MB


def detect_file_meta(filename: str) -> dict[str, Any]:
    """Classify a file by extension to match StudyHub viewer types."""
    ext = Path(filename).suffix.lower()
    if ext in PDF_EXTENSIONS:
        return {"type": "pdf", "icon": "📕", "editable": False}
    if ext in MARKDOWN_EXTENSIONS:
        return {"type": "markdown", "icon": "📑", "editable": True}
    if ext in CSV_EXTENSIONS:
        return {"type": "csv", "icon": "📊", "editable": True}
    if ext in TEXT_EXTENSIONS:
        return {"type": "text", "icon": "📝", "editable": True}
    if ext in IMAGE_EXTENSIONS:
        return {"type": "image", "icon": "🖼️", "editable": False}
    return {"type": "other", "icon": "📄", "editable": False}


def _decode_text_bytes(raw: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-8", "cp1252", "latin-1"):
        try:
            return raw.decode(encoding)
        except UnicodeDecodeError:
            continue
    return raw.decode("utf-8", errors="replace")


def read_document(file_path: str | Path) -> dict[str, Any]:
    """Read a document from disk and return metadata + text content if editable."""
    path = Path(file_path).resolve()
    if not path.is_file():
        raise FileNotFoundError(f"Datei nicht gefunden: {path}")

    stat = path.stat()
    meta = detect_file_meta(path.name)
    content = ""
    if meta["editable"]:
        if stat.st_size > MAX_TEXT_BYTES:
            raise ValueError(f"Datei überschreitet das 25-MB-Limit ({stat.st_size} Bytes).")
        raw_bytes = path.read_bytes()
        content = _decode_text_bytes(raw_bytes)

    return {
        "path": str(path),
        "name": path.name,
        "dir": str(path.parent),
        "type": meta["type"],
        "icon": meta["icon"],
        "editable": meta["editable"],
        "size": stat.st_size,
        "mtime": stat.st_mtime,
        "content": content,
    }


def write_document(file_path: str | Path, content: str) -> dict[str, Any]:
    """Atomically write UTF-8 text content to disk and return updated metadata."""
    path = Path(file_path).resolve()
    path.parent.mkdir(parents=True, exist_ok=True)
    normalized_content = content if isinstance(content, str) else str(content or "")

    fd, tmp_name = tempfile.mkstemp(prefix=".mdstudio_", suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "w", encoding="utf-8", newline="\n") as handle:
            handle.write(normalized_content)
        os.replace(tmp_name, path)
    except OSError:
        if os.path.exists(tmp_name):
            try:
                os.unlink(tmp_name)
            except OSError:
                pass
        path.write_text(normalized_content, encoding="utf-8", newline="\n")

    stat = path.stat()
    meta = detect_file_meta(path.name)
    return {
        "ok": True,
        "path": str(path),
        "name": path.name,
        "dir": str(path.parent),
        "type": meta["type"],
        "icon": meta["icon"],
        "editable": meta["editable"],
        "size": stat.st_size,
        "mtime": stat.st_mtime,
    }


def create_file(folder_path: str | Path, filename: str, initial_content: str = "") -> dict[str, Any]:
    """Create a new Markdown/text file inside folder_path without overwriting existing files."""
    folder = Path(folder_path).resolve()
    if not folder.is_dir():
        raise NotADirectoryError(f"Ordner existiert nicht: {folder}")

    clean_name = str(filename or "").strip()
    if not clean_name:
        raise ValueError("Dateiname darf nicht leer sein.")
    if any(sep in clean_name for sep in ("/", "\\", "\0")) or clean_name in {".", ".."}:
        raise ValueError("Ungültiger Dateiname.")

    if not Path(clean_name).suffix:
        clean_name += ".md"

    target = (folder / clean_name).resolve()
    if target.parent != folder:
        raise ValueError("Ungültiger Zielpfad.")
    if target.exists():
        raise FileExistsError(f"Die Datei „{clean_name}“ existiert bereits.")

    write_document(target, initial_content)
    return read_document(target)


def scan_folder(
    folder_path: str | Path,
    max_depth: int = 6,
    max_entries: int = 1500,
) -> dict[str, Any]:
    """Scan a workspace directory into a sorted hierarchical tree."""
    root = Path(folder_path).resolve()
    if not root.is_dir():
        raise NotADirectoryError(f"Ordner nicht gefunden: {root}")

    counter = {"count": 0, "truncated": False}

    def walk(dir_path: Path, depth: int) -> list[dict[str, Any]]:
        if depth > max_depth or counter["count"] >= max_entries:
            if counter["count"] >= max_entries:
                counter["truncated"] = True
            return []

        try:
            entries = list(dir_path.iterdir())
        except OSError:
            return []

        dirs: list[Path] = []
        files: list[Path] = []
        for entry in entries:
            name_lower = entry.name.lower()
            if entry.is_dir():
                if name_lower in IGNORED_DIRS or entry.name.startswith("."):
                    continue
                dirs.append(entry)
            elif entry.is_file():
                files.append(entry)

        dirs.sort(key=lambda p: p.name.casefold())
        files.sort(key=lambda p: p.name.casefold())

        nodes: list[dict[str, Any]] = []
        for d in dirs:
            if counter["count"] >= max_entries:
                counter["truncated"] = True
                break
            counter["count"] += 1
            children = walk(d, depth + 1)
            nodes.append(
                {
                    "kind": "dir",
                    "name": d.name,
                    "path": str(d),
                    "children": children,
                }
            )

        for f in files:
            if counter["count"] >= max_entries:
                counter["truncated"] = True
                break
            counter["count"] += 1
            meta = detect_file_meta(f.name)
            nodes.append(
                {
                    "kind": "file",
                    "name": f.name,
                    "path": str(f),
                    "type": meta["type"],
                    "icon": meta["icon"],
                    "editable": meta["editable"],
                }
            )
        return nodes

    return {
        "root": str(root),
        "name": root.name or str(root),
        "truncated": counter["truncated"],
        "children": walk(root, 1),
    }


def _strip_query_and_fragment(raw_ref: str) -> str:
    ref = str(raw_ref or "").strip()
    if ref.startswith("<") and ref.endswith(">"):
        ref = ref[1:-1].strip()
    for sep in ("#", "?"):
        idx = ref.find(sep)
        if idx != -1:
            ref = ref[:idx]
    return urllib.parse.unquote(ref.strip())


def resolve_local_asset(doc_path: str | None, raw_src: str) -> tuple[Path, str] | None:
    """Resolve a relative or local image/PDF path safely for the viewer."""
    cleaned = _strip_query_and_fragment(raw_src)
    if not cleaned:
        return None
    lower = cleaned.lower()
    if lower.startswith(("http://", "https://", "data:", "javascript:", "mailto:")):
        return None

    if lower.startswith("file:///"):
        parsed = urllib.parse.urlparse(cleaned)
        candidate_str = urllib.parse.unquote(parsed.path.lstrip("/")) if os.name == "nt" else urllib.parse.unquote(parsed.path)
        candidate = Path(candidate_str)
    else:
        candidate = Path(cleaned)
        if not candidate.is_absolute():
            if not doc_path:
                return None
            base_dir = Path(doc_path).resolve().parent
            candidate = (base_dir / candidate).resolve()
        else:
            candidate = candidate.resolve()

    if not candidate.is_file():
        return None

    ext = candidate.suffix.lower()
    mime = SAFE_ASSET_MIME_MAP.get(ext)
    if not mime:
        guessed, _ = mimetypes.guess_type(str(candidate))
        if guessed and guessed.startswith("image/"):
            mime = guessed
        else:
            return None
    return candidate, mime


def resolve_relative_markdown(doc_path: str | None, raw_href: str) -> Path | None:
    """Resolve a relative document link (e.g., kapitel2.md) to an existing local file."""
    cleaned = _strip_query_and_fragment(raw_href)
    if not cleaned:
        return None
    lower = cleaned.lower()
    if lower.startswith(("http://", "https://", "mailto:", "javascript:", "#")):
        return None

    candidate = Path(cleaned)
    if not candidate.is_absolute():
        if not doc_path:
            return None
        candidate = (Path(doc_path).resolve().parent / candidate).resolve()
    else:
        candidate = candidate.resolve()

    if not candidate.is_file():
        return None

    meta = detect_file_meta(candidate.name)
    if meta["type"] in {"markdown", "text", "csv", "pdf", "image"}:
        return candidate
    return None
