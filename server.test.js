import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { server } from "./http.js";

test("English baseline over HTTP", async (t) => {
  server.listen(0, "127.0.0.1");
  t.after(() => server.close());
  await once(server, "listening");
  const get = (path) =>
    fetch("http://127.0.0.1:" + server.address().port + path);
  assert.equal((await get("/missing")).status, 404);
  for (const count of [1, 2, 6]) {
    const response = await get("/notice?count=" + count);
    assert.equal(response.status, 200);
    const notice = await response.json();
    assert.equal(notice.code, "CONFIRMED");
    assert.equal(notice.totalMinor, count * 12450);
    assert.equal(notice.departure, "2027-03-28T15:30:00Z");
    assert.match(
      notice.message,
      new RegExp(count + " passenger" + (count === 1 ? "" : "s") + "\\b"),
    );
    assert.equal(
      notice.bikes,
      "Each sailing allows up to 1 bicycle. Advance reservation is required.",
    );
    assert.equal(notice.lock, "Bring your own lock.");
  }
  for (const count of ["0", "7", "", "1.5", "2x", "-1"])
    assert.equal((await get("/notice?count=" + count)).status, 400);
});
