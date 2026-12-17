import test, { after, before } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { once } from "node:events";
import http from "node:http";
import { server } from "./http.js";
import { noticeBody } from "./notice.js";

let origin;
before(async () => {
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  origin = "http://127.0.0.1:" + server.address().port;
});
after(() => {
  server.close();
  server.closeAllConnections(); // a request left hanging by a regression must not keep the run alive
});

// A handler that throws never answers, so every request has a deadline.
const DEADLINE_MS = 5_000;

async function get(path, init) {
  const response = await fetch(origin + path, { ...init, signal: AbortSignal.timeout(DEADLINE_MS) });
  return {
    status: response.status,
    type: response.headers.get("content-type"),
    language: response.headers.get("content-language"),
    text: await response.text(),
  };
}

// ICU releases differ in which space they put inside dates and prices
// (U+0020, U+00A0 or U+202F); the exact characters are checked against Intl.
const plainSpaces = (text) => text.replace(/[\u00a0\u202f]/g, " ");

const NOTICE_FIELDS = ["code", "count", "totalMinor", "currency", "departure", "title", "message", "reminder", "when", "price", "bikes", "lock"];
// Only a successful notice carries the bicycle policy and the lock note.
const ERROR_FIELDS = ["code", "title", "message"];
const DEPARTURE = "2027-03-28T15:30:00Z";

const EXPECTED = {
  "en-US": {
    currency: "USD",
    fareMinor: 12450,
    timeZone: "America/New_York",
    title: "Your Northwake crossing is confirmed",
    messages: [
      "Booking NW-204 covers 1 passenger.",
      "Booking NW-204 covers 2 passengers.",
      "Booking NW-204 covers 3 passengers.",
      "Booking NW-204 covers 4 passengers.",
      "Booking NW-204 covers 5 passengers.",
      "Booking NW-204 covers 6 passengers.",
    ],
    reminder: "Board at Pier 4. The gate closes 15 minutes before departure.",
    bikes: "Each sailing allows up to 1 bicycle. Advance reservation is required.",
    lock: "Bring your own lock.",
    when: "Mar 28, 2027, 11:30 AM", // EDT, UTC−4
    prices: ["$124.50", "$249.00", "$373.50", "$498.00", "$622.50", "$747.00"],
    NOT_FOUND: ["Route not found", "Request a boarding notice at /notice."],
    INVALID_COUNT: ["Check your group size", "Choose between 1 and 6 passengers."],
  },
  "sv-SE": {
    currency: "SEK",
    fareMinor: 129000,
    timeZone: "Europe/Stockholm",
    title: "Din överfart med Northwake är bekräftad",
    messages: [
      "Bokning NW-204 gäller 1 passagerare.",
      "Bokning NW-204 gäller 2 passagerare.",
      "Bokning NW-204 gäller 3 passagerare.",
      "Bokning NW-204 gäller 4 passagerare.",
      "Bokning NW-204 gäller 5 passagerare.",
      "Bokning NW-204 gäller 6 passagerare.",
    ],
    reminder: "Gå ombord vid pir 4. Gaten stänger 15 minuter före avgång.",
    bikes: "Högst 1 cykel får tas med på varje avgång. Förbokning krävs.",
    lock: "Ta med eget lås.",
    when: "28 mars 2027 17:30", // summer time (UTC+2) began at 01:00 UTC that day
    prices: ["1 290,00 kr", "2 580,00 kr", "3 870,00 kr", "5 160,00 kr", "6 450,00 kr", "7 740,00 kr"],
    NOT_FOUND: ["Sökvägen hittades inte", "Hämta ett ombordstigningsbesked via /notice."],
    INVALID_COUNT: ["Kontrollera antalet passagerare", "Välj mellan 1 och 6 passagerare."],
  },
  "ja-JP": {
    currency: "JPY",
    fareMinor: 18900,
    timeZone: "Asia/Tokyo",
    title: "Northwake のご乗船予約が確定しました",
    messages: [
      "ご予約 NW-204 は1名様分です。",
      "ご予約 NW-204 は2名様分です。",
      "ご予約 NW-204 は3名様分です。",
      "ご予約 NW-204 は4名様分です。",
      "ご予約 NW-204 は5名様分です。",
      "ご予約 NW-204 は6名様分です。",
    ],
    reminder: "4番桟橋からご乗船ください。ゲートは出航の15分前に閉まります。",
    bikes: "各便につき、自転車は1台までお持ち込みいただけます。事前のご予約が必要です。",
    lock: "鍵はご自身でご用意ください。",
    when: "2027/03/29 0:30", // UTC+9 is already the next calendar day
    prices: ["￥18,900", "￥37,800", "￥56,700", "￥75,600", "￥94,500", "￥113,400"],
    NOT_FOUND: ["パスが見つかりません", "乗船案内は /notice にリクエストしてください。"],
    INVALID_COUNT: ["人数をご確認ください", "乗船人数は1名から6名までの範囲でお選びください。"],
  },
};

