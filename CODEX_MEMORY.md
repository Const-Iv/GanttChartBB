# CODEX Project Memory

This file is operational memory for Codex sessions in this repository.
Use it for recent lessons and short task history.

Long-lived structured knowledge is stored in `.memory-bank/`.

## Knowledge Layers

- `.memory-bank/`: canonical and reusable project knowledge (rules, architecture, QA playbooks, context).
- `CODEX_MEMORY.md`: recent lessons, operational notes, and quick reminders.

## How To Use

1. Read `.memory-bank/index.md` first, then this file.
2. Follow `Hard Rules` as non-negotiable constraints.
3. After each bug or failed QA, add a `Learned Rule`.
4. After each completed task, add a short `Project Note`.
5. Promote stable, reusable items into `.memory-bank/`.
6. Keep entries brief, concrete, and enforceable.

## Hard Rules

- Canonical coding rules are maintained in `.memory-bank/code-rules.md`.
- Canonical QA flow is maintained in `.memory-bank/qa-playbook.md`.
- Do not use TypeScript `any` in new or modified code. Use `unknown` plus narrowing.
- For bugfixes, prefer test-first: add a failing test before fix when practical.
- Do not change API response contracts without explicit plan scope and approval.
- Do not silence errors (`catch {}`) without logging and rationale.
- Keep fixes minimal: avoid unrelated refactors in bugfix tasks.
- For Codex work, governance changes are complete only when rules are stored in `AGENTS.md` and/or `.memory-bank/*`; `.cursorrules` cannot be the only mandatory source.
- Planning workflow (`plan -> approval -> implementation`) is mandatory only in Codex collaboration mode `Plan` (for feature/refactor/behavior-change tasks).
- In Codex collaboration mode `Default`, plan creation is optional and done only by explicit user request.
- In Default-mode chat conveyor, `Создай новый worktree "<title>"` and `Заверши задачу` must be handled through task scripts with state + history logging.
- Conveyor finish flow must run QA in 3-attempt chunks and explicitly ask user `повторить` vs `пропустить` before bypassing QA failure.
- Conveyor start must attempt auto-open of a new Codex chat for the created worktree and surface a manual-switch warning if automation fails.
- Conveyor start must pass and auto-send the full seed request to the newly opened chat so work can continue there without manual retyping.
- Semantic deploy requests (`сделай деплой` / `выложи на сервер` / `обнови сервер` / `релиз`) must map to `npm run deploy:agent` with strict step order `0 -> 1 -> 2`, stop-on-error, and resume command from failed step.
- Local deploy playbook `Docs/Инструкция по деплою проекта _Gantt-bb_.md` is sensitive/local-only and must remain git-ignored (never force-add/push).
- Plan templates in `plans/` must stay text-first and include explicit status checkboxes (`Не начато`, `В процессе`, `Завершено`).

## Learned Rules

Template:
- Date:
- Context:
- Root cause pattern:
- Prevention rule:
- Verification check:

Entries:
- 2026-02-19
  - Context: Initialize project memory workflow for Codex.
  - Root cause pattern: Rules were session-bound and not accumulated.
  - Prevention rule: Store recurring constraints and lessons in this file and update after each bug/QA failure.
  - Verification check: Each bugfix plan includes a memory update step and resulting entry.
- 2026-02-19
  - Context: User switched to Codex (macOS) and requested Codex-first rule handling.
  - Root cause pattern: Mandatory process rules were captured only in `.cursorrules` (Cursor-specific), so Codex behavior could drift.
  - Prevention rule: Any new or changed mandatory workflow/git/QA rule must be written in `AGENTS.md` or `.memory-bank/*` in the same task.
  - Verification check: Plan QA must explicitly confirm no mandatory rule remains only in `.cursorrules`.
- 2026-02-19
  - Context: QA gate auto-fix stage changed unrelated files during lint remediation.
  - Root cause pattern: Global `eslint --fix` in mixed/dirty worktree applies broad edits outside task scope.
  - Prevention rule: In agent QA gate, run auto-fix only on changed lintable files and always re-run lint deterministically.
  - Verification check: `qa:agent` output must show one `lint:fix` stage and one `lint` re-check stage; git diff must be reviewed after gate run.
