/* Rich Offline Markdown & CSV Engine (StudyHub Parity + Desktop Enhancements) */
(function (global) {
  "use strict";

  var ALERT_META = {
    note: { icon: "ℹ️", label: "Hinweis" },
    tip: { icon: "💡", label: "Tipp" },
    important: { icon: "❗", label: "Wichtig" },
    warning: { icon: "⚠️", label: "Warnung" },
    caution: { icon: "🛑", label: "Achtung" }
  };

  var mermaidCache = new Map();
  var mermaidRenderSeq = 0;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function renderMathSafe(tex, displayMode) {
    var cleaned = String(tex || "").trim();
    if (global.katex && typeof global.katex.renderToString === "function") {
      try {
        var rendered = global.katex.renderToString(cleaned, {
          displayMode: Boolean(displayMode),
          throwOnError: false,
          strict: false
        });
        return displayMode ? ('<div class="math-display">' + rendered + "</div>") : rendered;
      } catch (_e) {}
    }
    return displayMode
      ? ('<pre><code>' + escapeHtml(cleaned) + "</code></pre>")
      : ("<code>" + escapeHtml(cleaned) + "</code>");
  }

  function resolveImageTarget(rawSrc, ctx) {
    var s = String(rawSrc || "").trim();
    if (/^(https?:\/\/|data:image\/[a-zA-Z0-9.+-]+;base64,)/i.test(s)) {
      return s;
    }
    if (ctx && typeof ctx.resolveImageUrl === "function") {
      var mapped = ctx.resolveImageUrl(s);
      if (mapped) return mapped;
    }
    return "";
  }

  function formatInlineMarkdown(rawLine, ctx) {
    var text = String(rawLine || "");
    var codeTokens = [];
    var mathTokens = [];
    var linkTokens = [];

    // 1. Inline-Code zuerst schützen
    text = text.replace(/`([^`]+)`/g, function (_m, inner) {
      var idx = codeTokens.length;
      codeTokens.push("<code>" + escapeHtml(inner) + "</code>");
      return "@@ICODE" + idx + "@@";
    });

    // 2. Escaptes Dollarzeichen schützen
    text = text.replace(/\\\$/g, "@@LITDOLLAR@@");

    // 3. Inline-Mathe \(...\) und $...$
    text = text.replace(/\\\((.+?)\\\)/g, function (_m, inner) {
      var idx = mathTokens.length;
      mathTokens.push(renderMathSafe(inner, false));
      return "@@IMATH" + idx + "@@";
    });

    text = text.replace(/\$([^\s$][^$\n]*?[^\s$]|[^\s$])\$/g, function (_m, inner) {
      var idx = mathTokens.length;
      mathTokens.push(renderMathSafe(inner, false));
      return "@@IMATH" + idx + "@@";
    });

    // 4. HTML-Escaping des Rohtexts
    var escaped = escapeHtml(text);

    // 5. Bilder (inkl. lokaler/relativer Pfade in der Desktop-App)
    escaped = escaped.replace(/!\[([^\]]*)\]\(([^)\s]+(?:\s+"[^"]*")?)\)/g, function (_m, alt, rawTarget) {
      var urlPart = rawTarget.replace(/\s+"[^"]*"$/, "").trim();
      var resolved = resolveImageTarget(urlPart, ctx);
      if (!resolved) {
        return '<span class="md-broken-img">[Bild: ' + alt + "]</span>";
      }
      return '<img class="md-img" src="' + escapeHtml(resolved) + '" alt="' + alt + '" loading="lazy">';
    });

    // 6. Links (extern, Mailto, Anker, relative lokale Dokumente)
    escaped = escaped.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, function (full, label, hrefRaw) {
      var decodedHref = hrefRaw.replace(/&amp;/g, "&").trim();
      var idx = linkTokens.length;
      if (/^(https?:\/\/|mailto:)/i.test(decodedHref)) {
        linkTokens.push(
          '<a href="' + escapeHtml(decodedHref) + '" data-external-href="' + escapeHtml(decodedHref) + '" rel="noopener noreferrer">' + label + "</a>"
        );
        return "@@ILINK" + idx + "@@";
      }
      if (/^#[a-zA-Z0-9äöüß_-]+$/.test(decodedHref)) {
        linkTokens.push('<a href="' + escapeHtml(decodedHref) + '" data-anchor-href="' + escapeHtml(decodedHref.slice(1)) + '">' + label + "</a>");
        return "@@ILINK" + idx + "@@";
      }
      if (!/^(javascript|vbscript|data):/i.test(decodedHref)) {
        linkTokens.push(
          '<a href="' + escapeHtml(decodedHref) + '" data-local-href="' + escapeHtml(decodedHref) + '">' + label + "</a>"
        );
        return "@@ILINK" + idx + "@@";
      }
      return full;
    });

    // 7. Textauszeichnungen
    escaped = escaped
      .replace(/\*\*\*([^*]+)\*\*\*/g, "<strong><em>$1</em></strong>")
      .replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>")
      .replace(/__([^_]+)__/g, "<strong>$1</strong>")
      .replace(/\*([^*]+)\*/g, "<em>$1</em>")
      .replace(/~~([^~]+)~~/g, "<del>$1</del>")
      .replace(/==([^=]+)==/g, '<mark class="md-highlight">$1</mark>');

    escaped = escaped
      .replace(/@@ILINK(\d+)@@/g, function (_m, idxStr) { return linkTokens[Number(idxStr)] || ""; })
      .replace(/@@IMATH(\d+)@@/g, function (_m, idxStr) { return mathTokens[Number(idxStr)] || ""; })
      .replace(/@@ICODE(\d+)@@/g, function (_m, idxStr) { return codeTokens[Number(idxStr)] || ""; })
      .replace(/@@LITDOLLAR@@/g, "$");

    return escaped;
  }

  function slugifyHeading(text) {
    return String(text || "")
      .toLowerCase()
      .replace(/<[^>]+>/g, "")
      .replace(/[^a-z0-9äöüß]+/gi, "-")
      .replace(/^-+|-+$/g, "") || "section";
  }

  function parseTableRow(line) {
    var trimmed = String(line || "").trim();
    if (trimmed.charAt(0) === "|") trimmed = trimmed.slice(1);
    if (trimmed.length > 0 && trimmed.charAt(trimmed.length - 1) === "|" && trimmed.charAt(trimmed.length - 2) !== "\\") {
      trimmed = trimmed.slice(0, -1);
    }
    var cells = [];
    var cur = "";
    var inCode = false;
    for (var i = 0; i < trimmed.length; i++) {
      var ch = trimmed.charAt(i);
      if (ch === "\\" && trimmed.charAt(i + 1) === "|" && !inCode) {
        cur += "|";
        i++;
      } else if (ch === "`") {
        inCode = !inCode;
        cur += ch;
      } else if (ch === "|" && !inCode) {
        cells.push(cur.trim());
        cur = "";
      } else {
        cur += ch;
      }
    }
    cells.push(cur.trim());
    return cells;
  }

  function parseTableAlignments(sepLine) {
    return parseTableRow(sepLine).map(function (cell) {
      var left = cell.charAt(0) === ":";
      var right = cell.charAt(cell.length - 1) === ":";
      if (left && right) return "center";
      if (right) return "right";
      return "left";
    });
  }

  function isTableSeparator(line) {
    var t = String(line || "").trim();
    if (!t || t.indexOf("-") === -1 || t.indexOf("|") === -1) return false;
    var cells = parseTableRow(t);
    if (cells.length === 0) return false;
    return cells.every(function (c) {
      return /^:?-{1,}:?$/.test(c);
    });
  }

  function isBlockBoundary(line) {
    var trimmed = line.trim();
    return !trimmed ||
      /^@@BLOCK\d+@@$/.test(trimmed) ||
      /^#{1,6}\s+/.test(line) ||
      /^(-{3,}|\*{3,}|_{3,})$/.test(trimmed) ||
      /^>\s?/.test(trimmed) ||
      /^\s*([-*+]|\d+\.)\s+/.test(line);
  }

  function parseListBlock(lines, startIdx, ctx, lineOffset) {
    var firstMatch = lines[startIdx].match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
    if (!firstMatch) return { html: "", nextIdx: startIdx + 1 };

    var baseIndent = firstMatch[1].replace(/\t/g, "  ").length;
    var isOrdered = /\d+\./.test(firstMatch[2]);
    var tag = isOrdered ? "ol" : "ul";
    var hasTasks = false;
    var items = [];
    var i = startIdx;

    while (i < lines.length) {
      var line = lines[i];
      if (!line.trim()) break;
      var m = line.match(/^(\s*)([-*+]|\d+\.)\s+(.*)$/);
      if (!m) break;

      var indent = m[1].replace(/\t/g, "  ").length;
      if (indent < baseIndent) break;
      if (indent > baseIndent) {
        var nested = parseListBlock(lines, i, ctx, lineOffset);
        if (items.length > 0) {
          items[items.length - 1].childrenHtml += nested.html;
        }
        i = nested.nextIdx;
        continue;
      }

      var itemOrdered = /\d+\./.test(m[2]);
      if (itemOrdered !== isOrdered) break;

      var itemLine = lineOffset + i;
      var itemText = m[3];
      var taskMatch = !isOrdered ? itemText.match(/^\[( |x|X)\]\s+(.*)$/) : null;
      var isTask = Boolean(taskMatch);
      var checked = Boolean(taskMatch && taskMatch[1].toLowerCase() === "x");
      if (isTask) {
        hasTasks = true;
        itemText = taskMatch[2];
      }

      items.push({
        html: formatInlineMarkdown(itemText, ctx),
        isTask: isTask,
        checked: checked,
        line: itemLine,
        childrenHtml: ""
      });
      i++;

      while (i < lines.length && lines[i].trim() && !/^\s*([-*+]|\d+\.)\s+/.test(lines[i]) && !/^@@BLOCK\d+@@$/.test(lines[i].trim())) {
        var contIndent = lines[i].match(/^(\s*)/)[1].replace(/\t/g, "  ").length;
        if (contIndent > baseIndent) {
          items[items.length - 1].html += "<br>" + formatInlineMarkdown(lines[i].trim(), ctx);
          i++;
        } else {
          break;
        }
      }
    }

    var listClass = hasTasks ? ' class="task-list"' : "";
    var startLine = lineOffset + startIdx;
    var inner = items.map(function (it) {
      if (it.isTask) {
        var cls = "task-item" + (it.checked ? " is-checked" : "");
        return (
          '<li class="' + cls + '" data-source-line="' + it.line + '">' +
          '<input type="checkbox" data-task-line="' + it.line + '"' + (it.checked ? " checked" : "") + ">" +
          "<span>" + it.html + it.childrenHtml + "</span></li>"
        );
      }
      return '<li data-source-line="' + it.line + '">' + it.html + it.childrenHtml + "</li>";
    }).join("");

    return {
      html: "<" + tag + listClass + ' data-source-line="' + startLine + '">' + inner + "</" + tag + ">",
      nextIdx: i
    };
  }

  function renderMarkdownBlocks(rawSlice, ctx, lineOffset) {
    var baseOffset = Number(lineOffset) || 0;
    var lines = String(rawSlice || "").split("\n");
    var out = [];
    var i = 0;

    while (i < lines.length) {
      var line = lines[i];
      var trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      var blockMatch = trimmed.match(/^@@BLOCK(\d+)@@$/);
      if (blockMatch) {
        out.push(ctx.rawBlocks[Number(blockMatch[1])] || "");
        i++;
        continue;
      }

      if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
        out.push('<hr data-source-line="' + (baseOffset + i) + '">');
        i++;
        continue;
      }

      var hMatch = line.match(/^(#{1,6})\s+(.+)$/);
      if (hMatch) {
        var level = hMatch[1].length;
        var rawTitle = hMatch[2].trim();
        var baseSlug = slugifyHeading(rawTitle);
        var slugCount = ctx.slugCounts[baseSlug] || 0;
        ctx.slugCounts[baseSlug] = slugCount + 1;
        var finalId = slugCount === 0 ? baseSlug : baseSlug + "-" + slugCount;
        var absLine = baseOffset + i;

        var plainTitle = rawTitle
          .replace(/`([^`]+)`/g, "$1")
          .replace(/\*\*\*([^*]+)\*\*\*/g, "$1")
          .replace(/\*\*([^*]+)\*\*/g, "$1")
          .replace(/__([^_]+)__/g, "$1")
          .replace(/\*([^*]+)\*/g, "$1")
          .replace(/~~([^~]+)~~/g, "$1")
          .replace(/==([^=]+)==/g, "$1");

        ctx.headings.push({
          level: level,
          text: plainTitle,
          id: finalId,
          line: absLine
        });

        var hHtml = formatInlineMarkdown(rawTitle, ctx);
        out.push('<h' + level + ' id="' + finalId + '" data-source-line="' + absLine + '">' + hHtml + "</h" + level + ">");
        i++;
        continue;
      }

      if (/^>\s?/.test(trimmed)) {
        var bqStartLine = baseOffset + i;
        var bqRawLines = [];
        while (i < lines.length && /^>\s?/.test(lines[i].trim())) {
          bqRawLines.push(lines[i].trim().replace(/^>\s?/, ""));
          i++;
        }
        var alertMatch = bqRawLines.length > 0
          ? bqRawLines[0].trim().match(/^\[!(NOTE|TIP|IMPORTANT|WARNING|CAUTION)\]\s*$/i)
          : null;
        if (alertMatch) {
          var alertType = alertMatch[1].toLowerCase();
          var meta = ALERT_META[alertType] || ALERT_META.note;
          var bodyHtml = renderMarkdownBlocks(bqRawLines.slice(1).join("\n"), ctx, bqStartLine + 1);
          out.push(
            '<div class="md-alert md-alert-' + alertType + '" data-source-line="' + bqStartLine + '">' +
            '<div class="md-alert-title">' + meta.icon + " " + meta.label + "</div>" +
            '<div class="md-alert-body">' + bodyHtml + "</div></div>"
          );
        } else {
          out.push(
            '<blockquote data-source-line="' + bqStartLine + '">' +
            renderMarkdownBlocks(bqRawLines.join("\n"), ctx, bqStartLine) +
            "</blockquote>"
          );
        }
        continue;
      }

      if (line.indexOf("|") !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
        var tableStartLine = baseOffset + i;
        var headers = parseTableRow(line);
        var aligns = parseTableAlignments(lines[i + 1]);
        i += 2;
        var rows = [];
        while (i < lines.length && lines[i].indexOf("|") !== -1 && lines[i].trim()) {
          rows.push(parseTableRow(lines[i]));
          i++;
        }
        var tableHtml = '<div class="table-wrap" data-source-line="' + tableStartLine + '"><table><thead><tr>' +
          headers.map(function (h, idx) {
            var al = aligns[idx] ? ' style="text-align:' + aligns[idx] + '"' : "";
            return "<th" + al + ">" + formatInlineMarkdown(h, ctx) + "</th>";
          }).join("") +
          "</tr></thead><tbody>" +
          rows.map(function (r) {
            return "<tr>" + headers.map(function (_h, idx) {
              var al = aligns[idx] ? ' style="text-align:' + aligns[idx] + '"' : "";
              return "<td" + al + ">" + formatInlineMarkdown(r[idx] || "", ctx) + "</td>";
            }).join("") + "</tr>";
          }).join("") +
          "</tbody></table></div>";
        out.push(tableHtml);
        continue;
      }

      if (/^\s*([-*+]|\d+\.)\s+/.test(line)) {
        var listRes = parseListBlock(lines, i, ctx, baseOffset);
        out.push(listRes.html);
        i = listRes.nextIdx;
        continue;
      }

      var pStartLine = baseOffset + i;
      var pLines = [];
      while (i < lines.length && !isBlockBoundary(lines[i])) {
        if (lines[i].indexOf("|") !== -1 && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
          break;
        }
        pLines.push(formatInlineMarkdown(lines[i], ctx));
        i++;
      }
      if (pLines.length > 0) {
        out.push('<p data-source-line="' + pStartLine + '">' + pLines.join("<br>") + "</p>");
      }
    }

    return out.join("\n");
  }

  function placeholderWithSameNewlines(token, matchedStr) {
    var nlCount = (matchedStr.match(/\n/g) || []).length;
    if (nlCount <= 0) return token;
    return token + new Array(nlCount + 1).join("\n");
  }

  function renderMarkdownToHtml(rawText, ctx) {
    var context = ctx || {};
    context.rawBlocks = context.rawBlocks || [];
    context.mermaidBlocks = context.mermaidBlocks || [];
    context.codeBlocks = context.codeBlocks || [];
    context.headings = context.headings || [];
    context.slugCounts = context.slugCounts || Object.create(null);

    var src = String(rawText || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");

    // 1. Fenced code blocks (3+ Backticks und Mermaid) unter Beibehaltung der Zeilennummern
    src = src.replace(/^([`]{3,})([^\n]*)\n([\s\S]*?)^\1[ \t]*$/gm, function (match, _fence, langRaw, code, offset) {
      var startLine = src.slice(0, offset).split("\n").length - 1;
      var lang = String(langRaw || "").trim().split(/\s+/)[0] || "";
      var cleanCode = String(code || "").replace(/\n$/, "");
      var blockHtml = "";

      if (lang.toLowerCase() === "mermaid") {
        var mIdx = context.mermaidBlocks.length;
        context.mermaidBlocks.push(cleanCode);
        blockHtml = '<div class="mermaid-block" data-mermaid-idx="' + mIdx + '" data-source-line="' + startLine + '"><div class="mermaid-render">Diagramm wird gerendert…</div></div>';
      } else {
        var cIdx = context.codeBlocks.length;
        context.codeBlocks.push(cleanCode);
        blockHtml =
          '<div class="md-code-block" data-source-line="' + startLine + '">' +
          '<div class="md-code-head">' +
          '<span class="md-code-lang">' + escapeHtml(lang || "code") + "</span>" +
          '<button type="button" class="code-copy-btn" data-copy-idx="' + cIdx + '">Kopieren</button>' +
          "</div>" +
          "<pre><code>" + escapeHtml(cleanCode) + "</code></pre>" +
          "</div>";
      }

      var bIdx = context.rawBlocks.length;
      context.rawBlocks.push(blockHtml);
      return placeholderWithSameNewlines("@@BLOCK" + bIdx + "@@", match);
    });

    // 2. Display-Mathematik ($$...$$ und \[...\]) unter Beibehaltung der Zeilennummern
    src = src.replace(/\$\$([\s\S]+?)\$\$/g, function (match, tex) {
      var bIdx = context.rawBlocks.length;
      context.rawBlocks.push(renderMathSafe(tex, true));
      return placeholderWithSameNewlines("@@BLOCK" + bIdx + "@@", match);
    });

    src = src.replace(/\\\[([\s\S]+?)\\\]/g, function (match, tex) {
      var bIdx = context.rawBlocks.length;
      context.rawBlocks.push(renderMathSafe(tex, true));
      return placeholderWithSameNewlines("@@BLOCK" + bIdx + "@@", match);
    });

    return renderMarkdownBlocks(src, context, 0);
  }

  function copyPlainText(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).catch(function () {
        return copyViaTextarea(text);
      });
    }
    return Promise.resolve(copyViaTextarea(text));
  }

  function copyViaTextarea(text) {
    try {
      var ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    } catch (_e) {}
  }

  function hydrateMarkdownEnhancements(articleEl, ctx) {
    if (!articleEl || !ctx) return;

    var copyBtns = articleEl.querySelectorAll(".code-copy-btn");
    for (var i = 0; i < copyBtns.length; i++) {
      (function (btn) {
        btn.addEventListener("click", function () {
          var idx = Number(btn.getAttribute("data-copy-idx"));
          var raw = (ctx.codeBlocks && ctx.codeBlocks[idx]) || "";
          copyPlainText(raw).then(function () {
            btn.textContent = "Kopiert ✓";
            setTimeout(function () {
              btn.textContent = "Kopieren";
            }, 1600);
          });
        });
      })(copyBtns[i]);
    }

    var mermaidEls = articleEl.querySelectorAll(".mermaid-block");
    if (mermaidEls.length === 0) return;

    if (!global.mermaid || typeof global.mermaid.render !== "function") {
      for (var m = 0; m < mermaidEls.length; m++) {
        var idx = Number(mermaidEls[m].getAttribute("data-mermaid-idx"));
        var rawSrc = (ctx.mermaidBlocks && ctx.mermaidBlocks[idx]) || "";
        mermaidEls[m].innerHTML = "<pre><code>" + escapeHtml(rawSrc) + "</code></pre>";
      }
      return;
    }

    var seq = ++mermaidRenderSeq;
    var isDark = document.documentElement.getAttribute("data-theme") === "dark";
    var themeKey = isDark ? "dark" : "default";

    try {
      global.mermaid.initialize({
        startOnLoad: false,
        securityLevel: "strict",
        theme: themeKey
      });
    } catch (_initErr) {}

    Array.prototype.forEach.call(mermaidEls, function (el, k) {
      var idx = Number(el.getAttribute("data-mermaid-idx"));
      var source = (ctx.mermaidBlocks && ctx.mermaidBlocks[idx]) || "";
      var target = el.querySelector(".mermaid-render");
      if (!target) return;

      var cacheKey = themeKey + "\n" + source;
      if (mermaidCache.has(cacheKey)) {
        target.innerHTML = mermaidCache.get(cacheKey);
        return;
      }

      var renderId = "md-mermaid-" + seq + "-" + k;
      Promise.resolve(global.mermaid.render(renderId, source)).then(function (res) {
        if (seq !== mermaidRenderSeq || !el.isConnected) return;
        var svg = (res && res.svg) ? res.svg : String(res || "");
        if (mermaidCache.size > 100) {
          mermaidCache.clear();
        }
        mermaidCache.set(cacheKey, svg);
        target.innerHTML = svg;
      }).catch(function (err) {
        if (seq !== mermaidRenderSeq || !el.isConnected) return;
        el.innerHTML =
          '<div class="mermaid-error">Mermaid-Diagramm konnte nicht gerendert werden: ' +
          escapeHtml(err && err.message ? err.message : "Syntaxfehler") +
          "</div><pre><code>" + escapeHtml(source) + "</code></pre>";
      });
    });
  }

  function highlightViewerText(container, query) {
    var trimmed = String(query || "").trim();
    if (!trimmed || !container) return [];
    var toks = trimmed.split(/\s+/).filter(Boolean).sort(function (a, b) { return b.length - a.length; });
    var pat = toks.map(function (t) { return t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"); }).join("|");
    if (!pat) return [];

    var rx = new RegExp("(" + pat + ")", "gi");
    var nodes = [];
    var walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT, null, false);
    var n;

    while ((n = walker.nextNode())) {
      if (!n.nodeValue || !n.nodeValue.trim()) continue;
      var el = n.parentElement;
      var skip = false;
      while (el && el !== container) {
        var tag = el.tagName ? el.tagName.toUpperCase() : "";
        if (
          tag === "SCRIPT" || tag === "STYLE" || tag === "INPUT" || tag === "TEXTAREA" || tag === "SVG" ||
          (el.namespaceURI && el.namespaceURI.indexOf("svg") !== -1) ||
          (el.classList && (
            el.classList.contains("mermaid-block") ||
            el.classList.contains("mermaid-render") ||
            el.classList.contains("katex") ||
            el.classList.contains("md-code-head")
          ))
        ) {
          skip = true;
          break;
        }
        el = el.parentElement;
      }
      if (!skip && rx.test(n.nodeValue)) nodes.push(n);
      rx.lastIndex = 0;
    }

    var hits = [];
    for (var i = 0; i < nodes.length; i++) {
      var tn = nodes[i];
      var txt = tn.nodeValue;
      var par = tn.parentNode;
      if (!par) continue;
      var frag = document.createDocumentFragment();
      var last = 0;
      var m;
      rx.lastIndex = 0;
      while ((m = rx.exec(txt)) !== null) {
        if (m.index > last) frag.appendChild(document.createTextNode(txt.slice(last, m.index)));
        var mk = document.createElement("mark");
        mk.className = "search-hit";
        mk.textContent = m[0];
        frag.appendChild(mk);
        hits.push(mk);
        last = rx.lastIndex;
      }
      if (last < txt.length) frag.appendChild(document.createTextNode(txt.slice(last)));
      par.replaceChild(frag, tn);
    }
    return hits;
  }

  function parseCsvRows(text) {
    var rows = [];
    var curRow = [];
    var curCell = "";
    var inQuotes = false;
    var src = String(text || "").replace(/\r\n/g, "\n").replace(/\r/g, "\n");
    var delimiter = ";";
    var firstLine = src.split("\n")[0] || "";
    if ((firstLine.match(/,/g) || []).length > (firstLine.match(/;/g) || []).length) {
      delimiter = ",";
    }

    for (var i = 0; i < src.length; i++) {
      var ch = src[i];
      if (inQuotes) {
        if (ch === '"' && src[i + 1] === '"') {
          curCell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          curCell += ch;
        }
      } else {
        if (ch === '"') {
          inQuotes = true;
        } else if (ch === delimiter) {
          curRow.push(curCell);
          curCell = "";
        } else if (ch === "\n") {
          curRow.push(curCell);
          if (curRow.some(function (c) { return c.length > 0; })) {
            rows.push(curRow);
          }
          curRow = [];
          curCell = "";
        } else {
          curCell += ch;
        }
      }
    }
    if (curCell.length > 0 || curRow.length > 0) {
      curRow.push(curCell);
      rows.push(curRow);
    }
    return rows;
  }

  function renderCsvToHtml(text) {
    var rows = parseCsvRows(text);
    if (rows.length === 0) {
      return '<p style="color:var(--text-muted)">Leere CSV-Datei.</p>';
    }
    var header = rows[0];
    var bodyRows = rows.slice(1);
    return '<div class="csv-table-wrap"><table class="csv-table"><thead><tr>' +
      header.map(function (c) { return "<th>" + escapeHtml(c) + "</th>"; }).join("") +
      "</tr></thead><tbody>" +
      bodyRows.map(function (r) {
        return "<tr>" + header.map(function (_h, idx) {
          return "<td>" + escapeHtml(r[idx] || "") + "</td>";
        }).join("") + "</tr>";
      }).join("") +
      "</tbody></table></div>";
  }

  function buildStandaloneHtmlExport(title, articleHtml, isDark) {
    return [
      "<!DOCTYPE html>",
      '<html lang="de" data-theme="' + (isDark ? "dark" : "light") + '">',
      "<head>",
      '<meta charset="UTF-8">',
      '<meta name="viewport" content="width=device-width, initial-scale=1.0">',
      "<title>" + escapeHtml(title || "Markdown Export") + "</title>",
      "<style>",
      ":root{--bg:#eaeae6;--surface:#f4f4f1;--surface-muted:#e2e2dd;--text:#1a1c1e;--text-secondary:#545960;--text-muted:#6e747c;--border:#d3d4ce;--accent:#1b6b7a;--accent-soft:rgba(27,107,122,0.12);--danger:#b42318;--danger-soft:rgba(180,35,24,0.12);--font-sans:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;--font-mono:ui-monospace,SFMono-Regular,Consolas,monospace;}",
      '[data-theme="dark"]{--bg:#141517;--surface:#1f2226;--surface-muted:#26292e;--text:#eceef0;--text-secondary:#a8afb8;--text-muted:#8b939d;--border:#2e3238;--accent:#5eb8c9;--accent-soft:rgba(94,184,201,0.15);--danger:#f07167;--danger-soft:rgba(240,113,103,0.15);}',
      "body{margin:0;padding:28px 18px;font-family:var(--font-sans);background:var(--bg);color:var(--text);line-height:1.6;}",
      ".markdown-body{max-width:900px;margin:0 auto;background:var(--surface);border:1px solid var(--border);border-radius:10px;padding:26px 30px;}",
      "h1{border-bottom:1px solid var(--border);padding-bottom:6px;}",
      "code{padding:1px 5px;border-radius:4px;background:var(--surface-muted);font-family:var(--font-mono);font-size:0.88em;}",
      "pre{margin:0;padding:12px 14px;background:var(--bg);overflow-x:auto;}pre code{padding:0;background:transparent;}",
      ".md-code-block{margin:0 0 1em;border:1px solid var(--border);border-radius:8px;overflow:hidden;}",
      ".md-code-head{display:flex;justify-content:space-between;padding:5px 12px;background:var(--surface-muted);border-bottom:1px solid var(--border);font-size:12px;}",
      ".code-copy-btn{display:none;}",
      "blockquote{margin:0 0 1em;padding:8px 14px;border-left:4px solid var(--accent);background:var(--accent-soft);border-radius:0 6px 6px 0;}",
      ".md-alert{margin:0 0 1em;padding:10px 14px;border-radius:8px;border:1px solid var(--border);border-left:4px solid var(--accent);background:var(--accent-soft);}",
      ".md-alert-title{font-weight:700;margin-bottom:4px;}.md-alert-note{border-left-color:#2563eb;background:rgba(37,99,235,0.1);}",
      ".md-alert-tip{border-left-color:#16a34a;background:rgba(22,163,74,0.1);}.md-alert-important{border-left-color:#9333ea;background:rgba(147,51,234,0.1);}",
      ".md-alert-warning{border-left-color:#d97706;background:rgba(217,119,6,0.12);}.md-alert-caution{border-left-color:var(--danger);background:var(--danger-soft);}",
      ".table-wrap{overflow-x:auto;margin-bottom:1em;}table{width:100%;border-collapse:collapse;}th,td{padding:7px 10px;border:1px solid var(--border);}th{background:var(--surface-muted);}",
      "ul.task-list{list-style:none;padding-left:0.4em;}li.task-item{display:flex;gap:8px;align-items:flex-start;}",
      ".math-display{text-align:center;margin:0.9em 0;overflow-x:auto;}.mermaid-block{margin:0 0 1em;padding:14px;border:1px solid var(--border);border-radius:8px;background:var(--bg);text-align:center;}",
      "mark.md-highlight{padding:0 3px;border-radius:3px;background:rgba(250,204,21,0.45);}img.md-img{max-width:100%;height:auto;border-radius:8px;}",
      "hr{border:0;border-top:1px solid var(--border);margin:1.2em 0;}a{color:var(--accent);}",
      "</style>",
      "</head>",
      "<body>",
      '<article class="markdown-body">' + articleHtml + "</article>",
      "</body>",
      "</html>"
    ].join("\n");
  }

  global.MarkdownEngine = {
    renderMarkdownToHtml: renderMarkdownToHtml,
    hydrateMarkdownEnhancements: hydrateMarkdownEnhancements,
    highlightViewerText: highlightViewerText,
    renderCsvToHtml: renderCsvToHtml,
    buildStandaloneHtmlExport: buildStandaloneHtmlExport,
    escapeHtml: escapeHtml
  };
})(window);
