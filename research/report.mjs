import { existsSync, readFileSync, writeFileSync } from "node:fs";
const read = (f) => JSON.parse(readFileSync(f + ".json", "utf8"));
const rows = [];
for (const dir of ["api", "site", "app"])
  for (const phase of ["launch", "change1", "change2", "prepare"]) {
    const path =
      "evidence/" +
      (phase === "prepare" ? "prep" : "codex") +
      "-" +
      dir +
      "-" +
      phase;
    if (!existsSync(path + ".json")) continue;
    const run = read(path);
    const ev = phase === "prepare" ? "evidence/prep-api-eval" : path + "-eval";
    const measured = existsSync(ev + ".json") ? read(ev) : null;
    const check = existsSync(ev + "-audit.json") ? read(ev + "-audit") : null;
    const u = run.turns[0];
    if (
      run.turns.length !== 1 ||
      !u ||
      u.cache_write_input_tokens !== 0 ||
      u.cached_input_tokens > u.input_tokens
    )
      throw Error("check metering");
    const estimate =
      ((u.input_tokens - u.cached_input_tokens) * 2 +
        u.cached_input_tokens * 0.1 +
        u.output_tokens * 10) /
      1e6;
    const shape = {
      surface: dir,
      phase,
      source: run.source,
      candidate: measured?.sha ?? null,
      seconds: run.seconds,
      input: u.input_tokens,
      cached: u.cached_input_tokens,
      output: u.output_tokens,
      reasoningIncluded: u.reasoning_output_tokens,
      commands: run.commands,
      standardApiProxyUsd: +estimate.toFixed(7),
      invoiceUsd: null,
      assertions: measured?.checks.length ?? null,
      failed: measured?.checks.filter((c) => !c.pass).length ?? null,
      incomplete: !measured || !!measured.incomplete,
      targets: check?.targets ?? null,
    };
    rows.push(shape);
  }
writeFileSync("results.json", JSON.stringify(rows, null, 2));
console.table(
  rows.map(
    ({
      surface,
      phase,
      seconds,
      input,
      cached,
      output,
      commands,
      standardApiProxyUsd,
      failed,
      incomplete,
    }) => ({
      surface,
      phase,
      seconds,
      input,
      cached,
      output,
      commands,
      standardApiProxyUsd,
      failed,
      incomplete,
    }),
  ),
);
for (const phase of [
  "launch",
  "change1",
  "change2",
  "maintenance",
  "overall",
]) {
  const a = rows.filter((r) =>
    phase === "overall"
      ? r.phase !== "prepare"
      : phase === "maintenance"
        ? r.phase.startsWith("change")
        : r.phase === phase,
  );
  console.log(
    phase,
    a.length,
    Object.fromEntries(
      [
        "seconds",
        "input",
        "cached",
        "output",
        "commands",
        "standardApiProxyUsd",
        "assertions",
        "failed",
      ].map((k) => [k, a.reduce((n, r) => n + r[k], 0)]),
    ),
  );
}
