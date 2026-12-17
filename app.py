"""Markdown Studio - Offline Windows Markdown Reader & Editor (PyWebView + Flask)."""

from __future__ import annotations

import ctypes
import json
import mimetypes
import os
import secrets
import subprocess
import sys
import threading
import time
import urllib.parse
import webbrowser
from pathlib import Path
from typing import Any

from flask import Flask, Response, abort, jsonify, request, send_from_directory
from werkzeug.serving import make_server

from backend.config_store import ConfigStore
from backend.file_service import (
    create_file,
    read_document,
    resolve_local_asset,
    resolve_relative_markdown,
    scan_folder,
    write_document,
)


OPEN_FILE_TYPES = (
    "Markdown und Dokumente (*.md;*.markdown;*.txt;*.csv)",
    "Markdown (*.md;*.markdown)",
    "Alle Dateien (*.*)",
)
SAVE_FILE_TYPES = (
    "Markdown (*.md)",
    "Textdatei (*.txt)",
    "CSV (*.csv)",
    "Alle Dateien (*.*)",
)
EXPORT_HTML_FILE_TYPES = ("HTML Datei (*.html)",)


def get_base_dir() -> Path:
    """Return bundle root (PyInstaller _MEIPASS) or source workspace root."""
    if getattr(sys, "frozen", False) and hasattr(sys, "_MEIPASS"):
        return Path(sys._MEIPASS)
    return Path(__file__).resolve().parent


def get_webview_storage_dir() -> Path:
    """Return a writable per-user directory for Edge WebView2 user data."""
    local_appdata = os.environ.get("LOCALAPPDATA")
    base = Path(local_appdata) if local_appdata else Path.home()
    storage = base / "MarkdownStudio" / "WebView2"
    storage.mkdir(parents=True, exist_ok=True)
    return storage


def create_flask_app(
    web_dir: Path,
    session_token: str,
    api: DesktopApi | None = None,
) -> Flask:
    """Build the local Flask app serving offline assets and protected local file endpoints."""
    app = Flask(__name__, static_folder=None)

    def _require_token() -> None:
        supplied = request.args.get("token") or request.headers.get("X-App-Token") or ""
        if not secrets.compare_digest(supplied, session_token):
            abort(403)

    @app.get("/")
    def index() -> Response:
        html_path = web_dir / "index.html"
        html = html_path.read_text(encoding="utf-8")
        rendered = html.replace("__APP_TOKEN_PLACEHOLDER__", session_token)
        return Response(rendered, mimetype="text/html; charset=utf-8")

    @app.get("/css/<path:filename>")
    def serve_css(filename: str) -> Response:
        return send_from_directory(web_dir / "css", filename)

    @app.get("/js/<path:filename>")
    def serve_js(filename: str) -> Response:
        return send_from_directory(web_dir / "js", filename)

    @app.get("/vendor/<path:filename>")
    def serve_vendor(filename: str) -> Response:
        return send_from_directory(web_dir / "vendor", filename)

    @app.get("/assets/<path:filename>")
    def serve_assets(filename: str) -> Response:
        return send_from_directory(web_dir / "assets", filename)

    @app.get("/api/health")
    def health() -> Response:
        return jsonify({"ok": True})

    @app.get("/api/local-asset")
    def local_asset() -> Response:
        _require_token()
        doc_path = request.args.get("doc", "")
        raw_src = request.args.get("src", "")
        resolved = resolve_local_asset(doc_path or None, raw_src)
        if not resolved:
            abort(404)
        asset_path, mime = resolved
        resp = send_from_directory(asset_path.parent, asset_path.name, mimetype=mime)
        resp.headers["Cache-Control"] = "no-cache"
        return resp

    @app.get("/api/local-file")
    def local_file() -> Response:
        _require_token()
        raw_path = request.args.get("path", "")
        if not raw_path:
            abort(400)
        resolved = resolve_local_asset(None, raw_path)
        if not resolved:
            abort(404)
        file_path, mime = resolved
        resp = send_from_directory(file_path.parent, file_path.name, mimetype=mime)
        resp.headers["Cache-Control"] = "no-cache"
        return resp

    @app.post("/api/rpc/<method_name>")
    def rpc_fallback(method_name: str) -> Response:
        _require_token()
        if api is None or method_name.startswith("_") or not hasattr(api, method_name):
            return jsonify({"error": f"Unbekannte Methode: {method_name}"}), 404
        fn = getattr(api, method_name)
        if not callable(fn):
            return jsonify({"error": "Methode nicht aufrufbar"}), 404
        payload = request.get_json(silent=True) or {}
        args = payload.get("args", [])
        if not isinstance(args, list):
            args = []
        try:
            result = fn(*args)
            return jsonify({"result": result})
        except Exception as exc:
            return jsonify({"error": str(exc)}), 400

    return app


