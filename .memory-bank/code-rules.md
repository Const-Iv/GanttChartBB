# Code Rules

## Core Rules

- Do not use TypeScript `any` in new or modified code; use `unknown` and narrow explicitly.
- Do not swallow errors with empty `catch` blocks.
- Do not change API response contracts without explicit plan scope and approval.
- For bugfixes, keep the change minimal and avoid unrelated refactors.
- For bugfixes and regressions, do not stop at the reported symptom by default: define the defect class, the broken invariant, and the shared seam where the class should be fixed.
- Prefer existing abstractions over creating duplicate logic.
- A bug is considered closed only when the reusable guard is added on the same seam (test, helper validation, contract check, or equivalent). A local-only patch is an `Exception`, not the default path.
- For parser/import/table mapping logic, do not hardcode a one-off column/index fix in feature UI when the real issue is schema resolution; move the classification/resolution logic into a shared testable core helper and keep feature code as a consumer.
- For Time Doctor merge/search flows, compare canonical task-title keys instead of raw labels: normalize punctuation, strip a trailing assignee suffix when it duplicates the imported resource name, reuse those same canonical source-task keys when manual search input is a meaningful fragment of the imported title, and let project-wide auto-pick run only as a fallback after resource-scoped unique matches.
- For Time Doctor title normalization, derive `source title -> parsed TD structure -> canonical task name -> legacy alias keys` in a shared import helper and reuse that seam in preview/search/finalize; for structured-but-unknown `course.lesson + tail` titles still emit a generic canonical name/group (`Курс {course}.{lesson} {tail}` / `Курс {course}`) instead of falling back to raw CSV titles or static maps.
- For task scheduling changes, treat `startDate + duration + breakDates + manualWorkingDates` as canonical source; run task timing mutations through `syncTaskToCanonicalSchedule` and use unified planned allocation helper instead of duplicated formulas.
- For Gantt whole-task drag on split/gapped tasks, keep the preview model segment-aware and render the shadow from that shared segment geometry; do not collapse preview to a single `startDate/duration` rectangle, or preview and committed move will diverge.
- When a user edits task-level `work` or `workUnits` on a task with explicit `segments.loadHours` / `segments.unitCount`, rebalance those segment totals on the shared seam before recalculation/persistence; otherwise scheduler-derived state will restore the stale explicit segment sum and the inline value will snap back.
- When explicit task segments exist, any scheduler-level `startDate` shift must move `task.segments` together with the task window before canonical sync; otherwise `schedulePreview.scheduledTasks` can collapse split segments even if raw `tasksData` still shows them separately.
- When a scheduling helper branches on optional `task.segments`, the no-segments path must still preserve dependency-adjusted `startDate`; never return the original task object if the scheduler has already moved the task window.
- For scenario math, compute normative hours per scenario task as `unitCount × minutesPerUnit / 60` via shared helper and reuse it across metrics/schedule/transfer/UI placeholders.
- For scenario -> project conversion, do not hardcode assignment `units=100` when `calculatedSlot.hoursPerDay` exists; derive units from slot daily hours and resource daily capacity to avoid start-day overload spikes.
- For scenario -> project conversion, preserve scenario `slot.hoursPerDay` as explicit task segments (`segments.loadHours`) so project planned allocation follows day-by-day slot profile instead of front-loading hours on the start date.
- For scenario -> project transfer naming, derive the group transfer number from an explicit numeric suffix in the scenario group name before falling back to group order, and reuse the same shared ordinal for epic and child task titles so `group -> epic -> line` numbering stays consistent.
- For project load calculations, use segment `loadHours` only when explicitly set on segments; otherwise keep source hours from `task.work`/normative fields to avoid rounding-loss fallbacks.
- For auto-duration and spillover leveling, treat explicit `segments.loadHours` as a fixed daily profile the same way as `plannedDailyHours`; do not stretch `duration`, or weekend/manual segment moves will spawn preview-only weekday segments.
- For planned resource allocation, `task.manualWorkingDates` are authoritative for load-map accounting: if a task is explicitly scheduled onto such a date, record the planned hours there even when the resource calendar marks the day as non-working, or Gantt and the bottom load row will diverge again.
- For period plan reports, derive the planned path from canonical task schedule sources in strict order `plannedDailyHours -> segments.loadHours -> task.work over working dates`; never use assignment `actualDaily/actualHours` as a proxy for future plan.
- Shareable team plans must hide financial metrics in markdown/preview, group work into one block per employee, and show employee identity as `full name + telegramTag` from the resource catalog; weekly team plans are anchored by the explicitly selected start date and span the next 7 calendar days.
- Never modify the body of an already applied DB migration id; ship schema fixes as a new migration id so existing databases receive the change.
- When a compatibility/bootstrap migration later gains a new column, also ship a dedicated repair migration plus an `applied marker + missing physical column` regression test for the affected table.
- For JavaScript utility exports consumed by TypeScript, add explicit JSDoc types (especially for default empty arrays/objects) to prevent `never[]`/over-narrowed inference in `typecheck`.
- For Codex sessions, mandatory governance rules must exist in `AGENTS.md` and/or `.memory-bank/*`; do not rely on `.cursorrules` as a sole source.
- For production paths behind reverse-proxy, critical mutating flows (`PATCH/PUT/DELETE`) should keep compatibility fallback via `POST + method override` to avoid hard failure under method restrictions.
- For route-first project creation flows, create the project server-side (`POST /api/projects`) before navigation to `/p/<id>`; do not rely only on delayed autosave for first persistence.
- For project/workspace bootstrap in React, key initial `loadProjectState` effects only by route identity (`projectId` / new-project target) and call mutable state appliers through refs; do not let live workspace state (for example `projectStartDate` or persisted-view callbacks) retrigger the initial load loop.
- For React freshness/dirty indicators that temporarily suppress self-authored state syncs, do not release suppression via `setTimeout(0)`; consume the suppression inside the exact effect that would mark the state stale, because passive effects can run after timer callbacks and re-open the bug as a race.
- For production CORS policy, keep `FRONTEND_ORIGIN` entries in canonical origin format (`scheme://host[:port]`, comma-separated for multiple origins) and avoid path fragments like `/gant`; backend parsing should normalize legacy values safely.

