import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import {
  SOURCE_LOCALE,
  SUPPORTED_LOCALES,
  checkCatalogs,
  compileMessage,
  formatMessage,
  parseMessage,
  resolveLocale,
} from "./i18n.js";
import { MARKETS } from "./notice.js";

const catalogs = new Map(
  SUPPORTED_LOCALES.map((locale) => [
    locale,
    JSON.parse(readFileSync(new URL(`./locales/${locale}.json`, import.meta.url), "utf8")),
  ]),
);

test("supported locales are en-US, sv-SE and ja-JP, each with a market", () => {
  assert.deepEqual(SUPPORTED_LOCALES, ["en-US", "sv-SE", "ja-JP"]);
  assert.equal(SOURCE_LOCALE, "en-US");
  assert.deepEqual(Object.keys(MARKETS), SUPPORTED_LOCALES);
});

test("resolveLocale matches supported tags case-insensitively and ignores extensions", () => {
  for (const [requested, expected] of [
    ["en-US", "en-US"],
    ["sv-SE", "sv-SE"],
    ["ja-JP", "ja-JP"],
    ["sv-se", "sv-SE"],
    ["SV-SE", "sv-SE"],
    ["JA-jp", "ja-JP"],
    [" sv-SE ", "sv-SE"],
    ["ja-JP-u-ca-japanese", "ja-JP"],
    ["sv-SE-u-hc-h12", "sv-SE"],
    ["sv-SE-x-ferry", "sv-SE"],
    ["en-US-POSIX", "en-US"],
  ]) {
    assert.equal(resolveLocale(requested), expected, JSON.stringify(requested));
  }
});

test("resolveLocale falls back to en-US for missing, unsupported or malformed values", () => {
  for (const requested of [
    undefined,
    null,
    "",
    "   ",
    "fr-FR",
    "de",
    "sv",
    "ja",
    "sv-FI",
    "en-GB",
    "ja-Latn-JP",
    "zz-ZZ",
    "sv_SE",
    "sv-SE,ja-JP",
    "__proto__",
    "constructor",
    "toString",
    "../ja-JP",
    "x-private",
    "ja-JP\u0000",
    "�",
    "a".repeat(10_000),
  ]) {
    assert.equal(resolveLocale(requested), "en-US", JSON.stringify(requested)?.slice(0, 40));
  }
});

test("messages pick CLDR plural forms for the reader's locale", () => {
  const seats = compileMessage("en-US", "{n, plural, one {{n} seat} other {{n} seats}}");
  assert.deepEqual(
    [0, 1, 2, 1000].map((n) => seats({ n })),
    ["0 seats", "1 seat", "2 seats", "1,000 seats"],
  );
  const minutes = compileMessage("sv-SE", "{n, plural, one {{n} minut} other {{n} minuter}}");
  assert.deepEqual(
    [1, 15, 1000].map((n) => minutes({ n })),
    ["1 minut", "15 minuter", `${new Intl.NumberFormat("sv-SE").format(1000)} minuter`],
  );
  const guests = compileMessage("ja-JP", "{n, plural, other {{n}名様}}");
  assert.deepEqual([1, 6].map((n) => guests({ n })), ["1名様", "6名様"]);
  // A locale with four forms shows the selection comes from Intl.PluralRules.
  const tickets = compileMessage(
    "pl-PL",
    "{n, plural, one {# bilet} few {# bilety} many {# biletów} other {# biletu}}",
  );
  assert.deepEqual(
    [1, 2, 5, 22].map((n) => tickets({ n })),
    ["1 bilet", "2 bilety", "5 biletów", "22 bilety"],
  );
});

test("exact matches, # and apostrophe quoting follow ICU MessageFormat", () => {
  const seats = compileMessage("en-US", "{n, plural, =0 {No seats left} one {# seat} other {# seats}}");
  assert.deepEqual([0, 1, 3].map((n) => seats({ n })), ["No seats left", "1 seat", "3 seats"]);
  assert.equal(compileMessage("en-US", "Use '{braces}' and it''s #1")(), "Use {braces} and it's #1");
  assert.equal(
    compileMessage("en-US", "{n, plural, other {'#' is literal, # is {n}}}")({ n: 3 }),
    "# is literal, 3 is 3",
  );
  assert.equal(compileMessage("en-US", "Gate {gate}")({ gate: "1000" }), "Gate 1000");
});

test("malformed messages and missing values are rejected", () => {
  for (const source of [
    "{",
    "}",
    "{count",
    "{1}",
    "{count, plural}",
    "{count, plural, one {x}}",
    "{count, plural, other {x}",
    "{count, plural, lots {x} other {y}}",
    "{count, plural, few {x} few {y} other {z}}",
    "{count, select, other {x}}",
    "{count, number}",
    "it'{s",
  ]) {
    assert.throws(() => parseMessage(source), SyntaxError, source);
  }
  assert.throws(() => compileMessage("en-US", "Hello {name}")({}), TypeError);
  assert.throws(() => compileMessage("en-US", "{n, plural, other {x}}")({ n: "2" }), TypeError);
  assert.throws(() => formatMessage("en-US", "no.such.message"), RangeError);
  assert.throws(() => formatMessage("fr-FR", "notice.title"), RangeError);
});

test("bundled catalogs pass every catalog check", () => {
  assert.deepEqual(checkCatalogs(catalogs), []);
  const ids = Object.keys(catalogs.get(SOURCE_LOCALE));
  assert.deepEqual(ids, [
    "notice.title",
    "notice.message",
    "notice.reminder",
    "notice.bikes",
    "notice.lock",
    "error.NOT_FOUND.title",
    "error.NOT_FOUND.message",
    "error.INVALID_COUNT.title",
    "error.INVALID_COUNT.message",
  ]);
  for (const locale of SUPPORTED_LOCALES) {
    assert.deepEqual(Object.keys(catalogs.get(locale)), ids, locale);
  }
});

