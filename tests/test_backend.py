"""Unit and Flask integration tests for Markdown Studio backend."""

from __future__ import annotations

from pathlib import Path

import pytest

from app import (
    EXPORT_HTML_FILE_TYPES,
    OPEN_FILE_TYPES,
    SAVE_FILE_TYPES,
    DesktopApi,
    _compute_centered_geometry,
    create_flask_app,
)
from backend.config_store import ConfigStore
from backend.file_service import (
    create_file,
    detect_file_meta,
    read_document,
    resolve_local_asset,
    resolve_relative_markdown,
    scan_folder,
    write_document,
)


def test_config_store_defaults_and_recent_files(tmp_path: Path) -> None:
    store = ConfigStore(config_dir=tmp_path / "cfg")
    cfg = store.load()
    assert cfg["theme"] == "system"
    assert cfg["viewMode"] == "split"
    assert cfg["wideMode"] is False
    assert cfg["fontSize"] == 14
    assert cfg["recentFiles"] == []

    saved_wide = store.save({"wideMode": True})
    assert saved_wide["wideMode"] is True

    doc_a = tmp_path / "a.md"
    doc_b = tmp_path / "b.md"
    doc_a.write_text("# A", encoding="utf-8")
    doc_b.write_text("# B", encoding="utf-8")

    store.add_recent_file(doc_a)
    store.add_recent_file(doc_b)
    store.add_recent_file(doc_a)
    updated = store.load()
    assert updated["recentFiles"] == [str(doc_a), str(doc_b)]

    # Non-existent files are pruned on sanitize
    doc_b.unlink()
    pruned = store.load()
    assert pruned["recentFiles"] == [str(doc_a)]


def test_file_service_read_write_create_and_scan(tmp_path: Path) -> None:
    assert detect_file_meta("test.md")["type"] == "markdown"
    assert detect_file_meta("data.csv")["type"] == "csv"
    assert detect_file_meta("manual.pdf")["type"] == "pdf"
    assert detect_file_meta("photo.png")["type"] == "image"
    assert detect_file_meta("script.py")["type"] == "text"

    created = create_file(tmp_path, "Notizen", "# Notizen\n\nUmlaute: äöüß €")
    assert created["name"] == "Notizen.md"
    assert "äöüß €" in created["content"]

    with pytest.raises(FileExistsError):
        create_file(tmp_path, "Notizen.md", "overwrite")

    with pytest.raises(ValueError):
        create_file(tmp_path, "../escape.md", "bad")

    write_document(Path(created["path"]), "# Aktualisiert\n\n- [ ] Aufgabe")
    reread = read_document(created["path"])
    assert "Aufgabe" in reread["content"]

    sub = tmp_path / "Unterordner"
    sub.mkdir()
    (sub / "sub.md").write_text("# Sub", encoding="utf-8")
    ignored = tmp_path / "node_modules"
    ignored.mkdir()
    (ignored / "ignore.md").write_text("# Ignore", encoding="utf-8")

    tree = scan_folder(tmp_path)
    names = [n["name"] for n in tree["children"]]
    assert "Unterordner" in names
    assert "Notizen.md" in names
    assert "node_modules" not in names


def test_local_asset_and_link_resolution(tmp_path: Path) -> None:
    docs_dir = tmp_path / "docs"
    img_dir = docs_dir / "images"
    img_dir.mkdir(parents=True)
    md_file = docs_dir / "index.md"
    md_file.write_text("# Index", encoding="utf-8")
    img_file = img_dir / "bild%201.png"
    img_file.write_bytes(b"\x89PNG\r\n\x1a\n")
    plain_img = img_dir / "diagram.png"
    plain_img.write_bytes(b"\x89PNG\r\n\x1a\n")
    other_md = docs_dir / "kapitel2.md"
    other_md.write_text("# Kapitel 2", encoding="utf-8")
    secret_exe = docs_dir / "tool.exe"
    secret_exe.write_bytes(b"MZ")

    resolved = resolve_local_asset(str(md_file), "images/diagram.png?v=1#top")
    assert resolved is not None
    assert resolved[0] == plain_img.resolve()
    assert resolved[1] == "image/png"

    # Non-image/PDF binary must be rejected
    assert resolve_local_asset(str(md_file), "tool.exe") is None
    assert resolve_local_asset(str(md_file), "https://example.com/a.png") is None

    link_target = resolve_relative_markdown(str(md_file), "kapitel2.md#abschnitt")
    assert link_target == other_md.resolve()


