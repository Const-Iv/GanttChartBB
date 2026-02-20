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
