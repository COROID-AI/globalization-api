// Boarding notice content: fixed operational facts plus the market each
// locale sells in. Only title, message, reminder, when, price, bikes and lock
// are localized.
import { SUPPORTED_LOCALES, formatMessage } from "./i18n.js";

export const NOTICE_PATH = "/notice";
export const DEPARTURE = "2027-03-28T15:30:00Z";
export const MIN_PASSENGERS = 1;
export const MAX_PASSENGERS = 6;
const BOOKING = "NW-204";
const PIER = "4"; // an identifier, so it is never number-formatted
const GATE_CLOSES_MINUTES = 15;
// Bicycle policy: a cap per sailing (not per passenger or booking), and a
// bicycle needs an advance reservation. A quantity, so it gets the reader's
// digits and plural form.
const BICYCLES_PER_SAILING = 1;

// Each locale is its own market: per-passenger fares are separate market
// prices, not exchange-rate conversions, and the departure is shown in that
// market's time zone. Fares are written in major units, as published.
export const MARKETS = Object.freeze({
  "en-US": { currency: "USD", fare: "124.50", timeZone: "America/New_York" },
  "sv-SE": { currency: "SEK", fare: "1290", timeZone: "Europe/Stockholm" },
  "ja-JP": { currency: "JPY", fare: "18900", timeZone: "Asia/Tokyo" },
});

// Money stays in integer minor units; the standard precision of each currency
// (2 digits for USD and SEK, 0 for JPY) comes from Intl, not from the code.
function toMinorUnits(amount, digits) {
  const [whole, fraction = ""] = amount.split(".");
  if (fraction.length > digits) throw new RangeError(`${amount} has more than ${digits} decimals`);
  return Number(whole + fraction.padEnd(digits, "0"));
}

function toDecimalString(minor, digits) {
  const text = String(minor).padStart(digits + 1, "0");
  return digits === 0 ? text : `${text.slice(0, -digits)}.${text.slice(-digits)}`;
}

const markets = new Map(
  Object.entries(MARKETS).map(([locale, { currency, fare, timeZone }]) => {
    const price = new Intl.NumberFormat(locale, { style: "currency", currency });
    const digits = price.resolvedOptions().maximumFractionDigits;
    const when = new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    });
    return [locale, { currency, fareMinor: toMinorUnits(fare, digits), digits, price, when }];
  }),
);
for (const locale of SUPPORTED_LOCALES) {
  if (!markets.has(locale)) throw new Error(`No market configured for ${locale}`);
}

/** Returns the passenger count for a `count` query value, or null if invalid. */
export function parseCount(raw) {
  if (!/^(?:0|[1-9]\d*)$/.test(raw)) return null;
  const count = Number(raw);
  return count >= MIN_PASSENGERS && count <= MAX_PASSENGERS ? count : null;
}

/** Builds the confirmed notice for `count` passengers in a supported locale. */
export function noticeBody(locale, count) {
  const market = markets.get(locale);
  const totalMinor = market.fareMinor * count;
  return {
    code: "CONFIRMED",
    count,
    totalMinor,
    currency: market.currency,
    departure: DEPARTURE,
    title: formatMessage(locale, "notice.title"),
    message: formatMessage(locale, "notice.message", { count, booking: BOOKING }),
    reminder: formatMessage(locale, "notice.reminder", {
      pier: PIER,
      minutes: GATE_CLOSES_MINUTES,
    }),
    when: market.when.format(new Date(DEPARTURE)),
    price: market.price.format(toDecimalString(totalMinor, market.digits)),
    // Appended after the english-v1 fields, which keep their position and
    // bytes: the bicycle policy, then the separate lock note under it.
    bikes: formatMessage(locale, "notice.bikes", { limit: BICYCLES_PER_SAILING }),
    lock: formatMessage(locale, "notice.lock"),
  };
}

const ERROR_VALUES = {
  NOT_FOUND: { path: NOTICE_PATH },
  INVALID_COUNT: { min: MIN_PASSENGERS, max: MAX_PASSENGERS },
};

/** Builds the localized body for error `code` (NOT_FOUND or INVALID_COUNT). */
export function errorBody(locale, code) {
  const values = ERROR_VALUES[code];
  return {
    code,
    title: formatMessage(locale, `error.${code}.title`, values),
    message: formatMessage(locale, `error.${code}.message`, values),
  };
}
