# Markdown

Eine komplett **offline-fähige Windows-Desktop-App** zum Lesen, Schreiben und Live-Rendern von Markdown-Dokumenten – basierend auf Python, Flask, PyWebView (Microsoft Edge WebView2) und der vollständigen StudyHub-Markdown-Engine.

## Funktionen

- **100 % offline**: Gebündelte Assets für **Mermaid v11** ([mermaid.min.js](web/vendor/mermaid.min.js)) und **KaTeX v0.16.11** ([katex.min.js](web/vendor/katex/katex.min.js), [katex.min.css](web/vendor/katex/katex.min.css) + 20 `.woff2`-Schriftarten).
- **Split-View, Editor- & Vorschau-Modus** (`Strg+1`, `Strg+2`, `Strg+3`) mit frei skalierbarem Trenner.
- **Vollständige Markdown-Engine** ([markdown-renderer.js](web/js/markdown-renderer.js)):
  - Überschriften `h1`–`h6` mit Slug-Ankern und Live-Gliederungs-Sidebar (TOC)
  - Fenced Codeblöcke (3+ Backticks) mit Sprach-Badge und Kopieren-Button
  - Mermaid-Diagramme mit automatischem Light/Dark-Theme-Wechsel & Cache
  - Display-Mathematik (`$$...$$`, `\[...\]`) und Inline-Mathematik (`$...$`, `\(...\)`)
  - Alle 5 GitHub-Alerts (`NOTE`, `TIP`, `IMPORTANT`, `WARNING`, `CAUTION`) sowie rekursive Blockquotes
  - GFM-Tabellen mit Spaltenausrichtung, verschachtelte Listen und **interaktive Checklisten** (`- [ ]` ↔ `- [x]`)
  - Inline-Formatierungen: `***fett & kursiv***`, `**fett**`, `__fett__`, `*kursiv*`, `~~durchgestrichen~~`, `==hervorgehoben==`, `\$`
  - Lokale & relative Bildpfade sowie verknüpfte lokale `.md`-Dokumente
- **Weitere Dateitypen**: CSV (Tabellen- & Quelltextansicht), Code-/Textdateien, Bilder und PDFs.
- **Produktiv-Features**: Ordnerscan-Sidebar, zuletzt geöffnete Dateien, Volltextsuche (`Strg+F`), bidirektionaler Scroll-Sync, Auto-Save, Drag & Drop, HTML-Export und Druck/PDF.

## Tastenkürzel

| Aktion | Kürzel |
| :--- | :--- |
| Neues Dokument | `Strg+N` |
| Datei öffnen / Ordner öffnen | `Strg+O` / `Strg+Umschalt+O` |
| Speichern / Speichern unter | `Strg+S` / `Strg+Umschalt+S` |
| Im Dokument suchen | `Strg+F` |
| Editor / Split / Vorschau | `Strg+1` / `Strg+2` / `Strg+3` |
| Seitenleiste ein-/ausblenden | `Alt+S` |
| Fett / Kursiv / Inline-Code / Link | `Strg+B` / `Strg+I` / `Strg+E` / `Strg+K` |

## Starten

### Als fertige Windows-App (`.exe`)
Starte [dist/Markdown.exe](dist/Markdown.exe). Du kannst `.md`-Dateien per Drag & Drop ins Fenster ziehen oder die `.exe` in Windows unter *„Öffnen mit“* als Standardprogramm für `.md`-Dateien auswählen.

### Über Python / Starter
- Doppelklick auf [Start-Markdown.bat](Start-Markdown.bat) oder
- im Terminal: `python app.py` (optional mit Dateipfad: `python app.py Beispiel.md`)

## Selbsttest & `.exe` neu bauen

```powershell
python -m pytest -v
python app.py --self-test
python build_exe.py
.\dist\Markdown.exe --self-test
```
