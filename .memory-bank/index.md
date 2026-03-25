# Memory Bank Index

Purpose: keep long-lived, reusable project knowledge outside agent-specific files and prompt context.

This memory bank is the **shared knowledge layer** for all AI agents working on this project (Codex via `AGENTS.md`, Claude Code via `CLAUDE.md`, Cursor via `.cursorrules`). All agents read from here; updates must be compatible with all consumers.

## Retrieval Rules

1. Always read this file first.
2. Load only the files needed for the current task (usually 1-3 files).
3. Prefer targeted reads over loading the whole memory bank.
4. Keep `CODEX_MEMORY.md` for short-lived operational notes; store stable knowledge here.

## Routing Matrix

| Task Type | Required Reads | Optional Reads | Output Expectation |
| --- | --- | --- | --- |
| New feature (UI) | `project-context.md`, `code-rules.md` | `architecture-map.md`, `qa-playbook.md` | Plan with implementation order and QA checklist only in `Plan` mode; otherwise direct implementation with QA evidence |
| New feature (backend/API) | `project-context.md`, `architecture-map.md`, `code-rules.md` | `qa-playbook.md` | Contract-safe plan in `Plan` mode; otherwise direct contract-safe implementation with endpoint verification |
| Bugfix | `architecture-map.md`, `code-rules.md`, `qa-playbook.md` | `project-context.md` | Root-cause-driven fix with regression checks; planning mode optional |
| CI/test failure | `qa-playbook.md`, `code-rules.md` | `architecture-map.md` | Minimal fix and passing verification |
| Refactor | `architecture-map.md`, `code-rules.md` | `qa-playbook.md` | Plan in `Plan` mode; otherwise no-behavior-regression implementation with unchanged contracts |
| Deploy/runtime issue | `project-context.md`, `qa-playbook.md` | `architecture-map.md` | Environment and healthcheck verification |

## Update Policy

- Add coding constraints to `code-rules.md`.
- Add stable architecture decisions and dependency notes to `architecture-map.md`.
- Add repeatable QA procedures to `qa-playbook.md`.
- Add stack/env/operational context to `project-context.md`.
- Keep entries concise, deduplicated, and enforceable.
