# Markdown – Funktionsübersicht

Willkommen in **Markdown**! Diese Beispieldatei demonstriert alle unterstützten Markdown-, Mathematik-, Diagramm- und Editor-Funktionen komplett **offline**.

Springe direkt zu einem Abschnitt über interne Ankerlinks:
- [Mathematik mit KaTeX](#mathematik-mit-katex)
- [Mermaid-Diagramme](#mermaid-diagramme)
- [GitHub-Alerts & Zitate](#github-alerts-zitate)
- [Tabellen & Formatierungen](#tabellen-formatierungen)
- [Interaktive Checklisten](#interaktive-checklisten)

---

## Textformatierung & Inline-Elemente

Normale Absätze unterstützen **fetten Text**, __alternative Fettschrift__, *kursiven Text*, ***fett & kursiv***, ~~durchgestrichen~~ und ==wichtige Hervorhebungen==.

Inline-Code wie `$HOME` oder `npm run build` wird geschützt und nicht als Formel geparst. Auch ein einzelner Preis wie \$100 bleibt ein echtes Dollarzeichen.

Lokale Links können direkt im Editor geöffnet werden, z. B. zur [Dokumentation](README.md).

---

## Mathematik mit KaTeX

Inline-Formeln funktionieren sowohl mit `$E = mc^2$` als auch mit `\(a^2 + b^2 = c^2\)`.

Block-Mathematik über `$$ ... $$`:

$$
\int_{-\infty}^{\infty} e^{-x^2}\,dx = \sqrt{\pi}
$$

Und über `\[ ... \]`:

\[
\mathbf{A}\mathbf{x} = \lambda \mathbf{x}, \qquad \sum_{k=1}^{n} k = \frac{n(n+1)}{2}
\]

---

## Mermaid-Diagramme

Mermaid v11 rendert Diagramme lokal und passt das Theme automatisch zwischen **Light** und **Dark Mode** an:

```mermaid
flowchart LR
  A[Markdown schreiben] --> B{Live-Parser}
  B --> C[KaTeX Formeln]
  B --> D[Mermaid Diagramme]
  B --> E[GitHub Alerts]
  C --> F[Vorschau & Export]
  D --> F
  E --> F
```

---

## GitHub-Alerts & Zitate

> [!NOTE]
> Dies ist ein **Hinweis**-Alert mit **rekursivem Markdown** und `Inline-Code`.

> [!TIP]
> Mit `Strg+1`, `Strg+2` und `Strg+3` wechselst du blitzschnell zwischen Editor, Split-View und Vorschau.

> [!IMPORTANT]
> Alle Assets (KaTeX, Schriftarten und Mermaid) sind lokal gebündelt – es werden keine CDN-Anfragen gestellt.

> [!WARNING]
> Ungespeicherte Änderungen werden in der Titelleiste mit einem gelben Punkt markiert.

> [!CAUTION]
> Beim Löschen oder Überschreiben externer Dateien immer sorgfältig prüfen.

Normales Blockzitat:
> „Einfachheit ist die höchste Stufe der Vollendung.“
> — Leonardo da Vinci

---

## Tabellen & Formatierungen

| Funktion | Tastenkürzel | Ausrichtung | Status |
| :--- | :---: | ---: | :---: |
| Speichern | `Strg+S` | 100 % | Bereit |
| Suchen im Dokument | `Strg+F` | 100 % | Bereit |
| Fett / Kursiv | `Strg+B` / `Strg+I` | 100 % | Bereit |
| Datei / Ordner öffnen | `Strg+O` / `Strg+Umschalt+O` | 100 % | Bereit |

### Codeblöcke (inklusive verschachtelter Backticks)

````markdown
```python
def begruessung(name: str) -> str:
    return f"Hallo {name}!"
```
````

```python
def fibonacci(n: int) -> list[int]:
    a, b = 0, 1
    out = []
    for _ in range(n):
        out.append(a)
        a, b = b, a + b
    return out
```

---

## Interaktive Checklisten

Klicke in der Vorschau direkt auf eine Checkbox – der Editor aktualisiert `- [ ]` automatisch zu `- [x]`:

- [x] Offline KaTeX & Mermaid einbinden
- [ ] Eigene Notizen im Editor testen
- [ ] Im Dark Mode prüfen
  - Subpunkt mit **eingerückter** Folgezeile
    1. Nummerierte Unterliste
    2. Zweiter Punkt

#### Überschrift Ebene 4
##### Überschrift Ebene 5
###### Überschrift Ebene 6
