// core/tools.js
// Pure CSP-safe tools engine for ExternalBar:
// Math calculator, Color parser/converter, Unit & Currency converter,
// Quick Actions (>) palette, Custom Search Bangs (!), and Dev micro-tools.

const MATH_CONSTANTS = {
  pi: Math.PI,
  e: Math.E,
};

const MATH_FUNCTIONS = {
  sqrt: { minArgs: 1, maxArgs: 1, fn: (x) => Math.sqrt(x) },
  cbrt: { minArgs: 1, maxArgs: 1, fn: (x) => Math.cbrt(x) },
  abs: { minArgs: 1, maxArgs: 1, fn: (x) => Math.abs(x) },
  round: { minArgs: 1, maxArgs: 1, fn: (x) => Math.round(x) },
  floor: { minArgs: 1, maxArgs: 1, fn: (x) => Math.floor(x) },
  ceil: { minArgs: 1, maxArgs: 1, fn: (x) => Math.ceil(x) },
  sin: { minArgs: 1, maxArgs: 1, fn: (x) => Math.sin(x) },
  cos: { minArgs: 1, maxArgs: 1, fn: (x) => Math.cos(x) },
  tan: { minArgs: 1, maxArgs: 1, fn: (x) => Math.tan(x) },
  asin: { minArgs: 1, maxArgs: 1, fn: (x) => Math.asin(x) },
  acos: { minArgs: 1, maxArgs: 1, fn: (x) => Math.acos(x) },
  atan: { minArgs: 1, maxArgs: 1, fn: (x) => Math.atan(x) },
  log: { minArgs: 1, maxArgs: 1, fn: (x) => Math.log10(x) },
  log10: { minArgs: 1, maxArgs: 1, fn: (x) => Math.log10(x) },
  log2: { minArgs: 1, maxArgs: 1, fn: (x) => Math.log2(x) },
  ln: { minArgs: 1, maxArgs: 1, fn: (x) => Math.log(x) },
  exp: { minArgs: 1, maxArgs: 1, fn: (x) => Math.exp(x) },
  pow: { minArgs: 2, maxArgs: 2, fn: (a, b) => Math.pow(a, b) },
  min: { minArgs: 1, maxArgs: 16, fn: (...xs) => Math.min(...xs) },
  max: { minArgs: 1, maxArgs: 16, fn: (...xs) => Math.max(...xs) },
};

function tokenizeMath(input) {
  const tokens = [];
  let i = 0;
  let hadSpace = false;
  const len = input.length;

  while (i < len) {
    const ch = input[i];
    if (/\s/.test(ch)) {
      hadSpace = true;
      i++;
      continue;
    }

    const spaceBefore = hadSpace;
    hadSpace = false;

    if (/[0-9.]/.test(ch)) {
      let numStr = "";
      let dotCount = 0;
      while (i < len && /[0-9.]/.test(input[i])) {
        if (input[i] === ".") dotCount++;
        if (dotCount > 1) return null;
        numStr += input[i++];
      }
      if (numStr === ".") return null;
      const val = Number(numStr);
      if (!Number.isFinite(val)) return null;
      tokens.push({ type: "num", value: val, spaceBefore });
      continue;
    }

    if (/[a-zA-Z_]/.test(ch)) {
      let id = "";
      while (i < len && /[a-zA-Z0-9_]/.test(input[i])) {
        id += input[i++];
      }
      const lower = id.toLowerCase();
      if (lower === "mod") {
        tokens.push({ type: "op", value: "mod", spaceBefore });
      } else {
        tokens.push({ type: "id", value: lower, spaceBefore });
      }
      continue;
    }

    if (ch === "*" && input[i + 1] === "*") {
      tokens.push({ type: "op", value: "^", spaceBefore });
      i += 2;
      continue;
    }

    if ("+-*/%^(),".includes(ch)) {
      const type = ch === "(" || ch === ")" || ch === "," ? ch : "op";
      tokens.push({ type, value: ch, spaceBefore });
      i++;
      continue;
    }

    return null;
  }

  return tokens;
}

const MAX_MATH_INPUT_LEN = 256;
const MAX_MATH_DEPTH = 64;