- 2026-02-20
  - Context: Deterministic QA gate failed first due missing dependencies and then failed on baseline lint debt unrelated to current docs/process changes.
  - Root cause pattern: QA gate may fail for environment/bootstrap reasons before task-level validation starts.
  - Prevention rule: Before final QA gate in fresh worktree, run dependency bootstrap (`npm ci`) and explicitly separate baseline failures from task regressions in QA evidence.
  - Verification check: QA log includes both bootstrap command result and a classified failure summary (`baseline` vs `task-introduced`).
- 2026-02-20
  - Context: New and updated Vitest specs passed, but typed fixtures initially violated strict TS interfaces.
  - Root cause pattern: Test runtime execution does not guarantee TypeScript contract compliance for fixture objects.
  - Prevention rule: For tasks that add or modify TypeScript tests, always run `npm run typecheck` before final QA gate and fix fixture contracts (`id`, calendar fields, etc.).
  - Verification check: QA log contains an explicit `typecheck` stage with PASS before final completion.
- 2026-02-20
  - Context: Feature task for segment drag/status completed, but `qa:agent` stopped on repository-wide lint baseline before later stages.
  - Root cause pattern: Deterministic gate can be blocked by historical lint baseline even when task-scoped tests/typecheck pass.
  - Prevention rule: For feature tasks, always run `npm test` + `npm run typecheck` before `qa:agent` to isolate task regressions from baseline lint blockers.
  - Verification check: QA log must include separate stage results for `test`, `typecheck`, and `qa:agent`, with explicit baseline/task classification.
- 2026-02-20
  - Context: Headless smoke initially failed because checks were run on `/` while app is served under basePath `/gant`.
  - Root cause pattern: Browser smoke scripts may hit framework 404 shell even when app itself is healthy under configured basePath.
  - Prevention rule: For UI smoke in this repo, always start from `/gant`, then open a project before asserting task-level UI elements.
  - Verification check: Smoke log includes explicit `projects-list:ok` and `open-project:*` steps before `tasks-view` assertions.
- 2026-02-20
  - Context: `qa:agent` failed first due missing dependencies and then on pre-existing repository-wide lint debt outside task scope.
  - Root cause pattern: QA run starts without dependency preflight and failure triage may conflate baseline debt with task regression.
  - Prevention rule: Before `qa:agent`, ensure dependencies are installed (`npm ci` if `node_modules` is absent); when failures are outside task scope, record baseline debt explicitly instead of broadening the fix scope.
  - Verification check: Confirm `node_modules/eslint/bin/eslint.js` exists before gate run and attach scope-based failure summary in `Docs/qa-implementation-log.md`.
- 2026-02-20
  - Context: User corrected governance expectation that mandatory plan creation should be tied to Codex mode, not inferred for all non-bugfix tasks.
  - Root cause pattern: Workflow rules were scoped by task type only, which forced plan overhead in `Default` mode.
  - Prevention rule: When governance references planning, always bind mandatory behavior to explicit collaboration mode (`Plan` vs `Default`) and keep `Default` plan-less unless user requests otherwise.
  - Verification check: `AGENTS.md`, `.memory-bank/code-rules.md`, and `CODEX_MEMORY.md` all contain aligned mode-based wording; no conflicting mandatory wording remains.
- 2026-02-20
  - Context: User requested automatic finish behavior despite known baseline lint debt and required explicit `повторить/пропустить` branch on QA failure.
  - Root cause pattern: A single-pass finish command can silently fail or force manual retries without deterministic user-controlled branching.
  - Prevention rule: In conveyor finish flow, enforce fixed QA chunks (3 attempts), then require explicit user decision (`retry` or `skip`) before commit/push with failed QA.
  - Verification check: Finish script returns decision-required status after failed chunk and logs `USER_DECISION` before any skip-based commit.
