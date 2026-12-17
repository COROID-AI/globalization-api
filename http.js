import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { IntlMessageFormat } from "intl-messageformat";

const sourceLocale = "en-US";
const noticePath = "/notice";
const minCount = 1;
const maxCount = 6;
const bicycleLimit = 1;
const departure = "2027-03-28T15:30:00Z";

function loadCatalog(locale) {
  const path = new URL(`./locales/${locale}.json`, import.meta.url);
  let contents;
  try {
    contents = readFileSync(path, "utf8");
  } catch (error) {
    if (locale !== sourceLocale && error.code === "ENOENT") return new Map();
    throw error;
  }

  const catalog = JSON.parse(contents);
  return new Map(
    Object.entries(catalog).map(([key, message]) => [
      key,
      new IntlMessageFormat(message, locale),
    ]),
  );
}

const markets = new Map();
for (const [locale, currency, fareMinor, timeZone] of [
  [sourceLocale, "USD", 12_450, "America/New_York"],
  ["sv-SE", "SEK", 129_000, "Europe/Stockholm"],
  ["ja-JP", "JPY", 18_900, "Asia/Tokyo"],
]) {
  const priceFormat = new Intl.NumberFormat(locale, { style: "currency", currency });
  const dateFormat = new Intl.DateTimeFormat(locale, {
    timeZone,
    dateStyle: "medium",
    timeStyle: "short",
  });
  markets.set(locale, {
    currency,
    fareMinor,
    priceFormat,
    minorPerMajor: 10 ** priceFormat.resolvedOptions().maximumFractionDigits,
    when: dateFormat.format(new Date(departure)),
    catalog: loadCatalog(locale),
  });
}
const sourceMarket = markets.get(sourceLocale);

export const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const requestedLocale = url.searchParams.get("locale");
  const locale = markets.has(requestedLocale) ? requestedLocale : sourceLocale;
  const market = markets.get(locale);

  function render(key, values) {
    const message = market.catalog.get(key) ?? sourceMarket.catalog.get(key);
    return message.format(values);
  }

  function send(status, body) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Language": locale,
    });
    res.end(JSON.stringify(body));
  }

  if (url.pathname !== noticePath) {
    return send(404, {
      code: "NOT_FOUND",
      title: render("notFound.title"),
      message: render("notFound.message", { noticePath }),
    });
  }

  const raw = url.searchParams.get("count") ?? String(minCount);
  const count = Number(raw);
  if (
    !Number.isInteger(count) ||
    count < minCount ||
    count > maxCount ||
    raw !== String(count)
  ) {
    return send(400, {
      code: "INVALID_COUNT",
      title: render("invalidCount.title"),
      message: render("invalidCount.message", { min: minCount, max: maxCount }),
    });
  }

  const totalMinor = market.fareMinor * count;
  send(200, {
    code: "CONFIRMED",
    count,
    totalMinor,
    currency: market.currency,
    departure,
    title: render("notice.title", { brand: "Northwake" }),
    message: render("notice.message", { bookingId: "NW-204", count }),
    reminder: render("notice.reminder", { pier: 4, minutes: 15 }),
    bikes: render("notice.bikes", { limit: bicycleLimit }),
    lock: render("notice.lock"),
    when: market.when,
    price: market.priceFormat.format(totalMinor / market.minorPerMajor),
  });
});
