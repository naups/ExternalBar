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

  function getCssText() {
    if (!cssPromise) {
      cssPromise = fetch(chrome.runtime.getURL("ui/bar.css")).then((r) => r.text());
    }
    return cssPromise;
  }

  if (document.readyState === "loading") {
    window.addEventListener(
      "DOMContentLoaded",
      () => {
        void getCssText();
      },
      { once: true }
    );
  } else {
    void getCssText();
  }

  async function ensureMounted() {
    if (barInstance) return barInstance;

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
      onClose: () => {
        barInstance.hide();
        if (
          previousFocusedElement &&
          typeof previousFocusedElement.focus === "function" &&
          document.contains(previousFocusedElement)
        ) {
          previousFocusedElement.focus({ preventScroll: true });
        }
      },
    });
    barInstance.hide();
    return barInstance;
  }

  async function showOverlay({ disposition = "NEW_TAB", prefillCurrentUrl = false } = {}) {
    const bar = await ensureMounted();
    if (!bar.isVisible()) {
      previousFocusedElement = document.activeElement;
    }
    const initialValue = prefillCurrentUrl ? window.location.href : "";
    bar.open({
      nextDisposition: disposition,
      initialValue,
      selectInitial: prefillCurrentUrl,
    });
  }

  // Fallback listener for Alt+D when unbound from Brave's native "Focus address bar"
  window.addEventListener(
    "keydown",
    (e) => {
      if (e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey && e.code === "KeyD") {
        e.preventDefault();
        e.stopPropagation();
        if (barInstance?.isVisible()) {
          barInstance.hide();
        } else {
          showOverlay({ disposition: "CURRENT_TAB", prefillCurrentUrl: true });
        }
      }
    },
    true
  );

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (msg?.type === "PING_OVERLAY") {
      sendResponse({ ok: true });
      return false;
    }
    if (msg?.type === "SHOW_EXTERNAL_BAR") {
      const prefillCurrentUrl = msg.disposition === "CURRENT_TAB";
      if (barInstance?.isVisible() && msg.toggleIfOpen) {
        barInstance.hide();
        sendResponse({ ok: true, closed: true });
        return false;
      }
      showOverlay({
        disposition: msg.disposition || "NEW_TAB",
        prefillCurrentUrl,
      }).then(() => sendResponse({ ok: true }));
      return true;
    }
    return false;
  });
})();
