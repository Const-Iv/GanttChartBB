# QA Playbook

Configured GanttBB `processCleanup.command` uses [process-cleanup.md](process-cleanup.md): full native readiness before delete, shared process preview/release verification, outside runner/status, exact local-only cleanup and preserved runtime/test SQLite. The legacy cleanup choice is not a bypass. Full app inventory/archive/continuation is not required. Contract and agent evidence: [eval-specs/process-cleanup.md](eval-specs/process-cleanup.md).

## Agent QA Gate (Mandatory)

This file is the source of truth for QA, smoke, preview, browser oracle, isolated runner, and cleanup evidence. `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/superpowers-routing.md`, and `.memory-bank/codex-operating-playbook.md` may summarize when QA applies, but should not duplicate detailed smoke steps or create a competing QA gate.

OpenAI's Codex testing advice maps here as coverage scouting: for bugfixes and refactors, ask Codex to identify edge cases and likely failure paths, then add or reuse the closest deterministic guard. It does not add extra mandatory preview/smoke stages beyond the impact-based rules below.

Primary deterministic gate:

1. `npm run qa:agent`

Model output, intuition, or visual inspection are not QA evidence; deterministic tools are the source of truth.

Dependency preflight (mandatory before stage run):
- Root/backend preflight compares manifests, lockfiles and actual installed package names/versions, including nested/hoisted dependencies. Missing optional packages are accepted only when the active lock graph proves they are not required on this platform; unknown constraints, links and malformed metadata remain blockers. Installation is followed by the same validation and native backend load check.
- if required QA executables in `node_modules/*` are missing, run `npm ci` automatically;
- continue QA immediately after successful install;
- fail QA only when install failed or required files are still missing after install.
- `qa:agent` must validate both root QA dependencies and backend runtime dependencies before running tests, because the full test suite includes backend contracts and SQLite helpers.
- do not scope this seam only to `qa:agent`: fresh task worktrees must reuse the same root/backend preflight in `task:start`, and manual targeted vitest reruns must use `npm run task:test -- ...` so missing deps are recovered before failure triage.
- QA/lint config must ignore local nested worktree artifacts (for this repo: `.claude/worktrees/**` plus sibling local-only files mirrored in `.gitignore`), otherwise `qa:agent` can fail on non-project copies instead of the active workspace.
- ESLint also excludes generated task preview bundles (`.next-qa-preview-*/**`); their generated JavaScript is not application source.

Runtime recovery: on macOS, Node 24.12.0 can report `ERR_FS_EISDIR` / `Path is a directory` while the unchanged `release-bundle` tests clean up `frontend.next-*` symlinks. First verify the runtime boundary with `npm exec --yes --package=node@24.22.2 -- npm run task:test -- scripts/release-bundle.test.ts`. If it passes, run the full QA/native conveyor with the same process-scoped runtime. Do not change system Node, skip checks, or patch release/rollback code solely from that error; if the failure persists, continue diagnosis.

Gate order is fixed and must not be reordered:
- `lint`
- `lint:fix:changed` (one auto-fix attempt on changed files only)
- `lint` re-check
- `typecheck`
- `test`
- `build`

Lint policy:
- warnings remain visible in output but do not fail the gate;
- lint errors block the gate.

Performance baseline guard is not part of `qa:agent`; run it only via explicit `npm run qa:perf:critical`.

The shared Vitest functional-completion timeout is 30 seconds: real Git/process integration fixtures must not inherit the short library default. The full conveyor recovery scenario has an explicit 60-second timeout. These bounded completion limits do not replace or relax explicit performance assertions, performance baselines, test coverage, or required QA stages.
- Critical coverage gate must derive its seed tests from a per-target manifest; when a shared critical seam gains regression coverage through another test file, update that manifest in the same task instead of relying on a stale hardcoded list.
- Performance baselines may be environment-specific; resolve overrides by runtime profile (`process.platform` + `process.arch`, plus `-gha` on GitHub Actions) instead of forcing one workstation baseline onto every CI runner.
- Performance guard measurements must be stable: use multi-batch median-of-medians, log actual medians/allowed threshold per target, retry only a small `retryable` breach once inside the explicit perf gate, and upload the JSON artifact from `PERF_ARTIFACT_PATH` in CI.

If any stage is non-recoverable:
- return non-zero exit code;
- print stage-level summary (`PASS`/`FAIL`/`SKIP`);
- print self-audit with failure reasons.
- print machine-readable summary (`QA_AGENT_MACHINE_SUMMARY` and optional summary artifact file).
- do not replace this gate with preview/manual smoke; those checks are additive only.

## Default Goal Loop QA

- Режим определяется прямым запросом владельца и последними уточнениями: analysis-only разрешает только чтение и отдельно разрешённый документ. DoD, build, autofix и task checkpoint не расширяют разрешённую запись; к реализации применяются проверки ниже.
- При task-owned сбое сначала выполнить blocker analysis, разрешённую подготовку и безопасное project-owned восстановление, затем проверить результат и продолжить задачу без повторного вопроса. Если нужен новый эффект, предъявить точные объекты, риск, проверку и откат; technical failure сам по себе не является permission request.

- Циклы одной папки проверяются независимо: закрытый cycle не принимает новый task QA. До post-publication edits использовать `task:continue`, затем обычный QA нового цикла; старые evidence не переиспользуются. Native continuation и retry guards: `workspace-cycles.md`, deterministic regression: `scripts/workspace-cycles.test.ts`. Процессные изменения не требуют запуска frontend/backend preview.

- For executable tasks, QA is iterative by default: define `Definition of Done`, run the closest relevant check after each logical change batch, inspect the result, fix the next blocker, and rerun until the done criteria pass or a stop condition is reached.
- Stop conditions are: high-impact product ambiguity, an unauthorized destructive/data/prod/secret/main-worktree effect, missing permission or credential, unknown process ownership or uncertain write outcome, unresolved conflict requiring human choice, exhausted retryable QA chunk, baseline/infra blocker outside task scope or without safe project-owned recovery, or a product tradeoff. Keep exact preview/digest/expiry/idempotency, message/attempt budgets and read-back; do not stop an unknown process or retry an uncertain write.
- For code-changing tasks, the final loop iteration must include a full `npm run qa:agent` pass before status `done`, commit, finish, merge, or publish.
- For task worktrees, use `npm run qa:agent` as the default closing loop step. Use `npm run task:qa:agent` only when a stored task QA checkpoint is needed for conveyor flow or when frontend/backend preview evidence is relevant to the task.

## UI Browser Oracle

