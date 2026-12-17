/* Editor Controller for <textarea id="mdEditor"> */
(function (global) {
  "use strict";

  function replaceRangePreserveUndo(ta, start, end, replacement, selectStartOffset, selectEndOffset) {
    ta.focus();
    ta.setSelectionRange(start, end);
    var usedExec = false;
    try {
      usedExec = document.execCommand("insertText", false, replacement);
    } catch (_e) {
      usedExec = false;
    }
    if (!usedExec) {
      var val = ta.value;
      ta.value = val.slice(0, start) + replacement + val.slice(end);
    }
    if (typeof selectStartOffset === "number" && typeof selectEndOffset === "number") {
      ta.setSelectionRange(start + selectStartOffset, start + selectEndOffset);
    }
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  }

  function createEditorController(textarea, options) {
    var opts = options || {};

    function getValue() {
      return textarea.value || "";
    }

    function setValue(text) {
      textarea.value = String(text || "");
      textarea.setSelectionRange(0, 0);
      textarea.scrollTop = 0;
    }

    function insertWrap(before, after, placeholder) {
      var start = textarea.selectionStart;
      var end = textarea.selectionEnd;
      var selected = textarea.value.slice(start, end);
      var inner = selected || placeholder || "";
      var replacement = before + inner + after;
      replaceRangePreserveUndo(
        textarea,
        start,
        end,
        replacement,
        before.length,
        before.length + inner.length
      );
    }

    function insertLinePrefix(prefix) {
      var val = textarea.value;
      var start = textarea.selectionStart;
      var lineStart = val.lastIndexOf("\n", start - 1) + 1;
      var lineEnd = val.indexOf("\n", start);
      if (lineEnd === -1) lineEnd = val.length;
      var lineText = val.slice(lineStart, lineEnd);

      var cleaned = lineText.replace(/^#{1,6}\s+/, "");
      var nextLine = prefix + cleaned;
      replaceRangePreserveUndo(
        textarea,
        lineStart,
        lineEnd,
        nextLine,
        nextLine.length,
        nextLine.length
      );
    }

    function insertBlock(snippet) {
      var val = textarea.value;
      var start = textarea.selectionStart;
      var end = textarea.selectionEnd;
      var needsLeadingNewline = start > 0 && val.charAt(start - 1) !== "\n";
      var prefix = needsLeadingNewline ? "\n\n" : (start > 0 && val.charAt(start - 2) !== "\n" ? "\n" : "");
      var text = prefix + snippet + "\n";
      replaceRangePreserveUndo(textarea, start, end, text, text.length, text.length);
    }

    function applyToolbarAction(action, extra) {
      switch (action) {
        case "h1": insertLinePrefix("# "); break;
        case "h2": insertLinePrefix("## "); break;
        case "h3": insertLinePrefix("### "); break;
        case "bold": insertWrap("**", "**", "fetter Text"); break;
        case "italic": insertWrap("*", "*", "kursiver Text"); break;
        case "strike": insertWrap("~~", "~~", "durchgestrichen"); break;
        case "highlight": insertWrap("==", "==", "hervorgehoben"); break;
        case "code": insertWrap("`", "`", "code"); break;
        case "codeblock": insertBlock("```python\nprint('Hallo Welt')\n```"); break;
        case "link": insertWrap("[", "](https://beispiel.de)", "Linktext"); break;
        case "image": insertWrap("![", "](bild.png)", "Bildbeschreibung"); break;
        case "ul": insertLinePrefix("- "); break;
        case "ol": insertLinePrefix("1. "); break;
        case "task": insertLinePrefix("- [ ] "); break;
        case "quote": insertLinePrefix("> "); break;
        case "table":
          insertBlock("| Spalte 1 | Spalte 2 | Spalte 3 |\n| :--- | :---: | ---: |\n| Links | Mitte | Rechts |\n| Wert A | Wert B | 100 |");
          break;
        case "math":
          insertBlock("$$\nE = mc^2\n$$");
          break;
        case "mermaid":
          insertBlock("```mermaid\nflowchart LR\n  A[Start] --> B[Verarbeitung]\n  B --> C[Ergebnis]\n```");
          break;
        case "hr":
          insertBlock("---");
          break;
        case "alert":
          insertBlock("> [!" + String(extra || "NOTE").toUpperCase() + "]\n> Wichtiger Hinweis hier.");
          break;
        default:
          break;
      }
    }

    function toggleTaskLine(lineIndex) {
      var val = textarea.value.replace(/\r\n/g, "\n").replace(/\r/g, "\n");
      var lines = val.split("\n");
      if (lineIndex < 0 || lineIndex >= lines.length) return false;

      var line = lines[lineIndex];
      var match = line.match(/^(\s*[-*+]\s+\[)( |x|X)(\]\s+.*)$/);
      if (!match) return false;

      var nextMark = match[2] === " " ? "x" : " ";
      var newLine = match[1] + nextMark + match[3];

      var offset = 0;
      for (var i = 0; i < lineIndex; i++) {
        offset += lines[i].length + 1;
      }
      var savedStart = textarea.selectionStart;
      var savedEnd = textarea.selectionEnd;
      var savedScroll = textarea.scrollTop;

      replaceRangePreserveUndo(textarea, offset, offset + line.length, newLine, 0, 0);
      textarea.setSelectionRange(savedStart, savedEnd);
      textarea.scrollTop = savedScroll;
      return true;
    }

    function getCursorStats() {
      var val = textarea.value || "";
      var pos = textarea.selectionStart || 0;
      var before = val.slice(0, pos);
      var linesBefore = before.split("\n");
      var line = linesBefore.length;
      var col = linesBefore[linesBefore.length - 1].length + 1;

      var trimmed = val.trim();
      var words = trimmed ? trimmed.split(/\s+/).length : 0;
      var chars = val.length;
      var readMins = Math.max(1, Math.ceil(words / 200));

      return {
        line: line,
        col: col,
        words: words,
        chars: chars,
        readMins: words === 0 ? 0 : readMins,
        totalLines: val.split("\n").length
      };
    }

    function getLineHeightPx() {
      var cs = global.getComputedStyle(textarea);
      var lh = parseFloat(cs.lineHeight);
      if (isNaN(lh) || lh <= 0) {
        var fs = parseFloat(cs.fontSize) || 14;
        return fs * 1.65;
      }
      return lh;
    }

    function getTopVisibleLine() {
      var lh = getLineHeightPx();
      var paddingTop = parseFloat(global.getComputedStyle(textarea).paddingTop) || 0;
      var effectiveScroll = Math.max(0, textarea.scrollTop - paddingTop);
      return Math.max(0, Math.floor(effectiveScroll / lh));
    }

    function scrollToLine(lineIndex) {
      var lh = getLineHeightPx();
      var paddingTop = parseFloat(global.getComputedStyle(textarea).paddingTop) || 0;
      textarea.scrollTop = Math.max(0, lineIndex * lh + paddingTop - 12);
    }

    function handleKeyDown(e) {
      var ctrlOrMeta = e.ctrlKey || e.metaKey;

      if (ctrlOrMeta && !e.altKey) {
        var key = e.key.toLowerCase();
        if (key === "b") {
          e.preventDefault();
          applyToolbarAction("bold");
          return;
        }
        if (key === "i") {
          e.preventDefault();
          applyToolbarAction("italic");
          return;
        }
        if (key === "e") {
          e.preventDefault();
          applyToolbarAction("code");
          return;
        }
        if (key === "k") {
          e.preventDefault();
          applyToolbarAction("link");
          return;
        }
        if (key === "x" && e.shiftKey) {
          e.preventDefault();
          applyToolbarAction("strike");
          return;
        }
      }

      if (e.key === "Tab") {
        e.preventDefault();
        var val = textarea.value;
        var start = textarea.selectionStart;
        var end = textarea.selectionEnd;

        if (start === end && !e.shiftKey) {
          replaceRangePreserveUndo(textarea, start, end, "  ", 2, 2);
          return;
        }

        var blockStart = val.lastIndexOf("\n", start - 1) + 1;
        var blockEnd = val.indexOf("\n", end);
        if (blockEnd === -1) blockEnd = val.length;
        var slice = val.slice(blockStart, blockEnd);
        var lines = slice.split("\n");
        var transformed = lines.map(function (ln) {
          if (e.shiftKey) {
            return ln.replace(/^(\t|  | )/, "");
          }
          return "  " + ln;
        }).join("\n");
        replaceRangePreserveUndo(textarea, blockStart, blockEnd, transformed, 0, transformed.length);
        return;
      }

      if (e.key === "Enter" && !ctrlOrMeta && !e.shiftKey && !e.altKey) {
        var curVal = textarea.value;
        var pos = textarea.selectionStart;
        if (pos !== textarea.selectionEnd) return;
        var lineStart = curVal.lastIndexOf("\n", pos - 1) + 1;
        var currentLineBeforeCursor = curVal.slice(lineStart, pos);

        var taskM = currentLineBeforeCursor.match(/^(\s*[-*+]\s+\[(?: |x|X)\]\s+)(.*)$/);
        var bulletM = !taskM ? currentLineBeforeCursor.match(/^(\s*[-*+]\s+)(.*)$/) : null;
        var numM = !taskM && !bulletM ? currentLineBeforeCursor.match(/^(\s*)(\d+)\.\s+(.*)$/) : null;

        if (taskM) {
          e.preventDefault();
          if (!taskM[2].trim()) {
            replaceRangePreserveUndo(textarea, lineStart, pos, "", 0, 0);
          } else {
            var nextTask = "\n" + taskM[1].replace(/\[(?:x|X)\]/, "[ ]");
            replaceRangePreserveUndo(textarea, pos, pos, nextTask, nextTask.length, nextTask.length);
          }
          return;
        }
        if (bulletM) {
          e.preventDefault();
          if (!bulletM[2].trim()) {
            replaceRangePreserveUndo(textarea, lineStart, pos, "", 0, 0);
          } else {
            var nextBullet = "\n" + bulletM[1];
            replaceRangePreserveUndo(textarea, pos, pos, nextBullet, nextBullet.length, nextBullet.length);
          }
          return;
        }
        if (numM) {
          e.preventDefault();
          if (!numM[3].trim()) {
            replaceRangePreserveUndo(textarea, lineStart, pos, "", 0, 0);
          } else {
            var nextNum = "\n" + numM[1] + (Number(numM[2]) + 1) + ". ";
            replaceRangePreserveUndo(textarea, pos, pos, nextNum, nextNum.length, nextNum.length);
          }
        }
      }
    }

    textarea.addEventListener("keydown", handleKeyDown);
    if (typeof opts.onCursorChange === "function") {
      textarea.addEventListener("keyup", opts.onCursorChange);
      textarea.addEventListener("click", opts.onCursorChange);
    }

    return {
      getValue: getValue,
      setValue: setValue,
      applyToolbarAction: applyToolbarAction,
      toggleTaskLine: toggleTaskLine,
      getCursorStats: getCursorStats,
      getTopVisibleLine: getTopVisibleLine,
      scrollToLine: scrollToLine
    };
  }

  global.EditorController = {
    create: createEditorController
  };
})(window);
