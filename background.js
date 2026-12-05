// background.js
// Manifest V3 Service Worker for ExternalBar v1.1.

import {
  highlightMatches,
  isLikelyUrl,
  normalizeInputUrl,
  parseQuery,
  rankCandidates,
} from "./core/ranking.js";

const DEFAULT_SETTINGS = {
  interceptCtrlT: true,
  backdropBlur: true,
};

let settingsCache = { ...DEFAULT_SETTINGS };
let settingsLoaded = false;

let bookmarksCache = null;
let recentHistoryCache = { items: [], fetchedAt: 0 };
let openTabsCache = { items: null, fetchedAt: 0 };
const lastRealTabByWindow = new Map();

async function getOpenTabs() {
  const now = Date.now();
  if (openTabsCache.items && now - openTabsCache.fetchedAt < 500) {
    return openTabsCache.items;
  }
  const items = await chrome.tabs.query({});
  openTabsCache = { items, fetchedAt: now };
  return items;
}

function invalidateOpenTabs() {
  openTabsCache.fetchedAt = 0;
}

async function ensureSettings() {
  if (settingsLoaded) return settingsCache;
  try {
    const stored = await chrome.storage.local.get("settings");
    if (stored?.settings) {
      settingsCache = { ...DEFAULT_SETTINGS, ...stored.settings };
    }
  } catch {
    // Use defaults
  }
  settingsLoaded = true;
  return settingsCache;
}

function isBlankNewTabUrl(url = "") {
  if (!url) return false;
  if (/^(chrome|brave|edge|vivaldi):\/\/newtab\/?/i.test(url)) return true;
  if (url === "about:newtab" || url === "about:blank") return true;
  const extBase = chrome.runtime.getURL("pages/");
  return url.startsWith(extBase);
}

function isInjectableWebUrl(url = "") {
  if (!/^https?:\/\//i.test(url)) return false;
  if (
    /^https:\/\/(chromewebstore\.google\.com|chrome\.google\.com\/webstore|microsoftedge\.microsoft\.com\/addons)/i.test(
      url
    )
  ) {
    return false;
  }
  return true;
}

async function saveLastRealTab(windowId, tabId, url) {
  if (!windowId || !tabId || !url || isBlankNewTabUrl(url)) return;
  const record = { tabId, url };
  lastRealTabByWindow.set(windowId, record);
  try {
    await chrome.storage.session.set({ [`win_${windowId}`]: record });
  } catch {
    // Session storage best-effort
  }
}

async function getLastRealTab(windowId) {
  if (lastRealTabByWindow.has(windowId)) {
    return lastRealTabByWindow.get(windowId);
  }
  try {
    const key = `win_${windowId}`;
    const data = await chrome.storage.session.get(key);
    if (data?.[key]) {
      lastRealTabByWindow.set(windowId, data[key]);
      return data[key];
    }
  } catch {
    // Ignore
  }
  return null;
}

async function seedActiveTabs() {
  try {
    const activeTabs = await chrome.tabs.query({ active: true });
    for (const t of activeTabs) {
      if (t.url && !isBlankNewTabUrl(t.url)) {
        await saveLastRealTab(t.windowId, t.id, t.url);
      }
    }
  } catch {
    // Ignore
  }
}

ensureSettings();
seedActiveTabs();

chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url || tab.pendingUrl || "";
    if (url && !isBlankNewTabUrl(url)) {
      await saveLastRealTab(windowId, tab.id, url);
    }
  } catch {
    // Tab may have closed
  }
});

chrome.tabs.onUpdated.addListener(async (tabId, changeInfo, tab) => {
  if (changeInfo.url || changeInfo.title || changeInfo.status === "complete") {
    invalidateOpenTabs();
  }
  if (tab.active && (changeInfo.url || tab.url)) {
    const url = changeInfo.url || tab.url;
    if (!isBlankNewTabUrl(url)) {
      await saveLastRealTab(tab.windowId, tabId, url);
    }
  }
});

chrome.tabs.onRemoved.addListener(() => {
  invalidateOpenTabs();
});

if (chrome.history?.onVisited) {
  chrome.history.onVisited.addListener(() => {
    recentHistoryCache.fetchedAt = 0;
  });
}

async function sendOverlayToTab(tabId, disposition = "NEW_TAB", toggleIfOpen = false) {
  try {
    await chrome.tabs.sendMessage(tabId, {
      type: "SHOW_EXTERNAL_BAR",
      disposition,
      toggleIfOpen,
    });
    return true;
  } catch {
    try {
      await chrome.scripting.executeScript({
        target: { tabId },
        files: ["ui/bar.js", "content/overlay.js"],
      });
      await chrome.tabs.sendMessage(tabId, {
        type: "SHOW_EXTERNAL_BAR",
        disposition,
        toggleIfOpen: false,
      });
      return true;
    } catch {
      return false;
    }
  }
}

