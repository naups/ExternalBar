// ui/bar.js
// Shared UI controller for ExternalBar (used in both Shadow DOM overlay and newtab.html).

(function initExternalBarUI(global) {
  const PREFIX_LABELS = {
    bookmarks: "★ Bookmarks",
    tabs: "⇥ Open Tabs",
    history: "◷ History",
    search: "? Web Search",
    commands: "> Actions",
    bangs: "! Bangs",
  };

  async function copyToClipboard(text) {
    const val = String(text ?? "");
    try {
      await navigator.clipboard.writeText(val);
      return true;
    } catch {
      try {
        const ta = document.createElement("textarea");
        ta.value = val;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand("copy");
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  }

  function getFaviconUrl(pageUrl) {
    try {
      const u = new URL(`chrome-extension://${chrome.runtime.id}/_favicon/`);
      u.searchParams.set("pageUrl", pageUrl);
      u.searchParams.set("size", "32");
      return u.toString();
    } catch {
      return "";
    }
  }

  function createSvgIcon(kind, className = "eb-fallback-icon") {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("class", className);

    const addPath = (d) => {
      const p = document.createElementNS(ns, "path");
      p.setAttribute("d", d);
      svg.appendChild(p);
    };

    if (kind === "search") {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", "11");
      c.setAttribute("cy", "11");
      c.setAttribute("r", "7");
      svg.appendChild(c);
      addPath("m20 20-3.5-3.5");
    } else if (kind === "settings") {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", "12");
      c.setAttribute("cy", "12");
      c.setAttribute("r", "3");
      svg.appendChild(c);
      addPath(
        "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
      );
    } else if (kind === "calc") {
      addPath("M6 4h12a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z");
      addPath("M8 8h8M8 13h2M12 13h2M16 13h0M8 17h2M12 17h2M16 17h0");
    } else if (kind === "bolt") {
      addPath("M13 2 4 14h7l-1 8 10-12h-7l0-8z");
    } else if (kind === "clock") {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", "12");
      c.setAttribute("cy", "12");
      c.setAttribute("r", "9");
      svg.appendChild(c);
      addPath("M12 7v5l3 2");
    } else if (kind === "bang") {
      addPath("M12 5v9M12 18.5v.5");
    } else {
      const c = document.createElementNS(ns, "circle");
      c.setAttribute("cx", "12");
      c.setAttribute("cy", "12");
      c.setAttribute("r", "9");
      svg.appendChild(c);
      addPath("M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 0 0 18M12 3a14.5 14.5 0 0 1 0 18");
    }
    return svg;
  }

  function renderHighlighted(container, segments) {
    container.textContent = "";
    if (!Array.isArray(segments) || !segments.length) return;
    for (const seg of segments) {
      if (seg.match) {
        const mark = document.createElement("mark");
        mark.className = "eb-hl";
        mark.textContent = seg.text;
        container.appendChild(mark);
      } else {
        container.appendChild(document.createTextNode(seg.text));
      }
    }
  }

  function mountExternalBar({
    container,
    isStandaloneNewTab = false,
    defaultDisposition = "NEW_TAB",
    onClose = () => {},
  }) {
    let disposition = defaultDisposition;
    let items = [];
    let renderedQuery = null;
    let typedQuery = "";
    let previewedUrl = null;
    let selectInitialActive = false;
    let initialUrlSnapshot = "";
    let selectedIndex = -1;
    let requestCounter = 0;
    let debounceTimer = null;
    let toastTimer = null;
    let settings = {
      interceptCtrlT: true,
      backdropBlur: true,
      currencyRates: true,
      customBangs: [],
    };

    const backdrop = document.createElement("div");
    backdrop.className = isStandaloneNewTab
      ? "eb-backdrop is-newtab-page"
      : "eb-backdrop is-blurred";

    const modal = document.createElement("div");
    modal.className = "eb-modal";
    modal.setAttribute("role", "dialog");
    modal.setAttribute("aria-label", "ExternalBar");

    const inputRow = document.createElement("div");
    inputRow.className = "eb-input-row";
    inputRow.appendChild(createSvgIcon("search", "eb-search-icon"));

    const prefixPill = document.createElement("span");
    prefixPill.className = "eb-prefix-pill";
    prefixPill.hidden = true;
    inputRow.appendChild(prefixPill);

    const input = document.createElement("input");
    input.type = "text";
    input.className = "eb-input";
    input.placeholder = "Search or enter address...";
    input.autocomplete = "off";
    input.autocapitalize = "off";
    input.spellcheck = false;
    inputRow.appendChild(input);

    const modeTag = document.createElement("span");
    modeTag.className = "eb-mode-tag";
    inputRow.appendChild(modeTag);

    const gearBtn = document.createElement("button");
    gearBtn.type = "button";
    gearBtn.className = "eb-gear-btn";
    gearBtn.title = "Pengaturan ExternalBar";
    gearBtn.setAttribute("aria-expanded", "false");
    gearBtn.appendChild(createSvgIcon("settings", "eb-fallback-icon"));
    inputRow.appendChild(gearBtn);

    const listEl = document.createElement("ul");
    listEl.className = "eb-list";
    listEl.setAttribute("role", "listbox");

    const emptyEl = document.createElement("div");
    emptyEl.className = "eb-empty";
    emptyEl.hidden = true;
    emptyEl.textContent = "Tidak ada hasil lokal yang cocok.";

    const settingsEl = document.createElement("div");
    settingsEl.className = "eb-settings";
    settingsEl.hidden = true;

    const ctrlTRow = document.createElement("div");
    ctrlTRow.className = "eb-setting-row";
    const ctrlTLabel = document.createElement("label");
    ctrlTLabel.textContent = "Intersepsi Ctrl+T menjadi Overlay di halaman aktif (Zen Mode)";
    const ctrlTCheck = document.createElement("input");
    ctrlTCheck.type = "checkbox";
    ctrlTLabel.prepend(ctrlTCheck);
    ctrlTCheck.style.marginRight = "8px";
    ctrlTRow.appendChild(ctrlTLabel);

    const blurRow = document.createElement("div");
    blurRow.className = "eb-setting-row";
    const blurLabel = document.createElement("label");
    blurLabel.textContent = "Efek kaca Backdrop Blur pada overlay";
    const blurCheck = document.createElement("input");
    blurCheck.type = "checkbox";
    blurLabel.prepend(blurCheck);
    blurCheck.style.marginRight = "8px";
    blurRow.appendChild(blurLabel);

    const fxRow = document.createElement("div");
    fxRow.className = "eb-setting-row";
    const fxLabel = document.createElement("label");
    fxLabel.textContent = "Konversi kurs mata uang otomatis (cache 6 jam)";
    const fxCheck = document.createElement("input");
    fxCheck.type = "checkbox";
    fxLabel.prepend(fxCheck);
    fxCheck.style.marginRight = "8px";
    fxRow.appendChild(fxLabel);

    const bangSection = document.createElement("div");
    bangSection.className = "eb-bang-section";
    const bangTitle = document.createElement("div");
    bangTitle.className = "eb-bang-title";
    bangTitle.textContent = "Custom Search Bangs (!alias kata)";
    const bangListEl = document.createElement("div");
    bangListEl.className = "eb-bang-list";

    const bangForm = document.createElement("div");
    bangForm.className = "eb-bang-form";
    const bangTrigInput = document.createElement("input");
    bangTrigInput.type = "text";
    bangTrigInput.className = "eb-bang-input is-trig";
    bangTrigInput.placeholder = "yt / docs";
    const bangNameInput = document.createElement("input");
    bangNameInput.type = "text";
    bangNameInput.className = "eb-bang-input is-name";
    bangNameInput.placeholder = "Nama";
    const bangTplInput = document.createElement("input");
    bangTplInput.type = "text";
    bangTplInput.className = "eb-bang-input is-tpl";
    bangTplInput.placeholder = "https://site.com/search?q=%s";
    const bangAddBtn = document.createElement("button");
    bangAddBtn.type = "button";
    bangAddBtn.className = "eb-mini-btn";
    bangAddBtn.textContent = "Tambah";
    bangForm.append(bangTrigInput, bangNameInput, bangTplInput, bangAddBtn);
    bangSection.append(bangTitle, bangListEl, bangForm);

    const shortcutNote = document.createElement("div");
    shortcutNote.className = "eb-shortcut-note";
    shortcutNote.textContent =
      "Agar Alt+D menggantikan Omnibox bawaan di Brave: hapus Alt+D dari 'Focus address bar' di Shortcuts sistem Brave, lalu set Alt+D untuk 'Open Current Tab Bar' di Shortcuts Ekstensi.";

    const shortcutActions = document.createElement("div");
    shortcutActions.className = "eb-shortcut-actions";

    const makeCopyBtn = (label, urlToCopy) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "eb-mini-btn";
      btn.textContent = label;
      btn.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(urlToCopy);
          showToast(`Tersalin: ${urlToCopy}`);
        } catch {
          showToast(urlToCopy);
        }
      });
      return btn;
    };

    shortcutActions.appendChild(
      makeCopyBtn("Copy brave://settings/system/shortcuts", "brave://settings/system/shortcuts")
    );
    shortcutActions.appendChild(
      makeCopyBtn("Copy brave://extensions/shortcuts", "brave://extensions/shortcuts")
    );
    shortcutNote.appendChild(shortcutActions);

    settingsEl.append(ctrlTRow, blurRow, fxRow, bangSection, shortcutNote);

    const footer = document.createElement("div");
    footer.className = "eb-footer";
    const hints = document.createElement("div");
    hints.className = "eb-shortcuts-hint";
    hints.innerHTML =
      '<span><kbd class="eb-kbd">↑↓</kbd> Pilih</span>' +
      '<span><kbd class="eb-kbd">Enter</kbd> Buka/Salin</span>' +
      '<span><kbd class="eb-kbd">&gt;</kbd> Actions</span>' +
      '<span><kbd class="eb-kbd">!</kbd> Bangs</span>' +
      '<span><kbd class="eb-kbd">*</kbd> <kbd class="eb-kbd">%</kbd> <kbd class="eb-kbd">^</kbd> <kbd class="eb-kbd">?</kbd> Filter</span>';
    const toastEl = document.createElement("span");
    toastEl.className = "eb-toast";
    footer.append(hints, toastEl);

    modal.append(inputRow, listEl, emptyEl, settingsEl, footer);
    backdrop.appendChild(modal);
    container.appendChild(backdrop);

    function showToast(msg) {
      toastEl.textContent = msg;
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        toastEl.textContent = "";
      }, 2200);
    }

    function renderCustomBangs() {
      bangListEl.textContent = "";
      const list = Array.isArray(settings.customBangs) ? settings.customBangs : [];
      if (!list.length) {
        const emptyNote = document.createElement("span");
        emptyNote.style.fontSize = "11px";
        emptyNote.style.color = "var(--eb-muted)";
        emptyNote.textContent = "Bawaan aktif: !yt, !gh, !w, !wid, !rd, !g, !mdn, !npm, !maps, !tr";
        bangListEl.appendChild(emptyNote);
        return;
      }
      list.forEach((b, idx) => {
        const chip = document.createElement("span");
        chip.className = "eb-bang-chip";
        chip.textContent = `!${b.trigger} (${b.name})`;
        const del = document.createElement("button");
        del.type = "button";
        del.className = "eb-bang-del";
        del.textContent = "×";
        del.title = "Hapus Bang";
        del.addEventListener("click", () => {
          settings.customBangs = settings.customBangs.filter((_, i) => i !== idx);
          renderCustomBangs();
          chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
          showToast("Bang dihapus");
        });
        chip.appendChild(del);
        bangListEl.appendChild(chip);
      });
    }

    function applySettingsUI() {
      ctrlTCheck.checked = Boolean(settings.interceptCtrlT);
      blurCheck.checked = Boolean(settings.backdropBlur);
      fxCheck.checked = settings.currencyRates !== false;
      renderCustomBangs();
      if (!isStandaloneNewTab) {
        backdrop.classList.toggle("is-blurred", Boolean(settings.backdropBlur));
        backdrop.classList.toggle("is-clear", !settings.backdropBlur);
      }
      modeTag.textContent = isStandaloneNewTab
        ? "New Tab"
        : disposition === "CURRENT_TAB"
          ? "Current Tab"
          : "New Tab";
    }

    async function loadSettings() {
      try {
        const res = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
        if (res?.settings) {
          settings = { ...settings, ...res.settings };
          applySettingsUI();
        }
      } catch {
        applySettingsUI();
      }
    }

    ctrlTCheck.addEventListener("change", () => {
      settings.interceptCtrlT = ctrlTCheck.checked;
      chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
      showToast("Pengaturan tersimpan");
    });

    blurCheck.addEventListener("change", () => {
      settings.backdropBlur = blurCheck.checked;
      applySettingsUI();
      chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
      showToast("Pengaturan tersimpan");
    });

    fxCheck.addEventListener("change", () => {
      settings.currencyRates = fxCheck.checked;
      chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
      showToast("Pengaturan tersimpan");
    });

    bangAddBtn.addEventListener("click", () => {
      const trig = bangTrigInput.value.replace(/^!/, "").trim().toLowerCase();
      const tpl = bangTplInput.value.trim();
      const name = bangNameInput.value.trim() || trig.toUpperCase();
      if (!trig || !tpl) {
        showToast("Isi alias dan URL %s");
        return;
      }
      const next = Array.isArray(settings.customBangs) ? [...settings.customBangs] : [];
      const existingIdx = next.findIndex((b) => b.trigger === trig);
      const entry = { trigger: trig, name, urlTemplate: tpl.includes("%s") ? tpl : `${tpl}%s` };
      if (existingIdx >= 0) next[existingIdx] = entry;
      else next.push(entry);
      settings.customBangs = next;
      bangTrigInput.value = "";
      bangNameInput.value = "";
      bangTplInput.value = "";
      renderCustomBangs();
      chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings });
      showToast(`Bang !${trig} disimpan`);
    });

    gearBtn.addEventListener("click", () => {
      const nextOpen = settingsEl.hidden;
      settingsEl.hidden = !nextOpen;
      gearBtn.setAttribute("aria-expanded", String(nextOpen));
      input.focus();
    });

    backdrop.addEventListener("mousedown", (e) => {
      if (e.target === backdrop && !isStandaloneNewTab) {
        onClose();
      }
    });

    function renderList(parsedMode = "all") {
      if (PREFIX_LABELS[parsedMode]) {
        prefixPill.textContent = PREFIX_LABELS[parsedMode];
        prefixPill.hidden = false;
      } else {
        prefixPill.hidden = true;
      }

      listEl.textContent = "";
      if (!items.length) {
        emptyEl.hidden = false;
        return;
      }
      emptyEl.hidden = true;

      items.forEach((item, idx) => {
        const li = document.createElement("li");
        li.className = "eb-item" + (idx === selectedIndex ? " is-selected" : "");
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(idx === selectedIndex));

        const iconWrap = document.createElement("div");
        iconWrap.className = "eb-icon-wrap";

        if (item.swatchColor) {
          const swatch = document.createElement("span");
          swatch.className = "eb-color-swatch";
          swatch.style.background = item.swatchColor;
          iconWrap.appendChild(swatch);
        } else if (item.type === "search") {
          iconWrap.appendChild(createSvgIcon("search"));
        } else if (item.type === "tool") {
          iconWrap.appendChild(createSvgIcon(item.toolKind === "time" ? "clock" : "calc"));
        } else if (item.type === "action" || item.type === "command-hint") {
          iconWrap.appendChild(createSvgIcon("bolt"));
        } else if (item.type === "bang" || item.type === "bang-hint") {
          iconWrap.appendChild(createSvgIcon("bang"));
        } else if (item.url) {
          const img = document.createElement("img");
          img.className = "eb-favicon";
          img.src = getFaviconUrl(item.url);
          img.alt = "";
          img.addEventListener("error", () => {
            img.replaceWith(createSvgIcon("globe"));
          });
          iconWrap.appendChild(img);

          if (item.isBookmark) {
            const star = document.createElement("span");
            star.className = "eb-star-badge";
            star.textContent = "★";
            iconWrap.appendChild(star);
          }
        } else {
          iconWrap.appendChild(createSvgIcon("globe"));
        }

        const mainText = document.createElement("div");
        mainText.className = "eb-main-text";

        if (item.isBookmark && !item.isTab) {
          const bmLabel = document.createElement("span");
          bmLabel.className = "eb-bm-label";
          bmLabel.textContent = "Bookmark";
          mainText.appendChild(bmLabel);
        }

        const titleSpan = document.createElement("span");
        titleSpan.className = "eb-title";
        if (item.titleSegments) {
          renderHighlighted(titleSpan, item.titleSegments);
        } else {
          titleSpan.textContent = item.title || item.url || "";
        }
        mainText.appendChild(titleSpan);

        if (item.displayUrl) {
          const sep = document.createElement("span");
          sep.className = "eb-sep";
          sep.textContent = "—";

          const urlSpan = document.createElement("span");
          urlSpan.className = "eb-url";
          if (item.urlSegments && item.type !== "search") {
            renderHighlighted(urlSpan, item.urlSegments);
          } else {
            urlSpan.textContent = item.displayUrl;
          }
          mainText.append(sep, urlSpan);
        }

        const rightMeta = document.createElement("div");
        rightMeta.className = "eb-right-meta";

        if (item.isTab) {
          const sw = document.createElement("span");
          sw.className = "eb-switch-badge";
          sw.textContent = "Switch to Tab →";
          rightMeta.appendChild(sw);
        } else if (item.isClosedTab) {
          const ct = document.createElement("span");
          ct.className = "eb-pill-badge";
          ct.textContent = "Closed Tab ↺";
          rightMeta.appendChild(ct);
        } else if (item.badge) {
          const badge = document.createElement("span");
          badge.className = "eb-pill-badge";
          badge.textContent = item.badge;
          rightMeta.appendChild(badge);
        } else if (item.url && item.visitCount > 0 && !item.isBookmark) {
          const delHint = document.createElement("span");
          delHint.className = "eb-del-hint";
          delHint.textContent = "Shift+Del";
          rightMeta.appendChild(delHint);
        }

        li.append(iconWrap, mainText, rightMeta);

        li.addEventListener("mousemove", () => {
          selectInitialActive = false;
          if (selectedIndex !== idx) {
            selectedIndex = idx;
            updateSelectionOnly();
          }
        });

        li.addEventListener("click", (e) => {
          e.preventDefault();
          selectedIndex = idx;
          executeSelection(e.altKey || e.ctrlKey || e.metaKey, { forceItemIndex: idx });
        });

        listEl.appendChild(li);
      });
    }

    function updateSelectionOnly() {
      const children = listEl.children;
      for (let i = 0; i < children.length; i++) {
        const active = i === selectedIndex;
        children[i].classList.toggle("is-selected", active);
        children[i].setAttribute("aria-selected", String(active));
        if (active) {
          children[i].scrollIntoView({ block: "nearest" });
        }
      }
    }

    function previewSelectionInInput() {
      const item = selectedIndex >= 0 ? items[selectedIndex] : null;
      if (
        item?.url &&
        item.type !== "bang" &&
        item.type !== "action" &&
        item.type !== "tool"
      ) {
        previewedUrl = item.url;
        input.value = item.url;
        const end = item.url.length;
        input.setSelectionRange(end, end);
      } else {
        previewedUrl = null;
        input.value = typedQuery;
        const end = typedQuery.length;
        input.setSelectionRange(end, end);
      }
    }

    async function refreshQuery(preserveIndex = false) {
      const inputSnapshot = input.value;
      const queryToSend =
        selectInitialActive && inputSnapshot === initialUrlSnapshot ? "" : inputSnapshot;
      const reqId = ++requestCounter;
      try {
        const res = await chrome.runtime.sendMessage({
          type: "QUERY_PLACES",
          rawQuery: queryToSend,
          disposition,
          isStandaloneNewTab,
        });
        if (reqId !== requestCounter || !res || input.value !== inputSnapshot) return;
        items = res.items || [];
        renderedQuery = inputSnapshot;
        if (selectInitialActive && inputSnapshot === initialUrlSnapshot) {
          selectedIndex = -1;
        } else if (preserveIndex) {
          selectedIndex = Math.min(
            Math.max(0, selectedIndex),
            Math.max(0, items.length - 1)
          );
        } else {
          selectedIndex = 0;
        }
        renderList(res.mode || "all");
      } catch {
        // Ignore transient extension reload errors
      }
    }

    async function handleClientItem(chosen, effectiveDisposition) {
      if (chosen.clientAction === "EYEDROPPER") {
        if (typeof window.EyeDropper !== "function") {
          showToast("Eyedropper hanya tersedia di HTTPS / New Tab");
          return true;
        }
        const wasStandalone = isStandaloneNewTab;
        if (!wasStandalone) backdrop.hidden = true;
        try {
          const picker = new window.EyeDropper();
          const { sRGBHex } = await picker.open();
          await copyToClipboard(sRGBHex);
          backdrop.hidden = false;
          input.value = sRGBHex;
          typedQuery = sRGBHex;
          previewedUrl = null;
          selectInitialActive = false;
          input.focus({ preventScroll: true });
          input.setSelectionRange(sRGBHex.length, sRGBHex.length);
          showToast(`Tersalin: ${sRGBHex}`);
          void refreshQuery(false);
        } catch (err) {
          backdrop.hidden = false;
          input.focus({ preventScroll: true });
          if (err?.name !== "AbortError") {
            showToast("Gagal membuka Eyedropper di halaman ini");
          }
        }
        return true;
      }

      if (chosen.type === "bang-hint" || chosen.type === "command-hint") {
        input.value = chosen.fillText;
        typedQuery = chosen.fillText;
        previewedUrl = null;
        selectInitialActive = false;
        input.focus({ preventScroll: true });
        input.setSelectionRange(chosen.fillText.length, chosen.fillText.length);
        void refreshQuery(false);
        return true;
      }

      if (chosen.type === "tool") {
        const val = String(chosen.copyValue ?? "");
        await copyToClipboard(val);
        if (chosen.keepOpenAndReplace) {
          input.value = val;
          typedQuery = val;
          previewedUrl = null;
          selectInitialActive = false;
          input.focus({ preventScroll: true });
          input.setSelectionRange(val.length, val.length);
          showToast(`Tersalin: ${val}`);
          void refreshQuery(false);
          return true;
        }
        const shortVal = val.length > 24 ? `${val.slice(0, 23)}…` : val;
        showToast(`Tersalin: ${shortVal}`);
        if (!isStandaloneNewTab) {
          setTimeout(() => onClose({ navigating: false }), 420);
        }
        return true;
      }

      if (chosen.type === "action") {
        const res = await chrome.runtime.sendMessage({
          type: "EXECUTE_ACTION",
          actionId: chosen.actionId,
          targetUrl: chosen.targetUrl,
          disposition: effectiveDisposition,
        });
        if (res?.toast && !res?.ok) {
          showToast(res.toast);
          return true;
        }
        onClose({ navigating: true });
        return true;
      }

      return false;
    }

    async function executeSelection(invertDisposition = false, { forceItemIndex = null } = {}) {
      clearTimeout(debounceTimer);
      ++requestCounter;

      const currentRaw = input.value;
      const rawVal = currentRaw.trim();
      const effectiveDisposition = invertDisposition
        ? disposition === "CURRENT_TAB"
          ? "NEW_TAB"
          : "CURRENT_TAB"
        : disposition;

      const isPreviewMatch =
        previewedUrl !== null &&
        currentRaw === previewedUrl &&
        selectedIndex >= 0 &&
        items[selectedIndex]?.url === previewedUrl;
      const isFresh = renderedQuery === currentRaw || isPreviewMatch;

      let chosen = null;
      if (forceItemIndex !== null && items[forceItemIndex]) {
        chosen = items[forceItemIndex];
      } else if (
        !(selectInitialActive && currentRaw === initialUrlSnapshot && selectedIndex === -1) &&
        isFresh &&
        selectedIndex >= 0 &&
        items[selectedIndex]
      ) {
        chosen = items[selectedIndex];
      }

      if (chosen) {
        const handled = await handleClientItem(chosen, effectiveDisposition);
        if (handled) return;

        onClose({ navigating: true });
        await chrome.runtime.sendMessage({
          type: "EXECUTE_ITEM",
          item: chosen,
          disposition: effectiveDisposition,
          forceDuplicateTab: invertDisposition && chosen.isTab,
          closeCallerTab:
            isStandaloneNewTab && (chosen.isTab || chosen.isClosedTab) && !invertDisposition,
        });
        return;
      }

      if (!rawVal) return;

      if (selectInitialActive && currentRaw === initialUrlSnapshot && selectedIndex === -1) {
        onClose({ navigating: true });
        await chrome.runtime.sendMessage({
          type: "EXECUTE_RAW_INPUT",
          rawInput: rawVal,
          disposition: effectiveDisposition,
        });
        return;
      }

      const res = await chrome.runtime.sendMessage({
        type: "RESOLVE_AND_EXECUTE",
        rawQuery: currentRaw,
        disposition: effectiveDisposition,
        isStandaloneNewTab,
        forceDuplicateTab: invertDisposition,
        closeCallerTab: isStandaloneNewTab && !invertDisposition,
      });
      if (res?.clientItem) {
        await handleClientItem(res.clientItem, effectiveDisposition);
        return;
      }
      onClose({ navigating: true });
    }

    async function deleteSelectedHistory() {
      const chosen = items[selectedIndex];
      if (
        !chosen?.url ||
        ["search", "url", "tool", "action", "bang", "bang-hint", "command-hint", "closed-tab"].includes(
          chosen.type
        )
      ) {
        return;
      }

      const res = await chrome.runtime.sendMessage({
        type: "DELETE_HISTORY_URL",
        url: chosen.url,
      });
      if (res?.ok) {
        if (previewedUrl !== null) {
          input.value = typedQuery;
          previewedUrl = null;
        }
        showToast("Dihapus dari history");
        await refreshQuery(true);
      }
    }

    input.addEventListener("input", () => {
      selectInitialActive = false;
      previewedUrl = null;
      typedQuery = input.value;
      clearTimeout(debounceTimer);
      if (!input.value.trim()) {
        void refreshQuery(false);
      } else {
        debounceTimer = setTimeout(() => {
          void refreshQuery(false);
        }, 16);
      }
    });

    backdrop.addEventListener(
      "keydown",
      (e) => {
        // Prevent host webpage shortcuts (e.g. YouTube 'f', 't', 'c', 'k', '0-9') from firing
        e.stopPropagation();

        if (e.key === "Escape") {
          e.preventDefault();
          if (!settingsEl.hidden) {
            settingsEl.hidden = true;
            gearBtn.setAttribute("aria-expanded", "false");
            return;
          }
          onClose({ cancelled: true });
          return;
        }

        if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
          if (items.length > 0) {
            e.preventDefault();
            selectInitialActive = false;
            selectedIndex = (selectedIndex + 1) % items.length;
            updateSelectionOnly();
            previewSelectionInInput();
          }
          return;
        }

        if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
          if (items.length > 0) {
            e.preventDefault();
            selectInitialActive = false;
            selectedIndex =
              selectedIndex <= 0 ? items.length - 1 : (selectedIndex - 1) % items.length;
            updateSelectionOnly();
            previewSelectionInInput();
          }
          return;
        }

        if (e.shiftKey && (e.key === "Delete" || e.key === "Backspace")) {
          const chosen = items[selectedIndex];
          if (chosen?.url && chosen.type !== "search" && chosen.type !== "url") {
            e.preventDefault();
            deleteSelectedHistory();
            return;
          }
        }

        if (e.key === "Enter") {
          e.preventDefault();
          executeSelection(e.altKey || e.ctrlKey || e.metaKey);
        }
      },
      true
    );

    for (const evtName of ["keyup", "keypress"]) {
      backdrop.addEventListener(evtName, (e) => e.stopPropagation(), true);
    }

    function open({
      nextDisposition = defaultDisposition,
      initialValue = "",
      selectInitial = false,
    } = {}) {
      clearTimeout(debounceTimer);
      ++requestCounter;

      items = [];
      renderedQuery = null;
      typedQuery = initialValue;
      previewedUrl = null;
      selectedIndex = -1;
      listEl.textContent = "";
      emptyEl.hidden = true;

      disposition = nextDisposition;
      selectInitialActive = Boolean(selectInitial && initialValue);
      initialUrlSnapshot = initialValue;

      settingsEl.hidden = true;
      gearBtn.setAttribute("aria-expanded", "false");
      applySettingsUI();
      backdrop.hidden = false;

      input.value = initialValue;
      input.focus({ preventScroll: true });
      if (selectInitialActive) {
        input.select();
      }

      requestAnimationFrame(() => {
        if (isVisible() && document.activeElement !== input) {
          input.focus({ preventScroll: true });
        }
      });

      void refreshQuery(false);
    }

    function hide() {
      clearTimeout(debounceTimer);
      ++requestCounter;
      previewedUrl = null;
      backdrop.hidden = true;
    }

    function isVisible() {
      return !backdrop.hidden;
    }

    function focusInput() {
      input.focus({ preventScroll: true });
    }

    applySettingsUI();
    void loadSettings();
    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes.settings?.newValue) {
          settings = { ...settings, ...changes.settings.newValue };
          applySettingsUI();
        }
      });
    }

    return { open, hide, isVisible, focusInput, input };
  }

  global.ExternalBarUI = { mountExternalBar };
})(globalThis);
