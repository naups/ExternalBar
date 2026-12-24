// tests/tools.test.mjs
import assert from "node:assert/strict";
import {
  evaluateBang,
  evaluateColor,
  evaluateCommandPalette,
  evaluateConversion,
  evaluateInlineDevTool,
  evaluateMath,
  normalizeBangTemplate,
  parseCurrencyQuery,
} from "../core/tools.js";

// 1. Math calculator (arithmetic, percentages, scientific functions, keepOpenAndReplace)
{
  assert.equal(evaluateMath("2+2")?.copyValue, "4");
  assert.equal(evaluateMath("(10 + 5) * 3")?.copyValue, "45");
  assert.equal(evaluateMath("2^3^2")?.copyValue, "512");
  assert.equal(evaluateMath("0.1 + 0.2")?.copyValue, "0.3");
  assert.equal(evaluateMath("150 + 10%")?.copyValue, "165");
  assert.equal(evaluateMath("200 - 15%")?.copyValue, "170");
  assert.equal(evaluateMath("20% of 500")?.copyValue, "100");
  assert.equal(evaluateMath("10 % 3")?.copyValue, "1");
  assert.equal(evaluateMath("10 % -3")?.copyValue, "1");
  assert.equal(evaluateMath("10 % +3")?.copyValue, "1");
  assert.equal(evaluateMath("10%-3")?.copyValue, "-2.9");
  assert.equal(evaluateMath("100 + 10% - 5")?.copyValue, "105");
  assert.equal(evaluateMath("100 + 10% - 5%")?.copyValue, "104.5");
  assert.equal(evaluateMath("50% - 20%")?.copyValue, "0.4");
  assert.equal(evaluateMath("20% + 5")?.copyValue, "5.2");
  assert.equal(evaluateMath("10% + 50%")?.copyValue, "0.15");
  assert.equal(evaluateMath("10% - 5")?.copyValue, "-4.9");
  assert.equal(evaluateMath("(10%)+5")?.copyValue, "5.1");
  assert.equal(evaluateMath("10 mod 3")?.copyValue, "1");
  assert.equal(evaluateMath("sqrt(144) + pow(2, 3)")?.copyValue, "20");
  assert.equal(evaluateMath("round(pi, 0)") ?? null, null); // round takes 1 arg
  assert.equal(evaluateMath("round(pi)")?.copyValue, "3");
  assert.equal(evaluateMath("log10(100)")?.copyValue, "2");
  assert.equal(evaluateMath("2+2")?.keepOpenAndReplace, true);

  // Depth & length caps must return null instead of throwing RangeError
  assert.equal(evaluateMath(`${"(".repeat(2000)}1${")".repeat(2000)}`), null);
  assert.equal(evaluateMath(`${"2^".repeat(15000)}1`), null);
  assert.equal(evaluateMath(`${"(".repeat(80)}1${")".repeat(80)}`), null);

  // Negative cases: must NEVER hijack normal numbers, dates, IPs, or text queries
  assert.equal(evaluateMath("42"), null);
  assert.equal(evaluateMath("0.24"), null);
  assert.equal(evaluateMath("2026-12-06"), null);
  assert.equal(evaluateMath("chapter 61"), null);
  assert.equal(evaluateMath("e"), null);
  assert.equal(evaluateMath("127.0.0.1"), null);
}

// 2. Color parser & converter
{
  const hexRes = evaluateColor("#d4b46a");
  assert.equal(hexRes.length, 3);
  assert.equal(hexRes[0].copyValue, "#D4B46A");
  assert.equal(hexRes[0].swatchColor, "#D4B46A");
  assert.equal(hexRes[1].copyValue, "rgb(212, 180, 106)");
  assert.equal(hexRes[2].copyValue, "hsl(42, 55%, 62%)");

  const shortHex = evaluateColor("#f60");
  assert.equal(shortHex[0].copyValue, "#FF6600");

  const rgbRes = evaluateColor("rgb(212, 180, 106)");
  assert.equal(rgbRes[0].copyValue, "#D4B46A");

  const hslRes = evaluateColor("hsl(42, 56%, 62%)");
  assert.equal(hslRes.length, 3);
  assert.ok(hslRes[0].copyValue.startsWith("#"));

  assert.deepEqual(evaluateColor("facade"), []);
  assert.deepEqual(evaluateColor("coffee"), []);

  // ReDoS regression guard for rgb()/hsl()
  const redosRgb = `rgb(1${" ".repeat(1000)}2, 3)`;
  const redosHsl = `hsl(1${" ".repeat(1000)}2%, 3%)`;
  const t0 = performance.now();
  assert.deepEqual(evaluateColor(redosRgb), []);
  assert.deepEqual(evaluateColor(redosHsl), []);
  assert.ok(performance.now() - t0 < 50, "evaluateColor must not suffer ReDoS backtracking");
  assert.equal(evaluateColor("rgb(212 180 106)")[0]?.copyValue, "#D4B46A");
  assert.equal(evaluateColor("rgb(212, 180, 106 / 0.5)")[0]?.copyValue, "#D4B46A80");
}