// Zen Mode Ctrl+T interception: turns blank New Tab creation over an active web tab
// into an instant floating centered search bar without leaving orphan empty tabs.
chrome.tabs.onCreated.addListener(async (newTab) => {
  invalidateOpenTabs();
  const settings = await ensureSettings();
  if (!settings.interceptCtrlT) return;

  const candidateUrl = newTab.pendingUrl || newTab.url || "";
  if (!isBlankNewTabUrl(candidateUrl)) return;

  const prev = await getLastRealTab(newTab.windowId);
  if (!prev || prev.tabId === newTab.id || !isInjectableWebUrl(prev.url)) {
    return;
  }

  try {
    const prevTab = await chrome.tabs.get(prev.tabId);
    if (!prevTab || !isInjectableWebUrl(prevTab.url || "")) return;

    await chrome.tabs.update(prev.tabId, { active: true });
    const [injected] = await Promise.all([
      sendOverlayToTab(prev.tabId, "NEW_TAB", false),
      chrome.tabs.remove(newTab.id).catch(() => {}),
    ]);
    if (!injected) {
      await chrome.tabs.create({ url: chrome.runtime.getURL("pages/newtab.html?focus=1") });
    }
  } catch {
    // Fallback gracefully to standalone pages/newtab.html
  }
});

// Bookmark cache invalidation
function flattenBookmarkTree(nodes, out = []) {
  for (const node of nodes) {
    if (node.url) {
      out.push({ id: node.id, title: node.title || "", url: node.url });
    }
    if (node.children?.length) {
      flattenBookmarkTree(node.children, out);
    }
  }
  return out;
}

async function getBookmarks() {
  if (bookmarksCache) return bookmarksCache;
  const tree = await chrome.bookmarks.getTree();
  bookmarksCache = flattenBookmarkTree(tree);
  return bookmarksCache;
}

for (const ev of ["onCreated", "onRemoved", "onChanged", "onMoved", "onImportEnded"]) {
  if (chrome.bookmarks[ev]) {
    chrome.bookmarks[ev].addListener(() => {
      bookmarksCache = null;
    });
  }
}

async function getHistoryForQuery(parsedQuery) {
  const now = Date.now();
  if (now - recentHistoryCache.fetchedAt > 15000 || !recentHistoryCache.items.length) {
    const recent = await chrome.history.search({
      text: "",
      maxResults: 1000,
      startTime: 0,
    });
    recentHistoryCache = { items: recent, fetchedAt: now };
  }

  const ftsQuery = parsedQuery ? parsedQuery.replace(/^https?:\/\/(www\.)?/i, "") : "";
  if (!ftsQuery || ftsQuery.length < 2) {
    return recentHistoryCache.items;
  }

  // Query Chrome's native SQLite FTS index for deeper matches (e.g. older titles)
  const targeted = await chrome.history.search({
    text: ftsQuery,
    maxResults: 300,
    startTime: 0,
  });

  const combined = new Map();
  for (const h of recentHistoryCache.items) {
    if (h.url) combined.set(h.url, h);
  }
  for (const h of targeted) {
    if (h.url) combined.set(h.url, h);
  }
  return Array.from(combined.values());
}

async function handleQueryPlaces(msg, sender) {
  const rawQuery = msg.rawQuery || "";
  const parsed = parseQuery(rawQuery);

  const [bookmarks, openTabs, history] = await Promise.all([
    getBookmarks(),
    getOpenTabs(),
    getHistoryForQuery(parsed.query),
  ]);

  // In CURRENT_TAB overlay mode, exclude the active tab itself from "Switch to Tab"
  const excludeTabId =
    !msg.isStandaloneNewTab && msg.disposition === "CURRENT_TAB" && sender?.tab?.id
      ? sender.tab.id
      : null;

  const { items } = rankCandidates({
    rawQuery,
    bookmarks,
    tabs: openTabs,
    history,
    excludeTabId,
    limit: 9,
  });

  const decorated = items.map((item) => ({
    ...item,
    titleSegments: highlightMatches(item.title || "", parsed.tokens),
    urlSegments:
      item.type === "search"
        ? [{ text: item.displayUrl || "", match: false }]
        : highlightMatches(item.displayUrl || "", parsed.tokens),
  }));

  return { mode: parsed.mode, items: decorated };
}

async function executeSearch(queryText, disposition, callerTabId) {
  const q = String(queryText || "").trim();
  if (!q) return;

  if (disposition === "NEW_TAB" || !callerTabId) {
    await chrome.search.query({ text: q, disposition: "NEW_TAB" });
  } else {
    await chrome.search.query({ text: q, tabId: callerTabId });
  }
}