- 2026-02-20
  - Context: Worktree was created, but implementation still continued in original chat because workspace open does not implicitly migrate active thread context.
  - Root cause pattern: Automation opened target workspace but omitted explicit new-chat trigger and fallback notice.
  - Prevention rule: On `task:start`, trigger best-effort new chat (`Cmd+N`) after opening workspace and always return open-state diagnostics with manual fallback instruction.
  - Verification check: `task:start` output includes `openInfo` with `newChatRequested/newChatTriggered` and warning text when chat trigger fails.
- 2026-02-20
  - Context: User requested no manual repeat/search of the original request after worktree creation.
  - Root cause pattern: New chat creation alone does not transfer task intent context unless seed message is delivered automatically.
  - Prevention rule: `task:start` must accept `--seed-message` and attempt to auto-send it into the new chat (paste + Enter), with fallback warning when OS automation is blocked.
  - Verification check: `task:start` output includes `seedMessageRequested/seedMessageSent`; START history contains `seed_message_preview`.
- 2026-02-23
  - Context: Feature implementation for segment load/unit fields passed task-scoped tests and typecheck, but failed on repository-wide gates (`npm test`, `qa:agent`) due pre-existing baseline issues outside changed modules.
  - Root cause pattern: Running only one verification layer hides baseline blockers until final gate, complicating completion signals.
  - Prevention rule: For feature tasks, always run task-scoped tests + `typecheck` first, then run full `npm test` and `qa:agent` and classify failures as `baseline` vs `task-introduced` in QA log.
  - Verification check: `Docs/qa-implementation-log.md` must include separate stage entries for task-scoped tests, full tests, and deterministic gate with explicit scope classification.
- 2026-02-23
  - Context: User reported runtime crash `Cannot access 'getTaskSegments' before initialization` after segment-metrics feature merge.
  - Root cause pattern: `const` helper referenced before initialization inside hot render path (`TDZ`), caused by declaration-order coupling in large module.
  - Prevention rule: In large files, avoid cross-calling later `const` helpers from early hot-path functions; either use hoisted function declarations or local non-TDZ helpers.
  - Verification check: Repro stack trace no longer appears; `npm run typecheck` passes and bugfix entry is recorded in `Docs/qa-implementation-log.md`.
- 2026-02-23
  - Context: User explicitly corrected QA reporting expectation for browser checks (“если ручные проверки не запускались — это должно быть явно зафиксировано”).
  - Root cause pattern: QA summary mixed manual and headless validation without explicit status boundary, creating ambiguity.
  - Prevention rule: In every QA report, always separate `interactive manual` and `headless automation`; if manual was not run, state it explicitly with reason and list compensating checks.
  - Verification check: Plan file and `Docs/qa-implementation-log.md` contain separate bullets for manual vs headless checks with explicit PASS/SKIP status.
- 2026-02-23
  - Context: Scenario metrics tests started returning `forecastDurationDays=1` after FS same-day semantics rollout.
  - Root cause pattern: Synthetic decomposition chains that rely on sequential FS edges can collapse when global FS rule changes to same-day start.
  - Prevention rule: For synthetic preview tasks (not user-authored schedule), explicitly encode intended serialization (`lag=1` or equivalent) instead of inheriting global FS defaults.
  - Verification check: `src/lib/scenarios/calculateScenarioMetrics.test.ts` passes all duration/finish assertions (10/20/5/4/calendar cases).