// 3. Unit & Currency Converter
{
  assert.equal(evaluateConversion("32 c to f")?.copyValue, "89.6");
  assert.equal(evaluateConversion("16px to rem")?.copyValue, "1");
  assert.equal(evaluateConversion("2.5 h to min")?.copyValue, "150");
  assert.equal(evaluateConversion("256 mb ke gb")?.copyValue, "0.256");
  const kmToMi = Number(evaluateConversion("100 km to mi")?.copyValue);
  assert.ok(kmToMi > 62.13 && kmToMi < 62.15);

  const mockRates = { USD: 1, IDR: 16000, CNY: 7.2 };
  assert.deepEqual(parseCurrencyQuery("usd to idr"), { amount: 1, from: "USD", to: "IDR" });
  assert.deepEqual(parseCurrencyQuery("0.24 usd to yuan"), { amount: 0.24, from: "USD", to: "CNY" });
  assert.equal(evaluateConversion("usd to idr", mockRates)?.copyValue, "16000");
  assert.equal(evaluateConversion("0.24 usd to yuan", mockRates)?.copyValue, "1.73");
  assert.equal(parseCurrencyQuery("how to fix"), null);
  assert.equal(parseCurrencyQuery("png to jpg"), null);
  assert.equal(parseCurrencyQuery("the to and"), null);
  assert.equal(evaluateConversion("usd to idr", { USD: 0, IDR: 16000 }), null);
}

// 4. Custom Search Bangs (!)
{
  const yt = evaluateBang("!yt lo fi");
  assert.equal(yt.length, 1);
  assert.equal(yt[0].type, "bang");
  assert.equal(yt[0].url, "https://www.youtube.com/results?search_query=lo%20fi");

  const gh = evaluateBang("!gh externalbar");
  assert.equal(gh[0].url, "https://github.com/search?q=externalbar");
  assert.equal(gh[0].icon, "brand-gh");

  const ghHint = evaluateBang("!gh");
  assert.equal(ghHint[0].icon, "brand-gh");

  const hints = evaluateBang("!");
  assert.ok(hints.length >= 10);
  assert.ok(hints.every((h) => h.type === "bang-hint"));
  assert.ok(
    hints.every((h) => typeof h.icon === "string" && h.icon.startsWith("brand-")),
    "Every default bang must have a brand-* icon"
  );

  const custom = evaluateBang("!docs hooks", [
    { trigger: "docs", name: "React Docs", urlTemplate: "https://react.dev/?q=%s" },
  ]);
  assert.equal(custom[0].url, "https://react.dev/?q=hooks");
  assert.equal(custom[0].iconUrl, "https://react.dev/");

  // v1.3 regression: URL scheme normalization & safety validation for custom bangs
  assert.equal(normalizeBangTemplate("example.org/search?q=%s"), "https://example.org/search?q=%s");
  assert.equal(normalizeBangTemplate("localhost:3000/search?q=%s"), "http://localhost:3000/search?q=%s");
  assert.equal(normalizeBangTemplate("example.com:8080/search?q=%s"), "https://example.com:8080/search?q=%s");
  assert.equal(normalizeBangTemplate("https://google.com"), "https://google.com/%s");
  assert.equal(normalizeBangTemplate("https://docs.rs/releases/search?query="), "https://docs.rs/releases/search?query=%s");
  assert.equal(normalizeBangTemplate("javascript:alert(%s)"), null);
  assert.equal(normalizeBangTemplate("data:text/html,%s"), null);
  assert.equal(normalizeBangTemplate("ftp://example.com/%s"), null);
  assert.equal(normalizeBangTemplate("not a url"), null);

  // Invalid bang triggers (spaces/dots) must be rejected by mergeBangs
  const badTriggers = evaluateBang("!", [
    { trigger: "foo bar", name: "Bad Space", urlTemplate: "https://example.org/?q=%s" },
    { trigger: "a.b", name: "Bad Dot", urlTemplate: "https://example.org/?q=%s" },
  ]);
  assert.equal(badTriggers.some((b) => b.title.includes("foo bar") || b.title.includes("a.b")), false);

  // Lone surrogate must never throw URIError
  assert.doesNotThrow(() => evaluateBang("!g \uD800"));
  const badBangRes = evaluateBang("!g \uD800");
  assert.ok(Array.isArray(badBangRes));

  const sanitizedCustom = evaluateBang("!safe test", [
    { trigger: "safe", name: "Safe", urlTemplate: "example.org/s?q=%s" },
    { trigger: "evil", name: "Evil", urlTemplate: "javascript:alert(%s)" },
  ]);
  assert.equal(sanitizedCustom[0].url, "https://example.org/s?q=test");
  assert.equal(evaluateBang("!evil test", [{ trigger: "evil", name: "Evil", urlTemplate: "javascript:alert(%s)" }]).length, 0);
}

