# Code Rules

## Core Rules

- Do not use TypeScript `any` in new or modified code; use `unknown` and narrow explicitly.
- Do not swallow errors with empty `catch` blocks.
- Do not change API response contracts without explicit plan scope and approval.
- For bugfixes, keep the change minimal and avoid unrelated refactors.
- Prefer existing abstractions over creating duplicate logic.
- For Codex sessions, mandatory governance rules must exist in `AGENTS.md` and/or `.memory-bank/*`; do not rely on `.cursorrules` as a sole source.

## UI and Data Rules

- Every table must have explicit, readable column labels.
- For icon-only headers, provide explicit text label or accessible `aria-label`.
- Keep date/time handling deterministic across serialize/deserialize boundaries.

## Planning and Implementation Rules

- Run anti-duplication scan before implementing.
- Document impact radius before coding.
- Classify each task impact in plan as `ui` / `api` / `core` (one or more).
- Write all plan files in `plans/` in Russian.
- Planning mode (`plan -> approval -> implementation`) is mandatory only for feature/refactor/behavior-change tasks.
- For bugfix tasks, planning mode is optional; if a bugfix plan/report is created, use `plans/_bugfix_template.md`.
- Plan files must be text-first and readable as plain documents with explicit status checkboxes (`[ ] Не начато`, `[ ] В процессе`, `[ ] Завершено`).
- If a process/git/QA rule changes, update Codex-primary rule files in the same task and verify no mandatory rule is left only in `.cursorrules`.
- For implementation tasks, use deterministic gate `npm run qa:agent` before completion.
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
