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

  const MAX_FAILED_FAVICONS = 500;
  const failedFavicons = new Set();

  function markFaviconFailed(src) {
    if (!src) return;
    if (failedFavicons.size >= MAX_FAILED_FAVICONS) {
      const oldest = failedFavicons.values().next().value;
      if (oldest !== undefined) failedFavicons.delete(oldest);
    }
    failedFavicons.add(src);
  }

  async function copyToClipboard(text, container = document.body) {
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
        const target = container?.isConnected ? container : document.body;
        target.appendChild(ta);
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
      const u = new URL(chrome.runtime.getURL("_favicon/"));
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

    const addEl = (tag, attrs) => {
      const el = document.createElementNS(ns, tag);
      for (const [k, v] of Object.entries(attrs)) {
        el.setAttribute(k, String(v));
      }
      svg.appendChild(el);
      return el;
    };
    const addPath = (d, extra = {}) => addEl("path", { d, ...extra });

    switch (kind) {
      case "brand-gh":
        svg.setAttribute("stroke", "none");
        addPath(
          "M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.69-1.28-1.69-1.05-.72.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.77 2.7 1.26 3.36.96.1-.75.4-1.26.73-1.55-2.56-.29-5.25-1.28-5.25-5.69 0-1.26.45-2.29 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 0 1 5.79 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.26 5.68.41.35.78 1.05.78 2.12 0 1.53-.01 2.77-.01 3.14 0 .31.21.68.8.56A11.51 11.51 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5z",
          { fill: "currentColor" }
        );
        break;
      case "brand-yt":
        svg.setAttribute("stroke", "none");
        addEl("rect", { x: 2, y: 5, width: 20, height: 14, rx: 4, fill: "#FF0000" });
        addPath("M10 9l6 3-6 3z", { fill: "#FFFFFF" });
        break;
      case "brand-wiki":
        svg.setAttribute("stroke", "none");
        addPath(
          "M2.5 6h3.4l2.7 8.4L11.2 6h1.6l2.6 8.4L18.1 6h3.4l-.8 1.5h-.9L16 18.5h-1.4L12 10.9 9.4 18.5H8L4.2 7.5h-.9L2.5 6z",
          { fill: "currentColor" }
        );
        break;
      case "brand-reddit":
        svg.setAttribute("stroke", "none");
        addEl("circle", { cx: 12, cy: 12, r: 10, fill: "#FF4500" });
        addEl("ellipse", { cx: 12, cy: 13.5, rx: 5.5, ry: 3.9, fill: "#FFFFFF" });
        addEl("circle", { cx: 7.2, cy: 11.2, r: 1.3, fill: "#FFFFFF" });
        addEl("circle", { cx: 16.8, cy: 11.2, r: 1.3, fill: "#FFFFFF" });
        addPath("M12 9.6l1.3-3.5 2.6.6", {
          stroke: "#FFFFFF",
          "stroke-width": "1.5",
          fill: "none",
        });
        addEl("circle", { cx: 16.5, cy: 6.9, r: 1.1, fill: "#FFFFFF" });
        addEl("circle", { cx: 9.8, cy: 13, r: 0.9, fill: "#FF4500" });
        addEl("circle", { cx: 14.2, cy: 13, r: 0.9, fill: "#FF4500" });
        addPath("M9.8 15.3c1.3.9 3.1.9 4.4 0", {
          stroke: "#FF4500",
          "stroke-width": "1.2",
          fill: "none",
        });
        break;
      case "brand-google":
        svg.setAttribute("stroke", "none");
        addPath(
          "M21.6 12.2c0-.7-.1-1.4-.2-2H12v3.8h5.4c-.2 1.2-1 2.3-2 3v2.5h3.2c1.9-1.7 3-4.3 3-7.3z",
          { fill: "#4285F4" }
        );
        addPath(
          "M12 22c2.7 0 5-.9 6.6-2.5l-3.2-2.5c-.9.6-2 1-3.4 1-2.6 0-4.9-1.8-5.7-4.2H3v2.6A10 10 0 0 0 12 22z",
          { fill: "#34A853" }
        );
        addPath(
          "M6.3 13.8A6 6 0 0 1 6 12c0-.6.1-1.2.3-1.8V7.6H3A10 10 0 0 0 2 12c0 1.6.4 3.1 1 4.4l3.3-2.6z",
          { fill: "#FBBC05" }
        );
        addPath(
          "M12 6c1.5 0 2.8.5 3.8 1.5l2.8-2.8C17 3.1 14.7 2 12 2A10 10 0 0 0 3 7.6l3.3 2.6C7.1 7.8 9.4 6 12 6z",
          { fill: "#EA4335" }
        );
        break;
      case "brand-mdn":
        svg.setAttribute("stroke", "none");
        addEl("rect", { x: 2.5, y: 2.5, width: 19, height: 19, rx: 4, fill: "#2563EB" });
        addPath("M6.5 17V7h2.3l3.2 4.8L15.2 7h2.3v10h-2.1v-6.2l-3 4.3h-.8l-3-4.3V17H6.5z", {
          fill: "#FFFFFF",
        });
        break;
      case "brand-npm":
        svg.setAttribute("stroke", "none");
        addEl("rect", { x: 2.5, y: 2.5, width: 19, height: 19, rx: 3.5, fill: "#CB3837" });
        addPath("M7.2 17.2V6.8h9.6v10.4h-2.8V9.6h-4v7.6H7.2z", { fill: "#FFFFFF" });
        break;
      case "brand-maps":
        svg.setAttribute("stroke", "none");
        addPath(
          "M12 2a7 7 0 0 0-7 7c0 5.25 7 13 7 13s7-7.75 7-13a7 7 0 0 0-7-7z",
          { fill: "#EA4335" }
        );
        addEl("circle", { cx: 12, cy: 9, r: 2.8, fill: "#FFFFFF" });
        break;
      case "brand-translate":
        svg.setAttribute("stroke", "none");
        addEl("rect", { x: 2.5, y: 2.5, width: 19, height: 19, rx: 4, fill: "#2563EB" });
        addPath("M7 15.5l2.5-7h1.4l2.5 7h-1.4l-.5-1.6H8.9l-.5 1.6H7zm2.3-2.8h1.8l-.9-2.8-.9 2.8z", {
          fill: "#FFFFFF",
        });
        addPath("M14 9h4.5M16.2 7.5V9c0 2.5-1.2 4.5-2.7 5.5M14.8 11.2c.7 1.3 1.8 2.4 3.2 3.1", {
          stroke: "#FFFFFF",
          "stroke-width": "1.3",
          fill: "none",
        });
        break;
      case "search":
        addEl("circle", { cx: 11, cy: 11, r: 7 });
        addPath("m20 20-3.5-3.5");
        break;
      case "settings":
        addEl("circle", { cx: 12, cy: 12, r: 3 });
        addPath(
          "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        );
        break;
      case "calc":
        addEl("rect", { x: 4, y: 3, width: 16, height: 18, rx: 2 });
        addPath("M8 7h8M8 12h2M12 12h2M16 12h.01M8 16h2M12 16h2M16 16h.01");
        break;
      case "convert":
        addPath("M16 3l4 4-4 4M20 7H4M8 21l-4-4 4-4M4 17h16");
        break;
      case "currency":
        addPath("M12 2v20M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6");
        break;
      case "eyedropper":
        addPath(
          "m2 22 1-1h3l9-9M3 21v-3l9-9M15 6l3.4-3.4a2.1 2.1 0 1 1 3 3L18 9l.4.4a2.1 2.1 0 1 1-3 3l-3.8-3.8a2.1 2.1 0 1 1 3-3L15 6z"
        );
        break;
      case "volume-off":
        addPath("M11 5L6 9H2v6h4l5 4V5zM22 9l-6 6M16 9l6 6");
        break;
      case "volume-on":
        addPath("M11 5L6 9H2v6h4l5 4V5zM15.54 8.46a5 5 0 0 1 0 7.07M19.07 4.93a10 10 0 0 1 0 14.14");
        break;
      case "pin":
        addPath("M12 17v5M9 10.76a2 2 0 0 1-1.11 1.79l-1.78.9A2 2 0 0 0 5 15.24V16h14v-.76a2 2 0 0 0-1.11-1.79l-1.78-.9A2 2 0 0 1 15 10.76V6a1 1 0 0 1 1-1h.5V3h-9v2H8a1 1 0 0 1 1 1v4.76z");
        break;
      case "duplicate":
        addEl("rect", { x: 8, y: 8, width: 13, height: 13, rx: 2 });
        addPath("M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");
        break;
      case "undo":
        addPath("M3 7v6h6M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13");
        break;
      case "copy":
        addEl("rect", { x: 9, y: 9, width: 12, height: 12, rx: 2 });
        addPath("M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1");
        break;
      case "markdown":
        addEl("rect", { x: 3, y: 5, width: 18, height: 14, rx: 2 });
        addPath("M7 15V9l2.5 3L12 9v6M17 15v-4m0 4-1.5-1.5M17 15l1.5-1.5");
        break;
      case "bookmark":
        addPath("M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z");
        break;
      case "bookmark-filled":
        addPath("M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z", {
          fill: "currentColor",
        });
        break;
      case "incognito":
        addPath("M3 11h18M6 11l1.5-5.5a2 2 0 0 1 2-1.5h5a2 2 0 0 1 2 1.5L18 11");
        addEl("circle", { cx: 8, cy: 16.5, r: 2.5 });
        addEl("circle", { cx: 16, cy: 16.5, r: 2.5 });
        addPath("M10.5 16.5h3");
        break;
      case "refresh":
        addPath("M21 12a9 9 0 1 1-2.64-6.36M21 3v6h-6");
        break;
      case "close":
        addEl("circle", { cx: 12, cy: 12, r: 9 });
        addPath("m15 9-6 6M9 9l6 6");
        break;
      case "close-others":
        addPath("M4 7h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V9a2 2 0 0 1 2-2z");
        addPath("M8 3h11a2 2 0 0 1 2 2v11M12 11l-5 5M7 11l5 5");
        break;
      case "fingerprint":
        addPath("M4 9h16M4 15h16M10 3 8 21M16 3l-2 18");
        break;
      case "clock":
        addEl("circle", { cx: 12, cy: 12, r: 9 });
        addPath("M12 7v5l3 2");
        break;
      case "code":
        addPath("m16 18 6-6-6-6M8 6l-6 6 6 6");
        break;
      case "link":
        addPath("M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71");
        addPath("M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71");
        break;
      case "download":
        addPath("M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4M7 10l5 5 5-5M12 15V3");
        break;
      case "puzzle":
        addPath(
          "M19.439 7.85c-.049.322.059.648.289.878l1.568 1.568c.47.47.706 1.087.706 1.704s-.235 1.233-.706 1.704l-1.611 1.611a.98.98 0 0 1-.837.276c-.47-.07-.802-.48-.968-.925a2.501 2.501 0 1 0-3.214 3.214c.446.166.855.497.925.968a.979.979 0 0 1-.276.837l-1.61 1.61a2.404 2.404 0 0 1-1.705.707 2.402 2.402 0 0 1-1.704-.706l-1.568-1.568a1.026 1.026 0 0 0-.877-.29c-.493.074-.84.504-1.02.968a2.5 2.5 0 1 1-3.237-3.237c.464-.18.894-.527.967-1.02a1.026 1.026 0 0 0-.289-.877l-1.568-1.568A2.402 2.402 0 0 1 1.998 12c0-.617.236-1.234.706-1.704L4.23 8.77c.24-.24.581-.353.917-.303.515.077.877.528 1.073 1.01a2.5 2.5 0 1 0 3.259-3.259c-.482-.196-.933-.558-1.01-1.073-.05-.336.062-.676.303-.917l1.525-1.525A2.402 2.402 0 0 1 12 2c.617 0 1.234.236 1.704.706l1.568 1.568c.23.23.556.338.877.29.493-.074.84-.504 1.02-.968a2.5 2.5 0 1 1 3.237 3.237c-.464.18-.894.527-.967 1.02z"
        );
        break;
      case "keyboard":
        addEl("rect", { x: 2, y: 5, width: 20, height: 14, rx: 2 });
        addPath("M6 9h.01M10 9h.01M14 9h.01M18 9h.01M8 13h.01M12 13h.01M16 13h.01M7 16h10");
        break;
      case "history":
        addPath("M3 12a9 9 0 1 0 3-6.7L3 8M3 3v5h5M12 7v5l3 2");
        break;
      case "bolt":
        addPath("M13 2 4 14h7l-1 8 10-12h-7l0-8z");
        break;
      case "bang":
        addPath("M12 5v9M12 18.5v.5");
        break;
      default:
        addEl("circle", { cx: 12, cy: 12, r: 9 });
        addPath("M3.6 9h16.8M3.6 15h16.8M12 3a14.5 14.5 0 0 0 0 18M12 3a14.5 14.5 0 0 1 0 18");
        break;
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

  const MODIFIER_KEYS = new Set(["Alt", "Control", "Shift", "Meta"]);
  const NON_DELETABLE_TYPES = new Set([
    "search",
    "url",
    "tool",
    "action",
    "bang",
    "bang-hint",
    "command-hint",
    "closed-tab",
  ]);

  function normalizeBangUrlTemplate(raw) {
    const trimmed = String(raw || "").trim();
    if (!trimmed || /\s/.test(trimmed)) return null;
    let candidate = trimmed;
    if (/^https?:\/\//i.test(candidate)) {
      // Keep explicit http(s) scheme
    } else if (/^[a-z][a-z0-9+.-]*:\/\//i.test(candidate)) {
      return null;
    } else if (/^(?:localhost|\d{1,3}(?:\.\d{1,3}){3})(?::\d{1,5})?(?:[/?#]|$)/i.test(candidate)) {
      candidate = `http://${candidate}`;
    } else if (/^[a-z0-9-]+(?:\.[a-z0-9-]+)+:\d{1,5}(?:[/?#]|$)/i.test(candidate)) {
      candidate = `https://${candidate}`;
    } else if (/^[a-z][a-z0-9+.-]*:/i.test(candidate)) {
      return null;
    } else {
      candidate = `https://${candidate}`;
    }
    let finalTpl;
    if (candidate.includes("%s")) {
      finalTpl = candidate;
    } else if (/^https?:\/\/[^/?#]+$/i.test(candidate)) {
      finalTpl = `${candidate}/%s`;
    } else {
      finalTpl = `${candidate}%s`;
    }
    try {
      const parsed = new URL(finalTpl.replace(/%s/g, "q"));
      if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
      if (!parsed.hostname || (!parsed.hostname.includes(".") && parsed.hostname !== "localhost")) {
        return null;
      }
      return finalTpl;
    } catch {
      return null;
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
    let executing = false;
    let execGen = 0;
    let settingsLoaded = false;
    let settingsDirty = false;
    let bangsDirty = true;
    const localOverrides = new Set();
    let debounceTimer = null;
    let toastTimer = null;
    let closeTimer = null;
    let settings = {
      interceptCtrlT: true,
      backdropBlur: true,
      currencyRates: true,
      theme: "auto",
      customBangs: [],
    };
    const themeRoot = container.closest?.(".eb-root") || container;

    const isDialogBackdrop = !isStandaloneNewTab;
    const backdrop = document.createElement(isDialogBackdrop ? "dialog" : "div");
    backdrop.className = isStandaloneNewTab
      ? "eb-backdrop is-newtab-page"
      : "eb-backdrop is-blurred";
    if (isDialogBackdrop) {
      backdrop.addEventListener("cancel", (e) => e.preventDefault());
    }

    function setBackdropVisible(visible) {
      backdrop.hidden = !visible;
      if (!isDialogBackdrop) return;
      if (visible && backdrop.isConnected && !backdrop.open) {
        backdrop.showModal();
      } else if (!visible && backdrop.open) {
        backdrop.close();
      }
    }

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

    const themeRow = document.createElement("div");
    themeRow.className = "eb-setting-row";
    const themeLabel = document.createElement("label");
    themeLabel.textContent = "Tema tampilan";
    const themeSelect = document.createElement("select");
    themeSelect.className = "eb-select";
    for (const [val, text] of [
      ["auto", "Auto (Sistem)"],
      ["light", "Terang (Light)"],
      ["dark", "Gelap (Dark)"],
    ]) {
      const opt = document.createElement("option");
      opt.value = val;
      opt.textContent = text;
      themeSelect.appendChild(opt);
    }
    themeRow.append(themeLabel, themeSelect);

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
      "Tips Brave di Windows: gunakan Ctrl+L (lebih stabil, bebas konflik menu Alt) — hapus Ctrl+L dari 'Focus location' di Shortcuts sistem Brave, lalu set Ctrl+L untuk 'Open Current Tab Bar' di Shortcuts Ekstensi. Jika tetap memakai Alt+D, hapus Alt+D dari 'Focus location' terlebih dahulu.";

    const shortcutActions = document.createElement("div");
    shortcutActions.className = "eb-shortcut-actions";

    function getCopyContainer() {
      return isDialogBackdrop && backdrop.open ? backdrop : document.body;
    }

    function saveSettingsPatch(patch) {
      if (!settingsLoaded) {
        for (const key of Object.keys(patch)) localOverrides.add(key);
      }
      try {
        const res = chrome.runtime.sendMessage({ type: "SAVE_SETTINGS", settings: patch });
        if (res && typeof res.catch === "function") res.catch(() => {});
      } catch {
        // Ignore invalidated extension context
      }
    }

    const makeCopyBtn = (label, urlToCopy) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "eb-mini-btn";
      btn.textContent = label;
      btn.addEventListener("click", async () => {
        const ok = await copyToClipboard(urlToCopy, getCopyContainer());
        showToast(ok ? `Tersalin: ${urlToCopy}` : urlToCopy);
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

    settingsEl.append(ctrlTRow, blurRow, fxRow, themeRow, bangSection, shortcutNote);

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
      bangsDirty = false;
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
          bangsDirty = true;
          renderCustomBangs();
          saveSettingsPatch({ customBangs: settings.customBangs });
          showToast("Bang dihapus");
        });
        chip.appendChild(del);
        bangListEl.appendChild(chip);
      });
    }

    function updateModeTag() {
      modeTag.textContent = isStandaloneNewTab
        ? "New Tab"
        : disposition === "CURRENT_TAB"
          ? "Current Tab"
          : "New Tab";
    }

    function applySettingsUI() {
      settingsDirty = false;
      ctrlTCheck.checked = Boolean(settings.interceptCtrlT);
      blurCheck.checked = Boolean(settings.backdropBlur);
      fxCheck.checked = settings.currencyRates !== false;
      const activeTheme =
        settings.theme === "light" || settings.theme === "dark" ? settings.theme : "auto";
      themeSelect.value = activeTheme;
      themeRoot.setAttribute("data-theme", activeTheme);
      if (!settingsEl.hidden && bangsDirty) {
        renderCustomBangs();
      }
      if (!isStandaloneNewTab) {
        backdrop.classList.toggle("is-blurred", Boolean(settings.backdropBlur));
        backdrop.classList.toggle("is-clear", !settings.backdropBlur);
      }
      updateModeTag();
    }

    async function loadSettings() {
      try {
        const res = await chrome.runtime.sendMessage({ type: "GET_SETTINGS" });
        if (res?.settings) {
          const merged = { ...settings, ...res.settings };
          for (const key of localOverrides) {
            merged[key] = settings[key];
          }
          settings = merged;
          bangsDirty = true;
        }
      } catch {
        // Ignore invalidated extension context
      } finally {
        settingsLoaded = true;
        localOverrides.clear();
        if (isVisible()) {
          applySettingsUI();
        } else {
          settingsDirty = true;
        }
      }
    }

    ctrlTCheck.addEventListener("change", () => {
      settings.interceptCtrlT = ctrlTCheck.checked;
      saveSettingsPatch({ interceptCtrlT: ctrlTCheck.checked });
      showToast("Pengaturan tersimpan");
    });

    blurCheck.addEventListener("change", () => {
      settings.backdropBlur = blurCheck.checked;
      applySettingsUI();
      saveSettingsPatch({ backdropBlur: blurCheck.checked });
      showToast("Pengaturan tersimpan");
    });

    fxCheck.addEventListener("change", () => {
      settings.currencyRates = fxCheck.checked;
      saveSettingsPatch({ currencyRates: fxCheck.checked });
      showToast("Pengaturan tersimpan");
    });

    themeSelect.addEventListener("change", () => {
      settings.theme = themeSelect.value;
      applySettingsUI();
      saveSettingsPatch({ theme: themeSelect.value });
      showToast("Tema tersimpan");
    });

    bangAddBtn.addEventListener("click", () => {
      const trig = bangTrigInput.value.replace(/^!/, "").trim().toLowerCase();
      const rawTpl = bangTplInput.value.trim();
      const name = bangNameInput.value.trim() || trig.toUpperCase();
      if (!trig || !rawTpl) {
        showToast("Isi alias dan URL %s");
        return;
      }
      if (!/^[a-z0-9_-]+$/i.test(trig)) {
        showToast("Alias hanya boleh huruf, angka, _ atau -");
        return;
      }
      const validTpl = normalizeBangUrlTemplate(rawTpl);
      if (!validTpl) {
        showToast("URL harus berupa http(s):// yang valid");
        return;
      }
      const next = Array.isArray(settings.customBangs) ? [...settings.customBangs] : [];
      const existingIdx = next.findIndex((b) => b.trigger === trig);
      const entry = { trigger: trig, name, urlTemplate: validTpl };
      if (existingIdx >= 0) next[existingIdx] = entry;
      else next.push(entry);
      settings.customBangs = next;
      bangsDirty = true;
      bangTrigInput.value = "";
      bangNameInput.value = "";
      bangTplInput.value = "";
      if (!settingsEl.hidden) renderCustomBangs();
      saveSettingsPatch({ customBangs: settings.customBangs });
      showToast(`Bang !${trig} disimpan`);
    });

    function setSettingsOpen(openState) {
      settingsEl.hidden = !openState;
      modal.classList.toggle("is-settings-open", openState);
      gearBtn.setAttribute("aria-expanded", String(openState));
      if (openState && bangsDirty) {
        renderCustomBangs();
      }
    }

    gearBtn.addEventListener("click", () => {
      const nextOpen = settingsEl.hidden;
      setSettingsOpen(nextOpen);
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

      const frag = document.createDocumentFragment();

      items.forEach((item, idx) => {
        const li = document.createElement("li");
        li.className = "eb-item" + (idx === selectedIndex ? " is-selected" : "");
        li.dataset.index = String(idx);
        li.setAttribute("role", "option");
        li.setAttribute("aria-selected", String(idx === selectedIndex));

        const iconWrap = document.createElement("div");
        iconWrap.className = "eb-icon-wrap";

        if (item.swatchColor) {
          const swatch = document.createElement("span");
          swatch.className = "eb-color-swatch";
          swatch.style.background = item.swatchColor;
          iconWrap.appendChild(swatch);
        } else if (item.icon) {
          const cls = item.icon.startsWith("brand-") ? "eb-brand-icon" : "eb-fallback-icon";
          iconWrap.appendChild(createSvgIcon(item.icon, cls));
        } else if ((item.type === "bang" || item.type === "bang-hint") && item.iconUrl) {
          const faviconSrc = getFaviconUrl(item.iconUrl);
          if (faviconSrc && !failedFavicons.has(faviconSrc)) {
            const img = document.createElement("img");
            img.className = "eb-favicon";
            img.decoding = "async";
            img.src = faviconSrc;
            img.alt = "";
            img.addEventListener(
              "error",
              () => {
                markFaviconFailed(faviconSrc);
                img.replaceWith(createSvgIcon("bang"));
              },
              { once: true }
            );
            iconWrap.appendChild(img);
          } else {
            iconWrap.appendChild(createSvgIcon("bang"));
          }
        } else if (item.type === "search") {
          iconWrap.appendChild(createSvgIcon("search"));
        } else if (item.url && item.type !== "bang") {
          const faviconSrc = getFaviconUrl(item.url);
          if (faviconSrc && !failedFavicons.has(faviconSrc)) {
            const img = document.createElement("img");
            img.className = "eb-favicon";
            img.decoding = "async";
            img.src = faviconSrc;
            img.alt = "";
            img.addEventListener(
              "error",
              () => {
                markFaviconFailed(faviconSrc);
                img.replaceWith(createSvgIcon("globe"));
              },
              { once: true }
            );
            iconWrap.appendChild(img);
          } else {
            iconWrap.appendChild(createSvgIcon("globe"));
          }

          if (item.isBookmark) {
            const star = document.createElement("span");
            star.className = "eb-star-badge";
            star.textContent = "★";
            iconWrap.appendChild(star);
          } else if (item.isClosedTab) {
            const closedBadge = document.createElement("span");
            closedBadge.className = "eb-closed-badge";
            closedBadge.textContent = "↺";
            iconWrap.appendChild(closedBadge);
          }
        } else if (item.type === "tool") {
          iconWrap.appendChild(createSvgIcon(item.toolKind === "time" ? "clock" : "calc"));
        } else if (item.type === "action" || item.type === "command-hint") {
          iconWrap.appendChild(createSvgIcon("bolt"));
        } else if (item.type === "bang" || item.type === "bang-hint") {
          iconWrap.appendChild(createSvgIcon("bang"));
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
        frag.appendChild(li);
      });

      listEl.appendChild(frag);
    }

    listEl.addEventListener("mousemove", (e) => {
      const li = e.target.closest?.("li.eb-item");
      if (!li || !listEl.contains(li)) return;
      const idx = Number(li.dataset.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= items.length) return;
      selectInitialActive = false;
      const prevIdx = selectedIndex;
      if (prevIdx !== idx) {
        if (previewedUrl !== null && input.value === previewedUrl) {
          input.value = typedQuery;
          previewedUrl = null;
        }
        selectedIndex = idx;
        updateSelectionOnly(prevIdx, idx, { shouldScroll: false });
      }
    });

    listEl.addEventListener("click", (e) => {
      const li = e.target.closest?.("li.eb-item");
      if (!li || !listEl.contains(li)) return;
      const idx = Number(li.dataset.index);
      if (!Number.isInteger(idx) || idx < 0 || idx >= items.length) return;
      e.preventDefault();
      selectedIndex = idx;
      executeSelection(e.altKey || e.ctrlKey || e.metaKey, { forceItemIndex: idx });
    });

    function updateSelectionOnly(prevIdx, nextIdx, { shouldScroll = true } = {}) {
      const children = listEl.children;
      if (prevIdx >= 0 && prevIdx !== nextIdx && children[prevIdx]) {
        children[prevIdx].classList.remove("is-selected");
        children[prevIdx].setAttribute("aria-selected", "false");
      }
      if (nextIdx >= 0 && children[nextIdx]) {
        children[nextIdx].classList.add("is-selected");
        children[nextIdx].setAttribute("aria-selected", "true");
        if (shouldScroll) {
          children[nextIdx].scrollIntoView({ block: "nearest" });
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
        if (!wasStandalone) setBackdropVisible(false);
        try {
          const picker = new window.EyeDropper();
          const { sRGBHex } = await picker.open();
          await copyToClipboard(sRGBHex, getCopyContainer());
          setBackdropVisible(true);
          input.value = sRGBHex;
          typedQuery = sRGBHex;
          previewedUrl = null;
          selectInitialActive = false;
          input.focus({ preventScroll: true });
          input.setSelectionRange(sRGBHex.length, sRGBHex.length);
          showToast(`Tersalin: ${sRGBHex}`);
          void refreshQuery(false);
        } catch (err) {
          setBackdropVisible(true);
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
        await copyToClipboard(val, getCopyContainer());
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
          clearTimeout(closeTimer);
          closeTimer = setTimeout(() => onClose({ navigating: false }), 420);
        }
        return true;
      }

      if (chosen.type === "action") {
        let res;
        try {
          res = await chrome.runtime.sendMessage({
            type: "EXECUTE_ACTION",
            actionId: chosen.actionId,
            targetUrl: chosen.targetUrl,
            disposition: effectiveDisposition,
          });
        } catch {
          showToast("Gagal menjalankan perintah");
          return true;
        }
        if (!res?.ok) {
          if (res?.toast) showToast(res.toast);
          return true;
        }
        if (res?.toast) {
          showToast(res.toast);
          if (isStandaloneNewTab) {
            input.value = "";
            typedQuery = "";
            previewedUrl = null;
            selectInitialActive = false;
            void refreshQuery(false);
          } else {
            clearTimeout(closeTimer);
            closeTimer = setTimeout(() => onClose({ navigating: false }), 420);
          }
          return true;
        }
        onClose({ navigating: true });
        return true;
      }

      return false;
    }

    async function executeSelection(invertDisposition = false, { forceItemIndex = null } = {}) {
      if (executing) return;
      const myExec = ++execGen;
      executing = true;
      try {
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
          if (handled || myExec !== execGen) return;

          onClose({ navigating: true });
          try {
            await chrome.runtime.sendMessage({
              type: "EXECUTE_ITEM",
              item: chosen,
              disposition: effectiveDisposition,
              forceDuplicateTab: invertDisposition && chosen.isTab,
              closeCallerTab:
                isStandaloneNewTab && (chosen.isTab || chosen.isClosedTab) && !invertDisposition,
            });
          } catch {
            // Ignore invalidated extension context / closed tab errors
          }
          return;
        }

        if (!rawVal) return;

        if (selectInitialActive && currentRaw === initialUrlSnapshot && selectedIndex === -1) {
          onClose({ navigating: true });
          try {
            await chrome.runtime.sendMessage({
              type: "EXECUTE_RAW_INPUT",
              rawInput: rawVal,
              disposition: effectiveDisposition,
            });
          } catch {
            // Ignore invalidated extension context / closed tab errors
          }
          return;
        }

        let res;
        try {
          res = await chrome.runtime.sendMessage({
            type: "RESOLVE_AND_EXECUTE",
            rawQuery: currentRaw,
            disposition: effectiveDisposition,
            isStandaloneNewTab,
            forceDuplicateTab: invertDisposition,
            closeCallerTab: isStandaloneNewTab && !invertDisposition,
          });
        } catch {
          return;
        }
        if (myExec !== execGen) return;
        if (res?.clientItem) {
          await handleClientItem(res.clientItem, effectiveDisposition);
          return;
        }
        onClose({ navigating: true });
      } finally {
        if (myExec === execGen) {
          executing = false;
        }
      }
    }

    function isDeletableHistoryItem(item) {
      return Boolean(item?.url && item.visitCount > 0 && !NON_DELETABLE_TYPES.has(item.type));
    }

    async function deleteSelectedHistory() {
      const chosen = items[selectedIndex];
      if (!isDeletableHistoryItem(chosen)) return;

      const urls =
        Array.isArray(chosen.urls) && chosen.urls.length ? chosen.urls : [chosen.url];
      let res;
      try {
        res = await chrome.runtime.sendMessage({
          type: "DELETE_HISTORY_URL",
          url: chosen.url,
          urls,
        });
      } catch {
        return;
      }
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
        }, 32);
      }
    });

    input.addEventListener("mousedown", () => {
      selectInitialActive = false;
    });

    function handleKeyDown(e) {
      if (e.isComposing || e.keyCode === 229) return;
      e.stopPropagation();

      const innerTarget = e.composedPath?.()[0] || e.target;

      if (e.key === "Escape") {
        e.preventDefault();
        if (!settingsEl.hidden) {
          setSettingsOpen(false);
          input.focus({ preventScroll: true });
          return;
        }
        onClose({ cancelled: true });
        return;
      }

      if (!settingsEl.hidden && settingsEl.contains(innerTarget)) {
        if (e.key === "Enter" && innerTarget?.classList?.contains("eb-bang-input")) {
          e.preventDefault();
          bangAddBtn.click();
        }
        return;
      }

      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        selectInitialActive = false;
        if (!e.altKey) return;
        e.preventDefault();
        if (innerTarget !== input) return;
        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? input.value.length;
        const isLeft = e.key === "ArrowLeft";
        let nextPos = isLeft ? start : end;
        if (start === end) {
          nextPos = isLeft ? Math.max(0, start - 1) : Math.min(input.value.length, end + 1);
        }
        input.setSelectionRange(nextPos, nextPos);
        return;
      }

      if (e.key === "ArrowDown" || (e.key === "Tab" && !e.shiftKey)) {
        if (items.length > 0) {
          e.preventDefault();
          selectInitialActive = false;
          const prevIdx = selectedIndex;
          selectedIndex = (selectedIndex + 1) % items.length;
          previewSelectionInInput();
          updateSelectionOnly(prevIdx, selectedIndex);
        }
        return;
      }

      if (e.key === "ArrowUp" || (e.key === "Tab" && e.shiftKey)) {
        if (items.length > 0) {
          e.preventDefault();
          selectInitialActive = false;
          const prevIdx = selectedIndex;
          selectedIndex =
            selectedIndex <= 0 ? items.length - 1 : (selectedIndex - 1) % items.length;
          previewSelectionInInput();
          updateSelectionOnly(prevIdx, selectedIndex);
        }
        return;
      }

      if (e.shiftKey && (e.key === "Delete" || e.key === "Backspace")) {
        if (isDeletableHistoryItem(items[selectedIndex])) {
          e.preventDefault();
          deleteSelectedHistory();
          return;
        }
      }

      if (e.key === "Enter") {
        e.preventDefault();
        executeSelection(e.altKey || e.ctrlKey || e.metaKey);
      }
    }

    backdrop.addEventListener("keydown", handleKeyDown, true);

    backdrop.addEventListener("keypress", (e) => e.stopPropagation(), true);
    backdrop.addEventListener(
      "keyup",
      (e) => {
        if (!MODIFIER_KEYS.has(e.key)) e.stopPropagation();
      },
      true
    );

    function open({
      nextDisposition = defaultDisposition,
      initialValue = "",
      selectInitial = false,
    } = {}) {
      clearTimeout(debounceTimer);
      clearTimeout(closeTimer);
      ++requestCounter;
      ++execGen;
      executing = false;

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

      setSettingsOpen(false);
      if (settingsDirty) {
        applySettingsUI();
      } else {
        updateModeTag();
      }
      setBackdropVisible(true);

      input.value = initialValue;
      input.focus({ preventScroll: true });
      if (selectInitialActive) {
        input.select();
      }

      requestAnimationFrame(() => {
        if (isVisible() && input.getRootNode().activeElement !== input) {
          input.focus({ preventScroll: true });
          if (selectInitialActive) {
            input.select();
          }
        }
      });

      void refreshQuery(false);
    }

    function hide() {
      clearTimeout(debounceTimer);
      clearTimeout(closeTimer);
      ++requestCounter;
      ++execGen;
      executing = false;
      items = [];
      renderedQuery = null;
      selectedIndex = -1;
      previewedUrl = null;
      listEl.textContent = "";
      emptyEl.hidden = true;
      setBackdropVisible(false);
    }

    function isVisible() {
      return !backdrop.hidden && backdrop.isConnected;
    }

    function focusInput() {
      input.focus({ preventScroll: true });
    }

    function insertText(text) {
      input.focus({ preventScroll: true });
      const start = input.selectionStart ?? input.value.length;
      const end = input.selectionEnd ?? input.value.length;
      input.setRangeText(text, start, end, "end");
      input.dispatchEvent(new Event("input", { bubbles: true }));
    }

    applySettingsUI();
    void loadSettings();
    if (chrome.storage?.onChanged) {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && changes.settings?.newValue) {
          settings = { ...settings, ...changes.settings.newValue };
          bangsDirty = true;
          if (isVisible()) {
            applySettingsUI();
          } else {
            settingsDirty = true;
          }
        }
      });
    }

    return { open, hide, isVisible, focusInput, handleKeyDown, insertText, input };
  }

  global.ExternalBarUI = { mountExternalBar };
})(globalThis);
