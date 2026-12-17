import { readFileSync, writeFileSync, readdirSync } from "node:fs";
const read = (path) => JSON.parse(readFileSync(path + ".json", "utf8"));
const timing = read("observations");
const rows = [];
const elapsed = (from, to) =>
  from && to ? +((Date.parse(to) - Date.parse(from)) / 1000).toFixed(3) : null;
for (const f of readdirSync("evidence").sort()) {
  const match =
    /^([a-z0-9]+)-(app|api|site)-(launch|change1|change2)-eval\.json$/.exec(f);
  if (!match) continue;
  const [, arm, surface, phase] = match;
  const id = f.slice(0, -10),
    path = "evidence/" + id;
  const ev = read(path + "-eval"),
    audit = read(path + "-eval-audit");
  if (
    !ev.sha ||
    ev.sha !== audit.sha ||
    ev.kind !== surface ||
    ev.phase !== phase
  )
    throw Error(f);
  const targets = Object.values(audit.targets);
  const count = (k) =>
    targets.some((t) => !Array.isArray(t[k]))
      ? null
      : targets.reduce((s, t) => s + t[k].length, 0);
  const r = {
    arm,
    surface,
    phase,
    candidate: ev.sha,
    assertions: ev.checks.length,
    failed: ev.checks.filter((t) => !t.pass).length,
    incomplete: !!ev.incomplete,
    logicalMessages: targets[0].logicalMessages,
    missing: count("missing"),
    extra: count("extraTargetKeys"),
    placeholders: count("placeholderMismatch"),
    sampled: targets.reduce((s, t) => s + t.renderedSamples, 0),
    sameEnglish: count("renderedSameAsEnglish"),
    unavailable: count("unavailable"),
    tests: timing.tests[id],
    invoiceUsd: null,
  };
  if (!r.tests) throw Error("Missing test record " + id);
  if (["source", "codex"].includes(arm)) {
    const run = read(path),
      u = run.turns[0];
    if (
      run.code !== 0 ||
      run.turns.length !== 1 ||
      u.cache_write_input_tokens !== 0 ||
      u.cached_input_tokens > u.input_tokens
    )
      throw Error(id);
    Object.assign(r, {
      seconds: run.seconds,
      input: u.input_tokens,
      cached: u.cached_input_tokens,
      output: u.output_tokens,
      commands: run.commands,
      standardApiProxyUsd: +(
        (2 * (u.input_tokens - u.cached_input_tokens) +
          0.1 * u.cached_input_tokens +
          10 * u.output_tokens) /
        1e6
      ).toFixed(7),
    });
  } else if (arm === "opus") {
    const v = timing.opus[surface][phase];
    if (v.candidate !== ev.sha) throw Error("Opus SHA");
    Object.assign(r, {
      minSeconds: elapsed(v.sent, v.runningAsOf),
      maxSeconds: elapsed(v.sent, v.completeBy),
      input: null,
      cached: null,
      output: null,
    });
  } else if (arm === "coroid" || arm === "replay") {
    const w = timing.coroid[arm === "replay" ? "replay" : surface][phase];
    Object.assign(r, {
      requestToPrSeconds: elapsed(w.sent, w.prOpened),
      requestToManualPrSeconds: elapsed(w.sent, w.manualPrOpened),
      mtSeconds: elapsed(w.started, w.finished),
      mtInput: w.input ?? null,
      mtOutput: w.output ?? null,
      mtMicros: w.translationMicros ?? null,
    });
  }
  rows.push(r);
}
const totals = [];
for (const arm of ["codex", "opus", "source", "coroid"]) {
  for (const stage of ["launch", "change1", "change2", "maintenance", "all"]) {
    const selected = rows.filter(
      (r) =>
        r.arm === arm &&
        (stage === "all" ||
          r.phase === stage ||
          (stage === "maintenance" && r.phase !== "launch")),
    );
    if (!selected.length) continue;
    const sum = (k) =>
      selected.every((r) => typeof r[k] === "number")
        ? +selected.reduce((s, r) => s + r[k], 0).toFixed(7)
        : null;
    const t = {
      arm,
      stage,
      tasks: selected.length,
      incomplete: selected.filter((r) => r.incomplete).length,
      failedTestSuites: selected.filter((r) => r.tests.failed > 0).length,
    };
    for (const k of [
      "assertions",
      "failed",
      "logicalMessages",
      "missing",
      "extra",
      "placeholders",
      "sampled",
      "sameEnglish",
      "unavailable",
      "seconds",
      "minSeconds",
      "maxSeconds",
      "input",
      "cached",
      "output",
      "commands",
      "standardApiProxyUsd",
      "requestToPrSeconds",
      "mtSeconds",
      "mtInput",
      "mtOutput",
      "mtMicros",
    ])
      if (sum(k) !== null) t[k] = sum(k);
    totals.push(t);
  }
}
writeFileSync(
  "comparison.json",
  JSON.stringify({ totals, rows }, null, 2) + "\n",
);
console.table(
  totals
    .filter((r) => ["all", "maintenance"].includes(r.stage))
    .map(
      ({
        arm,
        stage,
        tasks,
        assertions,
        failed,
        missing,
        extra,
        sameEnglish,
        failedTestSuites,
        seconds,
        minSeconds,
        maxSeconds,
        mtSeconds,
        mtMicros,
      }) => ({
        arm,
        stage,
        tasks,
        assertions,
        failed,
        missing,
        extra,
        sameEnglish,
        failedTestSuites,
        seconds,
        minSeconds,
        maxSeconds,
        mtSeconds,
        mtMicros,
      }),
    ),
);