// 5. Quick Actions (> Command Palette) & Dev Micro-Tools
{
  const allCmds = evaluateCommandPalette(">", {
    activeTab: { url: "https://example.com", title: "Example", mutedInfo: { muted: false }, pinned: false },
    isBookmarked: false,
  });
  assert.ok(allCmds.some((c) => c.clientAction === "EYEDROPPER"));
  assert.ok(allCmds.some((c) => c.actionId === "TOGGLE_MUTE"));
  assert.ok(allCmds.some((c) => c.actionId === "TOGGLE_PIN"));
  assert.ok(allCmds.some((c) => c.actionId === "REOPEN_TAB"));

  const enc = evaluateCommandPalette(">b64 halo dunia");
  assert.equal(enc[0].type, "tool");
  const dec = evaluateCommandPalette(`>b64d ${enc[0].copyValue}`);
  assert.equal(dec[0].copyValue, "halo dunia");

  const urlEnc = evaluateCommandPalette(">url a b&c");
  assert.equal(urlEnc[0].copyValue, "a%20b%26c");
  const urlDec = evaluateCommandPalette(`>urld ${urlEnc[0].copyValue}`);
  assert.equal(urlDec[0].copyValue, "a b&c");
  assert.doesNotThrow(() => evaluateCommandPalette(">url \uD800"));
  assert.ok(Array.isArray(evaluateCommandPalette(">url \uD800")));

  const uuidRes = evaluateCommandPalette(">uuid");
  assert.match(
    uuidRes[0].copyValue,
    /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
  );

  const nowRes = evaluateCommandPalette(">now");
  assert.equal(nowRes.length, 3);

  const ts10 = evaluateInlineDevTool("1796460589");
  assert.ok(ts10?.copyValue.startsWith("2026-12-05T"));
  assert.equal(ts10?.icon, "clock");
  const ts13 = evaluateInlineDevTool("1796460589000");
  assert.equal(ts13?.copyValue, ts10?.copyValue);
  assert.equal(evaluateInlineDevTool("12345"), null);

  // Every tool/action item must include a non-empty semantic icon key
  assert.equal(evaluateMath("2+2")?.icon, "calc");
  assert.equal(evaluateConversion("32 c to f")?.icon, "convert");
  assert.equal(evaluateConversion("usd to idr", { USD: 1, IDR: 16000 })?.icon, "currency");
  assert.ok(allCmds.every((c) => typeof c.icon === "string" && c.icon.length > 0));
  assert.equal(enc[0].icon, "code");
  assert.equal(urlEnc[0].icon, "link");
  assert.equal(uuidRes[0].icon, "fingerprint");
  assert.ok(nowRes.every((n) => n.icon === "clock"));
  // v1.3 regression: standalone New Tab / chrome-extension:// must not expose page URL actions
  const newTabCmds = evaluateCommandPalette(">", {
    activeTab: { url: "chrome-extension://abcdefghijklmnop/pages/newtab.html?focus=1", title: "New Tab" },
    isBookmarked: false,
  });
  assert.equal(newTabCmds.some((c) => c.id === "copy" || c.id === "copymd" || c.id === "bookmark" || c.id === "incognito"), false);
  assert.ok(newTabCmds.some((c) => c.id === "mute"));
}

console.log("ALL ExternalBar v1.3.1 tools tests PASSED!");