- 2026-02-23
  - Context: После включения worker-типов в QA-контур `qa:agent` упал на `Cannot find name 'DedicatedWorkerGlobalScope'`.
  - Root cause pattern: Использование окружения-специфичных TS-типов без гарантии, что соответствующий lib включен в `tsconfig`.
  - Prevention rule: Для shared TypeScript кода (включая `src/workers/*`) использовать локальный typed-scope через `unknown` narrowing вместо прямой зависимости от `webworker` lib.
  - Verification check: `npm run typecheck` проходит без `tsconfig`-изменений, а файл worker не содержит `any`.
  - Context: Budget CSV import for service rows used `Ставка` instead of factual `Сумма`, which produced incorrect service фактические расходы when hourly rate is empty/not applicable.
  - Root cause pattern: Mixed CSV schemas (employees vs services) reused one numeric column mapping, so service-specific amount field was ignored.
  - Prevention rule: For mixed-entity CSV imports, map numeric fields by semantic header (`Сумма`/`amount` for services, `Ставка` for labor) and keep explicit fallback only for backward compatibility.
  - Verification check: Code review of import parser confirms separate `amountIndex` resolution and service amount parse path; QA log records service/happy-path/edge-case matrix.

- 2026-02-23
  - Context: Feature task for Gantt group filter completed with task-scoped checks green, but `qa:agent` failed early on repository baseline lint debt.
  - Root cause pattern: Deterministic gate can stop at shared baseline lint and hide whether task-specific regressions are controlled.
  - Prevention rule: For each frontend feature, run focused tests + `typecheck` before `qa:agent` and always log baseline-vs-scope classification when gate fails.
  - Verification check: `Docs/qa-implementation-log.md` includes separate stages for focused tests, `typecheck`, and `qa:agent` with explicit baseline attribution.
- 2026-02-23
  - Context: User corrected completion criteria after seeing `SKIP` for UI QA and requested to add real QA evidence.
  - Root cause pattern: Initial completion may rely only on code-level checks when feature acceptance requires user-visible UI scenarios.
  - Prevention rule: If UI checks are marked `SKIP` and user requests QA completion, run browser scenario validation in the same task and update plan + QA log with concrete artifacts.
  - Verification check: Current task stores headless UI report `/tmp/gantt-group-filter-qa.json` and PASS entry in `Docs/qa-implementation-log.md`.
- 2026-02-23
  - Context: In Gantt filter popup, “empty selection means all” was technically correct but visually ambiguous (unchecked list while all rows visible).
  - Root cause pattern: Implicit “all selected” state without explicit checkbox feedback causes UX confusion and false bug reports.
  - Prevention rule: For every filter that uses implicit-all semantics, render checkboxes as checked by default and ensure toggle handlers preserve intuitive deselection from that state.
  - Verification check: Headless UI check confirms side-by-side columns and default checked state for groups/resources/unassigned in popup.
- 2026-02-23
  - Context: User follow-up required mass actions in filter columns (“Сбросить все/Выбрать все”) after default checked-state rollout.
  - Root cause pattern: Multi-select filters without explicit bulk actions create high-friction reselection and perceived inconsistency.
  - Prevention rule: For each multi-select popup filter, provide both bulk actions (`Сбросить все`, `Выбрать все`) and verify both transitions in UI QA.
  - Verification check: Headless report `/tmp/gantt-filter-popup-check.json` must include PASS steps for default checked state, reset-all, and select-all in every filter column.
- 2026-02-23
  - Context: PR smoke gate (`qa:smoke:pr`) стабильно падал на ожидании фиксированного числового значения (`7.5`) и получал `NaN` в `tests/e2e/pr-smoke.spec.ts`.
  - Root cause pattern: UI smoke-сценарий опирается на жесткое числовое ожидание без предварительной валидации, что поле уже содержит валидное число (не `""`/`NaN`) в текущем seed/runtime состоянии.
  - Prevention rule: Для Playwright smoke, где проверяется числовое поле, сначала валидировать `Number.isFinite(parsedValue)` и readiness состояния, затем применять `toBeCloseTo` к бизнес-ожиданию.
  - Verification check: `qa:smoke:pr` должен проходить после добавления readiness-check (или явно классифицироваться как baseline debt в `Docs/qa-implementation-log.md` до стабилизации теста).
