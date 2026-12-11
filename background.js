// background.js
// Manifest V3 Service Worker for ExternalBar.

import {
  canonicalizeUrl,
  highlightMatches,
  isLikelyUrl,
  normalizeInputUrl,
  parseQuery,
  rankCandidates,
} from "./core/ranking.js";
import {
  evaluateBang,
  evaluateColor,
  evaluateCommandPalette,
  evaluateConversion,
  evaluateInlineDevTool,
  evaluateMath,
  parseCurrencyQuery,
} from "./core/tools.js";

const DEFAULT_SETTINGS = {
  interceptCtrlT: true,
  backdropBlur: true,
  currencyRates: true,
  theme: "auto",
  customBangs: [],
};

const FX_TTL_MS = 6 * 60 * 60 * 1000;
const RECENT_HISTORY_LIMIT = 1000;
const FTS_CACHE_TTL_MS = 20_000;
const FTS_CACHE_MAX = 24;
let settingsCache = { ...DEFAULT_SETTINGS };
let settingsLoaded = false;

let bookmarksCache = null;
let recentHistoryCache = { items: [], fetchedAt: 0 };
const ftsHistoryCache = new Map();
let openTabsCache = { items: null, fetchedAt: 0 };
let closedTabsCache = { items: null, fetchedAt: 0 };
let currencyCache = { rates: null, fetchedAt: 0 };
let currencyFetchPromise = null;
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

if (chrome.sessions?.onChanged) {
  chrome.sessions.onChanged.addListener(() => {
    closedTabsCache.fetchedAt = 0;
  });
}

async function getRecentlyClosedTabs() {
  const now = Date.now();
  if (closedTabsCache.items && now - closedTabsCache.fetchedAt < 1500) {
    return closedTabsCache.items;
  }
  if (!chrome.sessions?.getRecentlyClosed) {
    return [];
  }
  try {
    const sessions = await chrome.sessions.getRecentlyClosed({ maxResults: 15 });
    const out = [];
    for (const s of sessions) {
      const lastVisitTime = (Number(s.lastModified) || 0) * 1000;
      if (s.tab?.url) {
        out.push({
          sessionId: s.tab.sessionId,
          title: s.tab.title || "",
          url: s.tab.url,
          lastVisitTime,
        });
      } else if (s.window?.tabs?.length) {
        for (const wt of s.window.tabs) {
          if (wt?.url) {
            out.push({
              sessionId: wt.sessionId || s.window.sessionId,
              title: wt.title || "",
              url: wt.url,
              lastVisitTime,
            });
          }
        }
      }
    }
    closedTabsCache = { items: out, fetchedAt: now };
    return out;
  } catch {
    return [];
  }
}

function fetchCurrencyRatesFromNetwork(timeoutMs = 1500) {
  if (currencyFetchPromise) return currencyFetchPromise;
  currencyFetchPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch("https://open.er-api.com/v6/latest/USD", {
        signal: controller.signal,
      });
      if (!resp.ok) return currencyCache.rates;
      const data = await resp.json();
      if (data?.result === "success" && data?.rates) {
        currencyCache = { rates: data.rates, fetchedAt: Date.now() };
        chrome.storage.local.set({ currencyCache }).catch(() => {});
        return currencyCache.rates;
      }
    } catch {
      // Offline or timeout: keep stale cache if available
    } finally {
      clearTimeout(timer);
      currencyFetchPromise = null;
    }
    return currencyCache.rates;
  })();
  return currencyFetchPromise;
}

