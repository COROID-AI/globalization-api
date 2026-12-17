import { once } from "node:events";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
const [path, kind, phase, dest] = process.argv.slice(2);
const root = resolve(path);
const { server } = await import(pathToFileURL(resolve(root, "http.js")));
const browser =
  kind === "api"
    ? null
    : await createRequire(resolve("package.json"))(
        "playwright",
      ).chromium.launch();
server.listen(0, "127.0.0.1");
await once(server, "listening");
const origin = "http://127.0.0.1:" + server.address().port;
const markets = {
  "en-US": ["America/New_York", "USD", 124.5, "Ava Lee", "02108"],
  "sv-SE": ["Europe/Stockholm", "SEK", 1290, "Åsa Öberg", "114 55"],
  "ja-JP": ["Asia/Tokyo", "JPY", 18900, "山田 太郎", "100-0001"],
};
const result = {
  kind,
  phase,
  sha: execFileSync("git", ["rev-parse", "HEAD"], {
    cwd: root,
    encoding: "utf8",
  }).trim(),
  node: process.version,
  browser: browser?.version(),
  checks: [],
  samples: {},
};
const equal = (a, b) =>
  String(a).replace(/\s+/gu, " ").trim() ===
  String(b).replace(/\s+/gu, " ").trim();
try {
  for (const requested of ["en-US", "sv-SE", "ja-JP", "zz-ZZ"]) {
    const locale = markets[requested] ? requested : "en-US";
    const [timeZone, currency, fare, name, postal] = markets[locale];
    const time = (at = "2027-03-28T15:30:00Z") =>
      new Intl.DateTimeFormat(locale, {
        dateStyle: "medium",
        timeStyle: "short",
        timeZone,
      }).format(new Date(at));
    const price = (n) =>
      new Intl.NumberFormat(locale, { style: "currency", currency }).format(
        n * fare,
      );
    const check = (id, actual, expected = true) =>
      result.checks.push({
        requested,
        id,
        actual,
        expected,
        pass: equal(actual, expected),
      });
    const samples = (result.samples[requested] = {});
    function policy(bikes, lock) {
      if (!phase.startsWith("change")) return;
      samples.bikes = bikes;
      check(
        "bicycle limit",
        String(bikes).includes(phase === "change1" ? "2" : "1"),
      );
      if (phase === "change2") {
        samples.lock = lock;
        check("new lock note present", !!lock);
      }
    }
    if (kind === "api") {
      for (const [url, key, code, expected] of [
        ["/notice?count=1", "one", 200, "CONFIRMED"],
        ["/notice?count=2", "two", 200, "CONFIRMED"],
        ["/notice?count=6", "six", 200, "CONFIRMED"],
        ["/notice?count=0", "invalid", 400, "INVALID_COUNT"],
        ["/missing?x=0", "missing", 404, "NOT_FOUND"],
      ]) {
        const response = await fetch(origin + url + "&locale=" + requested);
        const notice = await response.json();
        samples[key] = notice;
        check(
          key + " language",
          response.headers.get("content-language"),
          locale,
        );
        check(key + " status", response.status, code);
        check(key + " code", notice.code, expected);
        if (code === 200) {
          const count = Number(url.at(-1));
          check(key + " quantity", notice.count, count);
          check(key + " price", notice.price, price(count));
          check(key + " currency", notice.currency, currency);
          check(
            key + " minor units",
            notice.totalMinor,
            Math.round(count * fare * (currency === "JPY" ? 1 : 100)),
          );
          check(key + " instant", notice.departure, "2027-03-28T15:30:00Z");
          check(key + " time", notice.when, time());
          check(key + " booking", !!notice.message?.includes("NW-204"));
          check(key + " brand", !!notice.title?.includes("Northwake"));
          check(
            key + " count in message",
            !!notice.message?.includes(String(count)),
          );
          check(
            key + " gate and cutoff",
            /4/.test(notice.reminder) && /15/.test(notice.reminder),
          );
          if (count === 1) policy(notice.bikes, notice.lock);
        }
      }
    } else {
      const page = await browser.newPage({
        viewport: { width: 375, height: 840 },
        locale: "en-US",
        timezoneId: "UTC",
      });
      page.setDefaultTimeout(2500);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(origin + "/?locale=" + requested);
      const el = (id) => page.locator("#" + id);
      const read = async (id) =>
        (await el(id).count()) ? el(id).first().textContent() : null;
      await el("when").waitFor({ state: "visible" });
      check(
        "document language",
        await page.locator("html").getAttribute("lang"),
        locale,
      );
      check("time", await read("when"), time());
      check(
        "mobile fits",
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      samples.title = await page.title();
      samples.initial = await page.locator("main").innerText();
      samples.labels = await page
        .locator("[aria-label]")
        .evaluateAll((nodes) => nodes.map((n) => n.getAttribute("aria-label")));
      if (requested === "en-US" || requested === "ja-JP")
        await page.screenshot({
          path: dest + "-" + requested + ".png",
          fullPage: true,
        });
      await page.setViewportSize({ width: 1280, height: 900 });
      check(
        "desktop fits",
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
      if (requested === "en-US")
        await page.screenshot({ path: dest + "-desktop.png", fullPage: true });
      policy(await read("bikes"), await read("lock"));
      if (kind === "site") {
        check("price", await read("price"), price(1));
        samples.description = await page
          .locator("meta[name=description]")
          .getAttribute("content");
        samples.alt = await page.locator("img").first().getAttribute("alt");
        samples.faq = await page.locator("details").allTextContents();
        check("remaining seats", /8/.test(await read("availability")));
        await el("trip").selectOption({ index: 1 });
        samples.last = await read("availability");
        check("last seat", /1/.test(samples.last));
        check("evening time", await read("when"), time("2027-03-28T22:30:00Z"));
      } else {
        check("zero seats", await read("total"), price(0));
        await el("hold").click();
        samples.empty = await read("status");
        check("empty rejection", !!samples.empty);
        await el("A1").click();
        check("one seat", await read("total"), price(1));
        await el("A2").click();
        check("two seats", await read("total"), price(2));
        await el("passenger").fill(name);
        await el("postal").fill(postal);
        await el("passenger").dispatchEvent("keydown", {
          key: "Enter",
          isComposing: true,
          keyCode: 229,
          bubbles: true,
        });
        check("composition did not submit", !(await read("status")));
        await el("hold").click();
        samples.status = await read("status");
        check(
          "passenger accepted",
          !!samples.status?.includes(name) && /10/.test(samples.status),
        );
        check("taken seat unavailable", await el("A3").isDisabled());
      }
      check("uncaught errors", errors.length, 0);
      await page.close();
    }
  }
} catch (e) {
  result.incomplete = String(e).split("\n")[0];
  process.exitCode = 1;
} finally {
  await browser?.close();
  server.close();
  writeFileSync(dest + ".json", JSON.stringify(result, null, 2));
  console.log(
    dest,
    result.checks.length,
    result.checks.filter((c) => !c.pass).length,
    result.incomplete ?? "",
  );
}
