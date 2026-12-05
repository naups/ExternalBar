// pages/newtab.js
// Standalone minimalist Zen-style New Tab hosting ExternalBar in the center.

(function initNewTab() {
  const container = document.getElementById("app");

  const bar = globalThis.ExternalBarUI.mountExternalBar({
    container,
    isStandaloneNewTab: true,
    defaultDisposition: "CURRENT_TAB",
    onClose: async ({ cancelled } = {}) => {
      if (!cancelled) return;
      try {
        const tabs = await chrome.tabs.query({ currentWindow: true });
        if (tabs.length > 1) {
          window.close();
        } else {
          bar.input.value = "";
          bar.focusInput();
        }
      } catch {
        bar.focusInput();
      }
    },
  });

  bar.open({ nextDisposition: "CURRENT_TAB", initialValue: "", selectInitial: false });
  requestAnimationFrame(() => bar.focusInput());

  // Fallback: if user somehow unfocused the input and starts typing, route straight to search bar
  window.addEventListener("keydown", (e) => {
    if (document.activeElement === bar.input) return;
    if (e.key.length === 1 && !e.ctrlKey && !e.metaKey && !e.altKey) {
      bar.focusInput();
    }
  });
})();
