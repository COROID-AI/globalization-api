import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { Agent, get as httpGet } from "node:http";
import { Duplex, PassThrough } from "node:stream";
import { json } from "node:stream/consumers";
import { IntlMessageFormat } from "intl-messageformat";
import { server } from "./http.js";

const departure = "2027-03-28T15:30:00Z";
const invalidCount = {
  code: "INVALID_COUNT",
  title: "Check your group size",
  message: "Choose between 1 and 6 passengers.",
};
const notFound = {
  code: "NOT_FOUND",
  title: "Route not found",
  message: "Request a boarding notice at /notice.",
};

function englishCopy(count) {
  return {
    title: "Your Northwake crossing is confirmed",
    message: `Booking NW-204 covers ${count} ${count === 1 ? "passenger" : "passengers"}.`,
    reminder: "Board at Pier 4. The gate closes 15 minutes before departure.",
    bikes: "Each sailing allows up to 1 bicycle. Advance reservation is required.",
    lock: "Bring your own lock.",
  };
}

function englishNotice(count) {
  const prices = ["$124.50", "$249.00", "$373.50", "$498.00", "$622.50", "$747.00"];
  return {
    code: "CONFIRMED",
    count,
    totalMinor: 12450 * count,
    currency: "USD",
    departure,
    ...englishCopy(count),
    when: "Mar 28, 2027, 11:30 AM",
    price: prices[count - 1],
  };
}

function marketCopy(locale) {
  // Exercise delivered copy when present without creating any translation files.
  const path = new URL(`./locales/${locale}.json`, import.meta.url);
  const catalog = existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : {};
  return (key, english, values) =>
    Object.hasOwn(catalog, key)
      ? new IntlMessageFormat(catalog[key], locale).format(values)
      : english;
}

test("English bicycle policy requires advance reservation and formats the limit", () => {
  const copy = marketCopy("en-US");
  assert.equal(
    copy("notice.bikes", undefined, { limit: 1 }),
    "Each sailing allows up to 1 bicycle. Advance reservation is required.",
  );
  assert.equal(
    copy("notice.bikes", undefined, { limit: 2 }),
    "Each sailing allows up to 2 bicycles. Advance reservation is required.",
  );
});

test("Boarding API over HTTP", async (t) => {
  const agent = new Agent();
  t.after(() => agent.destroy());
  // Use Node's HTTP client and server over streams without binding a port.
  agent.createConnection = () => {
    const request = new PassThrough();
    const response = new PassThrough();
    const client = Duplex.from({ readable: response, writable: request });
    const peer = Duplex.from({ readable: request, writable: response });
    server.emit("connection", peer);
    return client;
  };

  async function get(path, status, locale) {
    const response = await new Promise((resolve, reject) => {
      httpGet({ agent, path }, resolve).on("error", reject);
    });
    const body = await json(response);
    assert.equal(response.statusCode, status);
    assert.equal(response.headers["content-type"], "application/json; charset=utf-8");
    assert.equal(response.headers["content-language"], locale);
    return body;
  }

  await t.test("English default and explicit locale preserve the full notice", async () => {
    assert.deepEqual(await get("/notice", 200, "en-US"), englishNotice(1));
    for (const count of [1, 2, 3, 4, 5, 6]) {
      const body = await get(`/notice?count=${count}&locale=en-US`, 200, "en-US");
      assert.deepEqual(body, englishNotice(count));
    }
  });

  await t.test("Missing and unsupported locales use the English contract", async () => {
    for (const query of ["", "&locale=", "&locale=sv", "&locale=fr-FR"]) {
      assert.deepEqual(await get(`/notice?count=2${query}`, 200, "en-US"), englishNotice(2));
      assert.deepEqual(await get(`/notice?count=0${query}`, 400, "en-US"), invalidCount);
      assert.deepEqual(await get(`/missing?count=0${query}`, 404, "en-US"), notFound);
    }
  });

  await t.test("Invalid counts and unknown routes return the full English errors", async () => {
    for (const count of ["0", "7", "", "1.5", "2x", "-1", "01", "+1", " 2", "2\n"]) {
      const body = await get(`/notice?count=${encodeURIComponent(count)}&locale=en-US`, 400, "en-US");
      assert.deepEqual(body, invalidCount);
    }
    assert.deepEqual(await get("/missing?locale=en-US", 404, "en-US"), notFound);
  });

  for (const { locale, currency, timeZone, quotes } of [
    {
      locale: "sv-SE",
      currency: "SEK",
      timeZone: "Europe/Stockholm",
      quotes: [[1, 129000, 1290], [2, 258000, 2580], [6, 774000, 7740]],
    },
    {
      locale: "ja-JP",
      currency: "JPY",
      timeZone: "Asia/Tokyo",
      quotes: [[1, 18900, 18900], [2, 37800, 37800], [6, 113400, 113400]],
    },
  ]) {
    await t.test(`${locale} uses its market fare, departure time, and available copy`, async () => {
      const copy = marketCopy(locale);
      const date = new Intl.DateTimeFormat(locale, {
        timeZone,
        dateStyle: "medium",
        timeStyle: "short",
      });
      const money = new Intl.NumberFormat(locale, { style: "currency", currency });
      for (const [count, totalMinor, totalMajor] of quotes) {
        const body = await get(`/notice?locale=${locale}&count=${count}`, 200, locale);
        const english = englishCopy(count);
        assert.deepEqual(body, {
          code: "CONFIRMED",
          count,
          totalMinor,
          currency,
          departure,
          title: copy("notice.title", english.title, { brand: "Northwake" }),
          message: copy("notice.message", english.message, { bookingId: "NW-204", count }),
          reminder: copy("notice.reminder", english.reminder, { pier: 4, minutes: 15 }),
          bikes: copy("notice.bikes", english.bikes, { limit: 1 }),
          lock: copy("notice.lock", english.lock),
          when: date.format(new Date(departure)),
          price: money.format(totalMajor),
        });
      }
    });

    await t.test(`${locale} uses available copy and declares its locale on errors`, async () => {
      const copy = marketCopy(locale);
      assert.deepEqual(await get(`/notice?locale=${locale}&count=7`, 400, locale), {
        code: invalidCount.code,
        title: copy("invalidCount.title", invalidCount.title),
        message: copy("invalidCount.message", invalidCount.message, { min: 1, max: 6 }),
      });
      assert.deepEqual(await get(`/missing?locale=${locale}&count=7`, 404, locale), {
        code: notFound.code,
        title: copy("notFound.title", notFound.title),
        message: copy("notFound.message", notFound.message, { noticePath: "/notice" }),
      });
    });
  }
});
