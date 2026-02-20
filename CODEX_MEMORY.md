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
- For Codex work, governance changes are complete only when rules are stored in `AGENTS.md`, `.memory-bank/*`, and `CODEX_MEMORY.md`; Cursor-specific files are non-authoritative.
- Planning workflow (`plan -> approval -> implementation`) is mandatory only in Codex collaboration mode `Plan` (for feature/refactor/behavior-change tasks).
- In Codex collaboration mode `Default`, plan creation is optional and done only by explicit user request.
- In Default-mode chat conveyor, `Создай новый worktree "<title>"` and `Заверши задачу` must be handled through task scripts with state + history logging.
- Conveyor finish flow must run QA in 3-attempt chunks and explicitly ask user `повторить` vs `пропустить` before bypassing QA failure.
- In conveyor finish flow, do not ask user for `повторить`/`пропустить` immediately after failed chunk: first perform root-cause triage, attempt safe in-scope fix, and re-run `qa:agent`.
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
  - Context: User requested full transition from Cursor rules to Codex-only governance sources.
  - Root cause pattern: Legacy Cursor compatibility file remained in repository and could be referenced as if it were authoritative.
  - Prevention rule: Keep mandatory governance exclusively in `AGENTS.md`, `.memory-bank/*`, and `CODEX_MEMORY.md`; remove `.cursorrules` unless explicit Cursor compatibility is requested.
  - Verification check: `test ! -f .cursorrules` is true and governance sections in Codex-primary files do not require Cursor-specific sources.
- 2026-02-20
  - Context: QA gate moved past lint and exposed failing scenario metrics tests after FS same-day dependency semantics had been introduced earlier.
  - Root cause pattern: Forecast tests kept pre-change assumptions (`FS lag=0` as next-day start), while scheduler semantics already allowed same-day start.
  - Prevention rule: After any dependency/scheduling semantics change, re-run and align all forecast-related test suites (`calculateSchedule*`, `calculateScenarioMetrics*`) before final `qa:agent`.
  - Verification check: `npm test -- --run src/lib/scenarios/calculateScenarioMetrics.test.ts` passes and `npm run qa:agent` is green.
- 2026-02-20
  - Context: User feedback on finish flow requested automatic root-cause investigation/fix instead of manual prompt after QA failure.
  - Root cause pattern: Agent stopped at `повторить/пропустить` decision boundary without first attempting in-scope remediation.
  - Prevention rule: In `Заверши задачу` flow, after failed QA chunk, always run triage + minimal safe fix + one re-run before asking user decision.
  - Verification check: QA log contains triage classification (`task-introduced`/`baseline`/`environment`) and remediation attempt before any `USER_DECISION`.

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
  - Task: Remove Cursor rules dependency from governance sources.
  - Decision: Deleted `.cursorrules` and updated Codex-first wording in `AGENTS.md`, `.memory-bank/code-rules.md`, and `CODEX_MEMORY.md`.
  - Impact: Codex sessions now rely only on Codex-primary rule files without Cursor mirror fallback.
  - Follow-up: If Cursor compatibility is needed again, generate a mirror from Codex-primary sources without adding unique mandatory rules.
- 2026-02-20
  - Task: Unblock finish flow by resolving QA blockers after retry cycles.
  - Decision: Added JS CommonJS lint override in `eslint.config.mjs`, removed task-scoped `any`/JSX quote lint errors, and aligned scenario metrics tests with current FS same-day semantics.
  - Impact: Deterministic gate `qa:agent` now passes end-to-end (lint/typecheck/tests/build) for this worktree.
  - Follow-up: Reduce warnings-only lint baseline in large legacy files incrementally without broad refactors.
- 2026-02-20
  - Task: Enforce proactive QA auto-triage in finish conveyor.
  - Decision: Updated `AGENTS.md`, `.memory-bank/code-rules.md`, and `.memory-bank/qa-playbook.md` so agent must triage/fix before asking `повторить`/`пропустить`.
  - Impact: User no longer needs to manually request log analysis after failed finish QA chunk.
  - Follow-up: Keep `task:finish:core` state/history checks aligned with this behavior in future script updates.
