// tests/ranking.test.mjs
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  highlightMatches,
  isLikelyUrl,
  isSearchEngineResultUrl,
  rankCandidates,
} from "../core/ranking.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, "..");
const NOW = Date.parse("2026-12-05T16:00:00+07:00");
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const bookmarks = [
  {
    id: "bm1",
    title: "Example Reader",
    url: "https://reader.example.dev/library",
  },
  {
    id: "bm2",
    title: "ChatGPT",
    url: "https://chatgpt.com/",
  },
];

const tabs = [
  {
    id: 101,
    windowId: 1,
    title: "(2) YouTube",
    url: "https://www.youtube.com/",
  },
];

const history = [
  // SERP pollution that Chromium normally dumps into zero-state & autocomplete
  {
    title: "weather tokyo - Google Search",
    url: "https://www.google.com/search?q=weather+tokyo",
    visitCount: 15,
    lastVisitTime: NOW - 1 * HOUR,
  },
  {
    title: "kurs mata uang - Brave Search",
    url: "https://search.brave.com/search?q=kurs+mata+uang",
    visitCount: 8,
    lastVisitTime: NOW - 2 * HOUR,
  },
  {
    title: "reader - Google Search",
    url: "https://www.google.com/search?q=reader",
    visitCount: 25,
    lastVisitTime: NOW - 3 * HOUR,
  },
  // High-visit old dead domains that previously outranked updated Bookmark in Chromium
  {
    title: "Reader - Archive Portal",
    url: "https://old1.example.org/",
    visitCount: 420,
    typedCount: 20,
    lastVisitTime: NOW - 60 * DAY,
  },
  {
    title: "Library - Old Reader",
    url: "https://old1.example.org/library",
    visitCount: 310,
    lastVisitTime: NOW - 45 * DAY,
  },
  {
    title: "Reader Community Mirror",
    url: "https://old2.example.net/",
    visitCount: 180,
    lastVisitTime: NOW - 40 * DAY,
  },
  // Valid recent sites
  {
    title: "Acme Trade | Analytics Dashboard",
    url: "https://trade.acme.io/",
    visitCount: 40,
    typedCount: 5,
    lastVisitTime: NOW - 1 * HOUR,
  },
  {
    title: "Google Gemini",
    url: "https://gemini.google.com/",
    visitCount: 30,
    lastVisitTime: NOW - 5 * HOUR,
  },
  // Chapters on UUID URLs + broken SPA "undefined Chapter undefined" entries
  {
    title: "undefined Chapter undefined - Example Reader",
    url: "https://reader.example.dev/chapter/90e3833c-7e2a-4df8-9761-aaaa",
    visitCount: 3,
    lastVisitTime: NOW - 2 * HOUR,
  },
  {
    title: "undefined Chapter undefined - Example Reader",
    url: "https://reader.example.dev/chapter/4970af61-66c0-4260-8b7f-82bb",
    visitCount: 3,
    lastVisitTime: NOW - 2 * HOUR,
  },
  {
    title: "Lunar Manual Chapter 103 - Example Reader",
    url: "https://reader.example.dev/chapter/d49e3a17-096c-4ab7-8f61-cccc",
    visitCount: 2,
    lastVisitTime: NOW - 3 * HOUR,
  },
  {
    title: "Solaris Guide Chapter 61 - Example Reader",
    url: "https://reader.example.dev/chapter/f99a6ac0-8068-4111-9999-dddd",
    visitCount: 2,
    lastVisitTime: NOW - 6 * HOUR,
  },
];

