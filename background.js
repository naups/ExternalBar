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
  backdropBlur: false,
  currencyRates: true,
  theme: "auto",
  customBangs: [],
};

const FX_TTL_MS = 6 * 60 * 60 * 1000;
const FX_FAIL_COOLDOWN_MS = 5 * 60 * 1000;
const RECENT_HISTORY_LIMIT = 1000;
const FTS_CACHE_TTL_MS = 20_000;
const FTS_CACHE_MAX = 24;
const FTS_INVALIDATE_COOLDOWN_MS = 3_000;
const VALID_THEMES = new Set(["auto", "light", "dark"]);

let settingsCache = { ...DEFAULT_SETTINGS };
let settingsLoaded = false;
let settingsEpoch = 0;
let settingsPromise = null;

let bookmarksCache = null;
let bookmarksEpoch = 0;
let bookmarksPromise = null;

let recentHistoryCache = { items: [], fetchedAt: 0, loaded: false };
let recentHistoryEpoch = 0;
let recentHistoryPromise = null;

const ftsHistoryCache = new Map();
const ftsHistoryPromises = new Map();
let ftsHistoryEpoch = 0;
let ftsLastClearedAt = 0;

let openTabsCache = { items: null, fetchedAt: 0 };
let openTabsEpoch = 0;
let openTabsPromise = null;

let closedTabsCache = { items: null, fetchedAt: 0 };
let closedTabsEpoch = 0;
let closedTabsPromise = null;

let currencyCache = { rates: null, fetchedAt: 0 };
let currencyFetchPromise = null;
let currencyLastFailedAt = 0;

const lastRealTabByWindow = new Map();
const activationSeqByWindow = new Map();

function invalidateOpenTabs() {
  openTabsCache.fetchedAt = 0;
  openTabsEpoch++;
  openTabsPromise = null;
}

function invalidateClosedTabs() {
  closedTabsCache.fetchedAt = 0;
  closedTabsEpoch++;
  closedTabsPromise = null;
}

function invalidateBookmarks() {
  bookmarksCache = null;
  bookmarksEpoch++;
  bookmarksPromise = null;
}

function invalidateHistory(clearFts = true) {
  recentHistoryCache.loaded = false;
  recentHistoryCache.fetchedAt = 0;
  recentHistoryEpoch++;
  recentHistoryPromise = null;
  if (clearFts) {
    ftsHistoryCache.clear();
    ftsHistoryPromises.clear();
    ftsHistoryEpoch++;
    ftsLastClearedAt = Date.now();
  }
}

async function getOpenTabs() {
  const now = Date.now();
  if (openTabsCache.items && now - openTabsCache.fetchedAt < 500) {
    return openTabsCache.items;
  }
  if (openTabsPromise) return openTabsPromise;

  const epoch = openTabsEpoch;
  const p = (async () => {
    const items = await chrome.tabs.query({});
    if (epoch === openTabsEpoch) {
      openTabsCache = { items, fetchedAt: Date.now() };
    }
    return items;
  })();
  openTabsPromise = p;
  try {
    return await p;
  } finally {
    if (openTabsPromise === p) openTabsPromise = null;
  }
}

if (chrome.sessions?.onChanged) {
  chrome.sessions.onChanged.addListener(() => {
    invalidateClosedTabs();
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
  if (closedTabsPromise) return closedTabsPromise;

  const epoch = closedTabsEpoch;
  const p = (async () => {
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
      if (epoch === closedTabsEpoch) {
        closedTabsCache = { items: out, fetchedAt: Date.now() };
      }
      return out;
    } catch {
      return [];
    }
  })();
  closedTabsPromise = p;
  try {
    return await p;
  } finally {
    if (closedTabsPromise === p) closedTabsPromise = null;
  }
}

function fetchCurrencyRatesFromNetwork(timeoutMs = 1500) {
  if (currencyFetchPromise) return currencyFetchPromise;
  if (currencyLastFailedAt && Date.now() - currencyLastFailedAt < FX_FAIL_COOLDOWN_MS) {
    return Promise.resolve(currencyCache.rates);
  }
  currencyFetchPromise = (async () => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const resp = await fetch("https://open.er-api.com/v6/latest/USD", {
        signal: controller.signal,
      });
      if (!resp.ok) {
        currencyLastFailedAt = Date.now();
        return currencyCache.rates;
      }
      const data = await resp.json();
      if (data?.result === "success" && data?.rates) {
        currencyLastFailedAt = 0;
        currencyCache = { rates: data.rates, fetchedAt: Date.now() };
        chrome.storage.local.set({ currencyCache }).catch(() => {});
        return currencyCache.rates;
      }
      currencyLastFailedAt = Date.now();
    } catch {
      // Offline or timeout: keep stale cache if available and back off retries
      currencyLastFailedAt = Date.now();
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
  if (settingsPromise) return settingsPromise;

  const epoch = settingsEpoch;
  const p = (async () => {
    let resolved = { ...DEFAULT_SETTINGS };
    try {
      const stored = await chrome.storage.local.get("settings");
      if (stored?.settings && typeof stored.settings === "object") {
        resolved = { ...DEFAULT_SETTINGS, ...stored.settings };
      }
    } catch {
      // Use defaults
    }
    if (epoch === settingsEpoch) {
      settingsCache = resolved;
      settingsLoaded = true;
    }
    return settingsCache;
  })();
  settingsPromise = p;
  try {
    return await p;
  } finally {
    if (settingsPromise === p) settingsPromise = null;
  }
}

if (chrome.storage?.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === "local" && changes.settings) {
      const nextVal = changes.settings.newValue;
      settingsCache =
        nextVal && typeof nextVal === "object"
          ? { ...DEFAULT_SETTINGS, ...nextVal }
          : { ...DEFAULT_SETTINGS };
      settingsLoaded = true;
      settingsEpoch++;
      settingsPromise = null;
    }
  });
}

