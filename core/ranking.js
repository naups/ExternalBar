// core/ranking.js
// Pure Zen/Firefox Places-inspired ranking engine for ExternalBar v1.2.
// Zero external dependencies; runs identically in Chrome MV3 and Node tests.

const PREFIX_MODES = {
  "*": "bookmarks",
  "%": "tabs",
  "^": "history",
  "?": "search",
  ">": "commands",
  "!": "bangs",
};

const SEARCH_HOSTS = [
  /(^|\.)google\.[a-z.]+$/i,
  /(^|\.)bing\.com$/i,
  /^search\.brave\.com$/i,
  /(^|\.)duckduckgo\.com$/i,
  /^search\.yahoo\.com$/i,
  /(^|\.)yandex\.[a-z.]+$/i,
  /(^|\.)ecosia\.org$/i,
  /(^|\.)startpage\.com$/i,
];

const INTERNAL_NEW_TAB_RE =
  /^(chrome|brave|edge|vivaldi|about):\/\/(newtab|blank|startpage)/i;

const MAX_URL_CACHE = 4000;
const urlMetaCache = new Map();

function getUrlMeta(urlStr = "") {
  const key = String(urlStr);
  const cached = urlMetaCache.get(key);
  if (cached) return cached;

  if (urlMetaCache.size >= MAX_URL_CACHE) {
    urlMetaCache.clear();
  }

  if (!key || INTERNAL_NEW_TAB_RE.test(key) || key === "about:blank" || key.startsWith("chrome-extension://")) {
    const meta = {
      valid: false,
      host: "",
      canonical: key.trim().toLowerCase(),
      displayUrl: key,
      isSerp: true,
    };
    urlMetaCache.set(key, meta);
    return meta;
  }

  let parsed;
  try {
    parsed = new URL(key);
  } catch {
    const meta = {
      valid: false,
      host: "",
      canonical: key.trim().toLowerCase(),
      displayUrl: key,
      isSerp: true,
    };
    urlMetaCache.set(key, meta);
    return meta;
  }

  const rawHost = parsed.hostname.toLowerCase();
  const host = rawHost.replace(/^www\./, "");
  const pathLower = parsed.pathname.toLowerCase();
  const params = parsed.searchParams;

  const isKnownSearchHost = SEARCH_HOSTS.some((re) => re.test(rawHost));
  const isSerp =
    isKnownSearchHost &&
    (pathLower.startsWith("/search") ||
      pathLower === "/url" ||
      pathLower === "/web" ||
      params.has("q") ||
      params.has("p") ||
      params.has("query") ||
      params.has("text"));

  let canonicalPath = parsed.pathname;
  if (canonicalPath.length > 1 && canonicalPath.endsWith("/")) {
    canonicalPath = canonicalPath.slice(0, -1);
  }
  const hash = parsed.hash.startsWith("#/") ? parsed.hash : "";
  const port = parsed.port ? ":" + parsed.port : "";
  const canonical = `${host}${port}${canonicalPath}${parsed.search}${hash}`;

  const displayHost = parsed.hostname.replace(/^www\./i, "");
  const displayPath =
    parsed.pathname === "/" && !parsed.search && !parsed.hash ? "" : parsed.pathname;
  const fullDisplay = `${displayHost}${port}${displayPath}${parsed.search}${parsed.hash}`;
  const displayUrl = fullDisplay.length > 76 ? fullDisplay.slice(0, 75) + "…" : fullDisplay;

  const meta = { valid: true, host, canonical, displayUrl, isSerp };
  urlMetaCache.set(key, meta);
  return meta;
}

export function parseQuery(rawInput = "") {
  const trimmed = String(rawInput).trim();
  if (!trimmed) {
    return { mode: "all", query: "", tokens: [], raw: "" };
  }

  const first = trimmed[0];
  if (PREFIX_MODES[first]) {
    const rest = trimmed.slice(1).trim();
    const tokens = rest ? rest.toLowerCase().split(/\s+/).filter(Boolean) : [];
    return { mode: PREFIX_MODES[first], query: rest, tokens, raw: trimmed };
  }

  const tokens = trimmed.toLowerCase().split(/\s+/).filter(Boolean);
  return { mode: "all", query: trimmed, tokens, raw: trimmed };
}

