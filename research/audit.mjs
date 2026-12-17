import { readFileSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
const [repo, artifact, folder = "locales"] = process.argv.slice(2);
const r = JSON.parse(readFileSync(artifact + ".json", "utf8"));
const result = { sha: r.sha, targets: {} };
function flatten(tree, prefix = "", out = {}) {
  for (const [k, v] of Object.entries(tree)) {
    const id = prefix ? prefix + "." + k : k;
    if (typeof v === "string") out[id] = v;
    else if (v && typeof v === "object") {
      if (
        "other" in v &&
        Object.keys(v).every((k) =>
          ["one", "zero", "two", "few", "many", "other"].includes(k),
        )
      )
        out[id] = v;
      else flatten(v, id, out);
    }
  }
  return out;
}
function catalog(locale) {
  const file = r.sha + ":" + folder + "/" + locale + ".json";
  const files = execFileSync("git", ["ls-tree", "-r", "--name-only", r.sha], {
    cwd: repo,
    encoding: "utf8",
  }).split("\n");
  if (!files.includes(folder + "/" + locale + ".json")) return null;
  return flatten(
    JSON.parse(
      execFileSync("git", ["show", file], { cwd: repo, encoding: "utf8" }),
    ),
  );
}
function fields(text) {
  return Array.from(
    new Set(
      [...text.matchAll(/\{([a-zA-Z_]\w*)\s*(?=[,}])/g)].map((m) => m[1]),
    ),
  )
    .sort()
    .join(",");
}
const variants = (val) =>
  typeof val === "string" ? [val] : Object.values(val);
const en = catalog("en-US");
for (const locale of ["sv-SE", "ja-JP"]) {
  const target = catalog(locale);
  const categories = new Intl.PluralRules(locale).resolvedOptions()
    .pluralCategories;
  const suffixGroups = Object.keys(en ?? {})
    .filter((k) => k.endsWith("_one") && en[k.slice(0, -4) + "_other"])
    .map((k) => k.slice(0, -4));
  const excluded = Object.keys(en ?? {}).filter(
    (k) =>
      suffixGroups.includes(k.slice(0, -4)) &&
      k.endsWith("_one") &&
      !categories.includes("one"),
  );
  const report = {
    sourceKeys: en ? Object.keys(en).length : null,
    targetKeys: target ? Object.keys(target).length : 0,
    logicalMessages: en ? Object.keys(en).length - suffixGroups.length : null,
    inapplicablePluralKeys: excluded,
    missingLiteralKeys: en ? Object.keys(en).filter((k) => !target?.[k]) : null,
    missing: en ? [] : null,
    extraTargetKeys: en
      ? Object.keys(target ?? {}).filter((k) => !(k in en))
      : null,
    identical: [],
    placeholderMismatch: [],
    renderedSameAsEnglish: [],
    unavailable: [],
  };
  result.targets[locale] = report;
  for (const [k, v] of Object.entries(en ?? {})) {
    if (excluded.includes(k)) continue;
    const value = target?.[k];
    if (!value || variants(value).some((t) => !t.trim())) {
      report.missing.push(k);
      continue;
    }
    if (variants(value).some((t) => variants(v).includes(t)))
      report.identical.push(k);
    if (
      variants(value).some(
        (t) => !variants(v).some((s) => fields(t) === fields(s)),
      )
    )
      report.placeholderMismatch.push(k);
  }
  const select =
    r.kind === "api"
      ? [
          "one.title",
          "one.message",
          "one.reminder",
          "two.message",
          "invalid.title",
          "invalid.message",
          "missing.title",
          "missing.message",
        ]
      : r.kind === "site"
        ? ["title", "alt", "description", "faq.0", "faq.1", "last"]
        : ["title", "empty", "status"];
  if (r.phase.startsWith("change")) select.push("bikes");
  if (r.phase === "change2") select.push("lock");
  report.renderedSamples = select.length;
  for (const id of select) {
    const get = (loc) =>
      id.split(".").reduce((value, k) => value?.[k], r.samples[loc]);
    if (!get(locale) || !get("en-US")) report.unavailable.push(id);
    else if (get("en-US") === get(locale))
      report.renderedSameAsEnglish.push(id);
  }
}
writeFileSync(artifact + "-audit.json", JSON.stringify(result, null, 2));
for (const [loc, v] of Object.entries(result.targets))
  console.log(
    artifact,
    loc,
    v.sourceKeys,
    v.missing?.length,
    v.identical.length,
    v.placeholderMismatch.length,
    v.renderedSameAsEnglish.length,
    v.unavailable.length,
  );
