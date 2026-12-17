import { createServer } from "node:http";
import { resolveLocale } from "./i18n.js";
import { NOTICE_PATH, errorBody, noticeBody, parseCount } from "./notice.js";

export const server = createServer((req, res) => {
  const url = parseTarget(req.url);
  const locale = resolveLocale(url?.searchParams.get("locale"));
  function send(status, body) {
    res.writeHead(status, {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Language": locale,
    });
    res.end(JSON.stringify(body));
  }
  if (url?.pathname !== NOTICE_PATH)
    return send(404, errorBody(locale, "NOT_FOUND"));
  const count = parseCount(url.searchParams.get("count") ?? "1");
  if (count === null) return send(400, errorBody(locale, "INVALID_COUNT"));
  send(200, noticeBody(locale, count));
});

// A target such as "//[" is not a valid URL. It names no route, so it gets
// the 404 instead of an exception that would stop the whole server.
function parseTarget(target) {
  try {
    return new URL(target, "http://localhost");
  } catch {
    return null;
  }
}
