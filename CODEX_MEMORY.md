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
- Planning mode (`plan -> approval -> implementation`) is mandatory only for feature/refactor/behavior-change tasks; bugfix tasks use no mandatory plan gate.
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
  - Decision: Restrict mandatory planning mode to feature/refactor/behavior-change tasks, keep bugfix workflow mandatory but without required pre-approval plan, and convert plan templates to text-first status-checklist format.
  - Impact: Planning overhead is removed from bugfix flow while preserving reproducible QA and governance checks; plan readability improved with explicit progress states.
  - Follow-up: Align existing operational habits with new template statuses and address repository lint baseline to make `qa:agent` green.
- 2026-02-20
  - Task: Implement FS same-day dependency behavior with lag-from-completion semantics.
  - Decision: Added shared FS dependency rules helper and applied it to manual move validation + CPM forward/backward passes; unified risk icon to `?` and expanded overload violation text with per-resource hours.
  - Impact: Successor tasks can start on predecessor completion day for `FS lag=0` while preserving soft overload warning and red risk highlighting; scenario semantics are regression-guarded by tests.
  - Follow-up: Run browser manual checks for drag/drop scenarios and reduce baseline lint debt so `qa:agent` can execute full chain beyond lint.