// 1. Zero-state test
{
  const { items } = rankCandidates({
    rawQuery: "",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.ok(items.length >= 4, "Zero-state should list top destinations");
  assert.ok(
    items.every((i) => !isSearchEngineResultUrl(i.url)),
    "Zero-state must never include Google/Brave search query URLs"
  );
  assert.ok(
    items.some((i) => i.isTab && i.url.includes("youtube.com")),
    "Zero-state must surface open YouTube tab with Switch-to-Tab"
  );
  assert.ok(
    items.some((i) => i.isBookmark && i.url.includes("reader.example.dev/library")),
    "Zero-state must surface Reader Bookmark"
  );
}

// 2. Bookmark-first & domain migration test (typing "reader")
{
  const { items } = rankCandidates({
    rawQuery: "reader",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.equal(
    items[0].url,
    "https://reader.example.dev/library",
    "Bookmark reader.example.dev/library MUST be Row #1 on 'reader', beating Search and old domains"
  );
  assert.equal(items[0].isBookmark, true);
  assert.equal(
    items[1].type,
    "search",
    "Clean single Search option should sit at Row #2 when Bookmark wins Row #1"
  );
}

// 3. Title search on UUID URLs + SPA 'undefined' penalty ("chapter 61")
{
  const { items } = rankCandidates({
    rawQuery: "chapter 61",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.equal(
    items[0].type,
    "search",
    "Multi-word non-bookmark query 'chapter 61' puts Search at Row #1 (Smart Zen mode)"
  );
  assert.ok(
    items[1].title.includes("Solaris Guide Chapter 61"),
    `Exact title match 'Chapter 61' must beat UUID hex '8f61' and broken 'undefined' titles, got: ${items[1]?.title}`
  );
}

// 4. Out-of-order multi-token title search ("solaris 61")
{
  const { items } = rankCandidates({
    rawQuery: "solaris 61",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.ok(
    items.some((i) => i.title.includes("Solaris Guide Chapter 61")),
    "Out-of-order tokens 'solaris 61' must match page title"
  );
}

// 5. Open Tab deduplication ("youtube")
{
  const { items } = rankCandidates({
    rawQuery: "youtube",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.equal(items[0].isTab, true, "Open tab YouTube must rank #1 for 'youtube'");
  assert.equal(items[0].tabId, 101);
}

// 6. Firefox prefix operators (*, %, ^, ?)
{
  const bmOnly = rankCandidates({ rawQuery: "* reader", bookmarks, tabs, history, now: NOW });
  assert.ok(bmOnly.items.length > 0 && bmOnly.items.every((i) => i.isBookmark));

  const tabOnly = rankCandidates({ rawQuery: "% you", bookmarks, tabs, history, now: NOW });
  assert.equal(tabOnly.items.length, 1);
  assert.equal(tabOnly.items[0].isTab, true);

  const forcedSearch = rankCandidates({ rawQuery: "? reader", bookmarks, tabs, history, now: NOW });
  assert.equal(forcedSearch.items[0].type, "search");
}

// 7. URL vs decimal number check
{
  assert.equal(isLikelyUrl("reader.example.dev/library"), true);
  assert.equal(isLikelyUrl("localhost:3000/api"), true);
  assert.equal(isLikelyUrl("0.24"), false, "Decimal number must not be treated as URL");
  assert.equal(isLikelyUrl("chapter 61"), false);
}

// 8. Safe highlight segmentation check
{
  const segs = highlightMatches("Solaris Guide Chapter 61", ["chapter", "61"]);
  const bolded = segs.filter((s) => s.match).map((s) => s.text.toLowerCase());
  assert.deepEqual(bolded, ["chapter", "61"]);
}

// 9. v1.1 regression: fast-typed search query starting with 'c' must resolve to search, never ChatGPT/history
{
  const { items } = rankCandidates({
    rawQuery: "cek kurs mata uang",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.equal(items[0].type, "search");
  assert.equal(items[0].query, "cek kurs mata uang");
}

// 10. v1.1 regression: repeated rankCandidates calls with urlMetaCache yield identical scores & order
{
  const first = rankCandidates({ rawQuery: "reader", bookmarks, tabs, history, now: NOW });
  const second = rankCandidates({ rawQuery: "reader", bookmarks, tabs, history, now: NOW });
  assert.deepEqual(
    first.items.map((i) => ({ url: i.url, type: i.type, score: i.score })),
    second.items.map((i) => ({ url: i.url, type: i.type, score: i.score }))
  );
}

// 11. URL preview editing regressions (full URL with protocol backspaced at end)
{
  const edited = rankCandidates({
    rawQuery: "https://reader.example.dev/chapter/f99a",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.equal(edited.items[0].type, "url");
  assert.equal(edited.items[0].url, "https://reader.example.dev/chapter/f99a");
  assert.ok(
    edited.items.some((i) => i.title.includes("Solaris Guide Chapter 61")),
    "Backspacing previewed full URL should keep matching history below Open URL"
  );

  const editedWww = rankCandidates({
    rawQuery: "https://www.youtube.com/wat",
    bookmarks,
    tabs,
    history,
    now: NOW,
  });
  assert.equal(editedWww.items[0].type, "url");
  assert.equal(isLikelyUrl("https://"), false, "Bare protocol alone must not be treated as URL");

  const segs = highlightMatches("reader.example.dev/chapter/f99a6ac0", [
    "https://reader.example.dev/chapter/f99a",
  ]);
  assert.ok(
    segs.some((s) => s.match && s.text === "reader.example.dev/chapter/f99a"),
    "highlightMatches should highlight protocol-stripped prefix on displayUrl"
  );
}

// 12. v1.2 regression: Recently Closed Tabs integration & deduplication against Open Tabs
{
  const closedTabs = [
    {
      sessionId: "sess-1",
      title: "Closed Research Article",
      url: "https://docs.example.dev/research",
      lastVisitTime: NOW - 10 * 60_000,
    },
    {
      // Already open in tabs[0], must stay as open tab and not duplicate as closed-tab
      sessionId: "sess-dup",
      title: "(2) YouTube",
      url: "https://www.youtube.com/",
      lastVisitTime: NOW - 5 * 60_000,
    },
  ];
  const res = rankCandidates({
    rawQuery: "research",
    bookmarks,
    tabs,
    closedTabs,
    history,
    now: NOW,
  });
  const closedMatch = res.items.find((i) => i.url === "https://docs.example.dev/research");
  assert.ok(closedMatch, "Closed tab should be searchable by title");
  assert.equal(closedMatch.isClosedTab, true);
  assert.equal(closedMatch.type, "closed-tab");
  assert.equal(closedMatch.sessionId, "sess-1");

  const ytRes = rankCandidates({
    rawQuery: "youtube",
    bookmarks,
    tabs,
    closedTabs,
    history,
    now: NOW,
  });
  assert.equal(ytRes.items[0].isTab, true);
  assert.equal(ytRes.items[0].isClosedTab, false, "Open tab should not be downgraded to closed-tab");
}

// 13. Manifest V3 integrity & privacy sanitization check (no dev keys or personal prompt data)
{
  const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));
  assert.equal(manifest.manifest_version, 3);
  assert.equal(manifest.name, "ExternalBar");
  assert.equal(manifest.version, "1.3.2");
  assert.equal(manifest.version_name, "1.3.2");
  assert.equal("key" in manifest, false, "manifest.json must not contain an extension dev key");
  assert.ok(manifest.permissions.includes("sessions"), "v1.2 requires sessions permission");
  assert.equal(
    manifest.permissions.includes("management"),
    false,
    "v1.2 must not include management permission"
  );

  const requiredFiles = [
    manifest.background.service_worker,
    manifest.chrome_url_overrides.newtab,
    "core/tools.js",
    "pages/newtab.html",
    "pages/newtab.js",
    "pages/redirect.js",
    ...manifest.content_scripts[0].js,
    "ui/bar.css",
    ...Object.values(manifest.icons),
  ];

  for (const rel of requiredFiles) {
    const abs = path.join(ROOT, rel);
    assert.ok(fs.existsSync(abs), `Missing required extension file: ${rel}`);
  }

  const filesToAudit = [
    "manifest.json",
    "background.js",
    "core/ranking.js",
    "core/tools.js",
    "ui/bar.js",
    "ui/bar.css",
    "content/overlay.js",
    "pages/newtab.js",
    "pages/redirect.js",
    "README.md",
    "tests/ranking.test.mjs",
    "tests/tools.test.mjs",
  ];
  const forbiddenTerms = [
    ["shini", "gami"].join(""),
    ["varia", "tional"].join(""),
    ["Gam", "bar 1"].join(""),
    ["PRIVATE", " KEY"].join(""),
  ];
  for (const rel of filesToAudit) {
    const content = fs.readFileSync(path.join(ROOT, rel), "utf8");
    for (const term of forbiddenTerms) {
      assert.equal(
        content.toLowerCase().includes(term.toLowerCase()),
        false,
        `Forbidden term '${term}' found in ${rel}`
      );
    }
  }
}

// 14. v1.3.1 audit fixes: urlMetaCache > 4000 without full wipe, >2KB URL skip, and canonical entry.urls
{
  const manyHistory = [];
  for (let i = 0; i < 4200; i++) {
    manyHistory.push({
      title: `Page ${i}`,
      url: `https://site-${i}.example.test/item/${i}`,
      visitCount: 2,
      lastVisitTime: NOW - i * 1000,
    });
  }
  const res1 = rankCandidates({ rawQuery: "site-10", bookmarks, tabs, history: manyHistory, now: NOW });
  assert.ok(res1.items.some((i) => i.url === "https://site-10.example.test/item/10"));
  // Timing guard: crossing 4000 URLs should stay fast without thrashing clear()
  const t0 = performance.now();
  const res2 = rankCandidates({ rawQuery: "site-4199", bookmarks, tabs, history: manyHistory, now: NOW });
  const elapsed = performance.now() - t0;
  assert.ok(res2.items.some((i) => i.url === "https://site-4199.example.test/item/4199"));
  assert.ok(elapsed < 200, `Expected >4000 URL ranking without cache wipe cliff to stay fast, got ${elapsed.toFixed(1)}ms`);

  // >2KB data URL must still return a valid result without throwing or bloating cache
  const giantDataUrl = `data:text/plain;base64,${"A".repeat(3000)}`;
  const giantRes = rankCandidates({
    rawQuery: "giant",
    bookmarks: [],
    tabs: [],
    history: [{ title: "Giant Entry", url: giantDataUrl, visitCount: 3, lastVisitTime: NOW }],
    now: NOW,
  });
  assert.ok(giantRes.items.some((i) => i.title === "Giant Entry"));

  // Merged canonical siblings must be tracked in entry.urls for DELETE_HISTORY_URL
  const siblingHistory = [
    { title: "Example Docs", url: "https://example.com/", visitCount: 3, lastVisitTime: NOW - 1000 },
    { title: "Example Docs", url: "https://www.example.com/", visitCount: 5, lastVisitTime: NOW },
    { title: "Example Docs", url: "http://example.com/", visitCount: 1, lastVisitTime: NOW - 2000 },
  ];
  const sibRes = rankCandidates({
    rawQuery: "example docs",
    bookmarks: [],
    tabs: [],
    history: siblingHistory,
    now: NOW,
  });
  const mergedEntry = sibRes.items.find((i) => i.host === "example.com");
  assert.ok(mergedEntry, "Canonical sibling entry should appear in results");
  assert.deepEqual(
    mergedEntry.urls.sort(),
    ["http://example.com/", "https://example.com/", "https://www.example.com/"]
  );
}

console.log("ALL ExternalBar v1.3.2 tests & manifest checks PASSED!");
