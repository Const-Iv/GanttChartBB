# Claude Code — Project Instructions

## Scope

These instructions apply only to the `gantt-bb` project directory.

## Language

- All assistant responses must be in Russian unless the user explicitly requests another language.
- All plan files in `plans/` must be written in Russian.
- Code, identifiers, and inline code comments must be in English.

## Shared Knowledge Base

This project uses `.memory-bank/` as the shared knowledge store for all AI agents (Codex, Claude Code, Cursor).

Before planning or coding, read `.memory-bank/index.md` and load only the relevant files per the routing matrix:

| Task Type | Required Reads | Optional Reads |
| --- | --- | --- |
| New feature (UI) | `project-context.md`, `code-rules.md` | `architecture-map.md`, `qa-playbook.md` |
| New feature (backend/API) | `project-context.md`, `architecture-map.md`, `code-rules.md` | `qa-playbook.md` |
| Bugfix | `architecture-map.md`, `code-rules.md`, `qa-playbook.md` | `project-context.md` |
| CI/test failure | `qa-playbook.md`, `code-rules.md` | `architecture-map.md` |
| Refactor | `architecture-map.md`, `code-rules.md` | `qa-playbook.md` |
| Deploy/runtime issue | `project-context.md`, `qa-playbook.md` | `architecture-map.md` |

## Vibe UX & Safety

Follow all rules in `.memory-bank/code-rules.md` section "Assistant UX/Safety Rules". Key points:

- Prefer the simplest viable solution first.
- Before any mutating action, explain what will change and why.
- No placeholder outputs (`// ... existing code`, `TODO later`).
- Never expose secrets; redact sensitive values.
- For security findings, prefix with `WARNING:` and propose a safe alternative.
- Do not delete user data or existing functionality without explicit instruction.

## QA Gate (Mandatory)

For any code-changing task, `npm run qa:agent` is mandatory before commit/finish/merge/publish.

Full QA procedures: `.memory-bank/qa-playbook.md`.

Gate order (fixed): `lint` → `lint:fix:changed` → `lint` re-check → `typecheck` → `test` → `build`.

After each logical change batch, rerun at least one relevant deterministic check.

## Commit Message Format

```
MVP <version> <type> <description> | <qa-result>
```

- `<version>`: last commit version + 0.01
- `<type>`: `feat:` | `fix:` | `docs:` | `refactor:`
- `<qa-result>`: `билд прошел` | `билд не прошел`

## Commands Reference

See `.memory-bank/project-context.md` for the full command list. Key commands:

- `npm run dev:all` — frontend + backend dev servers
- `npm run qa:agent` — deterministic QA gate
- `npm test` — vitest
- `npm run build` — production build
- `npm run lint` / `npm run lint:fix` — eslint

## Bugfix Workflow

Follow the bugfix sequence from `.memory-bank/code-rules.md` (Planning and Implementation Rules):

1. Reproduction → Root cause → Class-level analysis → Test-first → Systemic fix → QA matrix
2. Planning mode is optional for bugfixes.
3. Define defect class, broken invariant, and shared seam for systemic fix.

## TRIZ Escalation

When triggers fire (`qa_repeat_stage`, `qa_chunk_exhausted`, `cross_module_conflict`, `historical_recurrence`), consult `research/triz/knowledge-pack.md` and `research/triz/case-library.md` before finalizing fix strategy.

Include `TRIZ-вклад` block once per completed task in final response.

## Agent Coexistence Rules (Critical)

This project is maintained by multiple AI agents simultaneously. To prevent conflicts:

### Do NOT edit (Codex-owned files):
- `AGENTS.md` — source of truth for Codex workflow
- `CODEX_MEMORY.md` — Codex operational memory

### Do NOT edit (Cursor-owned files):
- `.cursorrules` — compatibility mirror for Cursor

### Shared files (read and update carefully):
- `.memory-bank/*` — shared knowledge base for all agents
- When adding a new project rule, add it to the appropriate `.memory-bank/` file, not only to `CLAUDE.md`

### Claude Code-owned files:
- `CLAUDE.md` — this file (source of truth for Claude Code)
- `~/.claude/projects/.../memory/` — Claude Code persistent memory

### Conflict prevention:
- Before editing a shared `.memory-bank/` file, check that the change is compatible with rules in `AGENTS.md`.
- Never move a mandatory rule out of `.memory-bank/` into an agent-specific file only.
- If a Codex conveyor script (`task:start`, `task:finish:core`, etc.) is relevant, use it as-is — do not reimplement.