- 2026-02-23
  - Context: Пользователь зафиксировал требование к деплой-процессу через семантические команды и пошаговый конвейер с авто-переходом.
  - Root cause pattern: Ручной деплой без формализованной step-machine приводит к разнобою в порядке действий и неявной обработке ошибок.
  - Prevention rule: Для деплоя использовать единый скрипт `deploy:agent` с шагами `0 -> 1 -> 2`, явным `FAILED_STEP` и командой возобновления `--from-step`.
  - Verification check: `scripts/deploy-agent.test.ts` покрывает порядок шагов, stop-on-error и resume-поведение; docs/governance содержат семантический deploy-trigger.
- 2026-02-23
  - Context: Пользователь уточнил, что deploy-инструкция должна оставаться только локальной и не попадать на GitHub.
  - Root cause pattern: Принудительное добавление ignored-файла (`git add -f`) может случайно утечь локальные операционные инструкции в удаленную историю.
  - Prevention rule: Для локально-чувствительных инструкций использовать только git-ignored хранение; при коммитах никогда не применять `git add -f` к таким файлам.
  - Verification check: `git status --ignored=matching -- Docs/Инструкция по деплою проекта _Gantt-bb_.md` показывает `!!`, а в `git diff --name-only --cached` файл отсутствует.
- 2026-02-24
  - Context: В heatmap загрузки сотрудника день с планом показывался как `0ч`, если у сотрудника был факт на других датах.
  - Root cause pattern: Выбор источника часов (actual/planned) выполнялся по признаку непустого `actual`-map ресурса, а не по наличию значения на конкретную дату.
  - Prevention rule: Для daily load fallback выбирать источник строго per-date (`hasOwnProperty(dateKey)`): `actual` только при наличии записи на эту дату, иначе `planned`.
  - Verification check: `src/lib/schedule/plannedLoad.test.ts` содержит регрессию “actual only on other date -> use planned for target date”.
- 2026-02-24
  - Context: После добавления mini jump-кнопки в строку задачи `qa:smoke:pr` упал на неоднозначном `getByRole("button", { name: "Гант" })`.
  - Root cause pattern: Новый `aria-label` содержал токен существующей навигации (`Гант`), из-за чего broad role/name locator начал матчить новый control.
  - Prevention rule: Для новых icon-only кнопок использовать `aria-label`, который не дублирует generic названия табов/глобальной навигации, и обязательно прогонять smoke после изменения доступных имен.
  - Verification check: `npm run qa:smoke:pr` проходит после нейтрального `aria-label` без токена `Гант`.

## Project Notes

Template:
- Date:
- Task:
- Decision:
- Impact:
- Follow-up:

Entries:
- 2026-02-19
  - Task: Introduce project memory-bank architecture.
  - Decision: Add `.memory-bank/` with index-based retrieval and targeted knowledge files.
  - Impact: Codex can load only relevant project knowledge, reducing context usage and improving consistency.
  - Follow-up: Keep memory-bank files updated after stable architectural or QA process changes.
- 2026-02-19
  - Task: Migrate governance rules to Codex-first sources.
  - Decision: Add Codex applicability and commit-format requirements to `AGENTS.md` and `.memory-bank/code-rules.md`; keep `.cursorrules` as secondary mirror.
  - Impact: Mandatory rules for workflow and commits now work consistently in Codex sessions.
  - Follow-up: During future governance edits, always update Codex-primary sources first and verify mirror consistency.
- 2026-02-19
  - Task: Implement enterprise-grade agent QA contour.
  - Decision: Add deterministic `qa:agent` gate with self-audit, impact-based QA contract, and commit-stage QA log.
  - Impact: Agent changes now pass through a reproducible quality loop with explicit failure visibility and rollback traceability.
  - Follow-up: Incrementally reduce baseline lint/typecheck debt so `qa:agent` can become fully green by default.
- 2026-02-20
  - Task: Adjust planning governance and plan template format.
  - Decision: Initial transition moved planning enforcement away from bugfix-only gate and converted plan templates to text-first status-checklist format (later superseded by mode-based rule).
  - Impact: Established checklist-based planning format and reduced bugfix overhead; final enforcement later moved to explicit `Plan` mode.
  - Follow-up: Keep only the latest mode-based planning rule in active governance sections.