async function getCurrencyRates(allowFetch = true) {
  const settings = await ensureSettings();
  if (!settings.currencyRates) return null;

  const now = Date.now();
  if (currencyCache.rates && now - currencyCache.fetchedAt < FX_TTL_MS) {
    return currencyCache.rates;
  }

  try {
    const stored = await chrome.storage.local.get("currencyCache");
    if (stored?.currencyCache?.rates && now - stored.currencyCache.fetchedAt < FX_TTL_MS) {
      currencyCache = stored.currencyCache;
      return currencyCache.rates;
    }
    if (stored?.currencyCache?.rates && !currencyCache.rates) {
      currencyCache = stored.currencyCache;
    }
  } catch {
    // Ignore storage read failure
  }

  if (!allowFetch) return currencyCache.rates;

  // Stale-while-revalidate: return stale rates immediately without blocking UI
  if (currencyCache.rates) {
    void fetchCurrencyRatesFromNetwork(4000);
    return currencyCache.rates;
  }

  return await fetchCurrencyRatesFromNetwork(1500);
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

function isInterceptableNewTabUrl(url = "") {
  if (!url) return false;
  if (/^(chrome|brave|edge|vivaldi):\/\/newtab\/?/i.test(url)) return true;
  if (url === "about:newtab" || url === "about:blank") return true;
  return url.startsWith(chrome.runtime.getURL("pages/redirect.html"));
}

function isBlankNewTabUrl(url = "") {
  if (!url) return false;
  if (isInterceptableNewTabUrl(url)) return true;
  return url.startsWith(chrome.runtime.getURL("pages/"));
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
    ftsHistoryCache.clear();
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
  if (!isInterceptableNewTabUrl(candidateUrl)) return;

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
      maxResults: RECENT_HISTORY_LIMIT,
      startTime: 0,
    });
    recentHistoryCache = { items: recent, fetchedAt: now };
  }

  const ftsQuery = parsedQuery ? parsedQuery.replace(/^https?:\/\/(www\.)?/i, "").trim() : "";
  // If RAM cache holds the entire browser history (< limit), disk FTS cannot find anything extra
  if (!ftsQuery || ftsQuery.length < 3 || recentHistoryCache.items.length < RECENT_HISTORY_LIMIT) {
    return recentHistoryCache.items;
  }

  const cacheKey = ftsQuery.toLowerCase();
  const cached = ftsHistoryCache.get(cacheKey);
  let targeted;
  if (cached && now - cached.fetchedAt < FTS_CACHE_TTL_MS) {
    targeted = cached.items;
  } else {
    targeted = await chrome.history.search({
      text: ftsQuery,
      maxResults: 200,
      startTime: 0,
    });
    if (ftsHistoryCache.size >= FTS_CACHE_MAX) {
      ftsHistoryCache.delete(ftsHistoryCache.keys().next().value);
    }
    ftsHistoryCache.set(cacheKey, { items: targeted, fetchedAt: now });
  }

  const combined = new Map();
  for (const h of recentHistoryCache.items) {
    if (h.url) combined.set(h.url, h);
  }
  for (const h of targeted) {
    if (h.url) combined.set(h.url, h);
  }
  return Array.from(combined.values());
}

async function computeResultsForQuery(rawQuery, msg, sender, limit = 9) {
  const trimmed = String(rawQuery || "").trim();
  const settings = await ensureSettings();

  if (trimmed.startsWith(">")) {
    let activeTab = sender?.tab || null;
    if (!activeTab?.id) {
      const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
      activeTab = tab || null;
    }
    const bookmarks = await getBookmarks();
    const activeKey = activeTab?.url ? canonicalizeUrl(activeTab.url) : "";
    const isBookmarked = activeKey
      ? bookmarks.some((b) => canonicalizeUrl(b.url) === activeKey)
      : false;
    const cmdItems = evaluateCommandPalette(trimmed, { activeTab, isBookmarked }).slice(0, limit);
    return { mode: "commands", items: cmdItems, tokens: [] };
  }

  if (trimmed.startsWith("!")) {
    const bangItems = evaluateBang(trimmed, settings.customBangs).slice(0, limit);
    return { mode: "bangs", items: bangItems, tokens: [] };
  }

  const parsed = parseQuery(rawQuery);

  let inlineTools = [];
  if (parsed.mode === "all" && parsed.query) {
    const mathItem = evaluateMath(parsed.query);
    if (mathItem) inlineTools.push(mathItem);

    const colorItems = evaluateColor(parsed.query);
    if (colorItems.length) inlineTools.push(...colorItems);

    const currencyReq = parseCurrencyQuery(parsed.query);
    const rates = currencyReq && settings.currencyRates ? await getCurrencyRates(true) : null;
    const convItem = evaluateConversion(parsed.query, rates);
    if (convItem) inlineTools.push(convItem);

    const devItem = evaluateInlineDevTool(parsed.query);
    if (devItem) inlineTools.push(devItem);
  }

  const [bookmarks, openTabs, closedTabs, history] = await Promise.all([
    getBookmarks(),
    getOpenTabs(),
    getRecentlyClosedTabs(),
    getHistoryForQuery(parsed.query),
  ]);

  // In any in-page overlay mode, exclude the active tab itself from "Switch to Tab"
  const excludeTabId = !msg.isStandaloneNewTab && sender?.tab?.id ? sender.tab.id : null;

  const { items } = rankCandidates({
    rawQuery,
    bookmarks,
    tabs: openTabs,
    closedTabs,
    history,
    excludeTabId,
    limit,
  });

  const combined = inlineTools.length
    ? [...inlineTools, ...items].slice(0, limit)
    : items;

  return { mode: parsed.mode, items: combined, tokens: parsed.tokens };
}

