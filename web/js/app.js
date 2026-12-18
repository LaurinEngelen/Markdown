/* Main Application Controller for Markdown Studio */
(function (global) {
  "use strict";

  var TOKEN = global.__APP_TOKEN__ || "";
  var dom = {};
  var editorCtrl = null;
  var previewTimer = null;
  var autoSaveTimer = null;
  var toastTimer = null;
  var isSyncingScroll = false;
  var pendingRawMode = false;
  var ctxTargetPath = "";
  var ctxIsRecent = false;

  var state = {
    doc: null,
    isDirty: false,
    viewMode: "split",
    theme: "light",
    themePref: "system",
    sidebarOpen: true,
    sidebarTab: "files",
    folderTree: null,
    folderPath: "",
    recentFiles: [],
    scrollSync: true,
    autoSave: false,
    wideMode: false,
    fontSize: 14,
    headings: [],
    searchQuery: "",
    searchHits: [],
    searchIdx: -1,
    lastArticleHtml: ""
  };

  var ICON_SVGS = {
    folder: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M22 19a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5l2 3h9a2 2 0 0 1 2 2z"></path></svg>',
    markdown: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><line x1="8" y1="13" x2="16" y2="13"></line><line x1="8" y1="17" x2="14" y2="17"></line></svg>',
    csv: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><line x1="3" y1="9" x2="21" y2="9"></line><line x1="3" y1="15" x2="21" y2="15"></line><line x1="9" y1="3" x2="9" y2="21"></line><line x1="15" y1="3" x2="15" y2="21"></line></svg>',
    pdf: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline><path d="M9 15h6"></path></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>',
    file: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"></path><polyline points="14 2 14 8 20 8"></polyline></svg>'
  };

  function resolveIconKind(hint) {
    if (!hint) return "file";
    var val = String(hint).toLowerCase();
    if (val === "folder" || val === "dir") return "folder";
    if (val === "markdown" || val === "md" || hint === "📑" || /\.(md|markdown)$/i.test(val)) return "markdown";
    if (val === "csv" || hint === "📊" || /\.csv$/i.test(val)) return "csv";
    if (val === "pdf" || hint === "📕" || /\.pdf$/i.test(val)) return "pdf";
    if (val === "image" || hint === "🖼️" || /\.(png|jpe?g|gif|webp|svg|bmp|ico)$/i.test(val)) return "image";
    if (val === "text" || hint === "📝") return "markdown";
    return "file";
  }

  function createUiIcon(hint) {
    var span = document.createElement("span");
    span.className = "ui-icon";
    span.setAttribute("aria-hidden", "true");
    span.innerHTML = ICON_SVGS[resolveIconKind(hint)] || ICON_SVGS.file;
    return span;
  }

  function cacheDom() {
    dom.toggleSidebarBtn = document.getElementById("toggleSidebarBtn");
    dom.newFileBtn = document.getElementById("newFileBtn");
    dom.openFileBtn = document.getElementById("openFileBtn");
    dom.openFolderBtn = document.getElementById("openFolderBtn");
    dom.saveFileBtn = document.getElementById("saveFileBtn");
    dom.saveAsBtn = document.getElementById("saveAsBtn");
    dom.dirtyDot = document.getElementById("dirtyDot");
    dom.currentDocIcon = document.getElementById("currentDocIcon");
    dom.currentDocTitle = document.getElementById("currentDocTitle");
    dom.currentDocFolder = document.getElementById("currentDocFolder");

    dom.modeButtons = document.querySelectorAll(".seg-btn[data-mode]");
    dom.rawToggleBtn = document.getElementById("rawToggleBtn");
    dom.searchToggleBtn = document.getElementById("searchToggleBtn");
    dom.moreMenuBtn = document.getElementById("moreMenuBtn");
    dom.moreMenu = document.getElementById("moreMenu");
    dom.exportHtmlBtn = document.getElementById("exportHtmlBtn");
    dom.printDocBtn = document.getElementById("printDocBtn");
    dom.revealExplorerBtn = document.getElementById("revealExplorerBtn");
    dom.themeToggleBtn = document.getElementById("themeToggleBtn");

    dom.searchBar = document.getElementById("searchBar");
    dom.docSearchInput = document.getElementById("docSearchInput");
    dom.searchMatchCount = document.getElementById("searchMatchCount");
    dom.searchPrevBtn = document.getElementById("searchPrevBtn");
    dom.searchNextBtn = document.getElementById("searchNextBtn");
    dom.searchCloseBtn = document.getElementById("searchCloseBtn");

    dom.sidebar = document.getElementById("sidebar");
    dom.sidebarResizer = document.getElementById("sidebarResizer");
    dom.tabFilesBtn = document.getElementById("tabFilesBtn");
    dom.tabTocBtn = document.getElementById("tabTocBtn");
    dom.filesPanel = document.getElementById("filesPanel");
    dom.tocPanel = document.getElementById("tocPanel");
    dom.folderNameLabel = document.getElementById("folderNameLabel");
    dom.sidebarNewFileBtn = document.getElementById("sidebarNewFileBtn");
    dom.sidebarRefreshBtn = document.getElementById("sidebarRefreshBtn");
    dom.sidebarCloseFolderBtn = document.getElementById("sidebarCloseFolderBtn");
    dom.sidebarOpenFileBtn = document.getElementById("sidebarOpenFileBtn");
    dom.sidebarOpenFolderBtn = document.getElementById("sidebarOpenFolderBtn");
    dom.recentSection = document.getElementById("recentSection");
    dom.folderSection = document.getElementById("folderSection");
    dom.folderPromptBar = document.getElementById("folderPromptBar");
    dom.fileFilterInput = document.getElementById("fileFilterInput");
    dom.fileTreeContainer = document.getElementById("fileTreeContainer");
    dom.recentFilesList = document.getElementById("recentFilesList");
    dom.tocList = document.getElementById("tocList");

    dom.stage = document.getElementById("stage");
    dom.editorPane = document.getElementById("editorPane");
    dom.splitResizer = document.getElementById("splitResizer");
    dom.previewPane = document.getElementById("previewPane");
    dom.previewScroll = document.getElementById("previewScroll");
    dom.viewerContent = document.getElementById("viewerContent");
    dom.mdEditor = document.getElementById("mdEditor");

    dom.alertMenuBtn = document.getElementById("alertMenuBtn");
    dom.alertMenu = document.getElementById("alertMenu");

    dom.statusSaveText = document.getElementById("statusSaveText");
    dom.statusCursor = document.getElementById("statusCursor");
    dom.statusCounts = document.getElementById("statusCounts");
    dom.autoSaveCheck = document.getElementById("autoSaveCheck");
    dom.wideModeCheck = document.getElementById("wideModeCheck");
    dom.scrollSyncCheck = document.getElementById("scrollSyncCheck");
    dom.fontDecBtn = document.getElementById("fontDecBtn");
    dom.fontIncBtn = document.getElementById("fontIncBtn");
    dom.fontSizeLabel = document.getElementById("fontSizeLabel");

    dom.newFileDialog = document.getElementById("newFileDialog");
    dom.newFileForm = document.getElementById("newFileForm");
    dom.newFileNameInput = document.getElementById("newFileNameInput");
    dom.newFileError = document.getElementById("newFileError");
    dom.closeNewFileBtn = document.getElementById("closeNewFileBtn");
    dom.cancelNewFileBtn = document.getElementById("cancelNewFileBtn");

    dom.unsavedDialog = document.getElementById("unsavedDialog");
    dom.unsavedMessage = document.getElementById("unsavedMessage");
    dom.closeUnsavedBtn = document.getElementById("closeUnsavedBtn");
    dom.unsavedCancelBtn = document.getElementById("unsavedCancelBtn");
    dom.unsavedDiscardBtn = document.getElementById("unsavedDiscardBtn");
    dom.unsavedSaveBtn = document.getElementById("unsavedSaveBtn");

    dom.dropOverlay = document.getElementById("dropOverlay");
    dom.toastEl = document.getElementById("toastEl");

    dom.sidebarContextMenu = document.getElementById("sidebarContextMenu");
    dom.ctxRevealExplorerBtn = document.getElementById("ctxRevealExplorerBtn");
    dom.ctxCopyPathBtn = document.getElementById("ctxCopyPathBtn");
    dom.ctxRemoveSep = document.getElementById("ctxRemoveSep");
    dom.ctxRemoveRecentBtn = document.getElementById("ctxRemoveRecentBtn");
  }

  function hasPyWebView() {
    return Boolean(global.pywebview && global.pywebview.api);
  }

  function callBackend(method) {
    var args = Array.prototype.slice.call(arguments, 1);
    if (hasPyWebView() && typeof global.pywebview.api[method] === "function") {
      return global.pywebview.api[method].apply(global.pywebview.api, args);
    }
    return fetch("/api/rpc/" + encodeURIComponent(method), {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-App-Token": TOKEN
      },
      body: JSON.stringify({ args: args })
    }).then(function (resp) {
      return resp.json().then(function (data) {
        if (!resp.ok) throw new Error(data.error || "Backend-Fehler");
        return data.result;
      });
    });
  }

  function showToast(msg, isError) {
    if (!dom.toastEl) return;
    dom.toastEl.textContent = msg;
    dom.toastEl.classList.toggle("is-error", Boolean(isError));
    dom.toastEl.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(function () {
      dom.toastEl.hidden = true;
    }, 3000);
  }

  function resolveTheme(pref) {
    if (pref === "dark" || pref === "light") return pref;
    var prefersDark = global.matchMedia && global.matchMedia("(prefers-color-scheme: dark)").matches;
    return prefersDark ? "dark" : "light";
  }

  function applyTheme(pref, skipPersist) {
    state.themePref = pref || "system";
    var resolved = resolveTheme(state.themePref);
    var changed = state.theme !== resolved;
    state.theme = resolved;
    document.documentElement.setAttribute("data-theme", resolved);
    if (dom.themeToggleBtn) {
      var themeLabel = resolved === "dark" ? "Zum hellen Design wechseln" : "Zum dunklen Design wechseln";
      dom.themeToggleBtn.title = themeLabel;
      dom.themeToggleBtn.setAttribute("aria-label", themeLabel);
    }
    if (hasPyWebView()) {
      callBackend("set_native_theme", resolved).catch(function () {});
    }
    if (!skipPersist) {
      callBackend("update_config", { theme: state.themePref }).catch(function () {});
    }
    if (changed && dom.viewerContent && dom.viewerContent.querySelector(".mermaid-block")) {
      renderViewer();
    }
  }

  function applyFontSize(size, skipPersist) {
    var clamped = Math.max(10, Math.min(28, Number(size) || 14));
    state.fontSize = clamped;
    document.documentElement.style.setProperty("--editor-font-size", clamped + "px");
    document.documentElement.style.setProperty("--preview-font-size", clamped + "px");
    if (dom.fontSizeLabel) dom.fontSizeLabel.textContent = clamped + "px";
    if (!skipPersist) {
      callBackend("update_config", { fontSize: clamped }).catch(function () {});
    }
  }

  function applyWideMode(wide, skipPersist) {
    state.wideMode = Boolean(wide);
    if (dom.wideModeCheck) dom.wideModeCheck.checked = state.wideMode;
    if (dom.previewScroll) dom.previewScroll.classList.toggle("is-wide", state.wideMode);
    if (!skipPersist) {
      callBackend("update_config", { wideMode: state.wideMode }).catch(function () {});
    }
  }

  function setSidebarOpen(open, skipPersist) {
    state.sidebarOpen = Boolean(open);
    dom.sidebar.classList.toggle("is-collapsed", !state.sidebarOpen);
    dom.sidebarResizer.hidden = !state.sidebarOpen;
    if (!skipPersist) {
      callBackend("update_config", { sidebarOpen: state.sidebarOpen }).catch(function () {});
    }
  }

  function setSidebarTab(tab, skipPersist) {
    state.sidebarTab = tab === "toc" ? "toc" : "files";
    dom.tabFilesBtn.classList.toggle("is-active", state.sidebarTab === "files");
    dom.tabTocBtn.classList.toggle("is-active", state.sidebarTab === "toc");
    dom.tabFilesBtn.setAttribute("aria-selected", String(state.sidebarTab === "files"));
    dom.tabTocBtn.setAttribute("aria-selected", String(state.sidebarTab === "toc"));
    dom.filesPanel.hidden = state.sidebarTab !== "files";
    dom.tocPanel.hidden = state.sidebarTab !== "toc";
    if (!skipPersist) {
      callBackend("update_config", { sidebarTab: state.sidebarTab }).catch(function () {});
    }
  }

  function setViewMode(mode, skipPersist) {
    var next = (mode === "editor" || mode === "preview" || mode === "split") ? mode : "split";
    if (state.doc && !state.doc.editable && next !== "preview") {
      next = "preview";
    }
    state.viewMode = next;
    dom.stage.classList.remove("mode-editor", "mode-split", "mode-preview");
    dom.stage.classList.add("mode-" + next);
    Array.prototype.forEach.call(dom.modeButtons, function (btn) {
      btn.classList.toggle("is-active", btn.getAttribute("data-mode") === next);
    });
    if (!skipPersist) {
      callBackend("update_config", { viewMode: next }).catch(function () {});
    }
    if (next !== "editor") {
      renderViewer();
    }
  }

  function setDirty(dirty) {
    state.isDirty = Boolean(dirty);
    dom.dirtyDot.hidden = !state.isDirty;
    if (state.isDirty) {
      dom.statusSaveText.textContent = "Ungespeichert";
      dom.statusSaveText.classList.add("is-dirty");
    } else {
      dom.statusSaveText.textContent = state.doc && state.doc.path ? "Gespeichert" : "Bereit";
      dom.statusSaveText.classList.remove("is-dirty");
    }
    updateWindowTitle();
  }

  function updateWindowTitle() {
    var name = state.doc ? state.doc.name : "Willkommen";
    var prefix = state.isDirty ? "● " : "";
    var title = prefix + name + " — Markdown";
    document.title = title;
    if (hasPyWebView()) {
      callBackend("set_window_title", title).catch(function () {});
    }
  }

  function updateStatusMetrics() {
    if (!editorCtrl) return;
    var s = editorCtrl.getCursorStats();
    dom.statusCursor.textContent = "Zeile " + s.line + ", Spalte " + s.col;
    var readText = s.readMins > 0 ? " · ~" + s.readMins + " Min. Lesezeit" : "";
    dom.statusCounts.textContent = s.words + " Wörter · " + s.chars + " Zeichen" + readText;
  }

  function updateHeaderDocInfo() {
    if (!state.doc) {
      dom.currentDocIcon.innerHTML = ICON_SVGS.markdown;
      dom.currentDocTitle.textContent = "Markdown";
      dom.currentDocFolder.textContent = "";
      dom.rawToggleBtn.hidden = true;
      return;
    }
    dom.currentDocIcon.innerHTML = ICON_SVGS[resolveIconKind(state.doc.type || state.doc.icon || state.doc.name)] || ICON_SVGS.file;
    dom.currentDocTitle.textContent = state.doc.name || "Unbenannt.md";
    dom.currentDocFolder.textContent = state.doc.dir ? ("(" + state.doc.dir + ")") : "(Entwurf)";
    dom.rawToggleBtn.hidden = state.doc.type !== "csv";
    dom.rawToggleBtn.textContent = pendingRawMode ? "Tabelle" : "Quelltext";
  }

  function buildAssetUrl(rawSrc) {
    var docPath = (state.doc && state.doc.path) ? state.doc.path : "";
    return "/api/local-asset?doc=" + encodeURIComponent(docPath) +
      "&src=" + encodeURIComponent(rawSrc) +
      "&token=" + encodeURIComponent(TOKEN);
  }

  function buildFileStreamUrl(filePath) {
    return "/api/local-file?path=" + encodeURIComponent(filePath) +
      "&token=" + encodeURIComponent(TOKEN);
  }

  function renderToc(headings) {
    state.headings = headings || [];
    dom.tocList.textContent = "";
    if (!state.headings.length) {
      var empty = document.createElement("div");
      empty.className = "tree-empty";
      empty.textContent = "Keine Überschriften (#) im Dokument gefunden.";
      dom.tocList.appendChild(empty);
      return;
    }
    state.headings.forEach(function (h) {
      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "toc-item toc-level-" + h.level;
      btn.textContent = h.text;
      btn.title = h.text + " (Zeile " + (h.line + 1) + ")";
      btn.addEventListener("click", function () {
        var targetEl = dom.viewerContent.querySelector("#" + CSS.escape(h.id));
        if (targetEl) {
          targetEl.scrollIntoView({ behavior: "smooth", block: "start" });
        }
        if (editorCtrl && state.viewMode !== "preview") {
          editorCtrl.scrollToLine(h.line);
        }
      });
      dom.tocList.appendChild(btn);
    });
  }

  function applySearchHighlights() {
    state.searchHits = [];
    state.searchIdx = -1;
    var q = state.searchQuery.trim();
    if (!q) {
      dom.searchMatchCount.textContent = "0 / 0";
      return;
    }
    var hits = global.MarkdownEngine.highlightViewerText(dom.viewerContent, q);
    state.searchHits = hits;
    if (hits.length > 0) {
      state.searchIdx = 0;
      updateActiveSearchHit(true);
    } else {
      dom.searchMatchCount.textContent = "0 / 0";
    }
  }

  function updateActiveSearchHit(scrollIntoView) {
    var total = state.searchHits.length;
    if (total === 0) {
      dom.searchMatchCount.textContent = "0 / 0";
      return;
    }
    state.searchHits.forEach(function (el, idx) {
      el.classList.toggle("is-current", idx === state.searchIdx);
    });
    dom.searchMatchCount.textContent = (state.searchIdx + 1) + " / " + total;
    if (scrollIntoView && state.searchHits[state.searchIdx]) {
      state.searchHits[state.searchIdx].scrollIntoView({ behavior: "smooth", block: "center" });
    }
  }

  function stepSearch(delta) {
    if (!state.searchHits.length) return;
    var len = state.searchHits.length;
    state.searchIdx = ((state.searchIdx + delta) % len + len) % len;
    updateActiveSearchHit(true);
  }

  function renderWelcome() {
    dom.viewerContent.textContent = "";
    var card = document.createElement("div");
    card.className = "welcome-card";
    card.innerHTML =
      "<h1>Willkommen bei Markdown</h1>" +
      "<p>Offline-Markdown-Reader und -Editor mit Live-Vorschau, Mermaid-Diagrammen, KaTeX-Mathematik, GitHub-Alerts, interaktiven Checklisten und Volltextsuche.</p>" +
      '<div class="welcome-actions">' +
      '<button id="wNewBtn" class="btn btn-primary" type="button">+ Neues Dokument</button>' +
      '<button id="wOpenBtn" class="btn" type="button">Datei öffnen</button>' +
      '<button id="wFolderBtn" class="btn" type="button">Ordner öffnen</button>' +
      '<button id="wDemoBtn" class="btn" type="button">Beispiel-Dokument laden</button>' +
      "</div>" +
      '<div class="welcome-shortcuts">' +
      "<strong>Tastenkürzel:</strong> Strg+N (Neu) · Strg+O (Öffnen) · Strg+S (Speichern) · Strg+F (Suchen) · Strg+1/2/3 (Editor / Split / Vorschau)" +
      "</div>";
    dom.viewerContent.appendChild(card);

    card.querySelector("#wNewBtn").addEventListener("click", newDocument);
    card.querySelector("#wOpenBtn").addEventListener("click", openFileViaDialog);
    card.querySelector("#wFolderBtn").addEventListener("click", openFolderViaDialog);
    card.querySelector("#wDemoBtn").addEventListener("click", openDemoDocument);
    renderToc([]);
  }

  function renderViewer() {
    if (!dom.viewerContent) return;

    if (!state.doc) {
      renderWelcome();
      return;
    }

    var doc = state.doc;
    var text = doc.editable ? editorCtrl.getValue() : "";
    dom.viewerContent.textContent = "";

    if (doc.type === "markdown") {
      var ctx = {
        rawBlocks: [],
        mermaidBlocks: [],
        codeBlocks: [],
        headings: [],
        slugCounts: Object.create(null),
        resolveImageUrl: buildAssetUrl
      };
      var article = document.createElement("article");
      article.className = "markdown-body";
      var html = global.MarkdownEngine.renderMarkdownToHtml(text, ctx);
      state.lastArticleHtml = html;
      article.innerHTML = html;
      dom.viewerContent.appendChild(article);
      global.MarkdownEngine.hydrateMarkdownEnhancements(article, ctx);
      renderToc(ctx.headings);
      applySearchHighlights();
      return;
    }

    renderToc([]);
    state.lastArticleHtml = "";

    if (doc.type === "csv") {
      if (pendingRawMode) {
        var csvPre = document.createElement("pre");
        csvPre.className = "doc-pre";
        csvPre.textContent = text;
        dom.viewerContent.appendChild(csvPre);
      } else {
        var wrap = document.createElement("div");
        wrap.innerHTML = global.MarkdownEngine.renderCsvToHtml(text);
        dom.viewerContent.appendChild(wrap);
      }
      applySearchHighlights();
      return;
    }

    if (doc.type === "text") {
      var txtPre = document.createElement("pre");
      txtPre.className = "doc-pre";
      txtPre.textContent = text;
      dom.viewerContent.appendChild(txtPre);
      applySearchHighlights();
      return;
    }

    if (doc.type === "image") {
      var imgWrap = document.createElement("div");
      imgWrap.className = "doc-image-wrap";
      var img = document.createElement("img");
      img.src = buildFileStreamUrl(doc.path);
      img.alt = doc.name;
      imgWrap.appendChild(img);
      dom.viewerContent.appendChild(imgWrap);
      return;
    }

    if (doc.type === "pdf") {
      var frame = document.createElement("iframe");
      frame.className = "doc-pdf-frame";
      frame.title = doc.name;
      frame.src = buildFileStreamUrl(doc.path);
      dom.viewerContent.appendChild(frame);
      return;
    }

    var other = document.createElement("div");
    other.className = "doc-other-card";
    other.innerHTML = '<div class="ui-icon" style="font-size:38px;margin-bottom:8px;">' + ICON_SVGS.file + '</div>';
    var h3 = document.createElement("h3");
    h3.textContent = doc.name;
    var p = document.createElement("p");
    p.style.color = "var(--text-secondary)";
    p.textContent = "Dieses Dateiformat wird in der Vorschau nicht direkt gerendert.";
    var btn = document.createElement("button");
    btn.type = "button";
    btn.className = "btn btn-primary";
    btn.textContent = "Im Explorer anzeigen";
    btn.addEventListener("click", function () {
      callBackend("reveal_in_explorer", doc.path).catch(function () {});
    });
    other.appendChild(h3);
    other.appendChild(p);
    other.appendChild(btn);
    dom.viewerContent.appendChild(other);
  }

  function schedulePreviewRender() {
    if (previewTimer) clearTimeout(previewTimer);
    previewTimer = setTimeout(function () {
      if (state.viewMode !== "editor") {
        renderViewer();
      }
    }, 180);
  }

  function scheduleAutoSave() {
    if (!state.autoSave || !state.doc || !state.doc.path || !state.doc.editable) return;
    if (autoSaveTimer) clearTimeout(autoSaveTimer);
    autoSaveTimer = setTimeout(function () {
      if (state.isDirty && state.doc && state.doc.path) {
        saveDocument(false);
      }
    }, 1500);
  }

  function loadDocumentObject(doc) {
    state.doc = doc;
    pendingRawMode = false;
    editorCtrl.setValue(doc.editable ? (doc.content || "") : "");
    dom.mdEditor.readOnly = !doc.editable;
    setDirty(false);
    updateHeaderDocInfo();
    updateStatusMetrics();

    if (!doc.editable) {
      setViewMode("preview", true);
    } else if (state.viewMode === "preview" && !doc.path) {
      setViewMode("split", true);
    }

    renderViewer();
    renderRecentFiles();
    renderFileTree();
  }

  function confirmUnsavedChanges() {
    if (!state.isDirty) return Promise.resolve(true);
    return new Promise(function (resolve) {
      var name = (state.doc && state.doc.name) ? state.doc.name : "Unbenannt.md";
      dom.unsavedMessage.textContent = "„" + name + "“ enthält ungespeicherte Änderungen. Möchtest du sie speichern?";

      function cleanup(result) {
        dom.unsavedSaveBtn.removeEventListener("click", onSave);
        dom.unsavedDiscardBtn.removeEventListener("click", onDiscard);
        dom.unsavedCancelBtn.removeEventListener("click", onCancel);
        dom.closeUnsavedBtn.removeEventListener("click", onCancel);
        dom.unsavedDialog.close();
        resolve(result);
      }
      function onSave() {
        saveDocument(true).then(function (ok) {
          cleanup(Boolean(ok));
        });
      }
      function onDiscard() {
        setDirty(false);
        cleanup(true);
      }
      function onCancel() {
        cleanup(false);
      }

      dom.unsavedSaveBtn.addEventListener("click", onSave);
      dom.unsavedDiscardBtn.addEventListener("click", onDiscard);
      dom.unsavedCancelBtn.addEventListener("click", onCancel);
      dom.closeUnsavedBtn.addEventListener("click", onCancel);
      dom.unsavedDialog.showModal();
    });
  }

  function newDocument() {
    return confirmUnsavedChanges().then(function (proceed) {
      if (!proceed) return false;
      loadDocumentObject({
        path: "",
        name: "Unbenannt.md",
        dir: "",
        type: "markdown",
        icon: "📑",
        editable: true,
        content: "# Neues Dokument\n\n"
      });
      if (state.viewMode === "preview") {
        setViewMode("split", false);
      }
      dom.mdEditor.focus();
      return true;
    });
  }

  function openFilePath(filePath) {
    if (!filePath) return Promise.resolve(false);
    return confirmUnsavedChanges().then(function (proceed) {
      if (!proceed) return false;
      return callBackend("open_file_path", filePath).then(function (res) {
        if (res && res.doc) {
          state.recentFiles = res.recentFiles || state.recentFiles;
          loadDocumentObject(res.doc);
          return true;
        }
        return false;
      }).catch(function (err) {
        showToast(err.message || "Datei konnte nicht geöffnet werden.", true);
        return false;
      });
    });
  }

  function openFileViaDialog() {
    return confirmUnsavedChanges().then(function (proceed) {
      if (!proceed) return false;
      return callBackend("open_file_dialog").then(function (res) {
        if (res && res.doc) {
          state.recentFiles = res.recentFiles || state.recentFiles;
          loadDocumentObject(res.doc);
          return true;
        }
        return false;
      }).catch(function (err) {
        showToast(err.message || "Fehler beim Öffnen.", true);
        return false;
      });
    });
  }

  function openFolderViaDialog() {
    return callBackend("open_folder_dialog").then(function (res) {
      if (res && res.tree) {
        state.folderTree = res.tree;
        state.folderPath = res.tree.root;
        setSidebarOpen(true, false);
        setSidebarTab("files", false);
        renderFileTree();
      }
    }).catch(function (err) {
      showToast(err.message || "Ordner konnte nicht geöffnet werden.", true);
    });
  }

  function refreshFolderTree() {
    if (!state.folderPath) return;
    callBackend("scan_folder", state.folderPath).then(function (tree) {
      state.folderTree = tree;
      renderFileTree();
    }).catch(function (err) {
      showToast(err.message || "Ordner konnte nicht aktualisiert werden.", true);
    });
  }

  function saveDocument(forceDialog) {
    if (!state.doc || !state.doc.editable) return Promise.resolve(false);
    var content = editorCtrl.getValue();
    if (!forceDialog && state.doc.path) {
      return callBackend("save_file", state.doc.path, content).then(function (meta) {
        state.doc.size = meta.size;
        state.doc.mtime = meta.mtime;
        setDirty(false);
        showToast("Gespeichert.");
        return true;
      }).catch(function (err) {
        showToast(err.message || "Speichern fehlgeschlagen.", true);
        return false;
      });
    }
    var suggested = (state.doc && state.doc.name) ? state.doc.name : "Dokument.md";
    return callBackend("save_file_as_dialog", suggested, content).then(function (res) {
      if (!res || res.canceled) return false;
      state.recentFiles = res.recentFiles || state.recentFiles;
      loadDocumentObject(res.doc);
      if (state.folderPath && res.doc.dir && res.doc.dir.toLowerCase().indexOf(state.folderPath.toLowerCase()) === 0) {
        refreshFolderTree();
      }
      showToast("Gespeichert unter „" + res.doc.name + "“.");
      return true;
    }).catch(function (err) {
      showToast(err.message || "Speichern unter fehlgeschlagen.", true);
      return false;
    });
  }

  function openDemoDocument() {
    return confirmUnsavedChanges().then(function (proceed) {
      if (!proceed) return;
      callBackend("open_demo_file").then(function (res) {
        if (res && res.doc) {
          state.recentFiles = res.recentFiles || state.recentFiles;
          loadDocumentObject(res.doc);
          if (state.viewMode === "editor") setViewMode("split", false);
        }
      }).catch(function (err) {
        showToast(err.message || "Beispiel-Dokument nicht gefunden.", true);
      });
    });
  }

  function filterMatchesTree(node, query) {
    if (!query) return true;
    if (node.kind === "file") {
      return node.name.toLowerCase().indexOf(query) !== -1;
    }
    if (node.name.toLowerCase().indexOf(query) !== -1) return true;
    return (node.children || []).some(function (child) {
      return filterMatchesTree(child, query);
    });
  }

  function buildTreeDom(nodes, query) {
    var frag = document.createDocumentFragment();
    nodes.forEach(function (node) {
      if (!filterMatchesTree(node, query)) return;
      if (node.kind === "dir") {
        var dirWrap = document.createElement("div");
        var dirBtn = document.createElement("button");
        dirBtn.type = "button";
        dirBtn.className = "tree-dir-btn";
        var expanded = true;
        var arrow = document.createElement("span");
        arrow.textContent = "▾";
        var lbl = document.createElement("span");
        lbl.className = "tree-label";
        lbl.textContent = node.name;
        dirBtn.appendChild(arrow);
        dirBtn.appendChild(createUiIcon("folder"));
        dirBtn.appendChild(lbl);

        var childrenWrap = document.createElement("div");
        childrenWrap.className = "tree-children";
        childrenWrap.appendChild(buildTreeDom(node.children || [], query));

        dirBtn.addEventListener("click", function () {
          expanded = !expanded;
          childrenWrap.hidden = !expanded;
          arrow.textContent = expanded ? "▾" : "▸";
        });
        dirBtn.addEventListener("contextmenu", function (e) {
          openSidebarContextMenu(e, node.path, false);
        });

        dirWrap.appendChild(dirBtn);
        dirWrap.appendChild(childrenWrap);
        frag.appendChild(dirWrap);
      } else {
        var fileBtn = document.createElement("button");
        fileBtn.type = "button";
        fileBtn.className = "tree-file-btn";
        if (state.doc && state.doc.path && state.doc.path.toLowerCase() === node.path.toLowerCase()) {
          fileBtn.classList.add("is-active");
        }
        var iconSpan = createUiIcon(node.icon || node.name);
        var nameSpan = document.createElement("span");
        nameSpan.className = "tree-label";
        nameSpan.textContent = node.name;
        fileBtn.title = node.path;
        fileBtn.appendChild(iconSpan);
        fileBtn.appendChild(nameSpan);
        fileBtn.addEventListener("click", function () {
          openFilePath(node.path);
        });
        fileBtn.addEventListener("contextmenu", function (e) {
          openSidebarContextMenu(e, node.path, false);
        });
        frag.appendChild(fileBtn);
      }
    });
    return frag;
  }

  function renderFileTree() {
    var hasFolder = Boolean(state.folderTree);
    dom.folderSection.hidden = !hasFolder;
    dom.folderPromptBar.hidden = hasFolder;
    dom.recentSection.classList.toggle("has-folder", hasFolder);

    dom.fileTreeContainer.textContent = "";
    if (!hasFolder) {
      dom.folderNameLabel.textContent = "";
      dom.folderNameLabel.title = "";
      return;
    }
    dom.folderNameLabel.textContent = "";
    dom.folderNameLabel.appendChild(createUiIcon("folder"));
    var folderNameText = document.createElement("span");
    folderNameText.className = "folder-name-text";
    folderNameText.textContent = state.folderTree.name || state.folderTree.root;
    dom.folderNameLabel.appendChild(folderNameText);
    dom.folderNameLabel.title = state.folderTree.root;
    var q = (dom.fileFilterInput.value || "").trim().toLowerCase();
    var frag = buildTreeDom(state.folderTree.children || [], q);
    if (!frag.childNodes.length) {
      var noRes = document.createElement("div");
      noRes.className = "tree-empty";
      noRes.textContent = "Keine passenden Dateien gefunden.";
      dom.fileTreeContainer.appendChild(noRes);
      return;
    }
    dom.fileTreeContainer.appendChild(frag);
  }

  function renderRecentFiles() {
    dom.recentFilesList.textContent = "";
    var q = (dom.fileFilterInput.value || "").trim().toLowerCase();
    var items = (state.recentFiles || []).filter(function (fp) {
      return !q || fp.toLowerCase().indexOf(q) !== -1;
    });

    if (!items.length) {
      var empty = document.createElement("div");
      empty.className = "tree-empty";
      empty.textContent = (state.recentFiles && state.recentFiles.length)
        ? "Keine passenden Dateien in der Liste."
        : "Noch keine Dateien geöffnet. Klicke auf „Öffnen“ oder ziehe eine Datei ins Fenster.";
      dom.recentFilesList.appendChild(empty);
      return;
    }

    items.forEach(function (fp) {
      var row = document.createElement("div");
      row.className = "recent-row";
      if (state.doc && state.doc.path && state.doc.path.toLowerCase() === fp.toLowerCase()) {
        row.classList.add("is-active");
      }

      var parts = fp.split(/[\\/]/);
      var baseName = parts[parts.length - 1] || fp;
      var parentDir = parts.length > 1 ? parts.slice(0, -1).join("\\") : "";

      var btn = document.createElement("button");
      btn.type = "button";
      btn.className = "recent-btn";
      btn.title = fp;

      var iconSpan = createUiIcon(baseName);

      var meta = document.createElement("span");
      meta.className = "recent-item-meta";

      var nameEl = document.createElement("span");
      nameEl.className = "recent-item-name";
      nameEl.textContent = baseName;

      var dirEl = document.createElement("span");
      dirEl.className = "recent-item-dir";
      dirEl.textContent = parentDir;

      meta.appendChild(nameEl);
      if (parentDir) meta.appendChild(dirEl);
      btn.appendChild(iconSpan);
      btn.appendChild(meta);
      btn.addEventListener("click", function () {
        openFilePath(fp);
      });

      var removeBtn = document.createElement("button");
      removeBtn.type = "button";
      removeBtn.className = "recent-remove-btn";
      removeBtn.title = "Aus Liste entfernen";
      removeBtn.setAttribute("aria-label", baseName + " aus Liste entfernen");
      removeBtn.textContent = "✕";
      removeBtn.addEventListener("click", function (e) {
        e.stopPropagation();
        callBackend("remove_recent_file", fp).then(function (res) {
          state.recentFiles = (res && res.recentFiles) || [];
          renderRecentFiles();
        }).catch(function () {});
      });

      row.appendChild(btn);
      row.appendChild(removeBtn);
      row.addEventListener("contextmenu", function (e) {
        openSidebarContextMenu(e, fp, true);
      });
      dom.recentFilesList.appendChild(row);
    });
  }

  function syncPreviewToEditorLine(topLine) {
    if (!state.scrollSync || isSyncingScroll || state.viewMode !== "split") return;
    var anchors = dom.viewerContent.querySelectorAll("[data-source-line]");
    if (!anchors.length) return;

    var chosen = anchors[0];
    for (var i = 0; i < anchors.length; i++) {
      var ln = Number(anchors[i].getAttribute("data-source-line"));
      if (ln <= topLine) chosen = anchors[i];
      else break;
    }

    isSyncingScroll = true;
    var containerRect = dom.previewScroll.getBoundingClientRect();
    var elRect = chosen.getBoundingClientRect();
    dom.previewScroll.scrollTop += (elRect.top - containerRect.top - 12);
    setTimeout(function () { isSyncingScroll = false; }, 60);
  }

  function syncEditorToPreviewScroll() {
    if (!state.scrollSync || isSyncingScroll || state.viewMode !== "split" || !editorCtrl) return;
    var anchors = dom.viewerContent.querySelectorAll("[data-source-line]");
    if (!anchors.length) return;

    var containerTop = dom.previewScroll.getBoundingClientRect().top + 16;
    var bestLine = 0;
    for (var i = 0; i < anchors.length; i++) {
      var rect = anchors[i].getBoundingClientRect();
      if (rect.top <= containerTop) {
        bestLine = Number(anchors[i].getAttribute("data-source-line")) || 0;
      } else {
        break;
      }
    }

    isSyncingScroll = true;
    editorCtrl.scrollToLine(bestLine);
    setTimeout(function () { isSyncingScroll = false; }, 60);
  }

  function setupResizers() {
    function makeDragHandler(onMove) {
      return function (e) {
        e.preventDefault();
        var target = e.currentTarget;
        target.classList.add("is-dragging");
        function move(ev) { onMove(ev); }
        function up() {
          target.classList.remove("is-dragging");
          document.removeEventListener("mousemove", move);
          document.removeEventListener("mouseup", up);
        }
        document.addEventListener("mousemove", move);
        document.addEventListener("mouseup", up);
      };
    }

    dom.sidebarResizer.addEventListener("mousedown", makeDragHandler(function (ev) {
      var nextW = Math.max(180, Math.min(480, ev.clientX));
      dom.sidebar.style.width = nextW + "px";
    }));

    dom.splitResizer.addEventListener("mousedown", makeDragHandler(function (ev) {
      var rect = dom.stage.getBoundingClientRect();
      if (rect.width <= 0) return;
      var pct = Math.max(20, Math.min(80, ((ev.clientX - rect.left) / rect.width) * 100));
      dom.editorPane.style.flex = "0 0 " + pct.toFixed(2) + "%";
    }));
  }

  function closeSidebarContextMenu() {
    if (!dom.sidebarContextMenu) return;
    dom.sidebarContextMenu.hidden = true;
    ctxTargetPath = "";
    ctxIsRecent = false;
  }

  function openSidebarContextMenu(e, filePath, isRecent) {
    if (!dom.sidebarContextMenu || !filePath) return;
    e.preventDefault();
    e.stopPropagation();
    closeAllDropdowns();

    ctxTargetPath = filePath;
    ctxIsRecent = Boolean(isRecent);
    dom.ctxRemoveSep.hidden = !ctxIsRecent;
    dom.ctxRemoveRecentBtn.hidden = !ctxIsRecent;

    var menu = dom.sidebarContextMenu;
    menu.style.left = "0px";
    menu.style.top = "0px";
    menu.hidden = false;

    var rect = menu.getBoundingClientRect();
    var vw = global.innerWidth || document.documentElement.clientWidth;
    var vh = global.innerHeight || document.documentElement.clientHeight;
    var x = Math.max(6, Math.min(e.clientX, vw - rect.width - 8));
    var y = Math.max(6, Math.min(e.clientY, vh - rect.height - 8));
    menu.style.left = x + "px";
    menu.style.top = y + "px";
  }

  function copyPathToClipboard(text) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      return navigator.clipboard.writeText(text).catch(function () {
        copyPathFallback(text);
      });
    }
    copyPathFallback(text);
    return Promise.resolve();
  }

  function copyPathFallback(text) {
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

  function closeAllDropdowns() {
    dom.moreMenu.hidden = true;
    dom.moreMenuBtn.setAttribute("aria-expanded", "false");
    dom.alertMenu.hidden = true;
    dom.alertMenuBtn.setAttribute("aria-expanded", "false");
    closeSidebarContextMenu();
  }

  function openSearchBar() {
    dom.searchBar.hidden = false;
    dom.docSearchInput.focus();
    dom.docSearchInput.select();
  }

  function closeSearchBar() {
    dom.searchBar.hidden = true;
    state.searchQuery = "";
    dom.docSearchInput.value = "";
    renderViewer();
  }

  function exportHtml() {
    closeAllDropdowns();
    if (!state.doc || state.doc.type !== "markdown") {
      showToast("HTML-Export steht für Markdown-Dokumente zur Verfügung.", true);
      return;
    }
    var articleEl = dom.viewerContent.querySelector(".markdown-body");
    var htmlBody = articleEl ? articleEl.innerHTML : state.lastArticleHtml;
    var fullHtml = global.MarkdownEngine.buildStandaloneHtmlExport(
      state.doc.name,
      htmlBody,
      state.theme === "dark"
    );
    var baseName = (state.doc.name || "Dokument").replace(/\.[^.]+$/, "") + ".html";
    callBackend("export_html_dialog", baseName, fullHtml).then(function (res) {
      if (res && res.ok) {
        showToast("Als HTML exportiert.");
      }
    }).catch(function (err) {
      showToast(err.message || "Export fehlgeschlagen.", true);
    });
  }

  function openNewFileInFolderDialog() {
    if (!state.folderPath) {
      openFolderViaDialog();
      return;
    }
    dom.newFileError.hidden = true;
    dom.newFileNameInput.value = "";
    dom.newFileDialog.showModal();
    dom.newFileNameInput.focus();
  }

  function bindEvents() {
    dom.toggleSidebarBtn.addEventListener("click", function () {
      setSidebarOpen(!state.sidebarOpen, false);
    });

    dom.tabFilesBtn.addEventListener("click", function () { setSidebarTab("files", false); });
    dom.tabTocBtn.addEventListener("click", function () { setSidebarTab("toc", false); });

    dom.newFileBtn.addEventListener("click", newDocument);
    dom.openFileBtn.addEventListener("click", openFileViaDialog);
    dom.openFolderBtn.addEventListener("click", openFolderViaDialog);
    dom.saveFileBtn.addEventListener("click", function () { saveDocument(false); });
    dom.saveAsBtn.addEventListener("click", function () { saveDocument(true); });

    Array.prototype.forEach.call(dom.modeButtons, function (btn) {
      btn.addEventListener("click", function () {
        setViewMode(btn.getAttribute("data-mode"), false);
      });
    });

    dom.rawToggleBtn.addEventListener("click", function () {
      pendingRawMode = !pendingRawMode;
      updateHeaderDocInfo();
      renderViewer();
    });

    dom.themeToggleBtn.addEventListener("click", function () {
      var next = state.theme === "dark" ? "light" : "dark";
      applyTheme(next, false);
    });

    dom.searchToggleBtn.addEventListener("click", function () {
      if (dom.searchBar.hidden) openSearchBar();
      else closeSearchBar();
    });
    dom.searchCloseBtn.addEventListener("click", closeSearchBar);
    dom.searchNextBtn.addEventListener("click", function () { stepSearch(1); });
    dom.searchPrevBtn.addEventListener("click", function () { stepSearch(-1); });
    dom.docSearchInput.addEventListener("input", function () {
      state.searchQuery = dom.docSearchInput.value || "";
      renderViewer();
    });
    dom.docSearchInput.addEventListener("keydown", function (e) {
      if (e.key === "Enter") {
        e.preventDefault();
        stepSearch(e.shiftKey ? -1 : 1);
      } else if (e.key === "Escape") {
        e.preventDefault();
        closeSearchBar();
      }
    });

    dom.moreMenuBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var willOpen = dom.moreMenu.hidden;
      closeAllDropdowns();
      dom.moreMenu.hidden = !willOpen;
      dom.moreMenuBtn.setAttribute("aria-expanded", String(willOpen));
    });

    dom.alertMenuBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var willOpen = dom.alertMenu.hidden;
      closeAllDropdowns();
      dom.alertMenu.hidden = !willOpen;
      dom.alertMenuBtn.setAttribute("aria-expanded", String(willOpen));
    });

    Array.prototype.forEach.call(dom.alertMenu.querySelectorAll("[data-alert]"), function (item) {
      item.addEventListener("click", function () {
        closeAllDropdowns();
        editorCtrl.applyToolbarAction("alert", item.getAttribute("data-alert"));
      });
    });

    dom.exportHtmlBtn.addEventListener("click", exportHtml);
    dom.printDocBtn.addEventListener("click", function () {
      closeAllDropdowns();
      if (state.viewMode === "editor") setViewMode("preview", true);
      setTimeout(function () { global.print(); }, 80);
    });
    dom.revealExplorerBtn.addEventListener("click", function () {
      closeAllDropdowns();
      var target = (state.doc && state.doc.path) || state.folderPath;
      if (!target) {
        showToast("Keine gespeicherte Datei ausgewählt.", true);
        return;
      }
      callBackend("reveal_in_explorer", target).catch(function () {});
    });

    document.addEventListener("click", closeAllDropdowns);
    global.addEventListener("blur", closeSidebarContextMenu);
    dom.recentFilesList.addEventListener("scroll", closeSidebarContextMenu);
    dom.fileTreeContainer.addEventListener("scroll", closeSidebarContextMenu);

    dom.ctxRevealExplorerBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var target = ctxTargetPath;
      closeSidebarContextMenu();
      if (!target) return;
      callBackend("reveal_in_explorer", target).then(function (ok) {
        if (!ok) showToast("Datei oder Ordner existiert nicht mehr.", true);
      }).catch(function () {
        showToast("Explorer konnte nicht geöffnet werden.", true);
      });
    });

    dom.ctxCopyPathBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var target = ctxTargetPath;
      closeSidebarContextMenu();
      if (!target) return;
      copyPathToClipboard(target).then(function () {
        showToast("Pfad kopiert.");
      });
    });

    dom.ctxRemoveRecentBtn.addEventListener("click", function (e) {
      e.stopPropagation();
      var target = ctxTargetPath;
      closeSidebarContextMenu();
      if (!target) return;
      callBackend("remove_recent_file", target).then(function (res) {
        state.recentFiles = (res && res.recentFiles) || [];
        renderRecentFiles();
      }).catch(function () {});
    });

    dom.sidebarNewFileBtn.addEventListener("click", openNewFileInFolderDialog);
    dom.sidebarRefreshBtn.addEventListener("click", refreshFolderTree);
    dom.sidebarCloseFolderBtn.addEventListener("click", function () {
      state.folderTree = null;
      state.folderPath = "";
      renderFileTree();
      callBackend("close_folder").catch(function () {});
    });
    dom.sidebarOpenFileBtn.addEventListener("click", openFileViaDialog);
    dom.sidebarOpenFolderBtn.addEventListener("click", openFolderViaDialog);
    dom.fileFilterInput.addEventListener("input", function () {
      renderRecentFiles();
      renderFileTree();
    });

    dom.closeNewFileBtn.addEventListener("click", function () { dom.newFileDialog.close(); });
    dom.cancelNewFileBtn.addEventListener("click", function () { dom.newFileDialog.close(); });
    dom.newFileForm.addEventListener("submit", function (e) {
      e.preventDefault();
      var name = dom.newFileNameInput.value.trim();
      if (!name || !state.folderPath) return;
      callBackend("create_file", state.folderPath, name).then(function (res) {
        dom.newFileDialog.close();
        state.recentFiles = res.recentFiles || state.recentFiles;
        loadDocumentObject(res.doc);
        refreshFolderTree();
        showToast("Datei „" + res.doc.name + "“ erstellt.");
      }).catch(function (err) {
        dom.newFileError.textContent = err.message || "Datei konnte nicht erstellt werden.";
        dom.newFileError.hidden = false;
      });
    });

    Array.prototype.forEach.call(document.querySelectorAll(".tb-btn[data-action]"), function (btn) {
      btn.addEventListener("click", function () {
        if (!state.doc || !state.doc.editable) return;
        editorCtrl.applyToolbarAction(btn.getAttribute("data-action"));
      });
    });

    dom.mdEditor.addEventListener("input", function () {
      if (!state.doc) {
        state.doc = {
          path: "",
          name: "Unbenannt.md",
          dir: "",
          type: "markdown",
          icon: "📑",
          editable: true,
          content: ""
        };
        updateHeaderDocInfo();
      }
      setDirty(true);
      updateStatusMetrics();
      schedulePreviewRender();
      scheduleAutoSave();
    });

    dom.mdEditor.addEventListener("scroll", function () {
      if (editorCtrl) {
        syncPreviewToEditorLine(editorCtrl.getTopVisibleLine());
      }
    });

    dom.previewScroll.addEventListener("scroll", syncEditorToPreviewScroll);

    // Interactive Checkboxes & Links inside Preview
    dom.viewerContent.addEventListener("change", function (e) {
      var cb = e.target;
      if (cb && cb.matches('input[type="checkbox"][data-task-line]')) {
        var lineIdx = Number(cb.getAttribute("data-task-line"));
        if (editorCtrl && editorCtrl.toggleTaskLine(lineIdx)) {
          var li = cb.closest("li.task-item");
          if (li) li.classList.toggle("is-checked", cb.checked);
        }
      }
    });

    dom.viewerContent.addEventListener("click", function (e) {
      var link = e.target.closest("a");
      if (!link) return;
      var extHref = link.getAttribute("data-external-href");
      if (extHref) {
        e.preventDefault();
        callBackend("open_external_url", extHref).catch(function () {});
        return;
      }
      var anchorId = link.getAttribute("data-anchor-href");
      if (anchorId) {
        e.preventDefault();
        var target = dom.viewerContent.querySelector("#" + CSS.escape(anchorId));
        if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
        return;
      }
      var localHref = link.getAttribute("data-local-href");
      if (localHref) {
        e.preventDefault();
        var docPath = (state.doc && state.doc.path) || "";
        callBackend("resolve_link", docPath, localHref).then(function (resolvedPath) {
          if (resolvedPath) {
            openFilePath(resolvedPath);
          } else {
            showToast("Verknüpfte Datei nicht gefunden: " + localHref, true);
          }
        }).catch(function () {
          showToast("Verknüpfte Datei konnte nicht geöffnet werden.", true);
        });
      }
    });

    dom.autoSaveCheck.addEventListener("change", function () {
      state.autoSave = Boolean(dom.autoSaveCheck.checked);
      callBackend("update_config", { autoSave: state.autoSave }).catch(function () {});
      if (state.autoSave && state.isDirty && state.doc && state.doc.path) {
        saveDocument(false);
      }
    });

    dom.wideModeCheck.addEventListener("change", function () {
      applyWideMode(dom.wideModeCheck.checked, false);
    });

    dom.scrollSyncCheck.addEventListener("change", function () {
      state.scrollSync = Boolean(dom.scrollSyncCheck.checked);
      callBackend("update_config", { scrollSync: state.scrollSync }).catch(function () {});
    });

    dom.fontDecBtn.addEventListener("click", function () { applyFontSize(state.fontSize - 1, false); });
    dom.fontIncBtn.addEventListener("click", function () { applyFontSize(state.fontSize + 1, false); });

    // Global Keyboard Shortcuts
    document.addEventListener("keydown", function (e) {
      var ctrl = e.ctrlKey || e.metaKey;
      if (ctrl && !e.altKey) {
        var k = e.key.toLowerCase();
        if (k === "s") {
          e.preventDefault();
          saveDocument(e.shiftKey);
          return;
        }
        if (k === "o") {
          e.preventDefault();
          if (e.shiftKey) openFolderViaDialog();
          else openFileViaDialog();
          return;
        }
        if (k === "n") {
          e.preventDefault();
          newDocument();
          return;
        }
        if (k === "f") {
          e.preventDefault();
          openSearchBar();
          return;
        }
        if (k === "1") { e.preventDefault(); setViewMode("editor", false); return; }
        if (k === "2") { e.preventDefault(); setViewMode("split", false); return; }
        if (k === "3") { e.preventDefault(); setViewMode("preview", false); return; }
      }
      if (e.altKey && e.key.toLowerCase() === "s") {
        e.preventDefault();
        setSidebarOpen(!state.sidebarOpen, false);
      }
      if (e.key === "Escape") {
        if (dom.sidebarContextMenu && !dom.sidebarContextMenu.hidden) {
          closeSidebarContextMenu();
        }
        if (!dom.searchBar.hidden) {
          closeSearchBar();
        }
      }
    });

    // Drag & Drop (HTML5 fallback if not intercepted by PyWebView DOM full-path handler)
    var dragDepth = 0;
    document.addEventListener("dragenter", function (e) {
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1) {
        dragDepth++;
        dom.dropOverlay.hidden = false;
      }
    });
    document.addEventListener("dragover", function (e) {
      if (e.dataTransfer && Array.prototype.indexOf.call(e.dataTransfer.types || [], "Files") !== -1) {
        e.preventDefault();
      }
    });
    document.addEventListener("dragleave", function () {
      dragDepth = Math.max(0, dragDepth - 1);
      if (dragDepth === 0) dom.dropOverlay.hidden = true;
    });
    document.addEventListener("drop", function (e) {
      dragDepth = 0;
      dom.dropOverlay.hidden = true;
      var files = e.dataTransfer && e.dataTransfer.files;
      if (!files || !files.length) return;
      e.preventDefault();
      var file = files[0];
      if (file.path) {
        openFilePath(file.path);
        return;
      }
      // Fallback: read dropped text file directly when OS path is not exposed
      var lower = (file.name || "").toLowerCase();
      if (/\.(md|markdown|txt|csv|json|js|css|html|py|yaml|yml|log)$/.test(lower)) {
        confirmUnsavedChanges().then(function (ok) {
          if (!ok) return;
          var reader = new FileReader();
          reader.onload = function () {
            loadDocumentObject({
              path: "",
              name: file.name,
              dir: "",
              type: /\.csv$/.test(lower) ? "csv" : (/\.(md|markdown)$/.test(lower) ? "markdown" : "text"),
              icon: /\.csv$/.test(lower) ? "📊" : (/\.(md|markdown)$/.test(lower) ? "📑" : "📝"),
              editable: true,
              content: String(reader.result || "")
            });
            setDirty(true);
          };
          reader.readAsText(file);
        });
      }
    });

    setupResizers();
  }

  // Exposed hooks for Python host (native drag-drop & self-test)
  global.__MarkdownStudioApp = {
    openFilePath: openFilePath,
    openDemoDocument: openDemoDocument,
    applyTheme: applyTheme,
    setViewMode: setViewMode,
    getStateSummary: function () {
      return {
        isDirty: state.isDirty,
        theme: state.theme,
        viewMode: state.viewMode,
        docName: state.doc ? state.doc.name : null,
        headingsCount: state.headings.length
      };
    }
  };

  function boot() {
    cacheDom();
    editorCtrl = global.EditorController.create(dom.mdEditor, {
      onCursorChange: updateStatusMetrics
    });
    bindEvents();

    function initFromBackend() {
      callBackend("get_initial_state").then(function (init) {
        var cfg = init.config || {};
        state.recentFiles = cfg.recentFiles || [];
        state.autoSave = Boolean(cfg.autoSave);
        state.scrollSync = cfg.scrollSync !== false;
        dom.autoSaveCheck.checked = state.autoSave;
        dom.scrollSyncCheck.checked = state.scrollSync;

        applyTheme(cfg.theme || "system", true);
        applyFontSize(cfg.fontSize || 14, true);
        applyWideMode(Boolean(cfg.wideMode), true);
        setSidebarOpen(cfg.sidebarOpen !== false, true);
        setSidebarTab(cfg.sidebarTab || "files", true);
        setViewMode(cfg.viewMode || "split", true);

        if (init.folderTree) {
          state.folderTree = init.folderTree;
          state.folderPath = init.folderTree.root;
        }
        renderFileTree();
        renderRecentFiles();

        if (init.initialDoc) {
          loadDocumentObject(init.initialDoc);
        } else {
          updateHeaderDocInfo();
          renderWelcome();
        }
      }).catch(function (err) {
        showToast("Initialisierungsfehler: " + (err && err.message ? err.message : err), true);
        renderWelcome();
      });
    }

    if (hasPyWebView()) {
      initFromBackend();
    } else {
      var waited = false;
      global.addEventListener("pywebviewready", function () {
        if (!waited) {
          waited = true;
          initFromBackend();
        }
      });
      setTimeout(function () {
        if (!waited) {
          waited = true;
          initFromBackend();
        }
      }, 250);
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})(window);