- 2026-02-20
  - Task: Implement FS same-day dependency behavior with lag-from-completion semantics.
  - Decision: Added shared FS dependency rules helper and applied it to manual move validation + CPM forward/backward passes; unified risk icon to `?` and expanded overload violation text with per-resource hours.
  - Impact: Successor tasks can start on predecessor completion day for `FS lag=0` while preserving soft overload warning and red risk highlighting; scenario semantics are regression-guarded by tests.
  - Follow-up: Run browser manual checks for drag/drop scenarios and reduce baseline lint debt so `qa:agent` can execute full chain beyond lint.
- 2026-02-20
  - Task: Implement precise segment drag/drop, inline segment rows in Tasks UI, and first-class segment persistence.
  - Decision: Added `TaskSegment.status`, moved segment math into `src/lib/gantt/segments.ts`, synchronized task progress/status with segment statuses, and persisted `tasks.segments` in SQLite with legacy auto-conversion.
  - Impact: Segment behavior is now deterministic across Gantt and Tasks views, including split/merge rules and overlap handling; data model supports multi-segment lifecycle explicitly.
  - Follow-up: Complete manual browser verification matrix and reduce repository lint baseline so full `qa:agent` can pass end-to-end.
- 2026-02-20
  - Task: Run headless smoke verification for segment UI after implementation.
  - Decision: Smoke executed via `next dev` on `/gant` with Playwright Chromium, including project-open flow, tasks-tab navigation, segment expansion, and segment status toggle check.
  - Impact: Added automated evidence that inline segment rendering and status->progress synchronization work on real UI path.
  - Follow-up: Move this smoke path into a committed script/test target to avoid ad-hoc command assembly.
- 2026-02-20
  - Task: Enable default “Загрузка” checkbox state in Gantt module.
  - Decision: Set `showHeatmap` initial React state to `true` in `src/app/page.tsx`.
  - Impact: Gantt opens with load overlay enabled by default; no API/backend contract changes.
  - Follow-up: Run browser-level smoke check in an environment with interactive UI access.
- 2026-02-20
  - Task: Re-scope planning governance to Plan-mode-only enforcement.
  - Decision: Updated mandatory planning rule in `AGENTS.md`, `.memory-bank/code-rules.md`, and `CODEX_MEMORY.md` so `plan -> approval -> implementation` is required only in collaboration mode `Plan`.
  - Impact: In `Default` mode, Codex can execute directly unless the user explicitly requests a plan, reducing overhead for quick/parallel worktree tasks.
  - Follow-up: Keep workflow docs consistent when adding automation/conveyor flows triggered from chat requests.
- 2026-02-20
  - Task: Implement chat conveyor for automatic worktree start/finish in Default mode.
  - Decision: Added `task:start` and `task:finish:core` scripts with git-common-dir state, QA chunk retries, explicit `retry/skip` gate, and local cleanup confirmation.
  - Impact: User can drive parallel worktree execution through short chat commands while preserving MVP commit format and QA traceability.
  - Follow-up: Add optional integration tests for finish lifecycle in a temporary git sandbox repository.
- 2026-02-20
  - Task: Ensure start conveyor opens a new chat context for created worktree.
  - Decision: Extended `task:start` with best-effort Codex new-chat trigger via macOS automation and added explicit fallback warning path.
  - Impact: Reduces chance of continuing work in original chat after worktree creation while remaining resilient when OS automation permissions are unavailable.
  - Follow-up: Consider app-native deep-link support for deterministic thread creation when such API becomes available.
- 2026-02-20
  - Task: Auto-transfer request text into new worktree chat.
  - Decision: Added `--seed-message` support to `task:start` and macOS automation flow to create new chat and auto-send message via paste + Enter.
  - Impact: User can continue immediately in new chat without manually repeating the original request.
  - Follow-up: Validate reliability under stricter macOS Accessibility/Automation permissions and document required grants.