def _set_windows_dark_titlebar(hwnd: int, dark: bool) -> None:
    """Apply Windows 10/11 DWM immersive dark mode to a native window handle."""
    if os.name != "nt" or not hwnd:
        return
    try:
        dwmapi = ctypes.windll.dwmapi
        value = ctypes.c_int(1 if dark else 0)
        # DWMWA_USE_IMMERSIVE_DARK_MODE = 20 (Win10 2004+/Win11), 19 (older Win10)
        for attr in (20, 19):
            res = dwmapi.DwmSetWindowAttribute(
                ctypes.c_void_p(hwnd),
                ctypes.c_uint(attr),
                ctypes.byref(value),
                ctypes.sizeof(value),
            )
            if res == 0:
                break
    except Exception:
        pass


def _get_primary_work_area_logical() -> tuple[int, int, int, int]:
    """Return primary screen work area (x, y, width, height) in logical pixels."""
    if os.name == "nt":
        try:
            import clr  # type: ignore

            clr.AddReference("System.Windows.Forms")
            import System.Windows.Forms as WinForms  # type: ignore

            wa = WinForms.Screen.PrimaryScreen.WorkingArea
            if wa.Width > 0 and wa.Height > 0:
                return int(wa.X), int(wa.Y), int(wa.Width), int(wa.Height)
        except Exception:
            pass

    try:
        import webview

        if webview.screens:
            scr = webview.screens[0]
            return int(scr.x), int(scr.y), int(scr.width), int(scr.height)
    except Exception:
        pass

    return 0, 0, 1440, 900


