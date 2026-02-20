# Code Rules

## Core Rules

- Do not use TypeScript `any` in new or modified code; use `unknown` and narrow explicitly.
- Do not swallow errors with empty `catch` blocks.
- Do not change API response contracts without explicit plan scope and approval.
- For bugfixes, keep the change minimal and avoid unrelated refactors.
- Prefer existing abstractions over creating duplicate logic.
- For Codex sessions, mandatory governance rules must exist only in `AGENTS.md`, `.memory-bank/*`, and `CODEX_MEMORY.md`; do not depend on Cursor-specific files.

## UI and Data Rules

- Every table must have explicit, readable column labels.
- For icon-only headers, provide explicit text label or accessible `aria-label`.
- Keep date/time handling deterministic across serialize/deserialize boundaries.

## Planning and Implementation Rules

- Run anti-duplication scan before implementing.
- Document impact radius before coding.
- Classify each task impact in plan as `ui` / `api` / `core` (one or more).
- Write all plan files in `plans/` in Russian.
- Planning workflow (`plan -> approval -> implementation`) is mandatory only in Codex collaboration mode `Plan` (for feature/refactor/behavior-change tasks).
- In Codex collaboration mode `Default`, a plan is optional and created only by explicit user request.
- For bugfix tasks, planning mode is optional; if a bugfix plan/report is created, use `plans/_bugfix_template.md`.
- Plan files must be text-first and readable as plain documents with explicit status checkboxes (`[ ] Не начато`, `[ ] В процессе`, `[ ] Завершено`).
- If a process/git/QA rule changes, update Codex-primary rule files in the same task and verify no mandatory rule depends on Cursor-specific files.
- For implementation tasks, use deterministic gate `npm run qa:agent` before completion.
- In Default-mode chat conveyor, map semantic commands to scripts:
  - `Создай новый worktree "<title>"` -> `npm run task:start -- --title "<title>"`.
  - `Заверши задачу` -> `npm run task:finish:core`.
- For conveyor finish flow, run QA in 3-attempt chunks.
- In conveyor finish flow, before asking user to `повторить`/`пропустить`, perform auto-triage: isolate first failing stage, classify (`task-introduced`/`baseline`/`environment`), apply minimal in-scope fix when safe, and re-run `npm run qa:agent`.
- Ask user for `повторить`/`пропустить` only if QA remains failing after auto-triage/fix pass.
- If user selects `пропустить` after QA failures, keep finish flow moving and commit with `| билд не прошел`.
- Before cleanup in conveyor finish flow, always require explicit user confirmation.
- For each relevant commit/stage, update `Docs/qa-implementation-log.md` with failure/fix/rollback data.
- Use commit message format: `MVP <version> <type> <description> | <qa-result>`, where `<type>` is `feat:`/`fix:`/`docs:`/`refactor:` and `<qa-result>` is `билд прошел` or `билд не прошел`.
- If planned result includes a table, define:
  - exact column list in order,
  - dependencies/calculation rules,
  - validation constraints,
  - behavior for empty and partial data.

## Code Hygiene

- Keep comments concise and only where needed for non-obvious logic.
- Preserve existing project patterns unless there is a strong reason to change them.
- Avoid broad formatting-only changes in feature or bugfix tasks.