- 2026-02-23
  - Task: Add segment-level manual load/unit fields and in-Gantt segment popup editor.
  - Decision: Extended `TaskSegment` with `loadHours/unitCount`, updated frontend/backend normalization, synchronized task-level `work/workUnits` from segments, and added single-click segment popup editing in Gantt with drag-safe click detection.
  - Impact: Segment data now carries operational hours/units consistently across Tasks and Gantt, and segment edits are possible directly from timeline bars without breaking drag/split behavior.
  - Follow-up: Execute manual browser matrix for popup UX and drag interactions; reduce repository lint/test baseline debt so `qa:agent` and full `npm test` can pass end-to-end.
- 2026-02-23
  - Task: Fix runtime TDZ crash in `getTaskWorkHours`.
  - Decision: Replaced early call to late-initialized `getTaskSegments` with task-local helper `getTaskSegmentHours`, removing declaration-order dependency.
  - Impact: Gantt/task schedule path no longer crashes on render due `ReferenceError`.
  - Follow-up: Keep UI smoke coverage available in repo tooling (install/add browser automation dependency or scripted manual checklist).
- 2026-02-23
  - Task: Close QA gap for segment popup after user correction.
  - Decision: Installed `playwright` + Chromium locally and executed headless smoke for popup edit/sync/drag plus TDZ runtime check.
  - Impact: Added concrete browser-level evidence for new segment fields and click-vs-drag behavior while preserving explicit note that interactive manual checks were not run in this session.
  - Follow-up: Move inline smoke snippets into committed script target and add explicit ALT-split scenario.
- 2026-02-23
  - Task: Fix collapsed scenario forecast duration after FS same-day behavior.
  - Decision: For synthetic unit-task chain in scenario preview, switched internal dependency lag from `0` to `1` to preserve day-by-day serialization.
  - Impact: Scenario forecast duration/finish metrics again reflect workload and weekly capacity; full unit suite restored to green.
  - Follow-up: Add explicit regression coverage for synthetic-chain semantics if preview model changes again.
- 2026-02-23
  - Task: Implement Zero Regression v1 QA contour.
  - Decision: Разблокирован `qa:agent` (scoped lint overrides + hard-error fixes), добавлены PR/nightly Playwright тесты, contract/security/coverage/perf гейты, baseline реестр и CI workflows.
  - Impact: Репозиторий получил многоуровневый автоматический QA-контур с отдельным контролем baseline-долга и проверкой API parity/security/perf/critical coverage.
  - Follow-up: Удалить временные baseline-исключения из `Docs/qa-baseline.md` в заявленные сроки и стабилизировать flaky-rate nightly e2e на истории запусков.
  - Task: Fix Budget CSV import for services without hourly rate.
  - Decision: Added `Сумма`/`amount` column detection and switched service import path to use amount value (with fallback to `Ставка` for legacy files).
  - Impact: Service fact costs imported into budget now match CSV factual amounts instead of hourly-rate column semantics.
  - Follow-up: Add isolated parser-level tests for budget CSV mapping to lock behavior without relying on large `page.tsx` integration context.
- 2026-02-23
  - Task: Add group filter into Gantt shared filter popup and apply group/resource intersection in rendering pipeline.
  - Decision: Introduced `filterTasksForGantt` helper, extended popup with group draft/apply states, and aligned dependencies/Y-positions with `visibleTasks` + `ganttRenderableGroups`.
  - Impact: Gantt now supports selective group rendering without touching API contracts or heatmap behavior; hidden-group dependency lines are no longer drawn.
  - Follow-up: Run interactive manual browser checks for filter UX scenarios (group-only, group+resource, reset behavior, hidden-empty groups).
- 2026-02-23
  - Task: Refine Gantt filter popup UX after user feedback.
  - Decision: Reworked popup layout to side-by-side columns (groups/resources) and implemented explicit default checked state for implicit “all selected” mode.
  - Impact: Filter behavior is now visually transparent; users see that all groups/employees are selected by default and can deselect directly.
  - Follow-up: If baseline lint debt is reduced, re-run full `qa:agent` to get green deterministic gate.