export function evaluateMath(rawInput = "") {
  const trimmed = String(rawInput).trim();
  if (!trimmed || trimmed.length > MAX_MATH_INPUT_LEN) return null;

  // Reject bare numbers, IP addresses, ISO dates, or bare constants
  if (/^[+-]?\d+(?:\.\d+)?$/.test(trimmed)) return null;
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) return null;
  if (/^\d+(?:\.\d+){2,}$/.test(trimmed)) return null;
  if (/^(pi|e)$/i.test(trimmed)) return null;

  const normalized = trimmed
    .replace(/(\d+(?:\.\d+)?)%\s+of\s+/gi, "($1/100)*")
    .replace(/[×]/g, "*")
    .replace(/[÷]/g, "/")
    .replace(/[−]/g, "-");

  const tokens = tokenizeMath(normalized);
  if (!tokens || tokens.length === 0) return null;

  let pos = 0;
  let opCount = 0;
  let depth = 0;
  const peek = () => tokens[pos] || null;
  const consume = () => tokens[pos++];

  function parseExpr() {
    let left = parseTerm();
    if (!left) return null;

    while (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      const op = consume().value;
      const right = parseTerm();
      if (!right) return null;
      opCount++;
      if (right.isPercent) {
        const delta = left.value * right.value;
        left = { value: op === "+" ? left.value + delta : left.value - delta, isPercent: false };
      } else {
        left = { value: op === "+" ? left.value + right.value : left.value - right.value, isPercent: false };
      }
    }
    return left;
  }

  function parseTerm() {
    let left = parsePower();
    if (!left) return null;

    while (
      peek()?.type === "op" &&
      (peek().value === "*" ||
        peek().value === "/" ||
        peek().value === "mod" ||
        peek().value === "%")
    ) {
      const op = consume().value;
      const right = parsePower();
      if (!right) return null;
      opCount++;
      if (op === "*") {
        left = { value: left.value * right.value, isPercent: false };
      } else if (op === "/") {
        if (right.value === 0) return null;
        left = { value: left.value / right.value, isPercent: false };
      } else {
        if (right.value === 0) return null;
        left = { value: left.value % right.value, isPercent: false };
      }
    }
    return left;
  }

  function parsePower() {
    const base = parseUnary();
    if (!base) return null;
    if (peek()?.type === "op" && peek().value === "^") {
      if (++depth > MAX_MATH_DEPTH) {
        depth--;
        return null;
      }
      consume();
      const exp = parsePower();
      depth--;
      if (!exp) return null;
      opCount++;
      return { value: Math.pow(base.value, exp.value), isPercent: false };
    }
    return base;
  }

  function parseUnary() {
    if (peek()?.type === "op" && (peek().value === "+" || peek().value === "-")) {
      if (++depth > MAX_MATH_DEPTH) {
        depth--;
        return null;
      }
      const op = consume().value;
      const operand = parseUnary();
      depth--;
      if (!operand) return null;
      if (op === "-") opCount++;
      return {
        value: op === "-" ? -operand.value : operand.value,
        isPercent: operand.isPercent,
      };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let node = parsePrimary();
    if (!node) return null;

    while (peek()?.type === "op" && peek().value === "%") {
      const cur = peek();
      const next = tokens[pos + 1];
      const afterNext = tokens[pos + 2];
      const looksLikeBinaryMod =
        cur.spaceBefore &&
        next?.type === "op" &&
        (next.value === "+" || next.value === "-") &&
        next.spaceBefore &&
        Boolean(afterNext) &&
        !afterNext.spaceBefore &&
        (afterNext.type === "num" ||
          afterNext.type === "id" ||
          afterNext.type === "(" ||
          (afterNext.type === "op" && (afterNext.value === "+" || afterNext.value === "-")));
      const isPostfix =
        !next ||
        next.type === ")" ||
        next.type === "," ||
        (!looksLikeBinaryMod &&
          next.type === "op" &&
          ["+", "-", "*", "/", "^"].includes(next.value));
      if (!isPostfix) break;
      consume();
      opCount++;
      node = { value: node.value / 100, isPercent: true };
    }
    return node;
  }

  function parsePrimary() {
    const tok = peek();
    if (!tok) return null;

    if (tok.type === "num") {
      consume();
      return { value: tok.value, isPercent: false };
    }

    if (tok.type === "(") {
      if (++depth > MAX_MATH_DEPTH) {
        depth--;
        return null;
      }
      consume();
      const inner = parseExpr();
      depth--;
      if (!inner || peek()?.type !== ")") return null;
      consume();
      return { value: inner.value, isPercent: inner.isPercent };
    }

    if (tok.type === "id") {
      consume();
      if (peek()?.type === "(") {
        const spec = MATH_FUNCTIONS[tok.value];
        if (!spec) return null;
        if (++depth > MAX_MATH_DEPTH) {
          depth--;
          return null;
        }
        consume();
        const args = [];
        if (peek()?.type !== ")") {
          while (true) {
            const arg = parseExpr();
            if (!arg) {
              depth--;
              return null;
            }
            args.push(arg.value);
            if (peek()?.type === ",") {
              consume();
              continue;
            }
            break;
          }
        }
        depth--;
        if (peek()?.type !== ")") return null;
        consume();
        if (args.length < spec.minArgs || args.length > spec.maxArgs) return null;
        opCount++;
        const out = spec.fn(...args);
        if (!Number.isFinite(out)) return null;
        return { value: out, isPercent: false };
      }

      if (Object.prototype.hasOwnProperty.call(MATH_CONSTANTS, tok.value)) {
        return { value: MATH_CONSTANTS[tok.value], isPercent: false };
      }
      return null;
    }

    return null;
  }

  const parsed = parseExpr();
  if (!parsed || pos !== tokens.length || opCount === 0) return null;
  if (!Number.isFinite(parsed.value)) return null;

  const cleaned = Math.abs(parsed.value) < 1e-12 ? 0 : Number(parsed.value.toPrecision(12));
  const copyValue = Object.is(cleaned, -0) ? "0" : String(cleaned);

  return {
    type: "tool",
    toolKind: "math",
    icon: "calc",
    keepOpenAndReplace: true,
    copyValue,
    title: `= ${copyValue}`,
    displayUrl: `${trimmed} · Enter salin & lanjut hitung`,
    badge: "Math",
    score: Infinity,
  };
}