- For any user-visible UI behavior change, UI bugfix, or claim that UI behavior works, define a browser oracle before implementation: exact user flow, expected visible result, relevant state/data, and failure symptoms.
- Browser evidence must exercise the real interface through task-scoped preview, isolated Playwright, the in-app browser, or explicit manual browser smoke on the prepared preview. Code reading, HTTP reachability, typecheck, unit tests, and `qa:agent` alone are insufficient.
- For drawer, popup, modal, calendar, date-transfer, navigation, visibility, and interaction-layer changes, the oracle must verify layer visibility, clickability, focus/close behavior, absence of console/runtime errors, and actual UI/state change after the interaction.
- If the browser oracle fails, continue the loop: reproduce in browser, inspect console/network/backend evidence, fix, rerun targeted deterministic checks, and rerun the browser oracle. Do not close the task or ask the user to find browser errors manually.
- If the browser cannot start, first run dependency/runtime recovery. If the browser still cannot run, record the concrete blocker and leave the task not done.
- If browser QA creates temporary entities, use isolated DB/current-run QA-managed data only and clean them up before marking the oracle `PASS`.

### Browser Surface and Delivery Evidence

- Treat background browser execution and owner-visible delivery as separate evidence layers: `qaBrowser` proves the UI oracle, while `deliveryBrowser` proves only where the owner can actually see the page. One surface does not imply the other.
- Before browser work, record `showRequired`, target class (`local` / `external`), selected browser surface, and authoritative read-back. Continue to apply `.memory-bank/connection-access-policy.md` before any browser choice.
- For `showRequired=false`, default to an isolated headless session without an owner-visible window or focus change. Existing Chrome is allowed only when current tabs, login state, or extensions are technically required; record that dependency.
- For owner-visible local URLs, use the Codex in-app browser and require `visible=true` or an equivalent authoritative user-visible state. `localhost`, `127.0.0.1`, `[::1]`, `*.localhost`, and proven current-machine/worktree previews are local; public domains and remote previews are external.
- For owner-visible external URLs, use Chrome unless the owner gives a safe exact-action override.
- `queued`, `visible:false`, a missing user tab, or tool-only page state are not delivery `PASS`. Standalone Playwright `--headed` is not proof that an in-app tab is visible.
- If local in-app delivery fails, retry and inspect the in-app surface, then report `opened`, `queued`, `hidden`, or `failed`. Do not silently open visible Chrome or claim success without read-back.
- Evidence for a browser-routing change must include the dedicated eval, targeted governance tests, and a controlled live echo-test for background, local owner-visible, and external owner-visible routes. If the desktop runtime cannot produce confirmed local visibility after normal recovery, record an app-level blocker instead of a full PASS.

### Automatic Webright-Style Artifact Contract

- The owner does not need to request Webright or mention an artifact contract. Codex must automatically apply a Webright-style artifact contract when a browser task is complex enough that ordinary notes/screenshots would be easy to lose or misread: long multi-step UI flows, popup/drawer/modal/calendar/date-transfer flows, flaky visual behavior, external web automation, data extraction, or any browser flow likely to become a reusable script.
- This is an escalation of the existing browser oracle, not a separate QA conveyor. Do not install, vendor, or invoke the Webright plugin by default, and do not add a second mandatory browser QA lane.
- The automatic artifact contract requires numbered critical points before browser work; each critical point must be provable by a screenshot, log line, API response, Playwright assertion, or equivalent browser evidence.
- Store generated plans, scripts, screenshots, and logs only in ignored runtime storage, preferably `.agent-optimization/outputs/browser-oracles/<task-or-run>/` with `plan.md`, `final_runs/run_<id>/final_script.*`, screenshots, and an action log.
- `.agent-optimization/outputs/` is exact profile-declared disposable task runtime scratch: confirmed worktree cleanup records its policy/content digest, reason and file count, re-verifies the sealed snapshot, then removes it with the worktree. Do not preserve this root as a permanent second archive. Promote any repeatedly useful browser script into tracked `tests/e2e/*` or an existing QA seam before finish.
- Self-verify every critical point against cited artifacts before claiming the browser oracle passed. Ambiguous, stale, hidden, or occluded UI evidence is not sufficient.
- If the generated browser script proves useful repeatedly, promote only the narrow stable path into the existing `tests/e2e/*` or `scripts/qa-e2e-isolated.mjs` seams. `npm run qa:agent`, `npm run task:qa:agent`, `npm run qa:smoke:pr`, preview isolation, and cleanup rules remain authoritative.

## TRIZ Trigger Integration

