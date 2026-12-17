import { createServer } from "node:http";
import {
  formatBicyclePolicy,
  formatMessage,
  getLocalization,
} from "./localization.js";

const noticePath = "/notice";
const minPassengers = 1;
const maxPassengers = 6;
const bicycleLimit = 1;
const departure = "2027-03-28T15:30:00Z";

export const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  const localization = getLocalization(url.searchParams.get("locale"));
  const { catalog, currency, number, pluralRules } = localization;

  function send(status, body) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Language": localization.locale,
    });
    res.end(JSON.stringify(body));
  }

  if (url.pathname !== noticePath) {
    return send(404, {
      code: "NOT_FOUND",
      title: catalog.notFound.title,
      message: formatMessage(catalog.notFound.message, { path: noticePath }),
    });
  }

  const raw = url.searchParams.get("count") ?? String(minPassengers);
  const count = Number(raw);
  if (!/^[0-9]$/.test(raw) || count < minPassengers || count > maxPassengers) {
    return send(400, {
      code: "INVALID_COUNT",
      title: catalog.invalidCount.title,
      message: formatMessage(catalog.invalidCount.message, {
        min: number.format(minPassengers),
        max: number.format(maxPassengers),
      }),
    });
  }

  const totalMinor = localization.fareMinor * count;
  const { title, message, reminder, lock } = catalog.confirmed;
  const passengerMessage = message[pluralRules.select(count)] ?? message.other;
  send(200, {
    code: "CONFIRMED",
    count,
    totalMinor,
    currency,
    departure,
    title,
    message: formatMessage(passengerMessage, {
      booking: "NW-204",
      count: number.format(count),
    }),
    reminder: formatMessage(reminder, {
      pier: number.format(4),
      minutes: number.format(15),
    }),
    when: localization.dateTime.format(new Date(departure)),
    price: localization.formatPrice(totalMinor),
    bikes: formatBicyclePolicy(localization, bicycleLimit),
    lock,
  });
});
