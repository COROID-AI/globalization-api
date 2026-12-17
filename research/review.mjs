import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { randomInt, randomUUID } from "node:crypto";
import { join } from "node:path";
const out = process.argv[2];
if (!out) throw Error("Supply a new private directory outside the checkout");
const report = JSON.parse(readFileSync("comparison.json"));
const key = [],
  sets = { "ja-JP": [], "sv-SE": [] };
for (const row of report.rows.filter((r) =>
  ["codex", "opus", "coroid"].includes(r.arm),
)) {
  const { surface, phase, arm, candidate } = row;
  const { samples } = JSON.parse(
    readFileSync(
      "evidence/" + arm + "-" + surface + "-" + phase + "-eval.json",
    ),
  );
  const fields = {
    api: [
      "one.title",
      "one.message",
      "one.reminder",
      "two.message",
      "invalid.title",
      "invalid.message",
      "missing.title",
      "missing.message",
    ],
    site: ["title", "alt", "description", "faq.0", "faq.1", "last"],
    app: ["title", "empty", "status"],
  }[surface];
  if (phase !== "launch") fields.push("bikes");
  if (phase === "change2") fields.push("lock");
  for (const [locale, deck] of Object.entries(sets))
    for (const field of fields) {
      const get = (loc) =>
        field
          .split(".")
          .reduce((v, k) => v?.[k], samples[loc])
          ?.trim();
      const id = randomUUID(),
        source = get("en-US"),
        target = get(locale);
      if (!source || !target)
        throw Error("Missing sample " + candidate + " " + field);
      deck.push({
        id,
        surface,
        phase,
        field,
        source,
        target,
        addedFact: null,
        omittedFact: null,
        wrongQuantity: null,
        staleRestriction: null,
        languageIssue: null,
        notes: "",
      });
      key.push({ id, surface, phase, locale, field, arm, candidate });
    }
}
for (const deck of Object.values(sets))
  if (deck.length !== 180) throw Error("Incomplete pilot");
mkdirSync(out, { mode: 0o700 });
for (const [locale, deck] of Object.entries(sets)) {
  for (let i = deck.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }
  const records = [Object.keys(deck[0]), ...deck.map((t) => Object.values(t))];
  const quote = (x) => '"' + String(x ?? "").replaceAll('"', '""') + '"';
  writeFileSync(
    join(out, locale + ".csv"),
    "\ufeff" + records.map((r) => r.map(quote).join(",")).join("\r\n") + "\r\n",
    { mode: 0o600 },
  );
}
writeFileSync(join(out, "key.json"), JSON.stringify(key, null, 2), {
  mode: 0o600,
});
console.log(
  "Prepared",
  key.length,
  "items. Keep key.json separate from both reviewer files.",
);
