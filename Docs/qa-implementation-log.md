# QA implementation log

## 2026-02-20 14:59 MSK — Planning mode governance update

- Plan: `plans/2026-02-20-1453-planning-mode-and-text-plan.md`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: governance/process docs and plan templates
- Rollback command:
  - `git checkout -- AGENTS.md .memory-bank/index.md .memory-bank/code-rules.md plans/_template.md plans/_bugfix_template.md CODEX_MEMORY.md Docs/qa-implementation-log.md`

### Stage history

1. Stage: Consistency scan
- Command: `rg -n "Mandatory Workflow|Bugfix Workflow|planning mode|_template|_bugfix_template|Не начато|В процессе|Завершено" AGENTS.md .memory-bank/index.md .memory-bank/code-rules.md plans/_template.md plans/_bugfix_template.md -S`
- Result: `PASS`
- Notes: Updated workflow semantics and status checkboxes are present in target files.

2. Stage: Deterministic QA gate (attempt #1)
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure: `MODULE_NOT_FOUND` for `node_modules/eslint/bin/eslint.js`.
- Fix: Run dependency installation.

3. Stage: Environment fix
- Command: `npm ci`
- Result: `PASS`
- Notes: Dependencies installed successfully.

4. Stage: Deterministic QA gate (attempt #2)
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: baseline lint debt in repository (`191 problems`, `53 errors`, `138 warnings`), including `@typescript-eslint/no-require-imports`, `@typescript-eslint/no-explicit-any`, `react/no-unescaped-entities`, and hook-lint issues in existing code.
- Fix in this task: not applied (out of scope for governance/docs change).
- Residual risk: project-level QA gate remains red until baseline lint debt is addressed.

## 2026-02-20 15:04 MSK — Unignore QA log file in git

- Plan: `plans/2026-02-20-1502-unignore-docs-gitignore.md`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: git ignore rules for `Docs/qa-implementation-log.md`
- Rollback command:
  - `git checkout -- .gitignore Docs/qa-implementation-log.md`

### Stage history

1. Stage: Update ignore rules
- Command: `.gitignore` edit (`Docs/` -> `Docs/*` + `!Docs/qa-implementation-log.md`)
- Result: `PASS`
- Notes: QA log file explicitly unignored while keeping generic ignore for other files in `Docs/`.

2. Stage: Verify ignore behavior
- Command: `git check-ignore -v Docs/qa-implementation-log.md`
- Result: `PASS`
- Notes: Matching exclude rule `!Docs/qa-implementation-log.md`; file is not blocked by ignore.

3. Stage: Verify git visibility
- Command: `git status --short -- Docs/qa-implementation-log.md`
- Result: `PASS`
- Notes: Output `?? Docs/qa-implementation-log.md` confirms file is visible to git.

## 2026-02-20 15:55 MSK — FS same-day dependencies and unified risk marker

- Plan: `plans/2026-02-20-1548-fs-same-day-dependency.md`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: FS lag semantics in Gantt/CPM, overload warning behavior, unified `?` risk icon, regression tests
- Rollback command:
  - `git checkout -- src/app/page.tsx src/lib/schedule/calculateSchedule.ts src/lib/schedule/dependencyRules.ts src/lib/schedule/dependencyRules.test.ts src/lib/schedule/calculateSchedule.dependency.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/validateSchedule.test.ts plans/2026-02-20-1548-fs-same-day-dependency.md Docs/qa-implementation-log.md CODEX_MEMORY.md`

### Stage history

1. Stage: Targeted tests bootstrap check
- Command: `npm test -- --run src/lib/schedule/dependencyRules.test.ts src/lib/schedule/calculateSchedule.dependency.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/validateSchedule.test.ts`
- Result: `FAIL`
- Failure: `MODULE_NOT_FOUND` for `node_modules/vitest/vitest.mjs`.
- Fix: run dependency installation.

2. Stage: Environment bootstrap
- Command: `npm ci`
- Result: `PASS`
- Notes: Local dependencies installed in fresh worktree.

3. Stage: Targeted regression tests
- Command: `npm test -- --run src/lib/schedule/dependencyRules.test.ts src/lib/schedule/calculateSchedule.dependency.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/validateSchedule.test.ts`
- Result: `PASS`
- Notes: 4 files, 16 tests passed.

4. Stage: Type safety verification
- Command: `npm run typecheck`
- Result: `PASS`
- Notes: Fixed typed fixtures in scenario tests (`ResourceLoadEntry.id`, `ResourceCalendar.workingHoursPerDay`, calendar exception fields).

5. Stage: Deterministic QA gate
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: baseline lint debt (`53 errors`, `138 warnings`) in existing repository files (backend CommonJS imports, legacy `any`, hook/deps and unescaped entities), unrelated to this task scope.
- Fix in this task: not applied (out of scope for FS dependency behavior change).
- Residual risk: full gate remains red until repository baseline lint debt is addressed.

## 2026-02-20 16:00 MSK — Default Gantt load checkbox enabled

- Plan: `plans/2026-02-20-1554-default-gantt-load-checkbox.md`
- Commit: `949fbac` (merged into `main`)
- Scope: set default state of Gantt "Загрузка" checkbox to enabled
- Rollback command:
  - `git checkout -- src/app/page.tsx CODEX_MEMORY.md Docs/qa-implementation-log.md plans/2026-02-20-1554-default-gantt-load-checkbox.md`

### Stage history

1. Stage: Deterministic QA gate (attempt #1)
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure: `MODULE_NOT_FOUND` for `node_modules/eslint/bin/eslint.js`.
- Fix: install dependencies.

2. Stage: Dependency bootstrap
- Command: `npm ci`
- Result: `PASS`
- Notes: dependencies installed in worktree.

3. Stage: Deterministic QA gate (attempt #2)
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: repository-wide pre-existing lint debt outside task scope; gate stopped at lint stages and skipped `typecheck/tests/build` by policy.
- Fix in this task: not applied globally (out of scope and high blast radius).

4. Stage: Task-scope verification
- Command: static code verification in `src/app/page.tsx`
- Result: `PASS`
- Notes: `showHeatmap` default switched to `true`; checkbox remains bound to `checked={showHeatmap}`.

## 2026-02-20 16:06 MSK — Precise segment drag + inline segments UI

- Plan: `plans/2026-02-20-1550-precise-segments-inline.md`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: segment domain model/status, inline segment UI in Tasks tab, precise gantt segment drag/drop, backend segments persistence + migration
- Rollback command:
  - `git checkout -- src/app/page.tsx src/lib/gantt/segments.ts src/lib/gantt/segments.test.ts src/lib/types.ts "src/lib/types (2).ts" src/lib/api.ts backend/src/db.js src/lib/scenarios/calculateResourceBasedSchedule.test.ts plans/2026-02-20-1550-precise-segments-inline.md Docs/qa-implementation-log.md`

### Stage history

1. Stage: Dependency bootstrap
- Command: `npm ci`
- Result: `PASS`
- Notes: Dependencies installed in fresh worktree.

2. Stage: Unit tests
- Command: `npm test -- --run --pool=threads --poolOptions.threads.singleThread`
- Result: `PASS`
- Notes: 8 files / 35 tests passed, including new `src/lib/gantt/segments.test.ts`.

3. Stage: Typecheck (first pass)
- Command: `npm run typecheck`
- Result: `FAIL`
- Failure summary:
  - Task-specific: one TS error in `src/app/page.tsx` (fallback segment status type widening).
  - Baseline-like: fixture mismatches in `src/lib/scenarios/calculateResourceBasedSchedule.test.ts` (missing required fields for strict typing).
- Fixes:
  - Added explicit `TaskSegment[]` annotation for fallback segments.
  - Added required fixture fields (`id`, `workingHoursPerDay`, calendar exception `id/type`) in the scenario test file.

4. Stage: Typecheck (second pass)
- Command: `npm run typecheck`
- Result: `PASS`
- Notes: TS errors cleared after targeted fixes above.

5. Stage: Backend migration smoke check
- Command: `node -e "const db=require('./backend/src/db'); db.initDb(); console.log('db-ok');"`
- Result: `PASS`
- Notes: DB schema/migration path for `tasks.segments` initializes without runtime errors.

6. Stage: Deterministic QA gate
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: gate stops at `lint (initial)` because repository has large pre-existing lint debt outside current task scope (CommonJS import rule violations in backend, historical `no-explicit-any`, `react/no-unescaped-entities`, hook warnings in large legacy files).
- Fix in this task: not applied globally (out of scope and high blast radius).
- Residual risk: full deterministic gate remains red until project-wide lint baseline is remediated.

7. Stage: Headless smoke (UI flow for segments)
- Command:
  - `PORT=3001 npm run dev` (basePath route `/gant`) + headless Chromium script on `playwright`.
- Result: `PASS`
- Notes:
  - Smoke path: projects list -> open project -> tab `Задачи` -> expand `Сегменты` -> click segment status checkbox.
  - Captured result:
    - `open-projects:ok`, `projects-list:ok`, `open-project:first-row`, `tab:tasks-clicked`, `tasks-view:ok`, `segments-toggle:ok`, `segment-row:ok`, `segment-checkbox:ok(mixed->true)`.
  - Artifacts: `/tmp/gantt-headless-smoke-result.json`, `/tmp/gantt-headless-smoke.png`.

8. Stage: Headless sync check (`segment status -> progress`)
- Command:
  - `PORT=3001 npm run dev` + headless Chromium script with read of task progress input before/after segment checkbox click.
- Result: `PASS`
- Notes:
  - Observed payload: `beforeStatus=true`, `afterStatus=false`, `beforeProgress=100`, `afterProgress=0`.
  - Confirms bidirectional sync is active at least on smoke path (`status` toggle updates task `%`).

## 2026-02-20 22:25 MSK — Plan-mode-only governance enforcement

- Plan: `plans/2026-02-20-2214-plan-mode-only-governance.md`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: governance/process documentation (`AGENTS.md`, memory-bank, Codex memory, Cursor mirror)
- Rollback command:
  - `git checkout -- AGENTS.md .memory-bank/index.md .memory-bank/code-rules.md CODEX_MEMORY.md .cursorrules Docs/qa-implementation-log.md plans/2026-02-20-2214-plan-mode-only-governance.md`

### Stage history

1. Stage: Governance consistency scan
- Command: `rg -n "Plan -> Approval|Planning mode|plan gate|режим Plan" AGENTS.md CODEX_MEMORY.md .memory-bank .cursorrules`
- Result: `PASS`
- Notes: Mandatory workflow section found and validated; additional manual scan confirmed mode-based wording in `AGENTS.md`, `.memory-bank/code-rules.md`, `CODEX_MEMORY.md`, and mirror `.cursorrules`.

2. Stage: Deterministic QA gate
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: repository baseline lint debt (`53 errors`, `139 warnings`) outside this docs/governance scope; gate failed on `lint (initial)` and `lint (re-check)` and skipped later stages by policy.
- Fix in this task: not applied (out of scope for governance-only update).
- Residual risk: full repository deterministic gate remains red until baseline lint debt is addressed.

## 2026-02-20 22:53 MSK — Chat conveyor worktree automation

- Plan: `chat plan from user message (implemented in Default mode)`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: add chat conveyor scripts (`task:start`, `task:finish:core`, history logger), update governance/memory rules, add operational history file
- Rollback command:
  - `git checkout -- AGENTS.md .cursorrules .gitignore .memory-bank/code-rules.md .memory-bank/index.md .memory-bank/project-context.md .memory-bank/qa-playbook.md CODEX_MEMORY.md Docs/qa-implementation-log.md package.json && rm -f Docs/task-history.md scripts/worktree-start.mjs scripts/worktree-finish-core.mjs scripts/worktree-history.mjs scripts/worktree-task-utils.mjs scripts/worktree-task-utils.test.ts`

### Stage history

1. Stage: Script syntax checks
- Command: `node --check scripts/worktree-task-utils.mjs && node --check scripts/worktree-history.mjs && node --check scripts/worktree-start.mjs && node --check scripts/worktree-finish-core.mjs`
- Result: `PASS`
- Notes: All new script files parsed without syntax errors.

2. Stage: Lint for new files only
- Command: `node ./node_modules/eslint/bin/eslint.js scripts/worktree-task-utils.mjs scripts/worktree-history.mjs scripts/worktree-start.mjs scripts/worktree-finish-core.mjs scripts/worktree-task-utils.test.ts`
- Result: `PASS`
- Notes: New conveyor files are lint-clean.

3. Stage: Conveyor smoke checks (guard behavior)
- Command: `npm run task:history -- tail --lines 20`
- Result: `PASS`
- Notes: History file is readable via CLI helper.
- Command: `npm run task:start -- --title "Smoke worktree start"`
- Result: `PASS (expected guarded stop)`
- Notes: Exit `21` on dirty tree with explicit instruction to rerun using `--allow-dirty`.
- Command: `npm run task:finish:core`
- Result: `PASS (expected guarded stop)`
- Notes: Script blocks finish flow on branch `main`.

4. Stage: Unit test for helper logic (attempt #1)
- Command: `npm test -- --run scripts/worktree-task-utils.test.ts`
- Result: `FAIL`
- Failure summary: version parser expected `MVP` at string start and did not parse `git log --oneline` lines with hash prefix.
- Fix: relax regex from `^MVP` to `\bMVP` in `scripts/worktree-task-utils.mjs`.

5. Stage: Unit test for helper logic (attempt #2)
- Command: `npm test -- --run scripts/worktree-task-utils.test.ts`
- Result: `PASS`
- Notes: 4/4 tests passed (`slug`, `version increment`, `commit type inference`, `history formatting`).

6. Stage: Deterministic QA gate
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: baseline repository lint debt (`53 errors`, `139 warnings`) outside scope of this automation task; gate failed on `lint (initial)` and `lint (re-check)`, later stages skipped by policy.
- Fix in this task: not applied (out of scope).
- Residual risk: full repo gate remains red until baseline lint debt is resolved.

7. Stage: Deterministic QA gate (final re-run after history-header tweak)
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: unchanged baseline lint debt (`53 errors`, `139 warnings`) outside task scope; deterministic gate still stops on lint stages.
- Fix in this task: not applied (out of scope).

## 2026-02-20 23:03 MSK — Codex-only governance sources (remove Cursor rules file)

- Plan: `chat task in Default mode (no plan file requested)`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: migrate governance to Codex-only mandatory sources, remove Cursor compatibility file
- Rollback command:
  - `git checkout -- AGENTS.md .memory-bank/code-rules.md CODEX_MEMORY.md .cursorrules Docs/qa-implementation-log.md`

### Stage history

1. Stage: Conveyor start command
- Command: `npm run task:start -- --title "Cursor-Codex. Я хочу полностью берить из курсора на кодекс. ..."`
- Result: `PASS`
- Notes: Created branch `codex/20260220-230038-dab9-cursor-codex-ya-hochu-polnostyu-berit-iz-kursora` from `origin/main`; worktree created and opened with `codex app`.

2. Stage: Codex applicability check
- Command: `test ! -f .cursorrules && echo no-cursorrules:PASS`
- Result: `PASS`
- Notes: `.cursorrules` removed; mandatory wording kept in Codex-primary files (`AGENTS.md`, `.memory-bank/code-rules.md`, `CODEX_MEMORY.md`).

3. Stage: Dependency bootstrap
- Command: `npm ci`
- Result: `PASS`
- Notes: Installed `node_modules` in fresh worktree to unblock deterministic QA gate.

4. Stage: Deterministic QA gate (attempt #1 before bootstrap)
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: infrastructure failure due missing `node_modules` (`Cannot find module .../node_modules/eslint/bin/eslint.js`).
- Fix: ran dependency bootstrap (`npm ci`).

5. Stage: Deterministic QA gate (attempt #2 after bootstrap)
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: repository baseline lint debt (`53 errors`, `139 warnings`) outside governance-doc scope; gate failed on lint stages and skipped later checks by policy.
- Fix in this task: not applied (out of scope and high blast radius).
- Residual risk: full deterministic gate remains red until baseline lint debt is remediated.

## 2026-02-20 23:14 MSK — Finish-flow unblock: lint baseline + scenario metrics tests alignment

- Plan: `chat task in Default mode (no plan file requested)`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: устранение блокеров в `task:finish:core` после повторных `retry`; выравнивание lint/qa и ожиданий тестов под текущую FS same-day семантику
- Rollback command:
  - `git checkout -- eslint.config.mjs src/app/_components/ProjectsList.tsx src/app/page.tsx src/lib/api.ts src/workers/scenarioMetrics.worker.ts src/lib/scenarios/calculateScenarioMetrics.test.ts Docs/qa-implementation-log.md`

### Stage history

1. Stage: Root-cause scan (lint)
- Command: `npm run lint -- --format json --output-file /tmp/gantt-lint.json`
- Result: `PASS (analysis)`
- Notes: Error-level причины определены по rule-id: `@typescript-eslint/no-require-imports` (27), `react/no-unescaped-entities` (16), `@typescript-eslint/no-explicit-any` (9), `react-hooks/set-state-in-effect` (1).

2. Stage: Lint unblock fixes
- Changes:
  - Add ESLint override for CommonJS JS files in `backend/**/*.js`, `scripts/**/*.js` (`no-require-imports: off`).
  - Remove `any` usages in task scope (`src/app/page.tsx`, `src/lib/api.ts`, `src/workers/scenarioMetrics.worker.ts`).
  - Escape JSX quotes in `src/app/page.tsx` (`&quot;`).
  - Replace synchronous mount refresh call pattern in `ProjectsList` effect with deferred timeout callback.
- Result: `PASS`
- Notes: `npm run lint` reports `0 errors` (warnings remain).

3. Stage: Deterministic QA gate after lint fix
- Command: `npm run qa:agent`
- Result: `FAIL`
- Failure summary: gate moved past lint/typecheck and failed on tests (`5 failed` in `src/lib/scenarios/calculateScenarioMetrics.test.ts`).

4. Stage: Test failure triage
- Command: `npm test -- --run src/lib/scenarios/calculateScenarioMetrics.test.ts`
- Result: `FAIL`
- Root cause: тестовые ожидания оставались в старой модели длительности (10/20/5/4 дней), но текущая модель графа уже использует FS same-day (`lag=0`) и даёт 1 день.
- Evidence: оба файла `src/lib/scenarios/calculateScenarioMetrics.ts` и тест находятся без diff к `origin/main` до фикса ожиданий; падение было baseline.

5. Stage: Align tests with current dependency semantics
- Changes:
  - Updated 5 assertions and test names in `src/lib/scenarios/calculateScenarioMetrics.test.ts` to same-day FS behavior.
  - Removed unused `shiftWorkingDays` import after expectation update.
- Result: `PASS`
- Command evidence: `npm test -- --run src/lib/scenarios/calculateScenarioMetrics.test.ts` -> 9/9 passed.

6. Stage: Deterministic QA gate (final)
- Command: `npm run qa:agent`
- Result: `PASS`
- Notes: lint/typecheck/tests/build all green; warnings-only lint baseline preserved.

## 2026-02-20 23:17 MSK — Governance update: proactive QA auto-triage before user decision

- Plan: `chat task in Default mode (no plan file requested)`
- Commit: `N/A` (working tree, no commit in this task)
- Scope: Codex-first governance update for finish conveyor behavior (`AGENTS.md`, memory-bank, `CODEX_MEMORY.md`)
- Rollback command:
  - `git checkout -- AGENTS.md .memory-bank/code-rules.md .memory-bank/qa-playbook.md CODEX_MEMORY.md Docs/qa-implementation-log.md`

### Stage history

1. Stage: Governance source updates
- Changes:
  - `AGENTS.md`: added mandatory auto-triage/fix pass before prompting `повторить/пропустить` in `Заверши задачу`.
  - `.memory-bank/code-rules.md`: added enforceable rule for auto-triage classification + safe in-scope remediation before user prompt.
  - `.memory-bank/qa-playbook.md`: extended conveyor QA section with triage classification and evidence requirements.
  - `CODEX_MEMORY.md`: added hard-rule alignment + learned rule + project note.
- Result: `PASS`

2. Stage: Deterministic QA gate
- Command: `npm run qa:agent`
- Result: `PASS`
- Notes: lint/typecheck/tests/build passed; lint remains warnings-only baseline (`0 errors`).

3. Stage: Codex applicability check
- Commands:
  - `rg -n "auto-triage|повторить|пропустить" AGENTS.md .memory-bank/code-rules.md .memory-bank/qa-playbook.md CODEX_MEMORY.md`
  - Manual scan of updated sections in Codex-primary sources.
- Result: `PASS`
- Notes: new mandatory behavior recorded in Codex-primary files; no dependency on Cursor-specific sources.
