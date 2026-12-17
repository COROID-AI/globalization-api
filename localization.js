import enUS from "./locales/en-US.json" with { type: "json" };
import svSE from "./locales/sv-SE.json" with { type: "json" };
import jaJP from "./locales/ja-JP.json" with { type: "json" };

function createLocalization(locale, catalog, currency, fareMinor, timeZone) {
  const price = new Intl.NumberFormat(locale, { style: "currency", currency });
  const minorUnitsPerMajor = 10 ** price.resolvedOptions().maximumFractionDigits;

  return {
    locale,
    catalog,
    currency,
    fareMinor,
    number: new Intl.NumberFormat(locale),
    pluralRules: new Intl.PluralRules(locale),
    dateTime: new Intl.DateTimeFormat(locale, {
      timeZone,
      dateStyle: "medium",
      timeStyle: "short",
    }),
    formatPrice(totalMinor) {
      return price.format(totalMinor / minorUnitsPerMajor);
    },
  };
}

const localizations = new Map([
  [
    "en-US",
    createLocalization("en-US", enUS, "USD", 12_450, "America/New_York"),
  ],
  [
    "sv-SE",
    createLocalization("sv-SE", svSE, "SEK", 129_000, "Europe/Stockholm"),
  ],
  ["ja-JP", createLocalization("ja-JP", jaJP, "JPY", 18_900, "Asia/Tokyo")],
]);

export function getLocalization(locale) {
  return localizations.get(locale) ?? localizations.get("en-US");
}

export function formatMessage(template, values) {
  return template.replace(/\{(\w+)\}/g, (_, name) => values[name]);
}

export function formatBicyclePolicy({ catalog, number, pluralRules }, limit) {
  const { bikes } = catalog.confirmed;
  const template = bikes[pluralRules.select(limit)] ?? bikes.other;
  return formatMessage(template, { limit: number.format(limit) });
}