// The english-v1 handler's 200 body, kept as the oracle for the default locale.
function englishV1Notice(count) {
  const totalMinor = 12450 * count;
  return {
    code: "CONFIRMED",
    count,
    totalMinor,
    currency: "USD",
    departure: DEPARTURE,
    title: "Your Northwake crossing is confirmed",
    message: "Booking NW-204 covers " + count + (count === 1 ? " passenger." : " passengers."),
    reminder: "Board at Pier 4. The gate closes 15 minutes before departure.",
    when: new Date(DEPARTURE).toLocaleString("en-US", {
      timeZone: "America/New_York",
      dateStyle: "medium",
      timeStyle: "short",
    }),
    price: "$" + (totalMinor / 100).toFixed(2),
  };
}

test("each locale serves a complete notice for 1 to 6 passengers", async () => {
  for (const [locale, expected] of Object.entries(EXPECTED)) {
    const priceFormat = new Intl.NumberFormat(locale, { style: "currency", currency: expected.currency });
    const digits = priceFormat.resolvedOptions().maximumFractionDigits;
    const when = new Intl.DateTimeFormat(locale, {
      timeZone: expected.timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(DEPARTURE));
    for (let count = 1; count <= 6; count += 1) {
      const label = `${locale} count=${count}`;
      const response = await get(`/notice?count=${count}&locale=${locale}`);
      assert.equal(response.status, 200, label);
      assert.equal(response.type, "application/json; charset=utf-8", label);
      assert.equal(response.language, locale, label);
      const notice = JSON.parse(response.text);
      assert.deepEqual(Object.keys(notice), NOTICE_FIELDS, label);
      assert.equal(notice.code, "CONFIRMED", label);
      assert.equal(notice.count, count, label);
      assert.equal(notice.totalMinor, expected.fareMinor * count, label);
      assert.equal(notice.currency, expected.currency, label);
      assert.equal(notice.departure, DEPARTURE, label);
      assert.equal(notice.title, expected.title, label);
      // The boarding message and reminder stay exactly as before; the bicycle
      // policy and the lock note under it are their own fields and the same
      // for every group size.
      assert.equal(notice.message, expected.messages[count - 1], label);
      assert.equal(notice.reminder, expected.reminder, label);
      assert.equal(notice.bikes, expected.bikes, label);
      assert.equal(notice.lock, expected.lock, label);
      assert.equal(plainSpaces(notice.when), expected.when, label);
      assert.equal(notice.when, when, label);
      assert.equal(plainSpaces(notice.price), expected.prices[count - 1], label);
      assert.equal(notice.price, priceFormat.format(notice.totalMinor / 10 ** digits), label);
    }
  }
});

test("fares are separate market prices at standard currency precision", () => {
  const fares = Object.fromEntries(
    Object.keys(EXPECTED).map((locale) => {
      const { totalMinor, currency } = noticeBody(locale, 1);
      return [locale, `${currency} ${totalMinor}`];
    }),
  );
  // USD and SEK have 2 minor digits (cents, öre); JPY has none.
  assert.deepEqual(fares, { "en-US": "USD 12450", "sv-SE": "SEK 129000", "ja-JP": "JPY 18900" });
});

test("the default locale is byte-for-byte the english-v1 product plus the bicycle policy and lock note", async () => {
  for (const query of ["", "?count=1", "?count=2", "?count=6", "?count=3&locale=", "?count=3&locale=fr-FR"]) {
    const response = await get("/notice" + query);
    assert.equal(response.status, 200, query);
    assert.equal(response.language, "en-US", query);
    const count = Number(new URLSearchParams(query).get("count") ?? 1);
    // Every english-v1 field keeps its bytes and position; bikes and then
    // lock are appended.
    const { bikes, lock } = EXPECTED["en-US"];
    const expected = { ...englishV1Notice(count), bikes, lock };
    assert.equal(response.text, JSON.stringify(expected), query);
  }
});

test("error responses are localized and keep their codes and fields", async () => {
  const invalidCounts = ["0", "7", "", "1.5", "2x", "-1", "01", "+1", " 1", "１", "1e0", "0x1", "99999999999999999999"];
  for (const [locale, expected] of Object.entries(EXPECTED)) {
    const cases = [
      ...["/missing", "/notice/", "/Notice", "/"].map((path) => [path, 404, "NOT_FOUND"]),
      ...invalidCounts.map((count) => [`/notice?count=${encodeURIComponent(count)}`, 400, "INVALID_COUNT"]),
    ];
    for (const [path, status, code] of cases) {
      const separator = path.includes("?") ? "&" : "?";
      const label = `${locale} ${path}`;
      const response = await get(`${path}${separator}locale=${locale}`);
      assert.equal(response.status, status, label);
      assert.equal(response.type, "application/json; charset=utf-8", label);
      assert.equal(response.language, locale, label);
      const body = JSON.parse(response.text);
      assert.deepEqual(Object.keys(body), ERROR_FIELDS, label);
      assert.deepEqual([body.code, body.title, body.message], [code, ...expected[code]], label);
    }
  }
});

test("Content-Language names the locale actually served", async () => {
  for (const [query, locale] of [
    ["", "en-US"],
    ["?locale=", "en-US"],
    ["?locale=fr-FR", "en-US"],
    ["?locale=sv", "en-US"],
    ["?locale=sv_SE", "en-US"],
    ["?locale=__proto__", "en-US"],
    ["?locale=%E0%A4%A", "en-US"],
    ["?locale=SV-se", "sv-SE"],
    ["?locale=ja-jp", "ja-JP"],
    ["?locale=ja-JP&locale=sv-SE", "ja-JP"],
  ]) {
    for (const path of ["/notice", "/missing"]) {
      for (const method of ["GET", "HEAD"]) {
        const response = await get(path + query, { method });
        assert.equal(response.language, locale, `${method} ${path}${query}`);
      }
    }
    const notice = JSON.parse((await get("/notice" + query)).text);
    assert.equal(notice.currency, EXPECTED[locale].currency, query);
  }
});

test("locale extensions cannot change the calendar, digits or clock", async () => {
  for (const [query, locale] of [
    ["?locale=ja-JP-u-ca-japanese-nu-hanidec", "ja-JP"],
    ["?locale=sv-SE-u-hc-h12-nu-arab", "sv-SE"],
    ["?locale=en-US-u-ca-buddhist-tz-utc", "en-US"],
  ]) {
    const response = await get("/notice?count=2&" + query.slice(1));
    assert.equal(response.language, locale, query);
    assert.equal(response.text, JSON.stringify(noticeBody(locale, 2)), query);
  }
});

test("an unparseable request target gets a 404 and the server keeps running", async () => {
  // fetch() would normalize the URL, so send the raw target with node:http.
  // english-v1 threw ERR_INVALID_URL here and the whole process exited.
  const request = http.get({ host: "127.0.0.1", port: server.address().port, path: "//[" });
  request.setTimeout(DEADLINE_MS, () => request.destroy(new Error("No response to GET //[")));
  const [response] = await once(request, "response");
  let text = "";
  response.setEncoding("utf8").on("data", (chunk) => (text += chunk));
  await once(response, "end");
  assert.equal(response.statusCode, 404);
  assert.equal(response.headers["content-language"], "en-US");
  assert.deepEqual(JSON.parse(text), {
    code: "NOT_FOUND",
    title: "Route not found",
    message: "Request a boarding notice at /notice.",
  });
  assert.equal((await get("/notice?locale=ja-JP")).status, 200);
});

test("output does not depend on the host time zone or locale", () => {
  const script = `
    const { noticeBody } = await import(${JSON.stringify(new URL("./notice.js", import.meta.url).href)});
    const host = Intl.DateTimeFormat().resolvedOptions();
    console.log(JSON.stringify({
      host: [host.timeZone, host.locale],
      notices: ["en-US", "sv-SE", "ja-JP"].map((locale) => noticeBody(locale, 2)),
    }));`;
  const env = { ...process.env, TZ: "Pacific/Kiritimati", LANG: "ar_EG.UTF-8", LC_ALL: "ar_EG.UTF-8" };
  delete env.NODE_TEST_CONTEXT;
  const output = JSON.parse(
    execFileSync(process.execPath, ["--input-type=module", "-e", script], {
      env,
      encoding: "utf8",
      timeout: 4 * DEADLINE_MS,
    }),
  );
  assert.equal(output.host[0], "Pacific/Kiritimati");
  assert.deepEqual(
    output.notices,
    ["en-US", "sv-SE", "ja-JP"].map((locale) => noticeBody(locale, 2)),
  );
});