test("catalog checks catch missing, broken and mismatched translations", () => {
  const problems = checkCatalogs(
    new Map([
      ["en-US", { a: "Hello {name}", b: "{n, plural, one {# seat} other {# seats}}", c: "Bye" }],
      ["sv-SE", { a: "Hej {namn}", b: "{n, plural, other {# platser}}", d: "Extra" }],
      ["ja-JP", { a: "{name", b: "{n, plural, one {#席} other {#席}}", c: 42 }],
    ]),
  );
  const expected = [
    /^sv-SE: missing message "c"$/,
    /^sv-SE: unknown message "d"$/,
    /^sv-SE "a": placeholders \{namn\} differ from en-US \{name\}$/,
    /^sv-SE "b": \{n\} lacks plural forms one$/,
    /^ja-JP "a": Expected "," or "}"/,
    /^ja-JP "b": \{n\} has forms one that ja-JP never selects$/,
    /^ja-JP "c": message must be a string$/,
  ];
  assert.equal(problems.length, expected.length, problems.join("\n"));
  for (const pattern of expected) {
    assert.ok(problems.some((problem) => pattern.test(problem)), `${pattern}\n${problems.join("\n")}`);
  }
});

test("translations are complete and keep names and IDs intact", () => {
  const source = catalogs.get(SOURCE_LOCALE);
  for (const locale of ["sv-SE", "ja-JP"]) {
    for (const [id, message] of Object.entries(catalogs.get(locale))) {
      assert.notEqual(message, source[id], `${locale} "${id}" is untranslated`);
    }
  }
  for (const message of Object.values(catalogs.get("ja-JP"))) {
    assert.match(message, /[\p{sc=Hiragana}\p{sc=Katakana}\p{sc=Han}]/u);
  }
  for (const [locale, catalog] of catalogs) {
    for (const [id, message] of Object.entries(catalog)) {
      assert.equal(message, message.normalize("NFC"), `${locale} "${id}" is not NFC`);
      // Fixed facts live in code and reach every locale through placeholders.
      assert.doesNotMatch(message, /NW-204|\/notice|\d/, `${locale} "${id}" hardcodes a fact`);
    }
    assert.match(formatMessage(locale, "notice.title"), /\bNorthwake\b/, locale);
  }
});

test("the bicycle policy is one whole message with each locale's plural forms", () => {
  // The product limit is 1, the singular; 2 exercises the plural, and 21
  // shows that CLDR rules, not a trailing digit, pick the form.
  const expected = {
    "en-US": [
      "Each sailing allows up to 1 bicycle. Advance reservation is required.",
      "Each sailing allows up to 2 bicycles. Advance reservation is required.",
      "Each sailing allows up to 21 bicycles. Advance reservation is required.",
    ],
    "sv-SE": [
      "Högst 1 cykel får tas med på varje avgång. Förbokning krävs.",
      "Högst 2 cyklar får tas med på varje avgång. Förbokning krävs.",
      "Högst 21 cyklar får tas med på varje avgång. Förbokning krävs.",
    ],
    "ja-JP": [
      "各便につき、自転車は1台までお持ち込みいただけます。事前のご予約が必要です。",
      "各便につき、自転車は2台までお持ち込みいただけます。事前のご予約が必要です。",
      "各便につき、自転車は21台までお持ち込みいただけます。事前のご予約が必要です。",
    ],
  };
  for (const locale of SUPPORTED_LOCALES) {
    assert.deepEqual(
      [1, 2, 21].map((limit) => formatMessage(locale, "notice.bikes", { limit })),
      expected[locale],
      locale,
    );
    // Both sentences sit inside each plural form, so translators see whole
    // sentences, and the limit can only arrive through {limit}.
    const nodes = parseMessage(catalogs.get(locale)["notice.bikes"]);
    assert.equal(nodes.length, 1, locale);
    assert.deepEqual([nodes[0].type, nodes[0].name], ["plural", "limit"], locale);
    assert.throws(() => formatMessage(locale, "notice.bikes", {}), TypeError, locale);
  }
});

test("production catalogs no longer carry the retired no-reservation copy", () => {
  // Bicycles now need an advance reservation, so the old claim must not
  // survive in any shipped catalog, under the bicycle id or any other.
  const retired = [/no reservation/i, /ingen förbokning/i, /予約は?不要/];
  const files = readdirSync(new URL("./locales/", import.meta.url)).filter((name) => name.endsWith(".json"));
  for (const locale of SUPPORTED_LOCALES) assert.ok(files.includes(`${locale}.json`), locale);
  for (const name of files) {
    const catalog = JSON.parse(readFileSync(new URL(`./locales/${name}`, import.meta.url), "utf8"));
    for (const [id, message] of Object.entries(catalog)) {
      for (const pattern of retired) assert.doesNotMatch(message, pattern, `${name} "${id}"`);
    }
  }
});

test("the lock note is a separate plain sentence in every locale", () => {
  const expected = {
    "en-US": "Bring your own lock.",
    "sv-SE": "Ta med eget lås.",
    "ja-JP": "鍵はご自身でご用意ください。",
  };
  for (const locale of SUPPORTED_LOCALES) {
    const source = catalogs.get(locale)["notice.lock"];
    // One literal sentence, with no placeholders or plural forms to fill in.
    assert.deepEqual(parseMessage(source), [expected[locale]], locale);
    assert.equal(formatMessage(locale, "notice.lock"), expected[locale], locale);
    // Its own message, not a sentence folded into the bicycle policy.
    assert.equal(catalogs.get(locale)["notice.bikes"].includes(source), false, locale);
  }
});
