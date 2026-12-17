# Northwake localization pilot

This branch holds the study material. The product at the root is the original US English API. All products use fictional data. There is one attempt per task. These are engineering measurements, with no independent bilingual review yet.

| Product   | Starting point                                                             | GPT-6.2 Sol with Codex CLI                                                                |
| --------- | -------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Timetable | [English](https://github.com/COROID-AI/globalization-site/tree/english-v1) | [Two updates later](https://github.com/COROID-AI/globalization-site/tree/codex/sol-pilot) |
| Booking   | [English](https://github.com/COROID-AI/globalization-app/tree/english-v1)  | [Two updates later](https://github.com/COROID-AI/globalization-app/tree/codex/sol-pilot)  |
| Notices   | [English](https://github.com/COROID-AI/globalization-api/tree/english-v1)  | [Two updates later](https://github.com/COROID-AI/globalization-api/tree/codex/sol-pilot)  |

[Study design](protocol.md) · [Per-task results](results.json) · [Launch brief](launch.txt) · [First change](change1.txt) · [Second change](change2.txt) · [API preparation](prepare.txt)

## What we measured

The three launch tasks and six follow-ups used fresh Codex CLI 0.166.0 sessions with GPT-6.2 Sol at high reasoning effort on one Mac. Tasks for different surfaces sometimes overlapped. Each started with a clean copy of its recorded source commit. We supplied no outside translations. We used the CLI's JSON usage and measured submission through process exit. Standalone model time includes tests run inside the session. Independent checks run afterwards. We recorded the candidate exactly as written. Prompt hashes include the trailing newline.

Input includes cached reads. Output includes reasoning. The standard API proxy uses $2 per million uncached input tokens, $0.10 per million cached input tokens and $10 per million output tokens ([rate card](https://developers.openai.com/api/docs/models/gpt-6.2-sol)). We assume short-context standard requests. Cumulative task input can exceed a single model context. No cache writes were reported. The proxy excludes subscription allocation, human time, retries outside the session and infrastructure. Actual incremental charges are unknown.

The API wizard detected no extractable files. On a separate line of work from the same English tag we installed intl-messageformat 10.7.18 and timed a source-only Codex task. That preparation belongs to the CoRoid path. Its English fallback passes the money, date and machine field checks and fails the language sampling check in both targets. The API preparation record is excluded from all standalone totals.

## Reproduce the checks

Use Node 22.23.2, npm 11 and Chromium. Run the following in this study directory. Change the surface, commit and phase together using a row in results.json. The booking app needs its build before evaluation. The original CLI invocations and prompts are recorded so a fresh paid run is optional.

```sh
npm ci --ignore-scripts
npx playwright install chromium
node report.mjs
git clone https://github.com/COROID-AI/globalization-api.git candidate
git -C candidate checkout 9881550af7fd0a32ba31d4bb863e269a69b0d803
npm ci --ignore-scripts --prefix candidate
npm test --prefix candidate
node evaluate.mjs candidate api launch replay
node audit.mjs candidate replay
```

Check the output for incomplete runs as well as failed assertions. Each evaluation saves the observed English, Swedish, Japanese and unsupported-locale fallback samples, plus expectations. The browser uses US English and UTC, so the app must explicitly choose the requested locale. Time and price checks normalize whitespace and use the runtime's Intl data. A synthetic composition event can detect an early handler, but cannot simulate a real IME. Browser screenshots are local review aids. CoRoid source-scan JSON is supplemental diagnostic output produced with the 1.24.0 engine.

Catalog counts treat a group of grammatical plural forms as one key and permit an invariant plural. The audit checks for missing or empty keys, English string equality and simple named-placeholder differences. It samples eight API values, six website values and three app values per target at launch. The updates add the policy and lock text to the sample. This second check was added after observing that the source-only API could pass all numeric and contract assertions. It was applied to the saved observations from every stage. A changed sentence can still be wrong. The score does not establish semantic accuracy, completeness outside the sample or a hallucination rate.

## Interpretation

No winner is declared. Comparing a PR-producing workflow to a local edit requires counting review and queue time. Assess translated meaning independently, particularly negations, ticket restrictions, seat holds and changes of date. Judge equivalent output before pricing developer minutes saved. All money values refer to this study's declared assumptions.