export function isLikelyUrl(input = "") {
  const s = String(input).trim();
  if (!s || /\s/.test(s)) return false;
  if (/^(https?|file|chrome|brave|edge|about):\/\/\S+/i.test(s) || /^about:[a-z]/i.test(s)) {
    return true;
  }
  if (/^localhost(:\d{1,5})?(\/.*)?$/i.test(s)) return true;
  if (/^\d{1,3}(\.\d{1,3}){3}(:\d{1,5})?(\/.*)?$/.test(s)) return true;

  const slashIdx = s.indexOf("/");
  const hostPort = slashIdx === -1 ? s : s.slice(0, slashIdx);
  const host = hostPort.split(":")[0];
  if (!host.includes(".") || host.startsWith(".") || host.endsWith(".")) return false;
  if (/^\d+(\.\d+)+$/.test(host)) return false; // e.g. "0.24" is a number, not a host
  const tld = host.split(".").pop();
  return /^[a-z]{2,24}$/i.test(tld);
}

export function normalizeInputUrl(input = "") {
  const s = String(input).trim();
  if (/^[a-z][a-z0-9+.-]*:/i.test(s)) return s;
  if (/^(localhost|\d{1,3}(\.\d{1,3}){3})(:\d+)?(\/|$)/i.test(s)) {
    return `http://${s}`;
  }
  return `https://${s}`;
}

export function isSearchEngineResultUrl(urlStr = "") {
  if (!urlStr) return true;
  return getUrlMeta(urlStr).isSerp;
}

export function canonicalizeUrl(urlStr = "") {
  return getUrlMeta(urlStr).canonical;
}

export function formatDisplayUrl(urlStr = "") {
  return getUrlMeta(urlStr).displayUrl;
}

