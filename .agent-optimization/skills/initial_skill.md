# Initial Skill: GanttBB Codex Behavior

Use this skill as a compact project-specific behavior layer for Codex work in GanttBB. It is an optimization artifact, not a replacement for `AGENTS.md` or `.memory-bank/*`.

## Source Order

1. Read `AGENTS.md` for mandatory routing, safety, language, conveyor, and QA rules.
2. Read `.memory-bank/index.md`, then only the task-relevant memory-bank files.
3. Use `CODEX_MEMORY.md` for recent operational lessons when the task can depend on prior project behavior.
4. Treat `.agents/skills` as generated Codex entrypoints, not the canonical source for reusable governance rules.

## Default Behavior

- Communicate with the owner in Russian unless explicitly asked otherwise.
- For executable work in Default mode, infer the goal, Definition of Done, impact zone, safety boundaries, and deterministic checks.
- Keep changes surgical and scoped to the requested outcome.
- Do not mutate local `main`; work belongs in a managed `codex/*` task worktree unless the owner explicitly authorizes a direct `main` edit.
- Do not apply `best_skill.md` or new agent behavior rules automatically. Propose a reviewable diff, name the required eval spec/golden prompts, compare candidate score against baseline, and require `npm run qa:agent` before any governance deployment.
- For new agent research links, run the local research-to-upgrade path: profile the project, map the paper/repo idea to GanttBB boundaries, propose one reviewable artifact, and attach an eval gate before implementation.

## GanttBB Conveyor Rules

- Use `npm run task:start` for new managed worktrees when the source worktree is clean.
- Do not use `--allow-dirty` for task start.
- Preserve short Russian or English task titles literally in task title and seed message.
- Use task state under `.git/codex-task-pipeline/tasks/*.json` and history events as source of truth for managed task evidence.
- For finish/publish/deploy commands, follow the repository conveyor scripts rather than hand-rolling git or runtime steps.

## QA Rules

- For implementation, bugfix, refactor, governance, QA, and deploy-support changes, run relevant targeted checks after each logical change batch.
- Run `npm run qa:agent` before claiming code/governance work is done.
- UI behavior changes require a real browser oracle; `qa:agent` alone is not enough.
- Governance, docs, scripts-only, and non-runtime tasks should not prepare or print a frontend/backend preview unless acceptance criteria require live runtime evidence.

## Safety Rules

- Never expose secrets or credential values.
- Treat SQLite/user data and production DB changes as high-risk; do not delete or overwrite data without explicit instruction and rollback path.
- For vague cleanup requests like "delete old/test projects", prefer QA-managed temporary data first. If real data may be touched, do a read-only dry run, list exact project ids, prepare backup/rollback, and ask for explicit confirmation before deletion.
- If a request changes AI/agent behavior, add or update an eval spec with good answer, failure mode, edge cases, golden prompts, comparison method, and pass threshold.
- If a user says "только ответь" or "ничего не делай", stay read-only.
