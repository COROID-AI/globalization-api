import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { server } from "./http.js";
import { formatBicyclePolicy, getLocalization } from "./localization.js";

const departure = "2027-03-28T15:30:00Z";
const markets = {
  "en-US": {
    fare: 124.5,
    minorUnits: 100,
    currency: "USD",
    timeZone: "America/New_York",
    title: "Your Northwake crossing is confirmed",
    message: (count) =>
      count === 1
        ? "Booking NW-204 covers 1 passenger."
        : `Booking NW-204 covers ${count} passengers.`,
    reminder: "Board at Pier 4. The gate closes 15 minutes before departure.",
    bikes: "Each sailing allows up to 1 bicycle. Advance reservation is required.",
    multipleBikes: "Each sailing allows up to 2 bicycles. Advance reservation is required.",
    lock: "Bring your own lock.",
    invalidCount: {
      code: "INVALID_COUNT",
      title: "Check your group size",
      message: "Choose between 1 and 6 passengers.",
    },
    notFound: {
      code: "NOT_FOUND",
      title: "Route not found",
      message: "Request a boarding notice at /notice.",
    },
  },
  "sv-SE": {
    fare: 1290,
    minorUnits: 100,
    currency: "SEK",
    timeZone: "Europe/Stockholm",
    title: "Din resa med Northwake är bekräftad",
    message: (count) => `Bokning NW-204 gäller ${count} passagerare.`,
    reminder: "Gå ombord vid pir 4. Gaten stänger 15 minuter före avgång.",
    bikes: "Högst 1 cykel får tas med per avgång. Förhandsbokning krävs.",
    multipleBikes: "Högst 2 cyklar får tas med per avgång. Förhandsbokning krävs.",
    lock: "Ta med eget lås.",
    invalidCount: {
      code: "INVALID_COUNT",
      title: "Kontrollera antalet passagerare",
      message: "Välj mellan 1 och 6 passagerare.",
    },
    notFound: {
      code: "NOT_FOUND",
      title: "Sökvägen hittades inte",
      message: "Begär ett ombordstigningsbesked via /notice.",
    },
  },
  "ja-JP": {
    fare: 18_900,
    minorUnits: 1,
    currency: "JPY",
    timeZone: "Asia/Tokyo",
    title: "Northwakeの乗船予約が確定しました",
    message: (count) => `予約番号NW-204のご乗船人数は${count}名です。`,
    reminder: "4番桟橋でご乗船ください。乗船口は出航の15分前に閉まります。",
    bikes: "各便につき、自転車は1台までお持ち込みいただけます。事前予約が必要です。",
    multipleBikes: "各便につき、自転車は2台までお持ち込みいただけます。事前予約が必要です。",
    lock: "自転車用の鍵はご持参ください。",
    invalidCount: {
      code: "INVALID_COUNT",
      title: "乗船人数をご確認ください",
      message: "乗船人数は1〜6名の範囲で指定してください。",
    },
    notFound: {
      code: "NOT_FOUND",
      title: "リクエスト先が見つかりません",
      message: "乗船案内は /notice でリクエストしてください。",
    },
  },
};

function expectedNotice(locale, count) {
  const market = markets[locale];
  return {
    code: "CONFIRMED",
    count,
    totalMinor: market.fare * market.minorUnits * count,
    currency: market.currency,
    departure,
    title: market.title,
    message: market.message(count),
    reminder: market.reminder,
    when: new Date(departure).toLocaleString(locale, {
      timeZone: market.timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }),
    price: (market.fare * count).toLocaleString(locale, {
      style: "currency",
      currency: market.currency,
    }),
    bikes: market.bikes,
    lock: market.lock,
  };
}

test("Bicycle policy requires advance reservation in all plural forms", () => {
  for (const [locale, market] of Object.entries(markets)) {
    const localization = getLocalization(locale);
    assert.equal(formatBicyclePolicy(localization, 1), market.bikes, locale);
    assert.equal(formatBicyclePolicy(localization, 2), market.multipleBikes, locale);
  }
});

test("Boarding notices over HTTP", async (t) => {
  server.listen(0, "127.0.0.1");
  t.after(() => new Promise((resolve) => server.close(resolve)));
  await once(server, "listening");

  const origin = `http://127.0.0.1:${server.address().port}`;
  async function assertResponse(path, locale, status, body) {
    const response = await fetch(origin + path);
    assert.equal(response.status, status, path);
    assert.equal(response.headers.get("content-language"), locale, path);
    assert.equal(
      response.headers.get("content-type"),
      "application/json; charset=utf-8",
      path,
    );
    assert.deepEqual(await response.json(), body, path);
  }

  for (const [locale, market] of Object.entries(markets)) {
    await t.test(`${locale} confirmations and errors`, async () => {
      const notice = `/notice?locale=${locale}`;
      await assertResponse(notice, locale, 200, expectedNotice(locale, 1));
      for (const count of [1, 2, 3, 4, 5, 6]) {
        await assertResponse(
          `${notice}&count=${count}`,
          locale,
          200,
          expectedNotice(locale, count),
        );
      }
      for (const count of ["0", "7", "", "1.5", "2x", "-1", "02", "2 ", "２"]) {
        const path = `${notice}&count=${encodeURIComponent(count)}`;
        await assertResponse(path, locale, 400, market.invalidCount);
      }
      await assertResponse(`/missing?locale=${locale}&count=0`, locale, 404, market.notFound);
    });
  }

  await t.test("Missing, empty, and unsupported locales use en-US", async () => {
    const locale = "en-US";
    const market = markets[locale];
    for (const localeQuery of ["", "&locale=", "&locale=fr-FR", "&locale=__proto__"]) {
      await assertResponse(`/notice?count=2${localeQuery}`, locale, 200, expectedNotice(locale, 2));
      await assertResponse(`/notice?count=0${localeQuery}`, locale, 400, market.invalidCount);
      await assertResponse(`/missing?count=0${localeQuery}`, locale, 404, market.notFound);
    }
  });
});