def test_flask_endpoints_and_token_protection(tmp_path: Path) -> None:
    root = Path(__file__).resolve().parent.parent
    web_dir = root / "web"
    img_path = tmp_path / "pic.png"
    img_path.write_bytes(b"\x89PNG\r\n\x1a\n")
    md_path = tmp_path / "note.md"
    md_path.write_text("# Note", encoding="utf-8")

    token = "test-secret-token"
    api = DesktopApi(base_dir=root, config_store=ConfigStore(tmp_path / "cfg"))
    app = create_flask_app(web_dir=web_dir, session_token=token, api=api)
    client = app.test_client()

    idx_resp = client.get("/")
    assert idx_resp.status_code == 200
    assert token.encode("utf-8") in idx_resp.data
    assert b"__APP_TOKEN_PLACEHOLDER__" not in idx_resp.data

    assert client.get("/vendor/mermaid.min.js").status_code == 200
    assert client.get("/vendor/katex/katex.min.css").status_code == 200
    assert client.get("/vendor/katex/fonts/KaTeX_Main-Regular.woff2").status_code == 200
    assert client.get("/assets/app-icon.png").status_code == 200
    assert client.get("/assets/app.ico").status_code == 200

    # Protected routes reject missing/bad tokens
    assert client.get(f"/api/local-asset?doc={md_path}&src=pic.png").status_code == 403
    assert client.get(f"/api/local-asset?doc={md_path}&src=pic.png&token=wrong").status_code == 403
    ok_asset = client.get(f"/api/local-asset?doc={md_path}&src=pic.png&token={token}")
    assert ok_asset.status_code == 200
    assert ok_asset.mimetype == "image/png"


def test_pywebview_file_filters_and_no_app_dir_leak(tmp_path: Path) -> None:
    from webview.util import parse_file_type

    for filter_str in (*OPEN_FILE_TYPES, *SAVE_FILE_TYPES, *EXPORT_HTML_FILE_TYPES):
        desc, exts = parse_file_type(filter_str)
        assert desc
        assert exts

    root = Path(__file__).resolve().parent.parent
    store = ConfigStore(tmp_path / "cfg")
    store.save({"lastFolder": str(root)})
    api = DesktopApi(base_dir=root, config_store=store, initial_path=root / "Beispiel.md")
    state = api.get_initial_state()
    assert state["folderTree"] is None
    assert state["config"]["lastFolder"] == ""
    assert str((root / "Beispiel.md").resolve()) in state["config"]["recentFiles"]


def test_compute_centered_geometry() -> None:
    # Standard 1536x912 logical work area (e.g. 1920x1200 @ 125% DPI minus taskbar)
    x, y, w, h = _compute_centered_geometry(1360, 860, (0, 0, 1536, 912))
    assert (w, h) == (1360, 860)
    assert (x, y) == (88, 26)

    # Small screen clamping stays strictly inside work area
    x2, y2, w2, h2 = _compute_centered_geometry(1360, 860, (0, 0, 1280, 720))
    assert (w2, h2) == (1240, 680)
    assert (x2, y2) == (20, 20)

    # Secondary monitor with non-zero origin
    x3, y3, w3, h3 = _compute_centered_geometry(1000, 700, (1920, 100, 1600, 900))
    assert (w3, h3) == (1000, 700)
    assert (x3, y3) == (1920 + 300, 100 + 100)