## Assistant UX/Safety Rules

- Prefer the simplest viable implementation; avoid introducing new heavy dependencies unless explicitly requested or technically justified.
- Before mutating files, state briefly what will change and why.
- Do not output placeholder implementations (`// ... existing code`, omitted blocks) for completed work.
- Default to `diff-first` output; provide full file content only on explicit user request.
- For UI discussions, use canonical component terminology from [component.gallery/components](https://component.gallery/components/); if the term may be unclear or the user signals they do not remember it, include the link so they can verify the naming quickly.
- Never reveal secrets (passwords, tokens, API keys, private keys, connection strings); redact sensitive values in logs/snippets.
- For security findings in chat or review, prefix the warning with `WARNING:` and include a safe alternative.
- Do not implement insecure patterns even on explicit user request; refuse the unsafe path briefly and propose a safe one.
- Treat files with real secrets or credentials as read-only: do not modify, overwrite, or print their contents. Use redacted snippets or template examples instead. Example/template files with placeholder values are not secret-bearing files.
- Do not delete, truncate, fully overwrite, or rename-replace an existing file without explicit confirmation and a rollback-ready backup path; normal patch edits are allowed.
- Do not delete user data or existing functionality without explicit instruction and rollback-ready notes.
- Keep communication in Russian by default; keep code/comments/identifiers in English.

## UI and Data Rules

- Every table must have explicit, readable column labels.
- Inline manual-input grids and compact table-like editors must show explicit visible labels for each input column; placeholder-only labeling is not sufficient.
- For icon-only headers, provide explicit text label or accessible `aria-label`.
- For user-facing date selection in `src`, reuse the shared calendar seam (`CalendarPopover` / `InlineDatePicker`) instead of duplicating popup markup or reintroducing native `type="date"` controls with divergent browser UI.
- For searchable selectors rendered as `input + native select`, do not rely on hidden `option` filtering as the only feedback: show visible result state outside the closed select (`count`, `empty state`, or quick-pick items), otherwise users cannot observe that search is working.
- Keep date/time handling deterministic across serialize/deserialize boundaries.
- For list views backed by data that can change outside the current component/session (cleanup scripts, other tabs, external QA tools), revalidate on focus/visibility return or equivalent lifecycle seam; one-shot fetch on mount is not sufficient.
- For destructive workspace restore/load flows, do not collapse backend failures into silent booleans; return structured `{ ok, error }` results from the shared API seam and render busy/error feedback in the confirm UI.

## Planning and Implementation Rules

- Run anti-duplication scan before implementing.
- For complex/repeat issues, run historical scan across `plans/*`, `Docs/qa-implementation-log.md`, and `Docs/change-ledger.md` before final fix strategy.
- For high-priority or systemic issues, use structured triage `STAR + profile data + repo-RAG` before final fix selection:
  - `STAR`: record `Situation`, `Task`, `Action`, `Result`.
  - `profile data`: use hotspot file size / hook density / lint density and current perf / coverage / contracts / security / dirty-tree signals for prioritization.
  - `repo-RAG`: check `plans/*`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`, `.memory-bank/*`, and `CODEX_MEMORY.md` before treating a failure pattern as new.
- In bugfix/refactor plans, explicitly record:
  - defect class;
  - invariant;
  - shared seam/helper/boundary for systemic fix;
  - `Systemic fix` or `Exception`;
  - adjacent regression variants to verify.
- If `historical_recurrence` or `cross_module_conflict` fires, run TRIZ before locking the final strategy.
- Document impact radius before coding.
- Classify each task impact in plan as `ui` / `api` / `core` (one or more).
- Write all plan files in `plans/` in Russian.
- Planning workflow (`plan -> approval -> implementation`) is mandatory only in Codex collaboration mode `Plan` (for feature/refactor/behavior-change tasks).
- In Codex collaboration mode `Default`, a plan is optional and created only by explicit user request.
- For bugfix tasks, planning mode is optional; if a bugfix plan/report is created, use `plans/_bugfix_template.md`.
- Plan files must be text-first and readable as plain documents with explicit status checkboxes (`[ ] Не начато`, `[ ] В процессе`, `[ ] Завершено`).
- For any implementation/bugfix/refactor code mutation, do not treat model reasoning or visual inspection as proof of correctness; only deterministic checks on the impacted seam count as evidence.
- After each logical change batch in a code-changing task, rerun at least one relevant deterministic check for the impacted seam before continuing.
- Before refactors, search for existing tests for the impacted area. If relevant tests exist, run the nearest baseline before changes and rerun them after each logical change batch; if no relevant tests exist, record that gap in QA evidence and still finish with `npm run qa:agent`.
- If a process/git/QA rule changes, update Codex-primary rule files in the same task and verify no mandatory rule is left only in `.cursorrules`.
- For any code-changing task, use deterministic gate `npm run qa:agent` before completion and before any commit/push/finish/merge/publish step.
- In `qa:agent`, lint recovery order is fixed: `lint -> lint:fix:changed -> lint`.
- If lint re-check still fails, stop the pipeline, fix the issue manually, and do not continue to `typecheck` / `test` / `build`.
- Lint warnings remain visible but do not fail the gate; lint errors do.
- Preview/manual smoke checks are supplemental only and must not replace `npm run qa:agent`.
- Code may be treated as working only after a green deterministic gate or an explicitly documented exception class (`baseline_debt` / `infra_blocker`).
- If QA creates temporary test entities (projects/tasks/fixtures), cleanup is mandatory before finishing QA; record cleanup result in `Docs/qa-implementation-log.md`.
- Playwright local QA commands (`qa:smoke:pr`, `qa:e2e:nightly`) must run only via isolated DB runner (`scripts/qa-e2e-isolated.mjs`) on temporary SQLite copy (`tmp/qa-db-runs/*`), never on working `backend/data/gantt-bb.sqlite`.
- If local Playwright flow would create QA entities while `QA_E2E_DB_PATH` is missing, fail fast instead of mutating the working SQLite; use `npm run qa:smoke:pr` / `npm run qa:e2e:nightly` or explicit cleanup sweep `npm run qa:cleanup`.
- UI e2e must create a fresh QA project per test case; reuse of existing user projects is not allowed.
- Cleanup failure of temporary QA project/fixtures is blocking and must fail QA.
- In Default-mode chat conveyor, map semantic commands to scripts:
  - `Создай новый worktree "<title>"` -> `npm run task:start -- --title "<title>" --seed-message "<full-request>"` (if repo is dirty, add `--allow-dirty` automatically and warn user; by default `task:start` copies `backend/data/gantt-bb.sqlite` from local `main` worktree into the new worktree, opt-out: `--no-copy-main-db`).
  - `Заверши задачу` -> `npm run task:finish:core`.
  - Semantic merge requests (`слей в main` / `влей в main` / `merge в main`) -> `npm run task:merge:main`.
  - Semantic deploy requests (`сделай деплой` / `выложи на сервер` / `обнови сервер` / `релиз`) -> `npm run deploy:agent`.
- Before deploy rollout (`deploy:agent`), enforce local source preflight: current branch must be `main`, working tree must be clean, and local `HEAD` must match `origin/main` after `git fetch origin main`; if not, stop deploy before any backend/frontend update.
- During implementation in `codex/*`, use `npm run task:qa:agent` to store QA checkpoint (`qaLastPassSha`/`qaLastPassAt`) and prepare preview checkpoint (`previewPreparedSha` + runtime URLs) for current `HEAD`.
- In `task:qa:agent`, after `qa:agent` PASS run `qa:smoke:pr` when diff touches `ui/api/projects/state` paths; if smoke fails, checkpoint/preview preparation must be blocked.
- Local DB reverse-sync from task worktree to local `main` must be manual-only via `npm run task:db:promote-local -- --task-id <id>|--from-path <path> [--dry-run] [--yes]`; do not auto-copy DB in `task:finish:core`/`task:merge:main`.
- Production DB schema updates are manual-only via `npm run db:prod:status|backup|migrate|restore`; `task:*` and `deploy:agent` must never auto-apply migrations.
- `deploy:agent` step 1 must fail fast when pending migrations exist and print manual remediation command `npm run db:prod:migrate -- --label <release-tag>`.
- If deploy is blocked by pending migrations, provide mandatory migration triage before migration command: `pending ids` + `created at/date + commit` + `what changes (DDL/DML, tables/columns)` + `functional impact/risk` + explicit recommendation (`применять`/`не применять`) and next command.
- After migration decision/action, rerun and report `npm run db:prod:status` (pending count) before returning to deploy.
- Conveyor history canonical source is runtime log `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`; `Docs/task-history.md` is a snapshot built via `npm run task:history -- sync`.
- Do not sync `Docs/task-history.md` in task branch before commit; rebuild the snapshot only in local `main` publish stage so `main` is the single writer of generated history docs.
- In `task:finish:core`, if preview was prepared in `task:qa:agent` for current `HEAD` (`previewPreparedSha` matches), skip repeated `--preview ok|skip` prompt and treat finish start as implicit approval; if preview checkpoint is missing/stale, run fallback local preview gate (`npm run dev:all`) with explicit `--preview ok|skip`.
- For preview startup conflicts (existing `.next/dev/lock`/occupied preview ports), do not silently continue with partial status: require explicit operator mode `--preview-mode reuse|restart` (`ask` by default), then either reuse active runtime or perform controlled restart.
- In Default-mode completion replies (outside explicit conveyor command), for implementation/bugfix tasks run `npm run dev:all` before final report and provide factual frontend/backend URLs (or `не поднят` + concrete reason for backend failure).
- For local preview start, if dependencies are missing, auto-run recovery (`npm ci` and `npm --prefix backend ci` when backend deps are missing) before reporting a preview startup failure.
- Deploy conveyor must run strict ordered steps `1 -> 2` with automatic transition only on success.
- In `task:finish:core`, after commit/push in `origin/codex/*`, run locked main-publish critical section: `fetch -> pull --ff-only origin main -> merge codex/* -> qa:agent on local main -> push origin main`.
- Once `task:finish:core` has written `commitSha`, task-QA is closed for that task branch; later `finish` reruns and `--publish-main retry` must skip preview/task-QA/task-commit and resume only publish state.
- For uncommitted task branch in `task:finish:core`, classify the first `qa:agent` failure via machine summary + `Docs/qa-baseline.md`: `retryable_flake` may use 3-attempt chunks with explicit `--decision retry`, while `baseline_debt`, `infra_blocker`, and `task_regression` must stop before commit with structured analysis and no skip-based commit.
- In local `main` publish stages (`task:finish:core` and `task:merge:main`), auto-resolve merge conflicts only for generated/append-only docs (`Docs/task-history.md`, `Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`); any `CODEX_MEMORY.md` or code conflict remains blocking.
- In local `main` publish stages (`task:finish:core` and `task:merge:main`), if tracked changes appear after merge/qa/snapshot regeneration, auto-commit them with mandatory MVP format before push and enforce clean working tree after push.
- If main publish fails, require explicit resume `npm run task:finish:core -- --publish-main retry` and block cleanup until publish succeeds.
- Local deploy playbook `Docs/Инструкция по деплою проекта _Gantt-bb_.md` must remain local-only (ignored by git) and must not be force-added or pushed.
- If deploy fails at any step, stop immediately, report `FAILED_STEP` + reason + resume command, and wait for explicit user decision.
- In production runtime, `FRONTEND_ORIGIN` is mandatory and wildcard `*` is forbidden.
- `task:start` must attempt to open a new Codex chat in created worktree and auto-send seed message (best effort). If automation fails, assistant must explicitly tell user to switch manually and resend message.
- For conveyor finish flow, first compare `HEAD` with `qaLastPassSha`: if equal, skip repeated QA and log `QA_REUSE`; otherwise classify the first `qa:agent` failure and retry only for `retryable_flake`.
- `task:finish:core` must never create commit/push with failed task-QA; structured analysis and retry/fix are required before commit.
- After `task:finish:core` commit/push, auto-merge task branch into local `main` and publish `origin/main` before cleanup confirmation.
- Before cleanup in conveyor finish flow, always require explicit user confirmation.
- For conveyor merge fallback flow, run `fetch -> pull --ff-only main -> merge --no-ff <local-or-origin/codex/*> -> qa:agent -> push origin main` and stop-on-error with retry command.
- For conveyor cleanliness checks in local `main` publish/merge stages, allow only legacy dirty `Docs/task-history.md`: archive copy to `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/legacy/*`, restore file from `HEAD`, then continue `pull --ff-only`; any other modified file remains blocking.
- For parsing `git status --porcelain`, never use full `.trim()` on raw output; preserve leading status-marker spaces (use trailing-whitespace normalization only), otherwise first-line paths can be corrupted.
- For each relevant commit/stage, update `Docs/qa-implementation-log.md` with failure/fix/rollback data.
- In `qa:agent`, run dependency preflight before stages: when required runtime files in `node_modules/*` are missing, auto-run `npm ci` and continue; fail only when recovery did not restore required files.
- Use commit message format: `MVP <version> <type> <description> | <qa-result>`, where `<type>` is `feat:`/`fix:`/`docs:`/`refactor:` and `<qa-result>` is `билд прошел` or `билд не прошел`.
- Include `TRIZ-вклад` block once per completed task in the final completion response (do not duplicate in commit messages or intermediate commit reports):
  - `TRIZ-вклад: применено | не применялось`
  - `Противоречие`
  - `Какие принципы/подходы использованы`
  - `Что конкретно устранено`
  - `Fallback/долг`
- If TRIZ was not used, explicitly write: `не применялось (триггер не сработал)`.
- If planned result includes a table, define:
  - exact column list in order,
  - dependencies/calculation rules,
  - validation constraints,
  - behavior for empty and partial data.
- Shareable period plans, including legacy `Аналитика -> Автоотчет периода -> План периода`, must not show any financial metrics; plan output is employee-facing and must use `Daily/Weekly/Cycle/Quarter План ...` titles plus one block per employee with `ФИО + telegramTag`.

## Code Hygiene

- Keep comments concise and only where needed for non-obvious logic.
- Preserve existing project patterns unless there is a strong reason to change them.
- Avoid broad formatting-only changes in feature or bugfix tasks.
