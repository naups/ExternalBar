// content/overlay.js
// Isolated Shadow DOM host for ExternalBar in-page overlay (Ctrl+T & Alt+D modes).

(function initExternalBarOverlay() {
  if (globalThis.__externalBarOverlayLoaded) return;
  globalThis.__externalBarOverlayLoaded = true;

  let hostEl = null;
  let shadow = null;
  let barInstance = null;
  let cssPromise = null;
  let previousFocusedElement = null;
  let openGen = 0;
  let focusGuardDepth = 0;
  let reclaimingFocus = false;

  function getCssText() {
    if (!cssPromise) {
      cssPromise = fetch(chrome.runtime.getURL("ui/bar.css"))
        .then((r) => {
          if (!r.ok) {
            throw new Error(`Failed to load ui/bar.css: ${r.status}`);
          }
          return r.text();
        })
        .catch((err) => {
          cssPromise = null;
          throw err;
        });
    }
    return cssPromise;
  }

  function closeOverlay({ restoreFocus = true } = {}) {
    ++openGen;
    focusGuardDepth = 0;
    barInstance?.hide();
    if (
      restoreFocus &&
      previousFocusedElement &&
      typeof previousFocusedElement.focus === "function" &&
      document.contains(previousFocusedElement)
    ) {
      previousFocusedElement.focus({ preventScroll: true });
    }
  }

  function reclaimFocus() {
    if (reclaimingFocus || !barInstance?.isVisible()) return;
    reclaimingFocus = true;
    try {
      barInstance.focusInput();
    } finally {
      reclaimingFocus = false;
    }
  }

  async function ensureMounted() {
    if (document.documentElement?.namespaceURI !== "http://www.w3.org/1999/xhtml") {
      return null;
    }
    if (barInstance) {
      if (hostEl && !hostEl.isConnected) {
        (document.documentElement || document.body).appendChild(hostEl);
      }
      return barInstance;
    }

    const cssText = await getCssText();

    hostEl = document.createElement("div");
    hostEl.id = "externalbar-shadow-host";
    hostEl.style.all = "initial";
    shadow = hostEl.attachShadow({ mode: "open" });

    const styleEl = document.createElement("style");
    styleEl.textContent = cssText;
    shadow.appendChild(styleEl);

    const rootWrap = document.createElement("div");
    rootWrap.className = "eb-root";
    shadow.appendChild(rootWrap);

    (document.documentElement || document.body).appendChild(hostEl);

    barInstance = globalThis.ExternalBarUI.mountExternalBar({
      container: rootWrap,
      isStandaloneNewTab: false,
      defaultDisposition: "NEW_TAB",
      onClose: () => closeOverlay({ restoreFocus: true }),
    });
    barInstance.hide();
    return barInstance;
  }

  async function showOverlay({ disposition = "NEW_TAB", prefillCurrentUrl = false } = {}) {
    const gen = ++openGen;
    const bar = await ensureMounted();
    if (!bar || gen !== openGen) return false;
    focusGuardDepth++;
    try {
      if (!bar.isVisible()) {
        previousFocusedElement = document.activeElement;
      }
      window.focus();
      const initialValue = prefillCurrentUrl ? window.location.href : "";
      bar.open({
        nextDisposition: disposition,
        initialValue,
        selectInitial: prefillCurrentUrl,
      });
      return true;
    } finally {
      focusGuardDepth = Math.max(0, focusGuardDepth - 1);
    }
  }

  const MODIFIER_KEYS = new Set(["Alt", "Control", "Shift", "Meta"]);

  // Capture-phase focus shield at document_start: prevents website focus-traps
  // (Radix/MUI/modals/window.onfocus) from stealing focus back while ExternalBar is open.
  for (const evtName of ["focus", "focusin", "blur", "focusout"]) {
    window.addEventListener(
      evtName,
      (e) => {
        if (focusGuardDepth === 0 && !barInstance?.isVisible()) return;
        const inHost = Boolean(hostEl && e.composedPath().includes(hostEl));
        e.stopImmediatePropagation();
        if (
          (evtName === "focus" || evtName === "focusin") &&
          !inHost &&
          barInstance?.isVisible()
        ) {
          if (e.target === window && shadow?.contains(shadow.activeElement)) return;
          reclaimFocus();
        }
      },
      true
    );
  }

  // Capture-phase keyboard guard at document_start: handles Alt+D fallback, blocks both
  // capture- and bubble-phase webpage listeners, and routes stray input into ExternalBar.
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === "KeyD") {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (e.repeat) return;
        if (barInstance?.isVisible()) {
          closeOverlay({ restoreFocus: true });
        } else {
          showOverlay({ disposition: "CURRENT_TAB", prefillCurrentUrl: true }).catch(() => {});
        }
        return;
      }

      if (e.isComposing || e.keyCode === 229) return;
      if (!barInstance?.isVisible()) return;
      const inHost = Boolean(hostEl && e.composedPath().includes(hostEl));
      if (inHost) {
        barInstance.handleKeyDown(e);
      } else {
        reclaimFocus();
        if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
          e.preventDefault();
          barInstance.insertText(e.key);
        } else {
          barInstance.handleKeyDown(e);
        }
      }
      e.stopImmediatePropagation();
    },
    true
  );

  for (const evtName of ["keypress", "keyup", "beforeinput"]) {
    window.addEventListener(
      evtName,
      (e) => {
        if (!barInstance?.isVisible()) return;
        if (evtName === "keyup" && MODIFIER_KEYS.has(e.key)) return;
        const inHost = Boolean(hostEl && e.composedPath().includes(hostEl));
        if (!inHost && (evtName === "keypress" || evtName === "beforeinput")) {
          e.preventDefault();
        }
        e.stopImmediatePropagation();
      },
      true
    );
  }

  window.addEventListener("pagehide", () => {
    closeOverlay({ restoreFocus: false });
  });

  window.addEventListener("pageshow", (e) => {
    if (e.persisted) closeOverlay({ restoreFocus: false });
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "PING_OVERLAY") {
      sendResponse({ ok: true });
      return false;
    }
    if (msg?.type === "SHOW_EXTERNAL_BAR") {
      const prefillCurrentUrl = msg.disposition === "CURRENT_TAB";
      if (barInstance?.isVisible() && msg.toggleIfOpen) {
        closeOverlay({ restoreFocus: true });
        sendResponse({ ok: true, closed: true });
        return false;
      }
      showOverlay({
        disposition: msg.disposition || "NEW_TAB",
        prefillCurrentUrl,
      })
        .then((ok) => sendResponse({ ok: Boolean(ok) }))
        .catch(() => sendResponse({ ok: false }));
      return true;
    }
    return false;
  });
})();
