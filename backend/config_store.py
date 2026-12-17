"""Persistent user configuration store for Markdown Studio."""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

MAX_RECENT_FILES = 15

DEFAULT_CONFIG: dict[str, Any] = {
    "theme": "system",
    "viewMode": "split",
    "scrollSync": True,
    "autoSave": False,
    "wideMode": False,
    "fontSize": 14,
    "sidebarOpen": True,
    "sidebarTab": "files",
    "lastFolder": "",
    "recentFiles": [],
    "windowWidth": 1360,
    "windowHeight": 860,
}

VALID_THEMES = {"system", "light", "dark"}
VALID_VIEW_MODES = {"editor", "split", "preview"}
VALID_SIDEBAR_TABS = {"files", "toc"}


def get_default_config_dir() -> Path:
    """Return the default per-user configuration directory."""
    appdata = os.environ.get("APPDATA")
    if appdata:
        return Path(appdata) / "MarkdownStudio"
    return Path.home() / ".markdown_studio"


class ConfigStore:
    """Manages reading and writing Markdown Studio preferences."""

    def __init__(self, config_dir: str | Path | None = None) -> None:
        self.config_dir = Path(config_dir) if config_dir else get_default_config_dir()
        self.config_path = self.config_dir / "config.json"

    def _sanitize(self, raw: dict[str, Any]) -> dict[str, Any]:
        merged = dict(DEFAULT_CONFIG)
        if not isinstance(raw, dict):
            return merged

        theme = str(raw.get("theme", merged["theme"])).lower()
        merged["theme"] = theme if theme in VALID_THEMES else DEFAULT_CONFIG["theme"]

        view_mode = str(raw.get("viewMode", merged["viewMode"])).lower()
        merged["viewMode"] = view_mode if view_mode in VALID_VIEW_MODES else DEFAULT_CONFIG["viewMode"]

        sidebar_tab = str(raw.get("sidebarTab", merged["sidebarTab"])).lower()
        merged["sidebarTab"] = sidebar_tab if sidebar_tab in VALID_SIDEBAR_TABS else DEFAULT_CONFIG["sidebarTab"]

        merged["scrollSync"] = bool(raw.get("scrollSync", merged["scrollSync"]))
        merged["autoSave"] = bool(raw.get("autoSave", merged["autoSave"]))
        merged["wideMode"] = bool(raw.get("wideMode", merged["wideMode"]))
        merged["sidebarOpen"] = bool(raw.get("sidebarOpen", merged["sidebarOpen"]))

        try:
            font_size = int(raw.get("fontSize", merged["fontSize"]))
            merged["fontSize"] = max(10, min(28, font_size))
        except (TypeError, ValueError):
            pass

        try:
            merged["windowWidth"] = max(720, min(4096, int(raw.get("windowWidth", merged["windowWidth"]))))
            merged["windowHeight"] = max(500, min(2560, int(raw.get("windowHeight", merged["windowHeight"]))))
        except (TypeError, ValueError):
            pass

        last_folder = raw.get("lastFolder", "")
        if isinstance(last_folder, str) and last_folder.strip():
            merged["lastFolder"] = last_folder.strip()
        else:
            merged["lastFolder"] = ""

        recent_raw = raw.get("recentFiles", [])
        recent_clean: list[str] = []
        seen: set[str] = set()
        if isinstance(recent_raw, list):
            for entry in recent_raw:
                if not isinstance(entry, str) or not entry.strip():
                    continue
                norm = os.path.normpath(entry.strip())
                key = norm.lower()
                if key in seen:
                    continue
                if os.path.isfile(norm):
                    seen.add(key)
                    recent_clean.append(norm)
                if len(recent_clean) >= MAX_RECENT_FILES:
                    break
        merged["recentFiles"] = recent_clean
        return merged

    def load(self) -> dict[str, Any]:
        """Load configuration from disk, returning sanitized defaults if missing or corrupt."""
        if not self.config_path.is_file():
            return dict(DEFAULT_CONFIG)
        try:
            text = self.config_path.read_text(encoding="utf-8")
            parsed = json.loads(text)
            return self._sanitize(parsed)
        except (OSError, ValueError):
            return dict(DEFAULT_CONFIG)

    def _write_raw(self, data: dict[str, Any]) -> None:
        self.config_dir.mkdir(parents=True, exist_ok=True)
        tmp_path = self.config_path.with_suffix(".json.tmp")
        payload = json.dumps(data, ensure_ascii=False, indent=2)
        tmp_path.write_text(payload, encoding="utf-8")
        os.replace(tmp_path, self.config_path)

    def save(self, updates: dict[str, Any] | None = None) -> dict[str, Any]:
        """Merge partial updates into the stored configuration and persist."""
        current = self.load()
        if isinstance(updates, dict):
            current.update(updates)
        sanitized = self._sanitize(current)
        self._write_raw(sanitized)
        return sanitized

    def add_recent_file(self, file_path: str | Path) -> dict[str, Any]:
        """Move an existing file path to the front of recentFiles and persist."""
        norm = os.path.normpath(str(file_path))
        cfg = self.load()
        if not os.path.isfile(norm):
            return cfg
        filtered = [p for p in cfg["recentFiles"] if p.lower() != norm.lower()]
        cfg["recentFiles"] = [norm] + filtered[: MAX_RECENT_FILES - 1]
        return self.save(cfg)

    def remove_recent_file(self, file_path: str | Path) -> dict[str, Any]:
        """Remove a file path from recentFiles and persist."""
        norm = os.path.normpath(str(file_path))
        cfg = self.load()
        cfg["recentFiles"] = [p for p in cfg["recentFiles"] if p.lower() != norm.lower()]
        return self.save(cfg)