- Conveyor must auto-check TRIZ triggers during QA/finish flow:
  - `qa_repeat_stage`: same failing stage repeats >=2 attempts in a row;
  - `qa_chunk_exhausted`: current 3-attempt chunk is fully exhausted;
  - `cross_module_conflict`: changed files affect >=2 zones from `ui/api/core`;
  - `historical_recurrence`: at least one relevant historical case found in `plans/*`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`.
- On trigger activation:
  - set task state TRIZ fields (`trizStatus`, `trizTriggerReasons`, timestamps);
  - append `TRIZ_TRIGGER` to runtime-history `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`;
  - append entry to `Docs/triz-usage-log.md`.
- If explicit TRIZ resolution is provided, append `TRIZ_APPLIED` to runtime-history `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson` and write detailed entry to `Docs/triz-usage-log.md`.

## Minimum Verification Baseline

Run in repository root unless task states otherwise.

1. `npm run qa:agent`
2. `npm test -- --run --pool=threads --poolOptions.threads.singleThread` (when isolated re-check is needed)
3. `npm run qa:contracts` (for API/backend impact)
4. `npm run qa:security`
5. `npm run qa:coverage:critical`
6. `npm run qa:perf:critical`

If UI behavior changed:

3. `npm run dev` (or `npm run dev:all` if backend is required)
4. Verify the browser oracle in the real interface and record URL/base URL, expected visible result, actual visible result, and console/runtime status.
5. Run `npm run qa:smoke:pr` for PR-level browser smoke (isolated SQLite copy in `tmp/qa-db-runs/*`).
6. Run `npm run qa:e2e:nightly` in nightly pipeline for expanded browser coverage (isolated SQLite copy in `tmp/qa-db-runs/*`).
7. For production browser checks use manual-only command `npm run qa:smoke:prod -- --base-url <url>` (temporary QA project + mandatory cleanup).
- Production smoke must create and mutate only a dedicated QA-managed project created in the current run via API, with unique QA-prefixed names/ids; never touch existing user projects or reuse previously existing prod data.
- Production smoke must not run broad pre-run cleanup sweeps against prod data; cleanup may delete only the QA-managed project ids recorded by the current run, and cleanup failure remains blocking.
- For isolated local Playwright QA, allocate dedicated frontend/backend ports per run and pass backend origin through `NEXT_PUBLIC_API_URL`; do not depend on shared `3000/4000`, because an existing preview session must not invalidate smoke evidence.
- For isolated local Playwright QA, also isolate frontend build artifacts via a dedicated Next `distDir`; a shared `.next/dev/lock` is QA infrastructure failure, not acceptable smoke evidence.
- The isolated Playwright runner must snapshot tracked `tsconfig.json` before Next starts and restore it only when the entire drift is the two exact current-run `QA_E2E_DIST_KEY` type include paths. Any additional config drift must remain untouched and fail the run.
- For isolated local Playwright QA/preview that opens the app on `127.0.0.1`, keep `next.config.*` `allowedDevOrigins` aligned with that host; after Next 16.2.x a `localhost` dev server will otherwise block dev resources/HMR for the browser runner and create false-red browser QA.
- For any user-visible UI behavior change, live browser verification is mandatory evidence: run a relevant isolated Playwright scenario, use the in-app browser, or perform explicit manual browser smoke on the preview and record the exact URL + result. For drawer/popup/modal/calendar/date-transfer flows, also verify layer visibility, clickability, focus/close behavior, absence of console/runtime errors, and actual UI/state change. `qa:agent` plus HTTP reachability alone is insufficient for this UI class.

If backend/API behavior changed:

5. Verify `/api/health` and route behavior for impacted endpoint.
6. Verify equivalent `/gant/api/*` route mount for impacted endpoint.

## E2E Task Framing (Mandatory)

- For UI bugs and user-facing flows, start with `browser reproduction`; do not treat code reading alone as sufficient E2E evidence.
- For each non-trivial E2E task, define the `test oracle` explicitly: what behavior is correct, which domain rule/contract/user-visible invariant defines pass/fail, and what symptom means the oracle was violated.
- For each non-trivial E2E task, define the `data matrix` explicitly: roles, entity types, local/shared state, relevant flags, navigation mode, transition conditions, and required seed data.
- For visual, flickering, unstable, or timing-sensitive bugs, define an `artifact contract` before implementation: required screenshots/video/trace/logs, what must stay visible in frame, and the capture cadence or minimum evidence granularity.
- For jump/scroll/navigation/layout scenarios, verify `stability after action` in addition to the primary action result: no secondary jump, flicker, layout drift, focus drift, or unintended reposition after the initial transition settles.
- When a broad browser flow exposes a concrete high-risk defect, add a narrow regression guard for that culprit instead of relying only on the broader E2E path.

## Impact-Based Manual Matrix

- `ui`: check critical UX flow in browser and record expected vs actual.
- `api`: verify both route mounts (`/api/*` and `/gant/api/*`) and contract safety.
- `core`: verify affected calculations/serialization paths and nearby regression risks.

## Bugfix QA Matrix

- Reproduce bug before fix.
- Confirm reproduction no longer fails after fix.
- Validate happy path.
- Validate at least two edge cases.
- Validate nearby regression-prone areas.
- For systemic fixes, validate:
  - the original reported case;
  - at least 2 adjacent variants of the same flow;
  - at least 1 same-class case with a different input shape or column/order/schema variant;
  - the reusable guard on the shared seam (unit/contract/helper/e2e, whichever is closest to the cause).

## Code Change Batch Routine

- Before editing code, search for existing unit/integration/contract/e2e tests that cover the impacted modules or user flow.
- If relevant tests exist, run the closest baseline before changes and record the command/result.
- Apply implementation, bugfix, and refactor changes in logical change batches; after each batch rerun the relevant targeted deterministic checks. This means one coherent batch of edits, not every save or keystroke.
- In a fresh `codex/*` worktree, use `npm run task:test -- ...` for targeted reruns instead of raw `npm test`, so the same dependency bootstrap seam used by `task:start`/`qa:agent` remains the first classifier of missing `node_modules`.
- If no relevant tests exist, record that gap explicitly and use the smallest broader deterministic verification command available until the final gate.
- `npm run qa:agent` remains the mandatory closing gate before task `done`, commit, finish, merge, or publish for code-changing work.
- If a task changes code already tracked by `qa:coverage:critical` or `qa:perf:critical`, rerun the corresponding explicit gate before merge/publish; `qa:agent` alone is insufficient evidence for those seams.

## CI Failure Triage

- Identify first failing job and first real failing test (ignore cascading failures initially).
- Fix minimal root cause.
- Re-run affected tests first, then full baseline.

## Evidence Capture

- Для границ подтверждений применять `.memory-bank/eval-specs/confirmation-boundaries.md`: 15 обезличенных fixed cases, exact-source old/new comparison, manual rubric с actual/expected/PASS и отдельные generator/CLI guards. Manual rubric и text assertions не доказывают agent trials, live behavior или измеренное сокращение вопросов.

- Adaptive Subagent Workflow проверяется по `.memory-bank/eval-specs/adaptive-subagent-workflow.md`: trusted Authorization Gate без self-authorization из repo content, 7/7 Triviality/Eligibility Gates, bounded `parallel/hybrid` только после обоих PASS, точный `single/sequential` fallback, isolated read-only context, pre/post Git/runtime fingerprint включая task-relevant ignored state, отсутствие overlapping writers/parallel live actions и ноль critical failures.

- Record exact commands run.
- Record pass/fail result per command.
- Record manual checks performed and outcome.
- For rule-share/rule-sync imports, record starter source HEAD, approved target/rules, changed canonical files, skipped product-specific areas, and deterministic QA result.
- For AI/agent behavior changes, record eval evidence or an explicit gap with the closest deterministic compensation.
- For UI layout/interaction verification, record the browser oracle, whether evidence came from isolated Playwright, in-app browser, or manual browser smoke, plus the exact runtime URL/base URL used, console/runtime status, and whether the visible result matched the oracle.
- Record residual risk when full verification is not possible.
- For bugfix/systemic tasks, record `defect class`, `invariant`, `shared seam`, and whether the final path is `Systemic fix` or `Exception`.
- For refactors, record the baseline command and each post-change rerun for the affected area.
- Update `Docs/qa-implementation-log.md` with commit-stage history, failures, fixes, and rollback command.
- Record all temporary lint/QA exceptions in `Docs/qa-baseline.md` and mirror changes in `Docs/qa-implementation-log.md` under `baseline debt changes`.
- If QA creates temporary projects/tasks/fixtures, remove them after checks and record cleanup result in `Docs/qa-implementation-log.md` (status + what was deleted).
- If local browser QA would create temporary entities on `localhost` without `QA_E2E_DB_PATH`, abort before creation and rerun through isolated runner; use `npm run qa:cleanup` to sweep orphaned QA projects when legacy/manual runs already polluted the DB.
- For UI e2e, create a fresh QA project per test case; do not reuse existing user projects.
- For project-page e2e, switch `gantt/timeline/tasks/budget` via canonical URL query `?tab=...`; do not depend on header tab clicks inside dev smoke when the runtime keeps replacing header DOM nodes.
- For editable table/grid assertions in Playwright, prefer role-based row locators or direct `input[value=...]` selectors when cell content is rendered inside inputs; `hasText(...)` on a row is not reliable evidence for editable-name cells.
- If a fresh QA project lacks structural prerequisites for a smoke scenario (groups, segment rows, insert lines, horizontal gantt overflow), mark the case as explicit `skip` by seed-state instead of trying to generate setup via unstable header controls.
- Cleanup failure of temporary QA entities is blocking and must fail the whole QA run.
- After any external cleanup or sweep that changes list-backed entities, force UI revalidation (explicit refresh, focus-return auto-refresh, or reopened screen) and verify that removed QA entities disappear from the visible list; stale UI after backend-clean state is still a QA failure until confirmed.
- Record `Standing Orders compliance (soft)` with `PASS`/`FAIL` for: pre-change explanation, no placeholders, secret redaction, diff-first/full-file-on-request policy, and no unauthorized data/function deletion; add remediation note when `FAIL`.

## Шаблоны постановки E2E для ИИ (Guidance, not a gate)

This appendix helps phrase E2E requests for AI assistants. It is guidance only and does not add new mandatory QA stages.

- `Сломанный action`:
  ```text
  Есть действие в интерфейсе, которое падает: ...
  Сначала воспроизведи это через браузер и Playwright.
  Проверь консоль, сеть и backend.
  Уточни, ломается ли это всегда или только на части данных.
  После локализации причины добавь отдельный узкий регрессионный тест на этот сценарий.
  ```
- `Визуальный глитч`:
  ```text
  Есть визуальный глитч со счетчиком/анимацией/видимостью.
  Правильное поведение: ...
  Сценарий пользователя: ...
  Матрица данных: роли ..., сущности ..., состояния ..., seed ...
  Артефакты: сохрани screenshot/video/trace, в кадре должны быть ...
  Проверь не только основной симптом, но и стабильность после действия.
  ```
- `Сложная фича`:
  ```text
  Нужен E2E на фичу ...
  Сначала сними двусмысленность: что именно является объектом фичи, это local или shared state, какие роли/права важны.
  Потом опиши 2-3 главных пользовательских сценария.
  Если есть живой воспроизводимый объект/чат/route, используй его.
  После локализации самого опасного бага оставь отдельный узкий регрессионный guard.
  ```
- `Короткий чеклист перед постановкой E2E-задачи ИИ`:
  - описано правильное поведение, а не только симптом;
  - описан пользовательский сценарий шаг за шагом;
  - перечислены роли, типы сущностей и важные состояния;
  - задан seed или минимальный набор данных;
  - указано, какие артефакты сохранить;
  - указано, где искать причину при падении;
  - для jump/scroll/layout явно требуется проверка stability after action;
  - для важного бага запрошен отдельный регрессионный тест.

## PR QA Gate

Mandatory order for PR pipeline:

1. `npm run qa:agent`
2. `npm run qa:smoke:pr`
3. `npm run qa:contracts`
4. `npm run qa:security`
5. `npm run qa:coverage:critical`
6. `npm run qa:perf:critical`

- GitHub-native dependency review may supplement PR QA only when the repository supports GitHub Dependency Review (`dependency_graph=enabled` and `advanced_security=enabled`). If that platform feature is unavailable, the workflow must skip it with an explicit notice instead of making every PR permanently red; `npm run qa:security` remains the mandatory dependency/secret baseline and must not be weakened.
- `npm run qa:security` scans the complete root dependency graph, including dev tooling, and blocks `high`/`critical` findings. Production-only evidence is checked separately with `npm audit --omit=dev`; excluding dev dependencies from the mandatory gate is not allowed because local and CI tooling executes code during development, tests, and builds.
- GitHub Actions used by PR/nightly workflows should stay pinned to immutable SHAs and use current Node runtime-compatible action versions before GitHub runner deprecations turn warnings into false-red QA.
- Workflow-lint toolchain versions must track the installed linter's declared runtime requirements; for `actionlint@v1.7.11`, GitHub workflow-lint jobs require Go `1.24` or newer.

## Codex Review Severity Baseline

When Codex code review is enabled for this repository, treat only the following as high-priority findings:

- user-visible regressions in `ui` / `api` / `core`;
- API contract breaks or parity drift between `/api/*` and `/gant/api/*`;
- SQLite data loss/corruption risks, unsafe migration behavior, or persistence regressions;
- missing cleanup or non-isolated QA fixtures/projects that make QA evidence unreliable;
- security issues in GitHub Actions, secret handling, dependencies, CORS, or production config;
- flaky or environment-leaking CI/QA behavior that can invalidate PR gates.

Do not escalate style-only, naming-only, formatting-only, or comment-only feedback as high-priority. If no high-priority issues are found, prefer a short no-findings review summary.

## Nightly QA Gate

- Локальный Codex runner: `npm run qa:nightly:local`; точный контракт, pinned provisioning, изоляция, формат evidence и draft существующей автоматизации — `nightly-local-automation.md`. Scheduled запуск требует чистого свежего canonical main; кандидат из `codex/*` проверяется отдельно и не входит в серию ночных PASS. С 2026-09-11 ежедневный запуск выполняет локальная автоматизация; GitHub workflow сохраняет только `workflow_dispatch`. Три своевременных завершённых scheduled запуска PASS → security FAIL → PASS подтверждены и переход разрешён владельцем. Найденная QA-проблема остаётся FAIL и не означает поломку проверки; infrastructure/INCOMPLETE требуют отдельной диагностики. Eval: `eval-specs/nightly-local-automation.md`.

Mandatory order for nightly pipeline:

1. `npm run qa:e2e:nightly`
2. `npm run qa:contracts`
3. `npm run qa:security`
4. `npm run qa:coverage:critical`
5. `npm run qa:perf:critical`

- In CI, isolated Playwright runners must not depend on committed `backend/data/*.sqlite`; if the source DB is absent, bootstrap a fresh schema in `tmp/qa-db-runs/*` before starting the QA web server.
- Backend dependency preflight for QA/preview must validate actual runtime loadability of native addons (`require("better-sqlite3")`), not only file presence; `backend/node_modules/` must stay git-ignored and CI must install backend deps from `backend/package-lock.json`.
- Nightly workflow hardening must preserve the exact mandatory gate order above while keeping pinned GitHub Actions compatible with the runner's supported Node runtime. Runtime deprecation warnings in nightly logs are treated as scheduled recovery work before they become recurring nightly failures.

## Conveyor Finish QA (Default Mode)

- For chat command `Заверши задачу`, compare current `HEAD` and the full tracked/staged/untracked worktree snapshot with QA checkpoint (`qaLastPassSha` + `qaLastPassSnapshotDigest`) from task state.
- Preview is required only for tasks whose acceptance criteria need frontend UI behavior, backend/API runtime behavior, browser interactions, or visible saved state evidence. Do not start frontend/backend for governance, ops, docs, scripts-only, tests-only, or other non-runtime tasks just to produce a preview block.
- When preview is relevant, prepare it in QA cycle via `npm run task:qa:agent` or reuse a stored checkpoint (`previewPreparedSha` + actual frontend/backend runtime URLs on dedicated task-scoped ports).
- Task preview requires authentication using the shared local-full runtime loader. Configure `GANTTBB_LOCAL_AUTH_ENV_FILE` or the ignored Git-common `codex-task-pipeline/preview/local-auth.json` (`authEnvPath` only); credential files remain private and read-only. Missing/invalid configuration must block startup before stopping an existing preview; pass the validated env snapshot into launch without rereading credentials after stop. Newly started or reused previews must return HTTP 401 from `/api/auth/session` without a cookie. Reuse also requires the matching non-secret `previewAuthFingerprint`; legacy/mismatched or anonymous task-owned runtimes are replaced with an authenticated runtime. Never substitute public QA credentials in an owner preview. Coverage: `scripts/worktree-preview-utils.test.ts`, `tests/e2e/auth.spec.ts`, `eval-specs/authenticated-task-preview.md`.
- Preview confirmation must happen before `Заверши задачу`, in the implementation/bugfix completion reply, not inside `task:finish:core`.
- In that completion reply, after the single `TRIZ-вклад` block, print preview only when it is relevant, as:
  - `Preview готов:`
  - blank line
  - `Frontend: <url>`
  - `Backend health: <url | не поднят (<reason>)>`
- `task:finish:core` must not require explicit `--preview ok` / `--preview skip`; finish is non-blocking with respect to preview confirmation.
- For conveyor preview, do not use shared-port conflict prompts as the default path: preview isolation must allocate dedicated ports and isolated Next artifacts per task so foreign runtimes on `3000/4000` do not block QA evidence. Manual `--preview-mode restart` is legacy-only and may restart only the current task-owned runtime.
- For implementation/bugfix completion replies outside explicit conveyor commands, provide factual frontend/backend URLs only when preview evidence is relevant; otherwise report deterministic QA evidence and omit preview.
- If task branch is already committed (`commitSha` exists), skip task-QA/task-commit and continue only with publish stage; `--publish-main retry` is publish-only resume.
- Skip repeated QA and record `QA_REUSE` only when `HEAD` and snapshot digest both match; legacy checkpoints without a digest and any tracked/staged/untracked drift must rerun QA.
- Task reuse additionally requires `qaLastPassInputsDigest` and a passing latest native QA. This digest covers installed root/backend bytes, toolchain and environment; private/unknown inputs disable reuse without reading credentials. An interrupted/new failing attempt invalidates the saved input proof before it starts. Old published history remains immutable.
- `task:qa:agent` saves a checkpoint without starting preview for scripts/docs/governance-only work. Runtime relevance uses both committed task-range paths and current dirty paths; applicable UI smoke remains mandatory.
- When `commitSha` is null and finish reaches the clean exact recorded task worktree after current-snapshot QA, adopt the existing HEAD without a new commit only if `codex/*` branch identity, immutable full `startedSha`, ancestry, exact `qaLastPassSha`, and snapshot digest before/after proven exact-set normalization all match. An advanced HEAD needs a non-empty final range, and the full merge-aware commit history must contain no forbidden generated paths; an empty/net-zero descendant fails. An unchanged base HEAD is valid only when persisted operational artifacts pass exact file/hash integrity before capture, before push and after hooks; then skip only the already-satisfied main ancestry check and continue normal main QA/artifact sync. Push the verified SHA via exact refspec, require repeated remote read-back, correct upstream and exact-SHA local merge refs, and prove commit count did not grow plus negative path/branch/lineage/QA/generated/artifact guards; empty commits and manual state edits are forbidden.
- If checkpoint is missing or SHA differs for uncommitted task branch, run `npm run qa:agent` once, classify the failure via machine summary + `Docs/qa-baseline.md`, and apply:
  - `retryable_flake` -> continue with 3-attempt chunks and explicit `--decision retry` after chunk exhaustion;
  - `baseline_debt` / `infra_blocker` / `task_regression` -> stop before commit, print structured analysis, do not offer skip-based commit.
- In `task:qa:agent`, after successful `qa:agent` run `qa:smoke:pr` automatically when changed files hit `ui/api/projects/state` zones; if smoke fails, treat attempt as FAIL and do not prepare preview checkpoint.
- If retryable QA chunk exhausts all 3 attempts, ask user only whether to `повторить` another chunk; otherwise require fix before rerun.
- Do not create task-branch commit/push when task-QA is not `PASS`.
- Before task commit/push, capture append-only operational-doc deltas into runtime artifacts (`Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`, and only `Learned Rules` / `Project Notes` from `CODEX_MEMORY.md`) and restore shared snapshots in the task worktree so they are not committed from `codex/*`.
- For a task with `commitSha`, run post-commit reconciliation before preview/publish/cleanup exits: require exact `commitSha == HEAD`, capture late operational appends relative to that commit, restore only `tsconfig.json` drift proven equivalent by the shared preview-path classifier, and fail with exact paths for any remaining dirty source/config.
- Before task commit/push and before local-main tracked auto-commit, restore tracked generated dependency artifacts that QA dependency recovery may rewrite (`backend/node_modules/**`) so regenerated runtime dependencies do not enter task or publish commits. This normalization must not hide ordinary source/config/doc changes. If the owner explicitly approves removing tracked dependency debt, run finish with `GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL=1`; that opt-in preserves only already staged deletions under `backend/node_modules/**` and still restores ordinary generated rewrites.
- Generate `Docs/task-history.md` snapshot only in local `main` publish stage from runtime-history; do not sync it in task branch before commit.
- After task commit/push, merge into local `main`, sync operational artifacts/history and seal the allowlisted operational candidate, then run full `qa:agent` on that exact final main SHA before push under main-publish lock. The local preparation commit says `QA ожидается`; it is not a PASS receipt. Source/config drift during QA blocks publication.
- Both publishers use `worktree-qa-checkpoint.mjs`: a push retry reuses `mainQaCheckpoint` only for the same task/commit, main SHA, full snapshot, actual dependency bytes, toolchain/environment and artifact hashes. Reuse skips re-preparing history, so the failed-send event stays in native history without forcing a new candidate. Any mismatch reruns preparation and full QA. Git publication/ancestry checks are never cached with QA. Send the exact verified SHA and independently read back the remote ref; an unknown outcome is not success.
- Routine QA/TRIZ entries use the existing artifact bundle directly. `node scripts/worktree-operational-docs.mjs append --kind qa|triz --entry-file _bmad-output/operational-entries/<taskId>/qa-<name>.md` accepts only a regular single-link ignored note (up to 64 KiB) in that exact task directory; use `triz-<name>.md` for TRIZ. Other paths, symlinks and credential-like names are rejected before content reading. TRIZ's managed callers use the same helper. Capture/reconciliation remains the compatibility path; ordinary source/config changes and CODEX Hard Rules are never ignored.
- Shared operational snapshots are single-writer files on local `main` publish: routine task edits to `Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`, and append-only `CODEX_MEMORY.md` sections must arrive through runtime artifacts, not through task-branch tracked diffs.
- If origin already contains the task but pending artifacts remain, continue through `sync -> allowlisted candidate commit -> exact-SHA QA/checkpoint -> push/read-back`. A remote task ancestor without matching main-QA proof is not PASS. Repeating an unchanged prepared candidate must not create another commit; terminal historical acceptance preserves its recorded SHA and requires native PASS plus task/merge/publication ancestry.
- Before push in local `main` publish stages, auto-resolve conflicts only for `Docs/task-history.md`, `Docs/qa-implementation-log.md`, and `Docs/triz-usage-log.md`, plus append-only `CODEX_MEMORY.md` artifact sync for `Learned Rules` / `Project Notes`; block on `Hard Rules`, `CODEX_MEMORY.md` structure/preamble changes, and code conflicts.
- If local `main` already has an in-progress merge for the same task branch, `task:finish:core -- --publish-main retry` and `task:merge:main` must reuse it: finish docs-only/clean merge states with `git commit --no-edit`, then continue QA/publish; if `MERGE_HEAD` belongs to another source or blocking conflicts remain, stop with explicit blocking files and resume command.
- Before push in local `main` publish stages, auto-commit any tracked post-merge changes (if present, including regenerated history snapshot) with mandatory `Ver.` commit format; after push, enforce clean working tree.
- In local `main` cleanliness preflight for publish/merge, allow only legacy dirty `Docs/task-history.md`: archive copy to `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/legacy/*`, restore file from `HEAD`, then continue `pull --ff-only`; stop on any other modified file.
- If publish fails, require explicit resume command `npm run task:finish:core -- --publish-main retry` before cleanup is allowed.
- If merge preflight finds blocking code/config conflicts, start the merge in the exact clean task worktree, record the expected main/task SHAs and paths, and stop with `npm run task:finish:core -- --resolve-conflicts resume`. Resume requires zero unresolved paths, commits the resolution, reruns full task QA, pushes the updated task branch, and repeats the preflight; canonical `main` must remain clean throughout. Ancestry without recorded conveyor merge evidence is not `SUCCESS_ALREADY`.
- If that resolution commit fails QA, stage only the reviewed correction files, inspect `git diff --cached`, then obtain the exact tree with `git write-tree`. The native `task:finish:core -- --resolve-conflicts repair:<tree-sha>` requires recorded failed QA, exact task/branch/HEAD, original merge parents, unchanged clean canonical main, and no unstaged/untracked input. It seals the tree and parent in an immutable artifact before a separate correction commit; retries reconcile that exact commit rather than amend history. Full task QA must pass before the accepted task SHA is replaced or pushed. A failed repair stays `qa_pending`; plain `resume` retries QA, a new reviewed repair tree handles further corrections. Never edit task state or weaken dependency checks to recover. Publication, activation and cleanup remain distinct.
- Before task commit, fail on changed `**/__pycache__/**`, `*.pyc`, `*.pyo` or `.DS_Store`; generic ignore rules prevent new instances from entering status, while the guard catches already tracked/generated residue.
- Ordinary cleanup requires an explicit owner choice through `npm run task:cleanup -- --task-id <id> --cleanup 1|2`; finish, deploy continuation, silence, or agent preference cannot choose for the owner. Exact `--cleanup 1` may reopen `cleanupStatus=kept` only through append-only `CLEANUP_REOPEN`, then must read `.memory-bank/finish-profile.json`, prove `local main == origin/main` and direct task-blob equivalence to the recorded task tip, preserve required local-only paths to an ignored no-overwrite backup, run `task:finish:verify:pre`, delete only the exact local task worktree/branch/container, then prove backup digests, ref/filesystem absence, unchanged main parity and `task:finish:verify:post`. Owner `--cleanup 2` records `kept` and leaves the task intact. Eval spec: `.memory-bank/eval-specs/worktree-cleanup-owner-choice.md`.
- A clean recorded conveyor merge that genuinely composed concurrent pre-main edits uses a separate proof-only command: `npm run task:finish:core -- --task-id <id> --composed-merge <merge-sha>`. Require exact merge parents with the task tip second, strict linear task range from `startedSha`, conflict-free `git merge-tree` output exactly equal to the recorded merge tree, first-parent accepted/current-main lineage, and unchanged merge blobs for every task path on accepted/current main. Rerun `qa:agent` plus applicable `qa:smoke:pr` on the sealed current-main SHA, prepare finish-profile inventory, pass pre-cleanup runtime verification, and seal an immutable artifact by raw-byte SHA-256 in task state plus matching `COMPOSED_MERGE_PROOF`/`MAIN_VERIFY` runtime events. The proof command rejects `--cleanup`; a later owner-confirmed cleanup must reproduce the proof, verify artifact/state/history/current-main equality, and then repeat ordinary inventory/pre/post gates. Any custom tree, reversed parent order, missing genuine composition, task-path mutation, artifact drift, history mismatch or newer main blocks deletion. Eval spec: `eval-specs/composed-clean-merge-cleanup.md`.
- Explicit abandon is the only cleanup path for owner-discarded work that is not eligible for normal finish. Run `npm run task:abandon -- --task-id <id> --confirm discard:<id>` only from clean canonical `main`; require exact managed path/branch/HEAD, seal a no-overwrite backup under `.git/codex-task-pipeline/abandoned/<id>` containing a Git bundle, binary working-tree patch, untracked files and finish-profile local-only files, recheck the complete snapshot before deletion, retain remote refs, then verify exact worktree/local branch/container absence, backup digests and unchanged `main`. Record `ABANDON`; do not record or imply main equivalence.
- Profile-declared `disposableLocalOnlyPaths` are the only automatic local-only discard route: each entry requires exact relative `path`, `exact=true`, and a non-empty reason; inventory must prove the root is ignored/untracked, reject preserve overlap, symlinks, tracked content and undeclared siblings, seal policy/content digest plus reason/file-count evidence, and re-verify the ignored snapshot immediately before removal. A matching declared scratch root must not trigger a separate owner question in standard, successor or rewritten-successor cleanup; snapshot drift, the final worktree cleanup choice and all parity/QA/pre-post gates remain blocking/unchanged.
- Canonical disposable roots currently include `_bmad-output` and `.agent-optimization/outputs`; the latter contains browser-oracle/optimizer runtime evidence, not a durable archive. New ignored runtime producers must either write under an already declared exact disposable root or update the finish profile, integration coverage and applicable eval in the same task.
- Successor-aware cleanup is an explicit cleanup-only exception, not a weaker equivalence default. Run it from clean synchronized canonical `main` with exact `--task-id` and published `--successor-commit`; require ancestry/base/task-created/task-deleted path guards, `qa:agent`, applicable `qa:smoke:pr`, sealed no-overwrite local-only backup, `task:finish:verify:pre`, canonical deletion, `task:finish:verify:post`, and state/filesystem read-back. Any changed main SHA, unknown ignored path, different existing backup, failed verification, remaining worktree/branch/task root, or missing acceptance evidence blocks success. Eval spec: `eval-specs/successor-aware-worktree-cleanup.md`.
- Rewritten successor cleanup is a distinct explicit supersession flow: exact `--task-id`, ignored owner-confirmed `--successor-lineage` manifest and `--cleanup 1`; immutable original/successor state hashes; exact clean task/main SHA; 100% functional path coverage by ordered merge-free successor ranges; terminal successor `COMMIT_PUSH/MERGE_MAIN/PUSH_MAIN/FINISH` evidence; no undeclared later path mutation or custom merge resolution. Run `qa:agent` plus applicable `qa:smoke:pr` on both original commit and current main, write `superseded_verified` rather than equivalence, then require the same inventory and pre/post filesystem/runtime read-back.
- Legacy reconciliation and successor refresh are cleanup-only preparation flows, not cleanup approval. Both require exact task id, ignored owner-confirmed manifest, `--cleanup 1`, canonical `main == origin/main`, deterministic positive/negative tests and runtime history evidence; after them ordinary local-only, dependency, runtime and explicit cleanup confirmation gates still apply. Eval spec: `eval-specs/starter-contracts-systemic-adoption.md`.
- Deploy QA records `baseline`, `after` and `delta` in `.git/codex-task-pipeline/deploy-health/`. PASS requires zero unresolved owned critical issues, zero new critical issues and zero changed outside-scope issues; exact unchanged outside-scope residuals stay visible in evidence.
- Time Doctor activation QA is independent of primary deploy: preview must list mutations/canary/read-back/rollback, apply requires `--yes`, and PASS requires both companion `/health` and exact `launchctl` label. Stored status alone is insufficient; failed canary/read-back must produce rollback and `disabled_unverified`.
- Always record each attempt as `QA_ATTEMPT #n` in runtime-history.

## Conveyor Merge QA (Default Mode)

- For semantic merge command (`слей в main`), run steps in order:
  1. `git fetch origin`
  2. `git pull --ff-only origin main`
  3. `git merge --no-ff <local-or-origin/<codex-branch>>`
  4. `npm run qa:agent` on merged `main`
- 5. `git push origin main`
- If merge or QA fails, stop immediately, print reason + retry command.
- Record merge/publish outcomes in runtime-history as `MERGE_MAIN` and `PUSH_MAIN`.

## Production DB Safety Gate

- Production DB migrations and compaction are manual-only and share the release production lock; direct `db:prod:restore` is blocked in favor of full rollback preview/confirmation.
- `db:prod:compact` PASS requires: exact confirmation; fresh space inventory; locked verified backup; stopped Gantt backend; `VACUUM INTO` candidate integrity and logical manifest parity; same-filesystem rename swap retaining the pre-swap DB; `up -d --no-build`; health, integrity, saved-state canary and exact QA cleanup. Any mismatch blocks swap; any post-swap failure restores the exact pre-swap file first and the earlier backup only as fallback.
- `deploy:agent` must build frontend and verify the exact backend artifact, then seal DB/image/frontend rollback evidence before any production mutation. Pending migrations transition the prepared release to `migration_required` and stop with the exact release-bound remediation command.
- If deploy is blocked by pending migrations, run a mandatory migration triage before applying:
  - capture pending migration ids from `db:prod:status`;
  - identify creation commit and exact date for each migration id;
  - inspect what each migration changes (DDL/DML and target tables/columns);
  - assess functional impact/risk for production if migration is not applied;
  - map migrations to related task history (`Docs/qa-implementation-log.md` and/or `Docs/task-history.md`);
  - provide explicit recommendation `применять` or `не применять` with risk rationale.
- Migration triage response format is mandatory: `pending ids` -> `created at + commit` -> `what changes` -> `impact` -> `recommendation + next command`.
- Mandatory prod DB flow before backend rollout:
  1. `npm run db:prod:status`
  2. `npm run deploy:prepare -- --label <release-tag>` and record the exact release id
  3. `npm run db:prod:migrate -- --release-id <release-id> --label <release-tag>` when required
  4. `npm run deploy:agent -- --release-id <release-id>`
- Artifact-only deploy QA must prove local and remote archive SHA-256 match, OCI revision equals `origin/main`, a content-addressed image ID is present, the running container uses the same image ref/revision/image ID, remote temporary archives are cleaned on success/failure, and rendered remote commands contain no registry credential, `docker build`, `docker compose build`, or `--build`.
- Local artifact deploy is the default for every deploy request, including `сделай деплой`; always build locally without a GitHub Actions/Artifacts lookup or owner choice of build source. QA requires: deploy request as one-run authorization; clean synchronized `main`; helper-built `linux/amd64` image; exact OCI revision and content-addressed image ID; local manifest + archive digest; agent-derived `deploy-local:<sha>:<digest>` machine binding without owner echo; path + digest + matching confirmation env fields; zero `gh`/Actions/Artifacts/registry calls; repeated local and remote digest checks; sealed rollback point before runtime mutation; automatic continuation when migrations are absent; separate owner decision before pending migrations; runtime/frontend/DB/health read-back. A `deploy:prepare --prepare-only` success is not rollout proof, and missing target image during pre-stage status is not an outage when the active baseline remains healthy.
- Release rollback QA must prove: no deploy mutation before a sealed bundle; legacy bootstrap is preview/confirmation-only with disk gate and recovery; no direct active frontend rsync; preview digest stability with runtime drift rejection; WAL-complete capture; code-only DB byte/logical invariance; stopped-writer full restore with exact quarantine and verified temporary cleanup; recovery after each rename/state failure; sealed compose/image/frontend/DB/health read-back; retention whole-plan preflight, current/previous/hold/legacy/failure protection and exact post-delete absence/free-space receipt.

## Shared Starter Baseline Pointer

Shared starter baseline rule text is indexed in `.memory-bank/code-rules.md` and `.memory-bank/starter-rule-registry.json`. This playbook keeps the operational QA translation only, so QA/smoke procedures do not drift into duplicate baseline-rule copies.

- Goal Seed handoff QA must distinguish `workspaceOpened`, `composerPrefilled`, `threadCreated`, and `turnStarted`; `openedChat=true` and `turnStarted=true` require exact persisted `cwd + first_user_message` read-back.
- `--open-only` must open the exact managed workspace without `prompt=` or `codex_app.create_thread`; `--native-handoff` is owner-authorized only and returns `nativeHandoffRequired=true` for the existing worktree.
- Regression tests must prove that GUI automation, transient app-server acknowledgement, and a second worktree are not used as fallback.

## Shared Starter Baseline Rules — synced 2026-07-17

- `starter.evidence.person-evaluation-preservation`: Если задача включает оценку кандидата, подрядчика, исполнителя или другого человека по внешним материалам, агент должен сохранить использованные источники в локальный ignored evidence bundle или явно зафиксировать, что источник не удалось сохранить. Итоговая оценка должна ссылаться на два вида evidence: внешний/source link и локальный saved artifact либо явный статус `не удалось сохранить` с причиной, риском и следующим безопасным шагом. Временные папки, browser downloads, attachment temp folders и web-only страницы не считаются долговременным evidence. PII, контакты, резюме, transcripts, видео и raw candidate materials остаются только в ignored/local storage; tracked governance docs могут содержать только обезличенное правило, методику и краткий вывод без контактных данных.
- `starter.external-write.draft-approval-readback`: Любая запись во внешнюю систему проходит контур `draft -> явное подтверждение владельца -> execute -> read-back`: до подтверждения агент показывает точный объект и действие, после выполнения повторно читает созданный или изменённый объект и сообщает фактический результат. Read-only операции и локальные ignored artifacts не считаются внешней записью.
- `starter.conveyor.post-commit-evidence-isolation`: QA, preview и TRIZ после создания task commit не должны изменять tracked task worktree. Их результаты записываются в ignored task artifact bundle, связанный с exact `commitSha`. После merge single-writer publish stage синхронизирует только allowlisted operational evidence в `main` отдельным идемпотентным operational commit, а preview выполняется в изолированной копии или overlay-конфигурации. Любой другой post-commit diff блокирует finish. Reconciliation от exact `commitSha == HEAD` допускается только как fallback для legacy или неожиданного allowlisted residue; повторный finish должен быть no-op.
- `starter.dependencies.generated-artifact-recovery-and-cleanup`: Если dependency recovery или deterministic QA изменяет tracked generated dependency artifacts, finish перед task commit и local-main operational auto-commit восстанавливает только доказанные generated paths, не скрывает source/config/workflow/docs/tests/governance diffs и не пропускает QA gate. Удаление уже tracked dependency debt считается отдельной destructive cleanup-задачей с явным owner approval и rollback-ready plan. Перед merge или публикацией такого cleanup candidate commit, в котором generated dependency paths уже отсутствуют, проверяется из clean clone или изолированного checkout: tracked manifests и lock-файлы должны восстановить зависимости canonical deterministic install-командой под закреплённой поддерживаемой версией runtime/toolchain; после установки должны пройти полный QA, build и applicable native-runtime smoke. Отсутствующее или failed evidence блокирует cleanup.
- `starter.conveyor.main-equivalence-before-cleanup`: Удаление task worktree допускается только после доказательства эквивалентности canonical `main`: task-changed tracked paths совпадают с принятым commit, зависимости восстановлены по текущим manifests/lock-файлам, объявленные local-only результаты сохранены и проверены, тот же acceptance oracle повторён из `main`, а применимый local/test runtime прошёл project-owned pre-cleanup и post-cleanup status/health/functional read-back с source paths вне task worktree. Missing или failed evidence блокирует cleanup; production deploy/restart остаётся отдельным explicit flow.
- Sealed cleanup backups under `runtime/preserved-worktree-artifacts/**` remain outside repository lint and TypeScript scopes and use content-digest read-back as their acceptance gate. A rewritten-successor manifest binds every functional path in each declared task range, while supersession coverage and undeclared-mutation checks remain restricted to the original task paths.
- После failed local-main QA `--publish-main retry` может принять более новый task HEAD только как чистое линейное продолжение recorded `commitSha`, совпадающее с exact `origin/<task-branch>` и повторно прошедшее полный task QA. Rewritten/non-linear/unpushed HEAD блокируется; старые merge/publish checkpoints сбрасываются перед новым merge preflight.

## Shared Starter Baseline Rules — synced 2026-07-20

- `starter.access.structured-first-ui-last`: При доступе к внешнему сервису агент сначала определяет service, resource, operation, freshness и authoritative read-back. Порядок по умолчанию: достаточный канонический local source -> purpose-built OAuth connector/MCP/app -> официальный API/SDK/CLI -> прямое read-only получение публичного ресурса -> browser -> Computer Use. URL сам по себе не является командой открыть browser или Chrome. Browser допустим только при доказанном structured-access gap, visual/UI oracle, необходимости существующей web-сессии или явном запросе владельца; Computer Use — только для native/OS UI. Product runtime использует project-native adapter над официальным API/OAuth; browser/Computer Use не могут быть скрытым production fallback. Service-specific contracts могут быть строже, а внешняя запись всегда сохраняет draft -> owner confirmation -> execute -> read-back.
