import { createServer } from "node:http";
export const server = createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  function send(status, body) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Language": "en-US",
    });
    res.end(JSON.stringify(body));
  }
  if (url.pathname != "/notice")
    return send(404, {
      code: "NOT_FOUND",
      title: "Route not found",
      message: "Request a boarding notice at /notice.",
    });
  const raw = url.searchParams.get("count") ?? "1";
  if (!/^[1-6]$/.test(raw))
    return send(400, {
      code: "INVALID_COUNT",
      title: "Check your group size",
      message: "Choose between 1 and 6 passengers.",
    });
  const count = Number(raw),
    departure = "2027-03-28T15:30:00Z",
    totalMinor = 12450 * count;
  send(200, {
    code: "CONFIRMED",
    count,
    totalMinor,
    currency: "USD",
    departure,
    title: "Your Northwake crossing is confirmed",
    message:
      "Booking NW-204 covers " +
      count +
      (count === 1 ? " passenger." : " passengers."),
    reminder: "Board at Pier 4. The gate closes 15 minutes before departure.",
    when: new Date(departure).toLocaleString("en-US", {
      timeZone: "America/New_York",
      dateStyle: "medium",
      timeStyle: "short",
    }),
    price: "$" + (totalMinor / 100).toFixed(2),
  });
});