function isInterceptableNewTabUrl(url = "") {
  if (!url) return false;
  if (/^(chrome|brave|edge|vivaldi):\/\/newtab\/?/i.test(url)) return true;
  if (url === "about:newtab") return true;
  return url.startsWith(chrome.runtime.getURL("pages/redirect.html"));
}

function isBlankNewTabUrl(url = "") {
  if (!url) return false;
  if (isInterceptableNewTabUrl(url) || url === "about:blank") return true;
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
  const existing = lastRealTabByWindow.get(windowId);
  if (existing && existing.tabId === tabId && existing.url === url) return;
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
  const seq = (activationSeqByWindow.get(windowId) || 0) + 1;
  activationSeqByWindow.set(windowId, seq);
  try {
    const tab = await chrome.tabs.get(tabId);
    if (activationSeqByWindow.get(windowId) !== seq) return;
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
  if (tab.active && (changeInfo.url || !lastRealTabByWindow.has(tab.windowId))) {
    const url = changeInfo.url || tab.url || "";
    if (url && !isBlankNewTabUrl(url)) {
      await saveLastRealTab(tab.windowId, tabId, url);
    }
  }
});

chrome.tabs.onRemoved.addListener(() => {
  invalidateOpenTabs();
});

if (chrome.windows?.onRemoved) {
  chrome.windows.onRemoved.addListener((windowId) => {
    lastRealTabByWindow.delete(windowId);
    activationSeqByWindow.delete(windowId);
    chrome.storage.session.remove(`win_${windowId}`).catch(() => {});
  });
}

if (chrome.history?.onVisited) {
  chrome.history.onVisited.addListener(() => {
    const clearFts = Date.now() - ftsLastClearedAt >= FTS_INVALIDATE_COOLDOWN_MS;
    invalidateHistory(clearFts);
  });
}