export function brokenTitleMultiplier(title = "", url = "") {
  const t = String(title).trim();
  if (!t) return 0.25;
  if (t === url || /^https?:\/\//i.test(t)) return 0.3;

  // Catch unhydrated SPA titles like "undefined Chapter undefined - Example Reader"
  const undefinedCount = (t.match(/\bundefined\b/gi) || []).length;
  if (undefinedCount >= 2 || /^undefined\b/i.test(t) || /\bchapter\s+undefined\b/i.test(t)) {
    return 0.12;
  }
  if (undefinedCount === 1) {
    return 0.35;
  }
  return 1.0;
}

export function computeFrecency(item, now = Date.now()) {
  const visitCount = Math.max(0, Number(item.visitCount) || 0);
  const typedCount = Math.max(0, Number(item.typedCount) || 0);
  const lastVisitTime = Number(item.lastVisitTime) || 0;

  const ageHours = lastVisitTime > 0 ? Math.max(0, (now - lastVisitTime) / 3_600_000) : 9999;
  let recencyWeight = 0.2;
  if (ageHours <= 4) recencyWeight = 1.0;
  else if (ageHours <= 24) recencyWeight = 0.85;
  else if (ageHours <= 72) recencyWeight = 0.7;
  else if (ageHours <= 336) recencyWeight = 0.5;
  else if (ageHours <= 744) recencyWeight = 0.35;

  const freq = 1 + Math.log2(1 + Math.max(1, visitCount) + typedCount * 3);
  return freq * recencyWeight * 100;
}

function escapeRegExp(s) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function buildTokenMatchers(tokens) {
  return tokens.map((token) => {
    const stripped = token.replace(/^https?:\/\/(www\.)?/i, "");
    const hasStripped = Boolean(stripped && stripped !== token);
    return {
      token,
      stripped: hasStripped ? stripped : "",
      boundaryRe: new RegExp(`(^|[^a-z0-9])${escapeRegExp(token)}`, "i"),
      strippedBoundaryRe: hasStripped
        ? new RegExp(`(^|[^a-z0-9])${escapeRegExp(stripped)}`, "i")
        : null,
    };
  });
}

export function scoreTokenMatch(candidate, tokens, fullQueryLower, tokenMatchers = null) {
  if (!tokens.length) {
    return { matchScore: 1, strongSiteMatch: false };
  }

  const matchers = tokenMatchers || buildTokenMatchers(tokens);
  const titleLower = (candidate.title || "").toLowerCase();
  const bookmarkTitleLower = (candidate.bookmarkTitle || "").toLowerCase();
  const displayUrlLower = (candidate.displayUrl || "").toLowerCase();
  const fullUrlLower = (candidate.url || "").toLowerCase();
  const hostLower = (candidate.host || "").toLowerCase();
  const hostLabels = hostLower.split(".");

  let score = 0;
  let allMatchedInTitleOrHost = true;

  for (const { token, stripped, boundaryRe, strippedBoundaryRe } of matchers) {
    const urlToken = stripped || token;
    const inTitle = titleLower.includes(token);
    const inBmTitle = bookmarkTitleLower.includes(token);
    const inHost = hostLower.includes(urlToken);
    const inUrl =
      displayUrlLower.includes(token) ||
      fullUrlLower.includes(token) ||
      (Boolean(stripped) && displayUrlLower.includes(stripped));

    if (!inTitle && !inBmTitle && !inUrl) {
      return null;
    }

    let tokenScore = 0;
    if (hostLabels.some((lbl) => lbl.startsWith(urlToken))) {
      tokenScore = Math.max(tokenScore, 2.2);
    } else if (inHost) {
      tokenScore = Math.max(tokenScore, 1.3);
    }

    if (inBmTitle && boundaryRe.test(bookmarkTitleLower)) {
      tokenScore = Math.max(tokenScore, 2.1);
    } else if (inBmTitle) {
      tokenScore = Math.max(tokenScore, 1.4);
    }

    if (inTitle && boundaryRe.test(titleLower)) {
      tokenScore = Math.max(tokenScore, 1.7);
    } else if (inTitle) {
      tokenScore = Math.max(tokenScore, 1.0);
    }

    if (tokenScore === 0 && inUrl) {
      allMatchedInTitleOrHost = false;
      // Path/UUID substring match gets much smaller weight so real title matches win
      const urlRe = stripped && displayUrlLower.includes(stripped) ? strippedBoundaryRe : boundaryRe;
      tokenScore = urlRe.test(displayUrlLower) || boundaryRe.test(fullUrlLower) ? 0.65 : 0.3;
    }

    score += tokenScore;
  }

  const hostStarts = hostLabels.some(
    (lbl) => lbl.length >= 2 && lbl.startsWith(fullQueryLower) && !/^\d+$/.test(lbl)
  );
  const titleStarts =
    titleLower.startsWith(fullQueryLower) || bookmarkTitleLower.startsWith(fullQueryLower);
  const exactPhraseInTitle =
    tokens.length > 1 &&
    (titleLower.includes(fullQueryLower) || bookmarkTitleLower.includes(fullQueryLower));

  if (hostStarts) score += 2.5;
  if (titleStarts) score += 2.2;
  if (exactPhraseInTitle) score += 1.5;
  if (allMatchedInTitleOrHost && tokens.length > 1) score += 0.8;

  const strongSiteMatch =
    hostStarts ||
    (tokens.length === 1 && titleStarts && (candidate.visitCount || 0) >= 2);

  return { matchScore: score / tokens.length + (score - score / tokens.length) * 0.35, strongSiteMatch };
}

export function mergeSources({
  bookmarks = [],
  tabs = [],
  closedTabs = [],
  history = [],
  excludeTabId = null,
}) {
  const byKey = new Map();

  const ensureEntry = (rawUrl) => {
    const meta = getUrlMeta(rawUrl);
    const key = meta.canonical;
    if (!byKey.has(key)) {
      byKey.set(key, {
        key,
        url: rawUrl,
        displayUrl: meta.displayUrl,
        host: meta.host,
        title: "",
        bookmarkTitle: "",
        isBookmark: false,
        isTab: false,
        isClosedTab: false,
        sessionId: null,
        tabId: null,
        windowId: null,
        visitCount: 0,
        typedCount: 0,
        lastVisitTime: 0,
      });
    }
    return byKey.get(key);
  };

  for (const bm of bookmarks) {
    if (!bm?.url || /^javascript:/i.test(bm.url)) continue;
    const entry = ensureEntry(bm.url);
    entry.isBookmark = true;
    entry.url = bm.url;
    entry.displayUrl = formatDisplayUrl(bm.url);
    if (bm.title && !entry.bookmarkTitle) {
      entry.bookmarkTitle = bm.title;
    }
    if (bm.title && !entry.title) {
      entry.title = bm.title;
    }
  }

  for (const tab of tabs) {
    if (!tab?.url || tab.id === excludeTabId) continue;
    if (INTERNAL_NEW_TAB_RE.test(tab.url) || tab.url.startsWith("chrome-extension://")) {
      continue;
    }
    const entry = ensureEntry(tab.url);
    if (!entry.isTab) {
      entry.isTab = true;
      entry.tabId = tab.id;
      entry.windowId = tab.windowId;
    }
    if (tab.title && (!entry.title || brokenTitleMultiplier(entry.title, entry.url) < 1)) {
      entry.title = tab.title;
    }
  }

  for (const ct of closedTabs) {
    if (!ct?.url) continue;
    if (INTERNAL_NEW_TAB_RE.test(ct.url) || ct.url.startsWith("chrome-extension://")) {
      continue;
    }
    const existing = byKey.get(canonicalizeUrl(ct.url));
    if (existing?.isTab) continue;

    const entry = existing || ensureEntry(ct.url);
    if (!entry.isClosedTab) {
      entry.isClosedTab = true;
      entry.sessionId = ct.sessionId || null;
    }
    entry.lastVisitTime = Math.max(entry.lastVisitTime, Number(ct.lastVisitTime) || 0);
    if (ct.title && (!entry.title || brokenTitleMultiplier(entry.title, entry.url) < 1)) {
      entry.title = ct.title;
    }
  }

  for (const h of history) {
    if (!h?.url) continue;
    const key = canonicalizeUrl(h.url);
    const existing = byKey.get(key);
    if (!existing?.isBookmark && !existing?.isTab && isSearchEngineResultUrl(h.url)) {
      continue;
    }
    const entry = existing || ensureEntry(h.url);
    entry.visitCount = Math.max(entry.visitCount, Number(h.visitCount) || 0);
    entry.typedCount = Math.max(entry.typedCount, Number(h.typedCount) || 0);
    entry.lastVisitTime = Math.max(entry.lastVisitTime, Number(h.lastVisitTime) || 0);

    if (h.title) {
      const currentQuality = brokenTitleMultiplier(entry.title, entry.url);
      const incomingQuality = brokenTitleMultiplier(h.title, h.url);
      if (!entry.title || incomingQuality > currentQuality) {
        entry.title = h.title;
      }
    }
  }

  for (const entry of byKey.values()) {
    if (entry.isBookmark && entry.bookmarkTitle) {
      // Keep bookmark title as primary display title if page title is missing or broken
      if (!entry.title || brokenTitleMultiplier(entry.title, entry.url) < 1) {
        entry.title = entry.bookmarkTitle;
      }
    }
    if (!entry.title) {
      entry.title = entry.displayUrl || entry.url;
    }
  }

  return Array.from(byKey.values());
}

export function rankCandidates({
  rawQuery = "",
  bookmarks = [],
  tabs = [],
  closedTabs = [],
  history = [],
  excludeTabId = null,
  limit = 9,
  now = Date.now(),
}) {
  const parsed = parseQuery(rawQuery);
  const { mode, query, tokens } = parsed;
  const fullQueryLower = query.toLowerCase();

  const merged = mergeSources({ bookmarks, tabs, closedTabs, history, excludeTabId });

  // Zero-query state: clean Zen Browser style (Open Tabs + Bookmarks + Top Frecent Sites)
  if (tokens.length === 0 && mode !== "search") {
    const filtered = merged.filter((c) => {
      if (mode === "bookmarks") return c.isBookmark;
      if (mode === "tabs") return c.isTab;
      if (mode === "history") return c.visitCount > 0;
      return true;
    });

    const scored = filtered.map((c) => {
      const frecency = computeFrecency(c, now);
      const baseFrecency = c.isBookmark ? Math.max(frecency, 320) : frecency;
      const tabBoost = c.isTab ? 520 : 0;
      const closedBoost = c.isClosedTab ? 260 : 0;
      const bmBoost = c.isBookmark ? 380 : 0;
      const titleMult = c.isBookmark ? 1.0 : brokenTitleMultiplier(c.title, c.url);
      const totalScore = (baseFrecency + tabBoost + closedBoost + bmBoost) * titleMult;
      return {
        type: c.isTab
          ? "tab"
          : c.isClosedTab
            ? "closed-tab"
            : c.isBookmark
              ? "bookmark"
              : "history",
        ...c,
        score: totalScore,
      };
    });

    scored.sort((a, b) => b.score - a.score);
    return { parsed, items: scored.slice(0, limit) };
  }

  if (mode === "search") {
    const searchItem = {
      type: "search",
      query: query || rawQuery,
      title: query || rawQuery,
      displayUrl: "Search with Default Engine",
      score: Infinity,
    };
    if (!tokens.length) {
      return { parsed, items: [searchItem] };
    }
    const historyAlso = rankLocalMatches(merged, "all", tokens, fullQueryLower, now).slice(
      0,
      Math.max(0, limit - 1)
    );
    return { parsed, items: [searchItem, ...historyAlso] };
  }

  const localRanked = rankLocalMatches(merged, mode, tokens, fullQueryLower, now);

  // Explicit filtered modes (*, %, ^): return strictly those local matches
  if (mode !== "all") {
    return { parsed, items: localRanked.slice(0, limit) };
  }

  const results = [];
  const directUrl = isLikelyUrl(query);

  if (directUrl) {
    const targetUrl = normalizeInputUrl(query);
    results.push({
      type: "url",
      url: targetUrl,
      title: query,
      displayUrl: formatDisplayUrl(targetUrl),
      score: Infinity,
    });
  }

  const searchItem = {
    type: "search",
    query,
    title: query,
    displayUrl: "Search with Default Engine",
    score: 0,
  };

  const best = localRanked[0];
  const bestIsHighConfidence =
    Boolean(best) &&
    (best.isBookmark || best.isTab || best.strongSiteMatch);

  if (directUrl) {
    for (const item of localRanked) {
      if (canonicalizeUrl(item.url) !== canonicalizeUrl(results[0].url)) {
        results.push(item);
      }
    }
    results.push(searchItem);
  } else if (bestIsHighConfidence) {
    // Smart Zen/Arc: Bookmark, Open Tab, or strong site prefix takes Row #1; Search sits at Row #2
    results.push(best, searchItem, ...localRanked.slice(1));
  } else {
    // Partial history match (e.g. "chapter 61") or brand-new query: Search sits at Row #1, history right below
    results.push(searchItem, ...localRanked);
  }

  return { parsed, items: results.slice(0, limit) };
}

function rankLocalMatches(merged, mode, tokens, fullQueryLower, now) {
  const scored = [];
  const tokenMatchers = buildTokenMatchers(tokens);

  for (const c of merged) {
    if (mode === "bookmarks" && !c.isBookmark) continue;
    if (mode === "tabs" && !c.isTab) continue;
    if (mode === "history" && c.visitCount <= 0 && c.isBookmark) continue;

    const match = scoreTokenMatch(c, tokens, fullQueryLower, tokenMatchers);
    if (!match) continue;

    const rawFrecency = computeFrecency(c, now);
    const effectiveFrecency = c.isBookmark ? Math.max(rawFrecency, 450) : rawFrecency;
    const bmBonus = c.isBookmark ? 2200 : 0;
    const tabBonus = c.isTab ? 1400 : 0;
    const closedBonus = c.isClosedTab ? 650 : 0;
    const titleMult = c.isBookmark ? 1.0 : brokenTitleMultiplier(c.title, c.url);

    const totalScore =
      (match.matchScore * effectiveFrecency + bmBonus + tabBonus + closedBonus) * titleMult;

    scored.push({
      type: c.isTab
        ? "tab"
        : c.isClosedTab
          ? "closed-tab"
          : c.isBookmark
            ? "bookmark"
            : "history",
      ...c,
      strongSiteMatch: match.strongSiteMatch,
      score: totalScore,
    });
  }

  scored.sort((a, b) => b.score - a.score);
  return scored;
}

export function highlightMatches(text = "", tokens = []) {
  const str = String(text);
  if (!str || !tokens.length) {
    return [{ text: str, match: false }];
  }

  const expanded = [];
  for (const t of tokens) {
    if (!t) continue;
    expanded.push(t);
    const stripped = t.replace(/^https?:\/\/(www\.)?/i, "");
    if (stripped && stripped !== t) {
      expanded.push(stripped);
    }
  }
  const unique = Array.from(new Set(expanded)).sort(
    (a, b) => b.length - a.length
  );
  if (!unique.length) return [{ text: str, match: false }];

  const re = new RegExp(`(${unique.map(escapeRegExp).join("|")})`, "ig");
  const parts = str.split(re);
  const out = [];
  for (const part of parts) {
    if (!part) continue;
    const isMatch = unique.some((t) => t.toLowerCase() === part.toLowerCase());
    out.push({ text: part, match: isMatch });
  }
  return out;
}