async function executeUrl(targetUrl, disposition, callerTabId) {
  if (disposition === "NEW_TAB" || !callerTabId) {
    await chrome.tabs.create({ url: targetUrl, active: true });
  } else {
    await chrome.tabs.update(callerTabId, { url: targetUrl });
  }
}

async function handleExecuteItem(msg, sender) {
  const { item, disposition = "NEW_TAB", forceDuplicateTab = false, closeCallerTab = false } = msg;
  const callerTabId = sender?.tab?.id || null;
  if (!item) return { ok: false };

  if (item.isTab && item.tabId && !forceDuplicateTab) {
    await chrome.tabs.update(item.tabId, { active: true });
    if (item.windowId) {
      await chrome.windows.update(item.windowId, { focused: true });
    }
    if (closeCallerTab && callerTabId && callerTabId !== item.tabId) {
      try {
        await chrome.tabs.remove(callerTabId);
      } catch {
        // Ignore if already closed
      }
    }
    return { ok: true };
  }

  if (item.type === "search") {
    await executeSearch(item.query, disposition, callerTabId);
    return { ok: true };
  }

  if (item.url) {
    await executeUrl(item.url, disposition, callerTabId);
    return { ok: true };
  }

  return { ok: false };
}

async function handleExecuteRawInput(msg, sender) {
  const raw = String(msg.rawInput || "").trim();
  const callerTabId = sender?.tab?.id || null;
  if (!raw) return { ok: false };

  if (isLikelyUrl(raw)) {
    await executeUrl(normalizeInputUrl(raw), msg.disposition, callerTabId);
  } else {
    await executeSearch(raw, msg.disposition, callerTabId);
  }
  return { ok: true };
}

async function handleResolveAndExecute(msg, sender) {
  const rawQuery = String(msg.rawQuery || "");
  const parsed = parseQuery(rawQuery);

  const [bookmarks, openTabs, history] = await Promise.all([
    getBookmarks(),
    getOpenTabs(),
    getHistoryForQuery(parsed.query),
  ]);

  const excludeTabId =
    !msg.isStandaloneNewTab && msg.disposition === "CURRENT_TAB" && sender?.tab?.id
      ? sender.tab.id
      : null;

  const { items } = rankCandidates({
    rawQuery,
    bookmarks,
    tabs: openTabs,
    history,
    excludeTabId,
    limit: 1,
  });

  const topItem = items[0] || {
    type: "search",
    query: parsed.query || rawQuery.trim(),
  };

  return await handleExecuteItem(
    {
      item: topItem,
      disposition: msg.disposition,
      forceDuplicateTab: Boolean(msg.forceDuplicateTab && topItem.isTab),
      closeCallerTab: Boolean(msg.closeCallerTab && topItem.isTab),
    },
    sender
  );
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  (async () => {
    if (msg?.type === "GET_SETTINGS") {
      const settings = await ensureSettings();
      return { settings };
    }

    if (msg?.type === "SAVE_SETTINGS") {
      settingsCache = { ...DEFAULT_SETTINGS, ...(msg.settings || {}) };
      settingsLoaded = true;
      await chrome.storage.local.set({ settings: settingsCache });
      return { ok: true, settings: settingsCache };
    }

    if (msg?.type === "QUERY_PLACES") {
      return await handleQueryPlaces(msg, sender);
    }

    if (msg?.type === "EXECUTE_ITEM") {
      return await handleExecuteItem(msg, sender);
    }

    if (msg?.type === "RESOLVE_AND_EXECUTE") {
      return await handleResolveAndExecute(msg, sender);
    }

    if (msg?.type === "EXECUTE_RAW_INPUT") {
      return await handleExecuteRawInput(msg, sender);
    }

    if (msg?.type === "DELETE_HISTORY_URL") {
      if (msg.url) {
        await chrome.history.deleteUrl({ url: msg.url });
        recentHistoryCache.fetchedAt = 0;
      }
      return { ok: true };
    }

    return { ok: false };
  })()
    .then(sendResponse)
    .catch((err) => sendResponse({ ok: false, error: String(err) }));
  return true;
});

async function triggerOnActiveTab(disposition) {
  const [activeTab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
  if (activeTab?.id && isInjectableWebUrl(activeTab.url || "")) {
    const ok = await sendOverlayToTab(activeTab.id, disposition, true);
    if (ok) return;
  }
  // Fallback when active tab is brave:// or chrome:// internal page
  await chrome.tabs.create({ url: chrome.runtime.getURL("pages/newtab.html?focus=1") });
}

chrome.commands.onCommand.addListener(async (command) => {
  if (command === "open-current-tab-bar") {
    await triggerOnActiveTab("CURRENT_TAB");
  } else if (command === "open-new-tab-bar") {
    await triggerOnActiveTab("NEW_TAB");
  }
});

chrome.action.onClicked.addListener(async () => {
  await triggerOnActiveTab("CURRENT_TAB");
});