if (chrome.history?.onVisitRemoved) {
  chrome.history.onVisitRemoved.addListener(() => {
    invalidateHistory(true);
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
  if (newTab.openerTabId != null) return;

  const candidateUrl = newTab.pendingUrl || newTab.url || "";
  if (!isInterceptableNewTabUrl(candidateUrl)) return;

  const prev = await getLastRealTab(newTab.windowId);
  if (!prev || prev.tabId === newTab.id || !isInjectableWebUrl(prev.url)) {
    return;
  }

  try {
    const prevTab = await chrome.tabs.get(prev.tabId);
    if (
      !prevTab ||
      prevTab.windowId !== newTab.windowId ||
      !isInjectableWebUrl(prevTab.url || "")
    ) {
      return;
    }

    if (!prevTab.active) {
      await chrome.tabs.update(prev.tabId, { active: true });
    }
    const injected = await sendOverlayToTab(prev.tabId, "NEW_TAB", false);
    if (injected) {
      await chrome.tabs.remove(newTab.id).catch(() => {});
    } else {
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
  if (bookmarksPromise) return bookmarksPromise;

  const epoch = bookmarksEpoch;
  const p = (async () => {
    const tree = await chrome.bookmarks.getTree();
    const flat = flattenBookmarkTree(tree);
    if (epoch === bookmarksEpoch) {
      bookmarksCache = flat;
    }
    return flat;
  })();
  bookmarksPromise = p;
  try {
    return await p;
  } finally {
    if (bookmarksPromise === p) bookmarksPromise = null;
  }
}

for (const ev of ["onCreated", "onRemoved", "onChanged", "onMoved", "onImportEnded"]) {
  if (chrome.bookmarks[ev]) {
    chrome.bookmarks[ev].addListener(() => {
      invalidateBookmarks();
    });
  }
}

async function getRecentHistory() {
  const now = Date.now();
  if (recentHistoryCache.loaded && now - recentHistoryCache.fetchedAt <= 15000) {
    return recentHistoryCache.items;
  }
  if (recentHistoryPromise) return recentHistoryPromise;

  const epoch = recentHistoryEpoch;
  const p = (async () => {
    const recent = await chrome.history.search({
      text: "",
      maxResults: RECENT_HISTORY_LIMIT,
      startTime: 0,
    });
    if (epoch === recentHistoryEpoch) {
      recentHistoryCache = { items: recent, fetchedAt: Date.now(), loaded: true };
    }
    return recent;
  })();
  recentHistoryPromise = p;
  try {
    return await p;
  } finally {
    if (recentHistoryPromise === p) recentHistoryPromise = null;
  }
}

async function getHistoryForQuery(parsedQuery) {
  const recentItems = await getRecentHistory();

  const ftsQuery = parsedQuery ? parsedQuery.replace(/^https?:\/\/(www\.)?/i, "").trim() : "";
  // If RAM cache holds the entire browser history (< limit), disk FTS cannot find anything extra
  if (!ftsQuery || ftsQuery.length < 3 || recentItems.length < RECENT_HISTORY_LIMIT) {
    return recentItems;
  }

  const now = Date.now();
  const cacheKey = ftsQuery.toLowerCase();
  const cached = ftsHistoryCache.get(cacheKey);
  let targeted;
  if (cached && now - cached.fetchedAt < FTS_CACHE_TTL_MS) {
    targeted = cached.items;
  } else {
    let p = ftsHistoryPromises.get(cacheKey);
    if (!p) {
      const epoch = ftsHistoryEpoch;
      p = (async () => {
        const items = await chrome.history.search({
          text: ftsQuery,
          maxResults: 200,
          startTime: 0,
        });
        if (epoch === ftsHistoryEpoch) {
          if (ftsHistoryCache.size >= FTS_CACHE_MAX) {
            ftsHistoryCache.delete(ftsHistoryCache.keys().next().value);
          }
          ftsHistoryCache.set(cacheKey, { items, fetchedAt: Date.now() });
        }
        return items;
      })();
      ftsHistoryPromises.set(cacheKey, p);
    }
    try {
      targeted = await p;
    } finally {
      if (ftsHistoryPromises.get(cacheKey) === p) {
        ftsHistoryPromises.delete(cacheKey);
      }
    }
  }

  const combined = new Map();
  for (const h of recentItems) {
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
  const inlineTools = [];
  const hasInlineQuery = parsed.mode === "all" && Boolean(parsed.query);
  let currencyReq = null;

  if (hasInlineQuery) {
    const mathItem = evaluateMath(parsed.query);
    if (mathItem) inlineTools.push(mathItem);

    const colorItems = evaluateColor(parsed.query);
    if (colorItems.length) inlineTools.push(...colorItems);

    currencyReq = parseCurrencyQuery(parsed.query);
  }

  const [bookmarks, openTabs, closedTabs, history, rates] = await Promise.all([
    getBookmarks(),
    getOpenTabs(),
    getRecentlyClosedTabs(),
    getHistoryForQuery(parsed.query),
    currencyReq && settings.currencyRates ? getCurrencyRates(true) : Promise.resolve(null),
  ]);

  if (hasInlineQuery) {
    const convItem = evaluateConversion(parsed.query, rates);
    if (convItem) inlineTools.push(convItem);

    const devItem = evaluateInlineDevTool(parsed.query);
    if (devItem) inlineTools.push(devItem);
  }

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
    invalidateClosedTabs();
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
      invalidateClosedTabs();
      return { ok: true };
    }
    case "TOGGLE_BOOKMARK": {
      if (!activeTab?.url) return { ok: false };
      const activeKey = canonicalizeUrl(activeTab.url);
      const bookmarks = await getBookmarks();
      const matches = bookmarks.filter((b) => canonicalizeUrl(b.url) === activeKey);
      if (matches.length) {
        await Promise.all(matches.map((b) => chrome.bookmarks.remove(b.id)));
        invalidateBookmarks();
        return { ok: true, toast: "Bookmark dihapus" };
      }
      await chrome.bookmarks.create({
        title: activeTab.title || activeTab.url,
        url: activeTab.url,
      });
      invalidateBookmarks();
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
      const current = await ensureSettings();
      const incoming = msg.settings && typeof msg.settings === "object" ? msg.settings : {};
      const next = { ...current };
      if (typeof incoming.interceptCtrlT === "boolean") next.interceptCtrlT = incoming.interceptCtrlT;
      if (typeof incoming.backdropBlur === "boolean") next.backdropBlur = incoming.backdropBlur;
      if (typeof incoming.currencyRates === "boolean") next.currencyRates = incoming.currencyRates;
      if (VALID_THEMES.has(incoming.theme)) next.theme = incoming.theme;
      if (Array.isArray(incoming.customBangs)) next.customBangs = incoming.customBangs;
      settingsCache = next;
      settingsLoaded = true;
      settingsEpoch++;
      settingsPromise = null;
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
      const rawUrls = Array.isArray(msg.urls) && msg.urls.length ? msg.urls : [msg.url];
      const uniqueUrls = Array.from(
        new Set(rawUrls.filter((u) => typeof u === "string" && u.length > 0))
      );
      if (uniqueUrls.length) {
        await Promise.all(uniqueUrls.map((url) => chrome.history.deleteUrl({ url })));
        invalidateHistory(true);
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