def _compute_centered_geometry(
    req_w: int,
    req_h: int,
    work_area: tuple[int, int, int, int],
) -> tuple[int, int, int, int]:
    """Clamp requested size to work area and return centered (x, y, width, height)."""
    wa_x, wa_y, wa_w, wa_h = work_area
    max_w = max(820, wa_w - 40)
    max_h = max(560, wa_h - 40)
    w = max(820, min(int(req_w), max_w))
    h = max(560, min(int(req_h), max_h))
    x = wa_x + max(0, (wa_w - w) // 2)
    y = wa_y + max(0, (wa_h - h) // 2)
    return x, y, w, h


def _center_window_on_work_area(window: Any) -> None:
    """Snap native Win32 window strictly to the center of the monitor work area."""
    if os.name != "nt" or not window:
        return
    try:
        from ctypes import wintypes

        native = getattr(window, "native", None)
        handle = getattr(native, "Handle", None) if native else None
        hwnd = int(handle.ToInt64()) if handle and hasattr(handle, "ToInt64") else 0
        if not hwnd:
            return

        class MONITORINFO(ctypes.Structure):
            _fields_ = [
                ("cbSize", wintypes.DWORD),
                ("rcMonitor", wintypes.RECT),
                ("rcWork", wintypes.RECT),
                ("dwFlags", wintypes.DWORD),
            ]

        user32 = ctypes.windll.user32
        monitor = user32.MonitorFromWindow(ctypes.c_void_p(hwnd), 2)  # MONITOR_DEFAULTTONEAREST
        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        if not user32.GetMonitorInfoW(monitor, ctypes.byref(mi)):
            return

        rect = wintypes.RECT()
        if not user32.GetWindowRect(ctypes.c_void_p(hwnd), ctypes.byref(rect)):
            return

        work_w = mi.rcWork.right - mi.rcWork.left
        work_h = mi.rcWork.bottom - mi.rcWork.top
        win_w = rect.right - rect.left
        win_h = rect.bottom - rect.top
        target_w = min(win_w, work_w)
        target_h = min(win_h, work_h)
        target_x = mi.rcWork.left + max(0, (work_w - target_w) // 2)
        target_y = mi.rcWork.top + max(0, (work_h - target_h) // 2)

        if (
            abs(rect.left - target_x) > 2
            or abs(rect.top - target_y) > 2
            or win_w > work_w
            or win_h > work_h
        ):
            # SWP_NOZORDER (0x0004) | SWP_NOACTIVATE (0x0010)
            user32.SetWindowPos(
                ctypes.c_void_p(hwnd),
                0,
                int(target_x),
                int(target_y),
                int(target_w),
                int(target_h),
                0x0004 | 0x0010,
            )
    except Exception:
        pass


class DesktopApi:
    """PyWebView JS API bridge for file operations, dialogs, and config."""

    def __init__(
        self,
        base_dir: Path,
        config_store: ConfigStore,
        initial_path: Path | None = None,
    ) -> None:
        self._base_dir = base_dir
        self._config_store = config_store
        self._initial_path = initial_path
        self._window: Any = None

    def _set_window(self, window: Any) -> None:
        self._window = window

    def get_initial_state(self) -> dict[str, Any]:
        cfg = self._config_store.load()
        initial_doc = None
        folder_tree = None

        if self._initial_path and self._initial_path.is_dir():
            cfg = self._config_store.save({"lastFolder": str(self._initial_path)})
        elif self._initial_path and self._initial_path.is_file():
            try:
                initial_doc = read_document(self._initial_path)
                cfg = self._config_store.add_recent_file(initial_doc["path"])
            except Exception:
                initial_doc = None
        else:
            # Open Beispiel.md on first run when no recent files exist
            demo_path = self._base_dir / "Beispiel.md"
            if not cfg.get("recentFiles") and demo_path.is_file():
                try:
                    initial_doc = read_document(demo_path)
                except Exception:
                    initial_doc = None

        last_folder = cfg.get("lastFolder", "")
        # Never show the application's own code/bundle directory unless explicitly opened
        if last_folder and not (self._initial_path and self._initial_path.is_dir()):
            try:
                if Path(last_folder).resolve() == self._base_dir.resolve():
                    cfg = self._config_store.save({"lastFolder": ""})
                    last_folder = ""
            except OSError:
                pass

        if last_folder and Path(last_folder).is_dir():
            try:
                folder_tree = scan_folder(last_folder)
            except Exception:
                folder_tree = None

        return {
            "config": cfg,
            "initialDoc": initial_doc,
            "folderTree": folder_tree,
        }

    def _get_dialog_dir(self) -> str:
        cfg = self._config_store.load()
        last_folder = cfg.get("lastFolder") or ""
        if last_folder and Path(last_folder).is_dir():
            return last_folder
        return str(Path.home())

    def open_file_dialog(self) -> dict[str, Any] | None:
        if not self._window:
            return None
        import webview

        start_dir = self._get_dialog_dir()
        result = self._window.create_file_dialog(
            webview.FileDialog.OPEN,
            directory=start_dir,
            allow_multiple=False,
            file_types=OPEN_FILE_TYPES,
        )
        if not result:
            return None
        chosen = result[0] if isinstance(result, (list, tuple)) else str(result)
        return self.open_file_path(chosen)

    def open_file_path(self, file_path: str) -> dict[str, Any]:
        doc = read_document(file_path)
        cfg = self._config_store.add_recent_file(doc["path"])
        return {"doc": doc, "recentFiles": cfg.get("recentFiles", [])}

    def remove_recent_file(self, file_path: str) -> dict[str, Any]:
        cfg = self._config_store.remove_recent_file(file_path)
        return {"recentFiles": cfg.get("recentFiles", [])}

    def close_folder(self) -> dict[str, Any]:
        cfg = self._config_store.save({"lastFolder": ""})
        return {"config": cfg}

    def open_demo_file(self) -> dict[str, Any]:
        demo_path = self._base_dir / "Beispiel.md"
        if not demo_path.is_file():
            raise FileNotFoundError("Beispiel.md wurde nicht gefunden.")
        doc = read_document(demo_path)
        cfg = self._config_store.load()
        return {"doc": doc, "recentFiles": cfg.get("recentFiles", [])}

    def open_folder_dialog(self) -> dict[str, Any] | None:
        if not self._window:
            return None
        import webview

        start_dir = self._get_dialog_dir()
        result = self._window.create_file_dialog(
            webview.FileDialog.FOLDER,
            directory=start_dir,
        )
        if not result:
            return None
        chosen = result[0] if isinstance(result, (list, tuple)) else str(result)
        tree = scan_folder(chosen)
        self._config_store.save({"lastFolder": tree["root"]})
        return {"tree": tree}

    def scan_folder(self, folder_path: str) -> dict[str, Any]:
        return scan_folder(folder_path)

    def save_file(self, file_path: str, content: str) -> dict[str, Any]:
        meta = write_document(file_path, content)
        self._config_store.add_recent_file(meta["path"])
        return meta

    def save_file_as_dialog(self, suggested_name: str, content: str) -> dict[str, Any]:
        if not self._window:
            return {"canceled": True}
        import webview

        start_dir = self._get_dialog_dir()
        result = self._window.create_file_dialog(
            webview.FileDialog.SAVE,
            directory=start_dir,
            save_filename=suggested_name or "Dokument.md",
            file_types=SAVE_FILE_TYPES,
        )
        if not result:
            return {"canceled": True}
        chosen = result[0] if isinstance(result, (list, tuple)) else str(result)
        write_document(chosen, content)
        doc = read_document(chosen)
        updated_cfg = self._config_store.add_recent_file(doc["path"])
        return {
            "canceled": False,
            "doc": doc,
            "recentFiles": updated_cfg.get("recentFiles", []),
        }

    def create_file(self, folder_path: str, filename: str) -> dict[str, Any]:
        title_stem = Path(filename).stem or "Neues Dokument"
        doc = create_file(folder_path, filename, initial_content=f"# {title_stem}\n\n")
        cfg = self._config_store.add_recent_file(doc["path"])
        return {"doc": doc, "recentFiles": cfg.get("recentFiles", [])}

    def export_html_dialog(self, suggested_name: str, html_content: str) -> dict[str, Any]:
        if not self._window:
            return {"ok": False}
        import webview

        start_dir = self._get_dialog_dir()
        result = self._window.create_file_dialog(
            webview.FileDialog.SAVE,
            directory=start_dir,
            save_filename=suggested_name or "Export.html",
            file_types=EXPORT_HTML_FILE_TYPES,
        )
        if not result:
            return {"ok": False}
        chosen = result[0] if isinstance(result, (list, tuple)) else str(result)
        write_document(chosen, html_content)
        return {"ok": True, "path": chosen}

    def resolve_link(self, doc_path: str, href: str) -> str | None:
        resolved = resolve_relative_markdown(doc_path or None, href)
        return str(resolved) if resolved else None

    def reveal_in_explorer(self, target_path: str) -> bool:
        p = Path(target_path)
        if not p.exists():
            return False
        if os.name == "nt":
            if p.is_file():
                subprocess.Popen(["explorer", "/select,", str(p)])
            else:
                subprocess.Popen(["explorer", str(p)])
            return True
        return False

    def open_external_url(self, url: str) -> bool:
        cleaned = str(url or "").strip()
        parsed = urllib.parse.urlparse(cleaned)
        if parsed.scheme.lower() in {"http", "https", "mailto"}:
            webbrowser.open(cleaned)
            return True
        return False

    def update_config(self, updates: dict[str, Any]) -> dict[str, Any]:
        return self._config_store.save(updates)

    def set_window_title(self, title: str) -> None:
        if self._window:
            self._window.set_title(str(title))

    def set_native_theme(self, theme: str) -> None:
        if not self._window:
            return
        try:
            native = getattr(self._window, "native", None)
            handle = getattr(native, "Handle", None) if native else None
            hwnd = int(handle.ToInt64()) if handle and hasattr(handle, "ToInt64") else 0
            if hwnd:
                _set_windows_dark_titlebar(hwnd, theme == "dark")
        except Exception:
            pass


def _attach_native_drop_handler(window: Any) -> None:
    """Bind PyWebView DOM drop event to forward real OS paths to JS."""
    try:
        from webview.dom import DOMEventHandler

        def on_drop(event: dict[str, Any]) -> None:
            files = (event or {}).get("dataTransfer", {}).get("files", [])
            if not files:
                return
            full_path = files[0].get("pywebviewFullPath")
            if full_path:
                escaped = json.dumps(full_path)
                window.evaluate_js(
                    f"window.__MarkdownStudioApp && window.__MarkdownStudioApp.openFilePath({escaped});"
                )

        window.dom.document.events.drop += DOMEventHandler(on_drop, True, True)
    except Exception:
        pass


def _get_primary_work_area_logical() -> tuple[int, int, int, int]:
    """Return primary screen work area (x, y, width, height) in logical pixels."""
    if os.name == "nt":
        try:
            import clr  # type: ignore

            clr.AddReference("System.Windows.Forms")
            import System.Windows.Forms as WinForms  # type: ignore

            wa = WinForms.Screen.PrimaryScreen.WorkingArea
            if wa.Width > 0 and wa.Height > 0:
                return int(wa.X), int(wa.Y), int(wa.Width), int(wa.Height)
        except Exception:
            pass

    try:
        import webview

        if webview.screens:
            scr = webview.screens[0]
            return int(scr.x), int(scr.y), int(scr.width), int(scr.height)
    except Exception:
        pass

    return 0, 0, 1440, 900


def _compute_centered_geometry(
    req_w: int,
    req_h: int,
    work_area: tuple[int, int, int, int],
) -> tuple[int, int, int, int]:
    """Clamp requested size to work area and return centered (x, y, width, height)."""
    wa_x, wa_y, wa_w, wa_h = work_area
    max_w = max(820, wa_w - 40)
    max_h = max(560, wa_h - 40)
    w = max(820, min(int(req_w), max_w))
    h = max(560, min(int(req_h), max_h))
    x = wa_x + max(0, (wa_w - w) // 2)
    y = wa_y + max(0, (wa_h - h) // 2)
    return x, y, w, h


def _center_window_on_work_area(window: Any) -> None:
    """Snap native Win32 window strictly to the center of the monitor work area."""
    if os.name != "nt" or not window:
        return
    try:
        from ctypes import wintypes

        native = getattr(window, "native", None)
        handle = getattr(native, "Handle", None) if native else None
        hwnd = int(handle.ToInt64()) if handle and hasattr(handle, "ToInt64") else 0
        if not hwnd:
            return

        class MONITORINFO(ctypes.Structure):
            _fields_ = [
                ("cbSize", wintypes.DWORD),
                ("rcMonitor", wintypes.RECT),
                ("rcWork", wintypes.RECT),
                ("dwFlags", wintypes.DWORD),
            ]

        user32 = ctypes.windll.user32
        monitor = user32.MonitorFromWindow(ctypes.c_void_p(hwnd), 2)  # MONITOR_DEFAULTTONEAREST
        mi = MONITORINFO()
        mi.cbSize = ctypes.sizeof(MONITORINFO)
        if not user32.GetMonitorInfoW(monitor, ctypes.byref(mi)):
            return

        rect = wintypes.RECT()
        if not user32.GetWindowRect(ctypes.c_void_p(hwnd), ctypes.byref(rect)):
            return

        work_w = mi.rcWork.right - mi.rcWork.left
        work_h = mi.rcWork.bottom - mi.rcWork.top
        win_w = rect.right - rect.left
        win_h = rect.bottom - rect.top
        target_w = min(win_w, work_w)
        target_h = min(win_h, work_h)
        target_x = mi.rcWork.left + max(0, (work_w - target_w) // 2)
        target_y = mi.rcWork.top + max(0, (work_h - target_h) // 2)

        if (
            abs(rect.left - target_x) > 2
            or abs(rect.top - target_y) > 2
            or win_w > work_w
            or win_h > work_h
        ):
            # SWP_NOZORDER (0x0004) | SWP_NOACTIVATE (0x0010)
            user32.SetWindowPos(
                ctypes.c_void_p(hwnd),
                0,
                int(target_x),
                int(target_y),
                int(target_w),
                int(target_h),
                0x0004 | 0x0010,
            )
    except Exception:
        pass


def _run_self_test(window: Any, results_holder: dict[str, Any]) -> None:
    """Execute automated DOM & feature checks inside the real Edge WebView2 instance."""
    try:
        # Give WebView2 + Mermaid time to hydrate Beispiel.md
        deadline = time.time() + 12.0
        ready = False
        while time.time() < deadline:
            state_check = window.evaluate_js(
                "Boolean(window.__MarkdownStudioApp && document.querySelector('.markdown-body') && document.querySelector('.mermaid-render svg'))"
            )
            if state_check:
                ready = True
                break
            time.sleep(0.25)

        if not ready:
            results_holder["error"] = "Timed out waiting for Markdown & Mermaid SVG render."
            results_holder["ok"] = False
            return

        report = window.evaluate_js(
            """
            (function () {
              var out = {};
              out.hasKatex = Boolean(window.katex && typeof window.katex.renderToString === 'function');
              out.hasMermaid = Boolean(window.mermaid && typeof window.mermaid.render === 'function');
              out.katexNodes = document.querySelectorAll('.markdown-body .katex').length;
              out.mermaidSvgs = document.querySelectorAll('.markdown-body .mermaid-render svg').length;
              out.alerts = ['note','tip','important','warning','caution'].map(function (t) {
                return document.querySelectorAll('.markdown-body .md-alert-' + t).length;
              });
              out.codeCopyBtns = document.querySelectorAll('.markdown-body .code-copy-btn').length;
              out.tables = document.querySelectorAll('.markdown-body table').length;

              // Test interactive checklist toggle
              var cb = document.querySelector('.markdown-body li.task-item input[type="checkbox"]:not(:checked)');
              var beforeEditor = document.getElementById('mdEditor').value;
              var cbLine = cb ? Number(cb.getAttribute('data-task-line')) : -1;
              if (cb) {
                cb.checked = true;
                cb.dispatchEvent(new Event('change', { bubbles: true }));
              }
              var afterEditor = document.getElementById('mdEditor').value;
              var afterLine = cbLine >= 0 ? afterEditor.split('\\n')[cbLine] : '';
              out.checkboxToggled = Boolean(cb && beforeEditor !== afterEditor && /\\[x\\]/i.test(afterLine));

              // Test search highlight skips katex and mermaid
              var sInput = document.getElementById('docSearchInput');
              sInput.value = 'Markdown';
              sInput.dispatchEvent(new Event('input', { bubbles: true }));
              var hits = document.querySelectorAll('mark.search-hit');
              var badHit = false;
              for (var i = 0; i < hits.length; i++) {
                if (hits[i].closest('.katex, .mermaid-block, .md-code-head')) badHit = true;
              }
              out.searchHits = hits.length;
              out.searchSafeSkip = !badHit;

              // Test theme toggle & mermaid dark re-render
              window.__MarkdownStudioApp.applyTheme('dark', true);
              out.darkThemeAttr = document.documentElement.getAttribute('data-theme');

              // Test 2-hyphen GFM table separator rendering (EXPERIMENTS.md case)
              var tmpDiv = document.createElement('div');
              tmpDiv.innerHTML = window.MarkdownEngine.renderMarkdownToHtml(
                '| Exp. | R² |\\n| ---- | -- |\\n| B0E0 | 0.792 |',
                { rawBlocks: [], mermaidBlocks: [], codeBlocks: [], headings: [], slugCounts: {} }
              );
              out.shortDashTableRendered = (
                tmpDiv.querySelectorAll('table').length === 1 &&
                tmpDiv.querySelectorAll('th').length === 2 &&
                tmpDiv.querySelectorAll('td').length === 2
              );

              // Test sidebar file right-click context menu
              var recentRow = document.querySelector('#recentFilesList .recent-row');
              if (recentRow) {
                recentRow.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: 60, clientY: 160 }));
              }
              var ctxMenu = document.getElementById('sidebarContextMenu');
              out.sidebarContextMenuWorks = Boolean(recentRow && ctxMenu && !ctxMenu.hidden && !document.getElementById('ctxRevealExplorerBtn').hidden);
              if (ctxMenu) ctxMenu.hidden = true;

              // Test Extra breit (wideMode) toggle
              var wideCb = document.getElementById('wideModeCheck');
              if (wideCb) {
                wideCb.checked = true;
                wideCb.dispatchEvent(new Event('change', { bubbles: true }));
              }
              out.wideModeWorks = Boolean(wideCb && document.getElementById('previewScroll').classList.contains('is-wide'));

              return out;
            })();
            """
        )

        # Wait briefly for dark mode Mermaid re-render
        time.sleep(0.6)
        dark_svgs = window.evaluate_js(
            "document.querySelectorAll('.markdown-body .mermaid-render svg').length"
        )
        report["darkMermaidSvgs"] = dark_svgs

        passed = (
            bool(report.get("hasKatex"))
            and bool(report.get("hasMermaid"))
            and report.get("katexNodes", 0) > 0
            and report.get("mermaidSvgs", 0) > 0
            and all(c > 0 for c in report.get("alerts", []))
            and report.get("codeCopyBtns", 0) > 0
            and report.get("tables", 0) > 0
            and bool(report.get("checkboxToggled"))
            and report.get("searchHits", 0) > 0
            and bool(report.get("searchSafeSkip"))
            and report.get("darkThemeAttr") == "dark"
            and (dark_svgs or 0) > 0
            and bool(report.get("shortDashTableRendered"))
            and bool(report.get("sidebarContextMenuWorks"))
            and bool(report.get("wideModeWorks"))
        )
        results_holder["report"] = report
        results_holder["ok"] = passed
    except Exception as exc:
        results_holder["error"] = repr(exc)
        results_holder["ok"] = False
    finally:
        try:
            window.destroy()
        except Exception:
            pass


def main(argv: list[str] | None = None) -> int:
    import webview

    args = list(sys.argv[1:] if argv is None else argv)
    self_test = "--self-test" in args
    path_args = [a for a in args if not a.startswith("--")]
    initial_path = Path(path_args[0]).resolve() if path_args else None

    base_dir = get_base_dir()
    web_dir = base_dir / "web"

    if self_test:
        import tempfile

        test_cfg_dir = Path(tempfile.mkdtemp(prefix="mdstudio_selftest_"))
        config_store = ConfigStore(config_dir=test_cfg_dir)
        initial_path = base_dir / "Beispiel.md"
    else:
        config_store = ConfigStore()
    cfg = config_store.load()

    session_token = secrets.token_urlsafe(24)
    api = DesktopApi(base_dir=base_dir, config_store=config_store, initial_path=initial_path)
    flask_app = create_flask_app(web_dir=web_dir, session_token=session_token, api=api)

    server = make_server("127.0.0.1", 0, flask_app, threaded=True)
    port = server.server_port
    server_thread = threading.Thread(target=server.serve_forever, daemon=True)
    server_thread.start()

    init_x, init_y, init_w, init_h = _compute_centered_geometry(
        int(cfg.get("windowWidth", 1360)),
        int(cfg.get("windowHeight", 860)),
        _get_primary_work_area_logical(),
    )

    url = f"http://127.0.0.1:{port}/"
    window = webview.create_window(
        title="Markdown",
        url=url,
        js_api=api,
        width=init_w,
        height=init_h,
        x=init_x,
        y=init_y,
        min_size=(820, 560),
        hidden=self_test,
        confirm_close=False,
        background_color="#141517" if cfg.get("theme") == "dark" else "#eaeae6",
        text_select=True,
        zoomable=True,
    )
    api._set_window(window)

    self_test_results: dict[str, Any] = {"ok": False}

    def on_loaded() -> None:
        _attach_native_drop_handler(window)

    def on_shown() -> None:
        if not self_test:
            _center_window_on_work_area(window)

    window.events.loaded += on_loaded
    window.events.shown += on_shown

    try:
        storage_dir = str(get_webview_storage_dir())
        icon_file = web_dir / "assets" / "app.ico"
        icon_arg = str(icon_file) if icon_file.is_file() else None
        if self_test:
            webview.start(
                func=_run_self_test,
                args=(window, self_test_results),
                gui="edgechromium",
                private_mode=False,
                storage_path=storage_dir,
                icon=icon_arg,
            )
            print(json.dumps(self_test_results, ensure_ascii=False, indent=2), flush=True)
            return 0 if self_test_results.get("ok") else 1
        else:
            webview.start(
                gui="edgechromium",
                private_mode=False,
                storage_path=storage_dir,
                icon=icon_arg,
            )
            return 0
    finally:
        try:
            server.shutdown()
        except Exception:
            pass


if __name__ == "__main__":
    raise SystemExit(main())