- 2026-02-23
  - Task: Add bulk action buttons in Gantt filter popup columns.
  - Decision: Added `Сбросить все` and `Выбрать все` for both group and resource columns, with explicit draft-mode handling for `all selected` vs `fully cleared`.
  - Impact: Users can quickly clear and restore large filter sets without repetitive clicks; popup state is now predictable and test-covered in headless QA.
  - Follow-up: Re-run full deterministic gate after repository lint baseline is remediated.
- 2026-02-23
  - Task: Implement unified change ledger for plans/tasks/commits/stable versions across multiple worktrees.
  - Decision: Added `task:ledger` CLI (`rebuild/list/stable/show`) with machine index in `.git/codex-task-pipeline/ledger/index.json` and generated snapshot `Docs/change-ledger.md`.
  - Impact: История внедрений, стабильные версии (`main + билд прошел`) и WIP-состояния worktree стали доступны через единый поисковый интерфейс.
  - Follow-up: Stabilize failing `qa:smoke:pr` assertion (`NaN` vs expected load value) and improve deterministic plan↔commit linking for legacy history.
- 2026-02-23
  - Task: Implement deploy conveyor `deploy:agent` with strict steps `0 -> 1 -> 2`.
  - Decision: Added `scripts/deploy-agent.mjs` and `scripts/deploy-agent.test.ts`, npm command `deploy:agent`, stepwise error handling with resume command, and updated deploy/governance docs.
  - Impact: Деплой переведен в единый управляемый сценарий с авто-переходом по шагам и остановкой на первой ошибке.
  - Follow-up: При следующем прод-деплое подтвердить операционный path на боевом окружении и скорректировать defaults через env при необходимости.
- 2026-02-23
  - Task: Restore and ship c619 package for planned-load/Gantt synchronization on dependent-task moves.
  - Decision: Brought back `plannedLoad` helper + tests + related UI/e2e updates from stash into `main`, preserving newer deploy-governance rules.
  - Impact: Heatmap/load calculations now use the same planned-allocation model as Gantt move flow; PR smoke and deterministic gate are green.
  - Follow-up: After production confirmation, safely drop stale c619 stash entry to avoid reapplying obsolete snapshots.
- 2026-02-24
  - Task: Fix employee load display when task overlaps exist and actual data is present on other days.
  - Decision: Added `resolveResourceLoadHoursForDate` and switched page load lookup to date-level fallback (`actual` for same day, otherwise `planned`), plus regression tests.
  - Impact: Пересечение задач (например 2ч + 2ч) снова корректно отображается в блоке загрузки, даже если у сотрудника есть fact-данные в истории.
  - Follow-up: При следующем UI smoke добавить явный кейс “actual on D1 + planned on D2” в e2e-путь heatmap.
- 2026-02-24
  - Task: Add inline start-date field and jump-to-start control in Gantt task row.
  - Decision: Added non-parent task controls (`type=date` + mini jump button), wired inline update through `manual-start` semantics, and stabilized e2e via `data-testid` for row controls and scroll container.
  - Impact: В длинных таймлайнах теперь можно быстро редактировать дату старта и перейти к задаче в календарной сетке без ручной прокрутки.
  - Follow-up: При будущей декомпозиции `src/app/page.tsx` вынести row-controls в отдельный компонент и закрыть visual regression snapshot для top-row плотности.
- 2026-02-24
  - Task: Validate report about manual drag lock after moving task start date via calendar/date input.
  - Decision: Ran targeted headless reproduction matrix on fresh route-based project snapshots (`/gant/p/<id>`); no functional lock found.
  - Impact: Confirmed expected behavior: normal drag works after calendar/date edits; backward drag on predecessor tasks opens chain-move guard (`Есть зависимые задачи`) and requires explicit confirmation.
  - Follow-up: If user still sees lock, collect exact task id + direction (+/-) + modal/screenshot to isolate non-standard dataset conditions.