async function handleQueryPlaces(msg, sender) {
  const { mode, items, tokens } = await computeResultsForQuery(
    msg.rawQuery || "",
    msg,
    sender,
    9
  );

  const decorated = items.map((item) => ({
    ...item,
    titleSegments:
      item.type === "tool" || item.type === "action" || item.type === "bang" || item.type === "bang-hint" || item.type === "command-hint"
        ? [{ text: item.title || "", match: false }]
        : highlightMatches(item.title || "", tokens),
    urlSegments:
      item.type === "search" || item.type === "tool" || item.type === "action" || item.type === "bang" || item.type === "bang-hint" || item.type === "command-hint"
        ? [{ text: item.displayUrl || "", match: false }]
        : highlightMatches(item.displayUrl || "", tokens),
  }));

  return { mode, items: decorated };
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

  if (item.isClosedTab && item.sessionId && !forceDuplicateTab) {
    await chrome.sessions.restore(item.sessionId);
    closedTabsCache.fetchedAt = 0;
    if (closeCallerTab && callerTabId) {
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
  const { items } = await computeResultsForQuery(rawQuery, msg, sender, 1);

  const topItem = items[0] || {
    type: "search",
    query: rawQuery.trim(),
  };

  if (topItem.type === "tool" || topItem.clientAction || topItem.type === "bang-hint" || topItem.type === "command-hint") {
    return { ok: true, clientItem: topItem };
  }

  if (topItem.type === "action") {
    return await handleExecuteAction(
      { actionId: topItem.actionId, targetUrl: topItem.targetUrl, disposition: msg.disposition },
      sender
    );
  }

  return await handleExecuteItem(
    {
      item: topItem,
      disposition: msg.disposition,
      forceDuplicateTab: Boolean(msg.forceDuplicateTab && topItem.isTab),
      closeCallerTab: Boolean(msg.closeCallerTab && (topItem.isTab || topItem.isClosedTab)),
    },
    sender
  );
}

async function handleExecuteAction(msg, sender) {
  let activeTab = sender?.tab || null;
  if (!activeTab?.id) {
    const [tab] = await chrome.tabs.query({ active: true, lastFocusedWindow: true });
    activeTab = tab || null;
  }

  const { actionId, targetUrl } = msg;

  switch (actionId) {
    case "TOGGLE_MUTE": {
      if (!activeTab?.id) return { ok: false };
      const muted = !activeTab.mutedInfo?.muted;
      await chrome.tabs.update(activeTab.id, { muted });
      return { ok: true, toast: muted ? "Tab dibisukan" : "Suara tab dinyalakan" };
    }
    case "TOGGLE_PIN": {
      if (!activeTab?.id) return { ok: false };
      const pinned = !activeTab.pinned;
      await chrome.tabs.update(activeTab.id, { pinned });
      return { ok: true, toast: pinned ? "Tab disematkan" : "Sematan tab dilepas" };
    }
    case "DUPLICATE_TAB": {
      if (!activeTab?.id) return { ok: false };
      await chrome.tabs.duplicate(activeTab.id);
      return { ok: true };
    }
    case "REOPEN_TAB": {
      if (!chrome.sessions?.restore) return { ok: false };
      const recent = await chrome.sessions.getRecentlyClosed({ maxResults: 15 });
      const target = recent.find((s) => {
        if (s.tab?.url) return !isBlankNewTabUrl(s.tab.url);
        return Boolean(s.window?.tabs?.some((t) => t?.url && !isBlankNewTabUrl(t.url)));
      });
      const sessionId = target?.tab?.sessionId || target?.window?.sessionId;
      if (!sessionId) {
        return { ok: false, toast: "Tidak ada tab tertutup" };
      }
      await chrome.sessions.restore(sessionId);
      closedTabsCache.fetchedAt = 0;
      return { ok: true };
    }
    case "TOGGLE_BOOKMARK": {
      if (!activeTab?.url) return { ok: false };
      const existing = await chrome.bookmarks.search({ url: activeTab.url });
      if (existing.length) {
        await chrome.bookmarks.remove(existing[0].id);
        bookmarksCache = null;
        return { ok: true, toast: "Bookmark dihapus" };
      }
      await chrome.bookmarks.create({
        title: activeTab.title || activeTab.url,
        url: activeTab.url,
      });
      bookmarksCache = null;
      return { ok: true, toast: "Ditambahkan ke Bookmark ★" };
    }
    case "OPEN_INCOGNITO": {
      if (!activeTab?.url) return { ok: false };
      try {
        await chrome.windows.create({ url: activeTab.url, incognito: true });
        return { ok: true };
      } catch {
        return { ok: false, toast: "Aktifkan 'Allow in Incognito' di ekstensi" };
      }
    }
    case "HARD_RELOAD": {
      if (!activeTab?.id) return { ok: false };
      await chrome.tabs.reload(activeTab.id, { bypassCache: true });
      return { ok: true };
    }
    case "CLOSE_TAB": {
      if (!activeTab?.id) return { ok: false };
      await chrome.tabs.remove(activeTab.id);
      return { ok: true };
    }
    case "CLOSE_OTHER_TABS": {
      if (!activeTab?.id) return { ok: false };
      const all = await chrome.tabs.query({ windowId: activeTab.windowId });
      const toClose = all.filter((t) => !t.pinned && t.id !== activeTab.id).map((t) => t.id);
      if (toClose.length) {
        await chrome.tabs.remove(toClose);
      }
      return { ok: true, toast: `${toClose.length} tab ditutup` };
    }
    case "OPEN_INTERNAL_URL": {
      if (!targetUrl) return { ok: false };
      await chrome.tabs.create({ url: targetUrl, active: true });
      return { ok: true };
    }
    default:
      return { ok: false };
  }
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

    if (msg?.type === "EXECUTE_ACTION") {
      return await handleExecuteAction(msg, sender);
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
        ftsHistoryCache.clear();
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
