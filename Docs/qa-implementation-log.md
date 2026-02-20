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
