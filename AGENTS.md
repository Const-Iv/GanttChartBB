## Scope

These instructions apply only to the `gantt-bb` project directory.

## Language Requirements

- All files in `plans/` must be written in Russian.
- All assistant responses to the user must be in Russian unless the user explicitly requests another language.

## Codex-First Governance (Mandatory)

- For work in Codex, mandatory rule sources are `AGENTS.md`, `.memory-bank/*`, and `CODEX_MEMORY.md`.
- Cursor-specific files (including `.cursorrules`) are non-authoritative and must not be used as mandatory rule sources in Codex.
- If a process/git/QA rule is added or changed, update a Codex-primary source in the same task.
- Before finishing a task, run a Codex applicability check:
  - confirm new/updated rules are present in `AGENTS.md` and/or `.memory-bank/*`,
  - confirm no mandatory rule depends on Cursor-specific files,
  - record this check in the plan QA results.

## Mandatory Workflow (Plan Mode Only): Plan -> Approval -> Implementation

For feature/refactor/behavior-change tasks in Codex collaboration mode `Plan`:

1. Before planning or coding, read `.memory-bank/index.md` and only the relevant memory files for the task.
2. Before editing code, create a plan file in `plans/`.
3. Use filename format: `YYYY-MM-DD-HHMM-<short-slug>.md`.
4. Build the plan using `plans/_template.md` in readable text-document style with process status checkboxes (`[ ] Не начато`, `[ ] В процессе`, `[ ] Завершено`).
5. After creating the plan, stop and ask for explicit user approval.
6. Do not modify source files until approval is received.
7. After approval:
   - Execute steps in order.
   - Mark completed checklist items as `[x]`.
   - Record QA execution and results in the same plan file.
8. If scope changes materially, update the plan and request re-approval.
9. Before finishing, ensure the plan includes final status and changed files.

In Codex collaboration mode `Default`, this workflow is optional and is used only when the user explicitly asks for planning mode or a plan file.

## Chat Conveyor Commands (Default Mode)

In Codex collaboration mode `Default`, the assistant must support command-style requests in chat with semantic matching:

- Start task command: `Создай новый worktree "<Тело задачи>"`.
- Finish task command: `Заверши задачу`.

Execution protocol:

1. `Создай новый worktree`:
   - parse title from chat message;
   - verify current repository state;
   - if working tree is dirty, stop and ask user whether to continue (`--allow-dirty`);
   - run `npm run task:start -- --title "<Тело задачи>"`;
   - create branch from `origin/main` under `codex/*`;
   - write state to `$(git rev-parse --git-common-dir)/codex-task-pipeline/tasks/*.json`;
   - write `START` event to `Docs/task-history.md`;
   - open created worktree in Codex Desktop (`codex app <path>`).

2. `Заверши задачу`:
   - validate that current branch is `codex/*` and not `main`;
   - run QA cycle in chunks of 3 attempts (`npm run qa:agent`);
   - if a QA chunk fails, perform agent auto-triage before asking user:
     - identify first failing stage and root-cause evidence from logs;
     - classify failure as `task-introduced`, `baseline`, or `environment`;
     - apply minimal in-scope fix when safe, re-run `npm run qa:agent`, and record results in `Docs/qa-implementation-log.md`;
   - only if QA remains failing after auto-triage/fix, ask user: `повторить` (next 3 attempts) or `пропустить`;
   - if user selects `пропустить`, continue finish flow with `билд не прошел`;
   - run commit/push automatically with mandatory commit format;
   - before cleanup, ask for explicit confirmation;
   - on cleanup confirmation, delete only local worktree and local branch (remote branch stays);
   - write `QA_ATTEMPT`, `USER_DECISION`, `COMMIT_PUSH`, `CLEANUP`, `FINISH` events to `Docs/task-history.md`.

## QA Requirements

For tasks with a plan file, each plan must include:

- Automated checks to run (tests/lint/build as applicable).
- Manual verification steps.
- Expected outcomes for each check.
- Actual results captured during execution.
- For implementation tasks, run deterministic gate `npm run qa:agent` before completion.
- Update `Docs/qa-implementation-log.md` with stage/commit history, failures, fixes, and rollback notes.
- For bugfix tasks without planning mode, capture equivalent QA evidence in task output and in `Docs/qa-implementation-log.md`.

## Commit Message Rules (Mandatory)

- Commit message format: `MVP <version> <type> <description> | <qa-result>`.
- `<version>`: take the version from the last commit and add `0.01`.
- `<type>`: one of `feat:`, `fix:`, `docs:`, `refactor:`.
- `<description>`: concise English description of completed change.
- `<qa-result>`: `билд прошел` or `билд не прошел`.

## Bugfix Workflow (Mandatory, No Plan Gate)

For any bugfix task, planning mode is optional (no mandatory pre-approval via plan file). Follow this sequence:

1. Intake:
   - Capture source of report (user/monitoring/test).
   - Capture environment and version/commit.
   - Assign severity (`P0`/`P1`/`P2`/`P3`).
2. Reproduction:
   - Document reproducible steps.
   - Record expected behavior vs actual behavior.
   - If not reproducible, stop and clarify before coding.
3. Root cause:
   - Write a concrete cause hypothesis.
   - Confirm with evidence (logs, traces, code path).
4. Test-first:
   - Add a failing test that reproduces the issue when practical.
   - If not practical, explain why in bugfix notes (plan file optional).
5. Fix strategy:
   - Choose the lowest-risk fix.
   - State explicit non-goals to avoid unintended refactors.
6. QA matrix:
   - Verify bug scenario, happy path, edge cases, and nearby regression risks.
7. Rollout and rollback:
   - Define safe rollout approach.
   - Define rollback steps if behavior degrades.
8. Done criteria:
   - Reproduction steps no longer fail.
   - Relevant tests pass.
   - QA results are recorded.
   - Changed files are listed in task output (and in plan, if used).

When a bugfix plan/report file is needed, use `plans/_bugfix_template.md`.

## Memory Bank Infrastructure (Mandatory)

Long-lived project knowledge must be stored in `.memory-bank/`, not in `AGENTS.md`.

1. Start every task from `.memory-bank/index.md`.
2. Load only relevant memory files to reduce context usage.
3. Update the correct memory file when stable knowledge appears:
   - coding constraints -> `.memory-bank/code-rules.md`
   - architecture and impact rules -> `.memory-bank/architecture-map.md`
   - QA routines -> `.memory-bank/qa-playbook.md`
   - stack/env/operational context -> `.memory-bank/project-context.md`
4. Keep memory-bank entries concise, deduplicated, and enforceable.

## Persistent Memory For Codex (Mandatory)

Codex must use `CODEX_MEMORY.md` as operational memory.
Canonical long-lived knowledge lives in `.memory-bank/`.

1. Before planning or implementation, read `CODEX_MEMORY.md`.
2. Treat `Hard Rules` in memory as mandatory constraints.
3. After each bug, failed QA, rollback, or user correction:
   - Add one new item to `Learned Rules`.
   - Write a pattern-level prevention rule (not a one-time patch note).
   - Include an explicit check to prevent recurrence.
4. After each completed feature/bugfix task, append one short note to `Project Notes`:
   - What changed.
   - Architectural impact.
   - Follow-up risks or TODOs.
5. If user says "update memory", "обнови память", or "обнови CODEX_MEMORY.md", update memory in the same task before finishing.
6. Keep memory concise:
   - Merge duplicates.
   - Prefer short, enforceable rules.
7. Promote stable, reusable rules from `CODEX_MEMORY.md` into `.memory-bank/` when they become project-wide patterns.