// ---------- Color Parser & Converter ----------

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function rgbToHex(r, g, b, a = 1) {
  const toHex = (v) => clampByte(v).toString(16).padStart(2, "0").toUpperCase();
  const base = `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  if (a < 1) {
    return `${base}${toHex(a * 255)}`;
  }
  return base;
}

function rgbToHsl(r, g, b) {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    if (max === rn) h = (gn - bn) / d + (gn < bn ? 6 : 0);
    else if (max === gn) h = (bn - rn) / d + 2;
    else h = (rn - gn) / d + 4;
    h /= 6;
  }

  return [Math.round(h * 360), Math.round(s * 100), Math.round(l * 100)];
}

function hslToRgb(h, s, l) {
  const hn = (((h % 360) + 360) % 360) / 360;
  const sn = Math.max(0, Math.min(100, s)) / 100;
  const ln = Math.max(0, Math.min(100, l)) / 100;

  if (sn === 0) {
    const v = clampByte(ln * 255);
    return [v, v, v];
  }

  const hue2rgb = (p, q, t) => {
    let tt = t;
    if (tt < 0) tt += 1;
    if (tt > 1) tt -= 1;
    if (tt < 1 / 6) return p + (q - p) * 6 * tt;
    if (tt < 1 / 2) return q;
    if (tt < 2 / 3) return p + (q - p) * (2 / 3 - tt) * 6;
    return p;
  };

  const q = ln < 0.5 ? ln * (1 + sn) : ln + sn - ln * sn;
  const p = 2 * ln - q;
  return [
    clampByte(hue2rgb(p, q, hn + 1 / 3) * 255),
    clampByte(hue2rgb(p, q, hn) * 255),
    clampByte(hue2rgb(p, q, hn - 1 / 3) * 255),
  ];
}

export function evaluateColor(rawInput = "") {
  const trimmed = String(rawInput).trim();
  if (!trimmed || trimmed.length > 128) return [];

  let r, g, b;
  let a = 1;

  const hexMatch = trimmed.match(/^#([0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i);
  const rgbMatch = trimmed.match(
    /^rgba?\(\s*(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*,\s*|\s+)(\d{1,3})(?:\s*[,/]\s*(\d*\.?\d+%?))?\s*\)$/i
  );
  const hslMatch = trimmed.match(
    /^hsla?\(\s*(-?\d+(?:\.\d+)?)(?:deg)?(?:\s*,\s*|\s+)(\d+(?:\.\d+)?)%(?:\s*,\s*|\s+)(\d+(?:\.\d+)?)%(?:\s*[,/]\s*(\d*\.?\d+%?))?\s*\)$/i
  );

  if (hexMatch) {
    const hex = hexMatch[1];
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
      if (hex.length === 8) {
        a = Number((parseInt(hex.slice(6, 8), 16) / 255).toFixed(2));
      }
    }
  } else if (rgbMatch) {
    r = Number(rgbMatch[1]);
    g = Number(rgbMatch[2]);
    b = Number(rgbMatch[3]);
    if (r > 255 || g > 255 || b > 255) return [];
    if (rgbMatch[4]) {
      a = rgbMatch[4].endsWith("%") ? parseFloat(rgbMatch[4]) / 100 : parseFloat(rgbMatch[4]);
      a = Math.max(0, Math.min(1, Number(a.toFixed(2))));
    }
  } else if (hslMatch) {
    const h = Number(hslMatch[1]);
    const s = Number(hslMatch[2]);
    const l = Number(hslMatch[3]);
    if (s > 100 || l > 100) return [];
    [r, g, b] = hslToRgb(h, s, l);
    if (hslMatch[4]) {
      a = hslMatch[4].endsWith("%") ? parseFloat(hslMatch[4]) / 100 : parseFloat(hslMatch[4]);
      a = Math.max(0, Math.min(1, Number(a.toFixed(2))));
    }
  } else {
    return [];
  }

  const hexStr = rgbToHex(r, g, b, a);
  const rgbStr = a < 1 ? `rgba(${r}, ${g}, ${b}, ${a})` : `rgb(${r}, ${g}, ${b})`;
  const [hh, hs, hl] = rgbToHsl(r, g, b);
  const hslStr = a < 1 ? `hsla(${hh}, ${hs}%, ${hl}%, ${a})` : `hsl(${hh}, ${hs}%, ${hl}%)`;

  return [
    {
      type: "tool",
      toolKind: "color",
      swatchColor: hexStr,
      copyValue: hexStr,
      title: hexStr,
      displayUrl: `${rgbStr} · ${hslStr}`,
      badge: "Color",
      score: Infinity,
    },
    {
      type: "tool",
      toolKind: "color",
      swatchColor: hexStr,
      copyValue: rgbStr,
      title: rgbStr,
      displayUrl: "Salin format RGB",
      badge: "Color",
      score: Infinity - 1,
    },
    {
      type: "tool",
      toolKind: "color",
      swatchColor: hexStr,
      copyValue: hslStr,
      title: hslStr,
      displayUrl: "Salin format HSL",
      badge: "Color",
      score: Infinity - 2,
    },
  ];
}

// ---------- Unit & Currency Converter ----------

const UNIT_GROUPS = {
  length: {
    mm: 0.001,
    cm: 0.01,
    m: 1,
    meter: 1,
    meters: 1,
    km: 1000,
    in: 0.0254,
    inch: 0.0254,
    inches: 0.0254,
    ft: 0.3048,
    foot: 0.3048,
    feet: 0.3048,
    yd: 0.9144,
    yard: 0.9144,
    yards: 0.9144,
    mi: 1609.344,
    mile: 1609.344,
    miles: 1609.344,
  },
  mass: {
    mg: 0.001,
    g: 1,
    gram: 1,
    grams: 1,
    kg: 1000,
    oz: 28.349523125,
    lb: 453.59237,
    lbs: 453.59237,
    ton: 1_000_000,
  },
  data: {
    b: 1,
    byte: 1,
    bytes: 1,
    kb: 1000,
    mb: 1_000_000,
    gb: 1_000_000_000,
    tb: 1_000_000_000_000,
    kib: 1024,
    mib: 1024 ** 2,
    gib: 1024 ** 3,
  },
  time: {
    ms: 0.001,
    s: 1,
    sec: 1,
    secs: 1,
    second: 1,
    seconds: 1,
    min: 60,
    mins: 60,
    minute: 60,
    minutes: 60,
    h: 3600,
    hr: 3600,
    hrs: 3600,
    hour: 3600,
    hours: 3600,
    d: 86400,
    day: 86400,
    days: 86400,
    wk: 604800,
    week: 604800,
    weeks: 604800,
  },
  css: {
    px: 1,
    rem: 16,
    em: 16,
    pt: 4 / 3,
  },
};

const TEMP_ALIASES = {
  c: "C",
  "°c": "C",
  celsius: "C",
  celcius: "C",
  f: "F",
  "°f": "F",
  fahrenheit: "F",
  k: "K",
  kelvin: "K",
};

const CURRENCY_ALIASES = {
  usd: "USD",
  dollar: "USD",
  dollars: "USD",
  $: "USD",
  idr: "IDR",
  rupiah: "IDR",
  rp: "IDR",
  cny: "CNY",
  yuan: "CNY",
  rmb: "CNY",
  jpy: "JPY",
  yen: "JPY",
  "¥": "JPY",
  eur: "EUR",
  euro: "EUR",
  euros: "EUR",
  "€": "EUR",
  gbp: "GBP",
  pound: "GBP",
  pounds: "GBP",
  "£": "GBP",
  sgd: "SGD",
  myr: "MYR",
  ringgit: "MYR",
  krw: "KRW",
  won: "KRW",
  aud: "AUD",
  cad: "CAD",
  chf: "CHF",
  hkd: "HKD",
  thb: "THB",
  baht: "THB",
  php: "PHP",
  vnd: "VND",
  inr: "INR",
  twd: "TWD",
  nzd: "NZD",
};

const KNOWN_CURRENCY_CODES = new Set([
  ...Object.values(CURRENCY_ALIASES),
  "AED", "ARS", "BDT", "BGN", "BHD", "BRL", "CLP", "COP", "CZK", "DKK",
  "EGP", "HUF", "ILS", "IQD", "ISK", "JOD", "KES", "KWD", "KZT", "LKR",
  "MAD", "MXN", "NGN", "NOK", "NPR", "OMR", "PEN", "PKR", "PLN", "QAR",
  "RON", "RSD", "RUB", "SAR", "SEK", "TRY", "UAH", "UZS", "ZAR",
]);

const CONVERSION_RE =
  /^(\d+(?:\.\d+)?)?\s*([a-zA-Z°$€£¥]+)\s+(?:to|in|ke|=)\s+([a-zA-Z°$€£¥]+)$/i;

function isKnownOfflineUnit(token) {
  const lower = token.toLowerCase();
  if (TEMP_ALIASES[lower]) return true;
  return Object.values(UNIT_GROUPS).some((tbl) => Object.prototype.hasOwnProperty.call(tbl, lower));
}

function resolveCurrencyCode(token, currencyRates = null) {
  const lower = token.toLowerCase();
  if (CURRENCY_ALIASES[lower]) return CURRENCY_ALIASES[lower];
  if (isKnownOfflineUnit(lower)) return null;
  if (/^[a-z]{3}$/i.test(token)) {
    const upper = token.toUpperCase();
    if (currencyRates) {
      return Object.prototype.hasOwnProperty.call(currencyRates, upper) ? upper : null;
    }
    return KNOWN_CURRENCY_CODES.has(upper) ? upper : null;
  }
  return null;
}

export function parseCurrencyQuery(rawInput = "") {
  const m = String(rawInput).trim().match(CONVERSION_RE);
  if (!m) return null;
  const amount = m[1] !== undefined ? Number(m[1]) : 1;
  if (!Number.isFinite(amount)) return null;
  const from = resolveCurrencyCode(m[2]);
  const to = resolveCurrencyCode(m[3]);
  if (!from || !to || from === to) return null;
  return { amount, from, to };
}

function formatCleanNumber(num, maxDecimals = 6) {
  const abs = Math.abs(num);
  if (abs < 1e-12) return "0";
  const rounded = Number(num.toFixed(maxDecimals));
  return String(rounded);
}

export function evaluateConversion(rawInput = "", currencyRates = null) {
  const m = String(rawInput).trim().match(CONVERSION_RE);
  if (!m) return null;

  const hasAmount = m[1] !== undefined;
  const amount = hasAmount ? Number(m[1]) : 1;
  if (!Number.isFinite(amount)) return null;

  const fromRaw = m[2].toLowerCase();
  const toRaw = m[3].toLowerCase();

  // Offline Temperature (requires explicit number)
  if (hasAmount && TEMP_ALIASES[fromRaw] && TEMP_ALIASES[toRaw]) {
    const fromT = TEMP_ALIASES[fromRaw];
    const toT = TEMP_ALIASES[toRaw];
    if (fromT === toT) return null;
    let c = amount;
    if (fromT === "F") c = ((amount - 32) * 5) / 9;
    else if (fromT === "K") c = amount - 273.15;

    let out = c;
    if (toT === "F") out = (c * 9) / 5 + 32;
    else if (toT === "K") out = c + 273.15;

    const copyValue = formatCleanNumber(out, 4);
    return {
      type: "tool",
      toolKind: "unit",
      icon: "convert",
      copyValue,
      title: `= ${copyValue} °${toT}`,
      displayUrl: `${amount} °${fromT} → °${toT} · Enter untuk salin`,
      badge: "Unit",
      score: Infinity,
    };
  }

  // Offline Unit tables (requires explicit number)
  if (hasAmount) {
    for (const tbl of Object.values(UNIT_GROUPS)) {
      if (
        Object.prototype.hasOwnProperty.call(tbl, fromRaw) &&
        Object.prototype.hasOwnProperty.call(tbl, toRaw)
      ) {
        if (fromRaw === toRaw) return null;
        const result = (amount * tbl[fromRaw]) / tbl[toRaw];
        const copyValue = formatCleanNumber(result, 6);
        return {
          type: "tool",
          toolKind: "unit",
          icon: "convert",
          copyValue,
          title: `= ${copyValue} ${m[3]}`,
          displayUrl: `${amount} ${m[2]} → ${m[3]} · Enter untuk salin`,
          badge: "Unit",
          score: Infinity,
        };
      }
    }
  }

  // Currency Conversion (optional cached rates)
  if (currencyRates) {
    const fromCode = resolveCurrencyCode(m[2], currencyRates);
    const toCode = resolveCurrencyCode(m[3], currencyRates);
    if (
      fromCode &&
      toCode &&
      fromCode !== toCode &&
      Number.isFinite(currencyRates[fromCode]) &&
      currencyRates[fromCode] > 0 &&
      Number.isFinite(currencyRates[toCode])
    ) {
      const converted = amount * (currencyRates[toCode] / currencyRates[fromCode]);
      if (!Number.isFinite(converted)) return null;
      const decimals = ["IDR", "JPY", "KRW", "VND"].includes(toCode) && converted >= 100 ? 0 : 2;
      const copyValue = formatCleanNumber(converted, decimals);
      const formatted = Number(copyValue).toLocaleString("en-US", {
        maximumFractionDigits: decimals,
      });
      return {
        type: "tool",
        toolKind: "currency",
        icon: "currency",
        copyValue,
        title: `= ${formatted} ${toCode}`,
        displayUrl: `${amount} ${fromCode} → ${toCode} · Rates by ExchangeRate-API`,
        badge: "FX",
        score: Infinity,
      };
    }
  }

  return null;
}

// ---------- Dev Micro-Tools ----------

function safeEncodeURIComponent(value) {
  const str = String(value);
  try {
    return encodeURIComponent(typeof str.toWellFormed === "function" ? str.toWellFormed() : str);
  } catch {
    return null;
  }
}

export function utf8ToBase64(str = "") {
  const bytes = new TextEncoder().encode(String(str));
  let bin = "";
  for (const b of bytes) {
    bin += String.fromCharCode(b);
  }
  return btoa(bin);
}

export function base64ToUtf8(b64 = "") {
  const bin = atob(String(b64).trim());
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) {
    bytes[i] = bin.charCodeAt(i);
  }
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function evaluateInlineDevTool(rawInput = "") {
  const trimmed = String(rawInput).trim();
  if (!/^\d{10}$|^\d{13}$/.test(trimmed)) return null;

  const num = Number(trimmed);
  const ms = trimmed.length === 10 ? num * 1000 : num;
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return null;

  const iso = dt.toISOString();
  return {
    type: "tool",
    toolKind: "time",
    icon: "clock",
    copyValue: iso,
    title: iso,
    displayUrl: `Unix (${trimmed.length === 10 ? "sec" : "ms"}): ${dt.toLocaleString()}`,
    badge: "Time",
    score: Infinity,
  };
}

// ---------- Quick Actions (> Command Palette) ----------

export function evaluateCommandPalette(rawInput = "", context = {}) {
  const trimmed = String(rawInput).trim();
  if (!trimmed.startsWith(">")) return [];

  const cmdText = trimmed.slice(1).trim();
  const activeTab = context.activeTab || null;
  const rawActiveUrl = activeTab?.url || "";
  const isInternalBlank =
    !rawActiveUrl ||
    /^(?:(?:chrome|brave|edge|vivaldi):\/\/(?:newtab|blank|startpage)|about:(?:blank|newtab)|chrome-extension:\/\/)/i.test(
      rawActiveUrl
    );
  const activeUrl = isInternalBlank ? "" : rawActiveUrl;
  const activeTitle = activeTab?.title || activeUrl;
  const isBookmarked = Boolean(context.isBookmarked);

  const b64Enc = cmdText.match(/^b64\s+(.+)$/i);
  if (b64Enc) {
    const out = utf8ToBase64(b64Enc[1]);
    return [
      {
        type: "tool",
        toolKind: "base64",
        icon: "code",
        copyValue: out,
        title: out,
        displayUrl: "Base64 Encoded · Enter untuk salin",
        badge: "Base64",
      },
    ];
  }

  const b64Dec = cmdText.match(/^b64d\s+(.+)$/i);
  if (b64Dec) {
    try {
      const out = base64ToUtf8(b64Dec[1]);
      return [
        {
          type: "tool",
          toolKind: "base64",
          icon: "code",
          copyValue: out,
          title: out,
          displayUrl: "Base64 Decoded · Enter untuk salin",
          badge: "Base64",
        },
      ];
    } catch {
      return [
        {
          type: "command-hint",
          icon: "code",
          fillText: `>b64d ${b64Dec[1]}`,
          title: "Base64 tidak valid",
          displayUrl: "Periksa kembali string Base64 Anda",
          badge: "Base64",
        },
      ];
    }
  }

  const urlEnc = cmdText.match(/^url\s+(.+)$/i);
  if (urlEnc) {
    const out = safeEncodeURIComponent(urlEnc[1]);
    if (out === null) {
      return [
        {
          type: "command-hint",
          icon: "link",
          fillText: `>url ${urlEnc[1]}`,
          title: "Teks tidak valid untuk URL encoding",
          displayUrl: "Hapus karakter Unicode yang tidak lengkap",
          badge: "URL",
        },
      ];
    }
    return [
      {
        type: "tool",
        toolKind: "url",
        icon: "link",
        copyValue: out,
        title: out,
        displayUrl: "URL Encoded · Enter untuk salin",
        badge: "URL",
      },
    ];
  }

  const urlDec = cmdText.match(/^urld\s+(.+)$/i);
  if (urlDec) {
    try {
      const out = decodeURIComponent(urlDec[1]);
      return [
        {
          type: "tool",
          toolKind: "url",
          icon: "link",
          copyValue: out,
          title: out,
          displayUrl: "URL Decoded · Enter untuk salin",
          badge: "URL",
        },
      ];
    } catch {
      return [
        {
          type: "command-hint",
          icon: "link",
          fillText: `>urld ${urlDec[1]}`,
          title: "Format URL encoding tidak valid",
          displayUrl: "Periksa kembali karakter %XX pada teks",
          badge: "URL",
        },
      ];
    }
  }

  if (/^uuid\b/i.test(cmdText)) {
    const id = crypto.randomUUID();
    return [
      {
        type: "tool",
        toolKind: "uuid",
        icon: "fingerprint",
        copyValue: id,
        title: id,
        displayUrl: "UUID v4 baru · Enter untuk salin",
        badge: "UUID",
      },
    ];
  }

  if (/^(now|ts|timestamp)\b/i.test(cmdText)) {
    const nowMs = Date.now();
    const nowSec = Math.floor(nowMs / 1000);
    const iso = new Date(nowMs).toISOString();
    return [
      {
        type: "tool",
        toolKind: "time",
        icon: "clock",
        copyValue: String(nowSec),
        title: String(nowSec),
        displayUrl: "Unix Timestamp (detik) · Enter untuk salin",
        badge: "Time",
      },
      {
        type: "tool",
        toolKind: "time",
        icon: "clock",
        copyValue: String(nowMs),
        title: String(nowMs),
        displayUrl: "Unix Timestamp (milidetik) · Enter untuk salin",
        badge: "Time",
      },
      {
        type: "tool",
        toolKind: "time",
        icon: "clock",
        copyValue: iso,
        title: iso,
        displayUrl: "ISO 8601 UTC · Enter untuk salin",
        badge: "Time",
      },
    ];
  }

  const uuidVal = crypto.randomUUID();
  const nowSecVal = String(Math.floor(Date.now() / 1000));
  const catalog = [
    {
      id: "color",
      keywords: "color picker eyedropper hex rgb ambil warna",
      type: "action",
      icon: "eyedropper",
      clientAction: "EYEDROPPER",
      title: "Color Picker (Eyedropper)",
      displayUrl: "Ambil warna dari layar ke clipboard",
      badge: "Color",
    },
    {
      id: "mute",
      keywords: "mute unmute audio sound suara tab",
      type: "action",
      icon: activeTab?.mutedInfo?.muted ? "volume-on" : "volume-off",
      actionId: "TOGGLE_MUTE",
      title: activeTab?.mutedInfo?.muted ? "Unmute Tab Ini" : "Mute Tab Ini",
      displayUrl: "Bisukan atau nyalakan suara tab aktif",
      badge: "Action",
    },
    {
      id: "pin",
      keywords: "pin unpin tab sematkan",
      type: "action",
      icon: "pin",
      actionId: "TOGGLE_PIN",
      title: activeTab?.pinned ? "Unpin Tab Ini" : "Pin Tab Ini",
      displayUrl: "Sematkan atau lepas sematan tab aktif",
      badge: "Action",
    },
    {
      id: "dup",
      keywords: "dup duplicate gandakan salin tab",
      type: "action",
      icon: "duplicate",
      actionId: "DUPLICATE_TAB",
      title: "Duplicate Tab Ini",
      displayUrl: "Buka salinan tab aktif di sebelah",
      badge: "Action",
    },
    {
      id: "reopen",
      keywords: "reopen undo closed tab restore kembalikan",
      type: "action",
      icon: "undo",
      actionId: "REOPEN_TAB",
      title: "Reopen Closed Tab",
      displayUrl: "Pulihkan tab yang terakhir ditutup",
      badge: "Action",
    },
    ...(activeUrl
      ? [
          {
            id: "copy",
            keywords: "copy url link salin alamat",
            type: "tool",
            toolKind: "copy",
            icon: "copy",
            copyValue: activeUrl,
            title: "Copy URL Tab Aktif",
            displayUrl: activeUrl,
            badge: "Copy",
          },
          {
            id: "copymd",
            keywords: "copymd markdown copy link md",
            type: "tool",
            toolKind: "copy",
            icon: "markdown",
            copyValue: `[${activeTitle}](${activeUrl})`,
            title: "Copy Link sebagai Markdown",
            displayUrl: `[${activeTitle}](${activeUrl})`,
            badge: "Copy",
          },
          {
            id: "bookmark",
            keywords: "bookmark star simpan favorit",
            type: "action",
            icon: isBookmarked ? "bookmark-filled" : "bookmark",
            actionId: "TOGGLE_BOOKMARK",
            title: isBookmarked ? "Hapus Bookmark Halaman Ini" : "Bookmark Halaman Ini",
            displayUrl: activeUrl,
            badge: "Action",
          },
          {
            id: "incognito",
            keywords: "incognito private window rahasia",
            type: "action",
            icon: "incognito",
            actionId: "OPEN_INCOGNITO",
            title: "Buka URL Ini di Jendela Private / Incognito",
            displayUrl: activeUrl,
            badge: "Action",
          },
        ]
      : []),
    {
      id: "reload",
      keywords: "reload refresh hard cache muat ulang",
      type: "action",
      icon: "refresh",
      actionId: "HARD_RELOAD",
      title: "Hard Reload Tab (Bypass Cache)",
      displayUrl: "Muat ulang halaman tanpa cache",
      badge: "Action",
    },
    {
      id: "close",
      keywords: "close tutup tab",
      type: "action",
      icon: "close",
      actionId: "CLOSE_TAB",
      title: "Tutup Tab Ini",
      displayUrl: "Menutup tab yang sedang aktif",
      badge: "Action",
    },
    {
      id: "close-others",
      keywords: "close others tutup semua tab lain",
      type: "action",
      icon: "close-others",
      actionId: "CLOSE_OTHER_TABS",
      title: "Tutup Semua Tab Lain di Jendela Ini",
      displayUrl: "Pertahankan tab aktif & tab yang di-pin",
      badge: "Action",
    },
    {
      id: "uuid",
      keywords: "uuid guid random id",
      type: "tool",
      toolKind: "uuid",
      icon: "fingerprint",
      copyValue: uuidVal,
      title: `UUID: ${uuidVal}`,
      displayUrl: "Generate & salin UUID v4",
      badge: "UUID",
    },
    {
      id: "now",
      keywords: "now ts timestamp unix waktu tanggal",
      type: "tool",
      toolKind: "time",
      icon: "clock",
      copyValue: nowSecVal,
      title: nowSecVal,
      displayUrl: `Unix Timestamp · ${new Date().toISOString()}`,
      badge: "Time",
    },
    {
      id: "b64",
      keywords: "b64 base64 encode",
      type: "command-hint",
      icon: "code",
      fillText: ">b64 ",
      title: ">b64 <teks> — Base64 Encode",
      displayUrl: "Ubah teks menjadi Base64",
      badge: "Base64",
    },
    {
      id: "b64d",
      keywords: "b64d base64 decode",
      type: "command-hint",
      icon: "code",
      fillText: ">b64d ",
      title: ">b64d <kode> — Base64 Decode",
      displayUrl: "Terjemahkan Base64 ke teks",
      badge: "Base64",
    },
    {
      id: "url",
      keywords: "url encode uri",
      type: "command-hint",
      icon: "link",
      fillText: ">url ",
      title: ">url <teks> — URL Encode",
      displayUrl: "Encode teks untuk parameter URL",
      badge: "URL",
    },
    {
      id: "urld",
      keywords: "urld url decode uri",
      type: "command-hint",
      icon: "link",
      fillText: ">urld ",
      title: ">urld <teks> — URL Decode",
      displayUrl: "Decode parameter URL menjadi teks",
      badge: "URL",
    },
    {
      id: "downloads",
      keywords: "downloads unduhan",
      type: "action",
      icon: "download",
      actionId: "OPEN_INTERNAL_URL",
      targetUrl: "chrome://downloads",
      title: "Buka Downloads",
      displayUrl: "chrome://downloads",
      badge: "Page",
    },
    {
      id: "extensions",
      keywords: "extensions ekstensi addons",
      type: "action",
      icon: "puzzle",
      actionId: "OPEN_INTERNAL_URL",
      targetUrl: "chrome://extensions",
      title: "Buka Extensions",
      displayUrl: "chrome://extensions",
      badge: "Page",
    },
    {
      id: "shortcuts",
      keywords: "shortcuts keybindings pintasan keyboard",
      type: "action",
      icon: "keyboard",
      actionId: "OPEN_INTERNAL_URL",
      targetUrl: "chrome://extensions/shortcuts",
      title: "Buka Extension Shortcuts",
      displayUrl: "chrome://extensions/shortcuts",
      badge: "Page",
    },
    {
      id: "history",
      keywords: "history riwayat",
      type: "action",
      icon: "history",
      actionId: "OPEN_INTERNAL_URL",
      targetUrl: "chrome://history",
      title: "Buka History",
      displayUrl: "chrome://history",
      badge: "Page",
    },
    {
      id: "settings",
      keywords: "settings pengaturan preferensi",
      type: "action",
      icon: "settings",
      actionId: "OPEN_INTERNAL_URL",
      targetUrl: "chrome://settings",
      title: "Buka Settings",
      displayUrl: "chrome://settings",
      badge: "Page",
    },
  ];

  if (!cmdText) return catalog;
  const tokens = cmdText.toLowerCase().split(/\s+/).filter(Boolean);
  return catalog.filter((item) => {
    const hay = `${item.id} ${item.keywords} ${item.title} ${item.displayUrl}`.toLowerCase();
    return tokens.every((t) => hay.includes(t));
  });
}

// ---------- Custom Search Bangs (!) ----------

function extractOriginUrl(urlTemplate = "") {
  try {
    return new URL(String(urlTemplate).replace(/%s/g, "q")).origin + "/";
  } catch {
    return "";
  }
}

export const DEFAULT_BANGS = [
  {
    trigger: "yt",
    name: "YouTube",
    icon: "brand-yt",
    urlTemplate: "https://www.youtube.com/results?search_query=%s",
  },
  {
    trigger: "gh",
    name: "GitHub",
    icon: "brand-gh",
    urlTemplate: "https://github.com/search?q=%s",
  },
  {
    trigger: "w",
    name: "Wikipedia",
    icon: "brand-wiki",
    urlTemplate: "https://en.wikipedia.org/wiki/Special:Search?search=%s",
  },
  {
    trigger: "wid",
    name: "Wikipedia ID",
    icon: "brand-wiki",
    urlTemplate: "https://id.wikipedia.org/wiki/Special:Search?search=%s",
  },
  {
    trigger: "rd",
    name: "Reddit",
    icon: "brand-reddit",
    urlTemplate: "https://www.reddit.com/search/?q=%s",
  },
  {
    trigger: "g",
    name: "Google",
    icon: "brand-google",
    urlTemplate: "https://www.google.com/search?q=%s",
  },
  {
    trigger: "mdn",
    name: "MDN Web Docs",
    icon: "brand-mdn",
    urlTemplate: "https://developer.mozilla.org/en-US/search?q=%s",
  },
  {
    trigger: "npm",
    name: "npm",
    icon: "brand-npm",
    urlTemplate: "https://www.npmjs.com/search?q=%s",
  },
  {
    trigger: "maps",
    name: "Google Maps",
    icon: "brand-maps",
    urlTemplate: "https://www.google.com/maps/search/%s",
  },
  {
    trigger: "tr",
    name: "Google Translate",
    icon: "brand-translate",
    urlTemplate: "https://translate.google.com/?sl=auto&tl=id&text=%s",
  },
];

export function normalizeBangTemplate(rawTemplate = "") {
  const trimmed = String(rawTemplate || "").trim();
  if (!trimmed || /\s/.test(trimmed)) return null;

  let candidate = trimmed;
  if (/^https?:\/\//i.test(candidate)) {
    // Already http/https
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

export function mergeBangs(customBangs = []) {
  const byTrigger = new Map();
  for (const b of DEFAULT_BANGS) {
    byTrigger.set(b.trigger.toLowerCase(), {
      ...b,
      trigger: b.trigger.toLowerCase(),
      iconUrl: extractOriginUrl(b.urlTemplate),
    });
  }
  if (Array.isArray(customBangs)) {
    for (const cb of customBangs) {
      const trig = String(cb?.trigger || "")
        .replace(/^!/, "")
        .trim()
        .toLowerCase();
      const finalTpl = normalizeBangTemplate(cb?.urlTemplate);
      if (!trig || !/^[a-z0-9_-]+$/i.test(trig) || !finalTpl) continue;
      byTrigger.set(trig, {
        trigger: trig,
        name: String(cb.name || trig.toUpperCase()).trim(),
        urlTemplate: finalTpl,
        icon: cb.icon || "",
        iconUrl: extractOriginUrl(finalTpl),
      });
    }
  }
  return Array.from(byTrigger.values());
}

export function evaluateBang(rawInput = "", customBangs = []) {
  const trimmed = String(rawInput).trim();
  if (!trimmed.startsWith("!")) return [];

  const bangs = mergeBangs(customBangs);
  const fullMatch = trimmed.match(/^!([a-z0-9_-]+)\s+(.+)$/i);
  if (fullMatch) {
    const trig = fullMatch[1].toLowerCase();
    const term = fullMatch[2].trim();
    const bang = bangs.find((b) => b.trigger === trig);
    if (bang && term) {
      const encoded = safeEncodeURIComponent(term);
      if (encoded === null) {
        return [
          {
            type: "bang-hint",
            icon: bang.icon || "",
            iconUrl: bang.iconUrl || extractOriginUrl(bang.urlTemplate),
            fillText: `!${bang.trigger} `,
            title: `!${bang.trigger} — Kata kunci tidak valid`,
            displayUrl: "Hapus karakter Unicode yang tidak lengkap",
            badge: "Bang",
          },
        ];
      }
      const targetUrl = bang.urlTemplate.replace(/%s/g, encoded);
      return [
        {
          type: "bang",
          icon: bang.icon || "",
          iconUrl: bang.iconUrl || extractOriginUrl(bang.urlTemplate),
          url: targetUrl,
          title: `Search ${bang.name}: "${term}"`,
          displayUrl: targetUrl.replace(/^https?:\/\/(www\.)?/i, ""),
          badge: `!${bang.trigger}`,
        },
      ];
    }
  }

  const partial = trimmed.slice(1).trim().toLowerCase();
  const filtered = partial
    ? bangs.filter(
        (b) => b.trigger.includes(partial) || b.name.toLowerCase().includes(partial)
      )
    : bangs;

  return filtered.map((b) => ({
    type: "bang-hint",
    icon: b.icon || "",
    iconUrl: b.iconUrl || extractOriginUrl(b.urlTemplate),
    fillText: `!${b.trigger} `,
    title: `!${b.trigger} — ${b.name}`,
    displayUrl: b.urlTemplate,
    badge: "Bang",
  }));
}
