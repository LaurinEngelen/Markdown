"""Build standalone Windows executable dist/Markdown.exe via PyInstaller."""

from __future__ import annotations

import subprocess
import sys
from pathlib import Path


def main() -> int:
    root = Path(__file__).resolve().parent
    cmd = [
        sys.executable,
        "-m",
        "PyInstaller",
        "--noconfirm",
        "--clean",
        "--windowed",
        "--onefile",
        "--name",
        "Markdown",
        "--icon",
        str(root / "web" / "assets" / "app.ico"),
        "--add-data",
        f"{root / 'web'};web",
        "--add-data",
        f"{root / 'Beispiel.md'};.",
        "--collect-all",
        "webview",
        "--collect-all",
        "pythonnet",
        "--collect-all",
        "clr_loader",
        "--exclude-module",
        "numpy",
        "--exclude-module",
        "scipy",
        "--exclude-module",
        "pandas",
        "--exclude-module",
        "matplotlib",
        "--exclude-module",
        "torch",
        "--exclude-module",
        "tensorflow",
        "--exclude-module",
        "PIL",
        "--exclude-module",
        "webview.platforms.android",
        "--exclude-module",
        "webview.platforms.gtk",
        "--exclude-module",
        "webview.platforms.qt",
        "--exclude-module",
        "webview.platforms.cocoa",
        str(root / "app.py"),
    ]
    print("Running:", " ".join(cmd))
    return subprocess.call(cmd, cwd=str(root))


if __name__ == "__main__":
    raise SystemExit(main())
