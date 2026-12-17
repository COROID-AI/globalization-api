# Northwake localization benchmark

**December 17, 2026 · engineering pilot by CoRoid.** We compared three workflows on the same fictional US ferry products. Two follow-up changes first added a bicycle policy and then reversed its reservation requirement. Each product and each release had one assigned trial per workflow. These are three different engineering problems. We did not run enough repetitions to estimate population effects.

[Protocol](protocol.md) · [Results and commit IDs](comparison.json) · [Timing and usage records](observations.json) · [Checks and samples](evidence/) · [Bilingual review](#independent-reading)

| Product            | English tag                                                              | Codex                                                                       | Claude Code                                                                   | CoRoid history                                                                   |
| ------------------ | ------------------------------------------------------------------------ | --------------------------------------------------------------------------- | ----------------------------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Ferry timetable    | [Start](https://github.com/COROID-AI/globalization-site/tree/english-v1) | [Sol](https://github.com/COROID-AI/globalization-site/tree/codex/sol-pilot) | [Opus](https://github.com/COROID-AI/globalization-site/tree/codex/opus-pilot) | [Pull requests](https://github.com/COROID-AI/globalization-site/pulls?q=is%3Apr) |
| React seat booking | [Start](https://github.com/COROID-AI/globalization-app/tree/english-v1)  | [Sol](https://github.com/COROID-AI/globalization-app/tree/codex/sol-pilot)  | [Opus](https://github.com/COROID-AI/globalization-app/tree/codex/opus-pilot)  | [Pull requests](https://github.com/COROID-AI/globalization-app/pulls?q=is%3Apr)  |
| Boarding notices   | [Start](https://github.com/COROID-AI/globalization-api/tree/english-v1)  | [Sol](https://github.com/COROID-AI/globalization-api/tree/codex/sol-pilot)  | [Opus](https://github.com/COROID-AI/globalization-api/tree/codex/opus-pilot)  | [Pull requests](https://github.com/COROID-AI/globalization-api/pulls?q=is%3Apr)  |

## What the comparison covers

All products use two target locales, sv-SE and ja-JP. The source locale is en-US. In the first release a sailing permits two bicycles and requires no advance reservation. The second cuts the limit to one, requires advance booking and adds a separate lock reminder. The score includes day rollover, local time, currency precision, accessible states, Unicode names and API contracts where applicable. These cases do not test server load or a larger number of languages.

We used one Mac and fresh sessions for each task. Standalone agents received the [launch](launch.txt), [addition](change1.txt) and [reversal](change2.txt) prompts. Each worked on its own previous candidate. Codex CLI 0.166.0 used GPT-6.2 Sol at high reasoning effort. Claude Desktop’s Code tab showed Opus 5.5 Max. We copied the prompt text without the trailing newline in the desktop app. The standalone clocks include in-session tests and end before independent checks or opening a PR. Codex records process elapsed time. The Opus intervals run from the last observed running state to the first observed completion, relative to each submission. They include any local waits. The desktop app did not expose per-session invoices or billable usage. We did not convert its context meter into a token total.

CoRoid used separate production projects with the same markets and Intl formatting. Its onboarding wizard found 15 texts in the timetable, 18 in the booking app and no selectable original API files. For that API we installed intl-messageformat 10.7.18 and used a separate [English preparation task](prepare.txt). It took Codex 245.11 seconds, 243,308 input tokens with 225,324 cached reads and 9,508 output tokens. CoRoid then recognized seven messages. The extra setup belongs to this workflow. The English-only API passed 180 numerical and contract assertions and showed English in all eight sampled fields in each target locale.

For maintenance, Codex changed only the English source and source tests with the [first](prep-change1.txt) and [second](prep-change2.txt) briefs. A person or operator agent still had to request translation in the dashboard. The service used translation memory, HY-MT2, code changes and QA. This compares workflows on different implementations. It cannot isolate a model effect, establish fully unattended operation or measure the time people spent reviewing.

## Results

Durations sum individual tasks. Some ran concurrently. Rows for English implementation and CoRoid jobs are successive parts of one workflow. The translation window sits inside the request-to-PR window. A pull request can open before QA finishes. We excluded delays between publishing and clicking Translate, including a deployment pause, from that window.

| Stage                           | Tasks | Duration | Input including cached reads |    Cached |  Output |       USD and basis |
| ------------------------------- | ----: | -------: | ---------------------------: | --------: | ------: | ------------------: |
| Codex launch                    |     3 |  19m 02s |                    2,396,036 | 2,286,052 |  44,199 | 0.8906 API estimate |
| Codex updates                   |     6 |  12m 39s |                    1,589,338 | 1,438,036 |  22,308 | 0.6695 API estimate |
| Opus launch                     |     3 |   81–87m |                      Unknown |   Unknown | Unknown |             Unknown |
| Opus updates                    |     6 |   26–51m |                      Unknown |   Unknown | Unknown |             Unknown |
| English-only Codex updates      |     6 |  12m 19s |                    1,519,522 | 1,353,529 |  20,695 | 0.6743 API estimate |
| CoRoid translation jobs         |     6 |   2m 10s |                        7,840 |   Unknown |   4,358 |   0.001867 recorded |
| CoRoid request through first PR |     6 |  18m 07s |                      Partial |   Unknown | Partial |             Partial |

The [standard API rate](https://developers.openai.com/api/docs/models/gpt-6.2-sol) proxy applies $2 per million uncached input tokens, $0.10 per million cached input tokens and $10 per million output tokens. We assume standard short-context requests. No cache writes were reported. Cumulative task input can exceed any one request’s context. Output includes reasoning. We used subscriptions. These estimates do not establish incremental charges.

In the six updates the task portal also recorded 53,551 provider-classified execution tokens and 243,128 legacy tokens during the apply workflows. These include retries. The six English-only tasks used 69,816 fewer input tokens and 1,613 fewer output tokens than standalone Codex, with 84,507 fewer cached reads. They used 14,691 **more uncached** input tokens. The API estimates differ by less than half a cent. English-only sessions ran 74 commands versus 66 for the multilingual sessions, including inspection, editing and tests. The jobs and the additional QA stages must still run. At this scale we observed no convincing reduction in developer-model spending.

| Change          | Click to PR in seconds | Job seconds (approx.) | Provider USD | First result before operator fixes                                       |
| --------------- | ---------------------: | --------------------: | -----------: | ------------------------------------------------------------------------ |
| API add         |                     91 |                  6.94 |     0.000120 | Local checks passed. Production QA inconclusive.                         |
| API reverse     |                    189 |                  7.28 |     0.000103 | QA completed. Swedish lock text needs language review.                   |
| Booking add     |                    129 |                 13.80 |     0.000138 | Local checks passed. Production QA inconclusive.                         |
| Booking reverse |                    248 |                  4.03 |     0.000159 | Three retired entries remained. Production QA inconclusive.              |
| Site add        |                    195 |                 16.86 |     0.000634 | Both languages displayed the policy in English.                          |
| Site reverse    |                    235 |                 81.14 |     0.000713 | Both languages displayed the prior restriction and an English lock note. |

The completed translation windows include service overhead and memory reuse. The two timetable jobs generated 54 and 56 suggestions after the dashboard offered to translate 3 and 2 entries. In the first run, 28 values were unchanged and 23 existing values were rewritten. In the second, 36 were unchanged and 18 existing values changed, including the policy. Two Japanese strings in the first update contained Swedish words. Treat these observations as examples for review.

The nine original production tasks and their related translation and apply events recorded $0.009962 in aggregate, of which $0.004448 belonged to the six updates. These include $0.001867 for machine translation during updates. Metered events for the separate booking replay is listed independently. The provider ledger covers only metered events visible to the pilot. Its amounts are in millionths of a US dollar. The translation job spend is already included. The separate execution usage view combines provider records with legacy counts from the task portal. Those records can overlap the ledger, and legacy counts do not measure cached tokens. Keep the two views separate. An absent value means unobserved. Neither view is a complete customer invoice. The [Codex-only report](results.json) includes the preparation control outside the standalone totals.

## Quality and recovery

| Workflow | Automated behavior checks passed | Candidate test suites passing locally | Missing applicable keys | Placeholder flags | Extra keys | English matches in 120 samples |
| -------- | -------------------------------: | ------------------------------------: | ----------------------: | ----------------: | ---------: | -----------------------------: |
| Codex    |                          828/828 |                                   9/9 |                       0 |                 0 |          0 |                              0 |
| Opus     |                          828/828 |                                   9/9 |                       0 |                 0 |          0 |                              0 |
| CoRoid   |                          828/828 |                                   7/9 |                       0 |                 0 |          3 |                              4 |

The checks repeat across variants. Candidate tests differ by implementation. The CoRoid launch rows use the delivered candidate for each repository, including the timetable’s internal retry and the original booking candidate recovered manually. Maintenance rows use the first PR head. We retained failed candidates. Rows marked source, repair, replay or repeat are separate controls and never substitute for those nine results.

- The original booking QA stopped because the build tool was missing. We tested the original commit locally and opened a PR manually. The [booking replay](https://github.com/COROID-AI/globalization-app-replay/tree/english-replay-v1) used an isolated project and a root version increment to get a new dependency key. The product and dependencies stayed fixed. The shared build could not publish its dependency image. QA initially lacked the tool, installed dependencies and passed ten tests. The independent clean install passed those ten tests and 48 behavior checks. The first QA review still failed. Both the unmodified English server and this revision served HTTP 404 for the browser icon. We also observed unreadable Japanese glyphs in the managed browser. An independent local browser rendered the same text. We kept both the missing icon and unavailable fonts outside the linguistic score. A second candidate added an inline icon. Its catalog files and recorded samples matched the first candidate exactly. Production QA passed all ten repository tests after setup but could not verify two generation requirements. The task failed with an inconclusive verdict. We opened [the replay draft](https://github.com/COROID-AI/globalization-app-replay/pull/1) manually. The successful dependency installation shows a recovery only.
- The [first timetable PR](https://github.com/COROID-AI/globalization-site/pull/2) and [second](https://github.com/COROID-AI/globalization-site/pull/3) updated catalogs but left the embedded page stale. Its test caught both. We preserved unrelated existing translations, regenerated the page and reused the booking app’s Swedish lock note in the second repair. The [booking update](https://github.com/COROID-AI/globalization-app/pull/3) required removal of superseded entries and a stricter test. The separate repair records show the resulting checks. These steps consumed operator effort.
- CoRoid’s initial timetable and API requests took about 46 and 20 minutes respectively to open PRs. The original booking PR needed intervention. A green local test or an open PR does not stand in for the production QA verdict. The timing file records delays, additional stages and gaps.

## Independent reading

The comparison against English was added after the English-only API passed its numeric checks. We applied it to saved observations from every stage. We added an extra-key check after the booking example retained unused translations. Neither diagnostic checks meaning. A named brand or an endonym can legitimately match its source. We count grammatical variants together for logical message counts and exclude inapplicable plural categories in the suffix-based catalogs. The audit includes simple named placeholders. It is not a full ICU parser.

Use `node review.mjs /path/to/new-private-directory` to prepare two shuffled review files and a separate key. Give each language’s file to two independent bilingual reviewers without the key or workflow names. Each receives 180 items covering all three workflows. Samples repeat across releases. Review each against the English source and market brief. Record yes, no or unsure for each issue and quote the evidence in the notes. Adjudicate disagreements before decoding. Report the numerator, reviewed denominator, unresolved items and release for each language. An unsupported new promise counts as an added fact. Keep omissions, stale restrictions, language and quantities separate.

No independent judgments have been collected. [OpenAI’s selected-conversation study](https://deploymentsafety.openai.com/gpt-6-2-astra-sol/gpt-6-2-astra-sol.pdf#page=73) tests recurrence of previously reported errors. [Anthropic’s closed-book quiz](https://assets.claude.com/fc1b44717c85dc068bc6ba5024219938094694bd.pdf#page=129) reports roughly 17% wrong answers for Opus 5.5. Neither provides a translation hallucination baseline. For ROI, measure active labor time per accepted release, include model, service and repair charges, and amortize setup across releases. Measure time to a correct release separately. We cannot calculate realized ROI from these data.

## Reproduce the checks

Use Node 22.23.2, npm 11 and Chromium. Run these commands from this study directory. Choose a commit, surface and stage together from comparison.json. The example below tests the original second timetable PR, so its packaging test is expected to fail. Continue to the independent checks to see how those can still pass. For the booking app run its build before starting the browser checks. The English tag lives in each original repository. The replay has its own repository.

```sh
npm ci --ignore-scripts
npx playwright install chromium
node report.mjs
node comparison.mjs
git clone https://github.com/COROID-AI/globalization-site.git candidate
git -C candidate checkout b954f66865ccd6d7bc37e1d3864a8d20038b24bb
npm ci --ignore-scripts --prefix candidate
npm test --prefix candidate
node evaluate.mjs candidate site change2 replay
node audit.mjs candidate replay
```

The evaluator saves English, Swedish, Japanese and unsupported-locale samples plus expectations. Check for incomplete runs as well as failed assertions. The browser uses US English and UTC. Time and price checks normalize whitespace and use runtime Intl data. Synthetic composition events cannot replace real IME testing. Source scans from CoRoid 1.24.0 are supplemental diagnostics. Reproducing saved totals requires no model calls. All examples use fictional data.
