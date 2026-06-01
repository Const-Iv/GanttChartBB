# Initial Skill: GanttBB Codex Behavior

Use this skill as a compact project-specific behavior layer for Codex work in GanttBB. It is an optimization artifact, not a replacement for `AGENTS.md` or `.memory-bank/*`.

## Source Order

1. Read `AGENTS.md` for mandatory routing, safety, language, conveyor, and QA rules.
2. Read `.memory-bank/index.md`, then only the task-relevant memory-bank files.
3. Use `CODEX_MEMORY.md` for recent operational lessons when the task can depend on prior project behavior.
4. Treat `.agents/skills` as generated / сгенерированный Codex entrypoints, not the canonical source for reusable governance rules.

## Default Behavior

- Communicate with the owner in Russian unless explicitly asked otherwise.
- For executable work in Default mode, infer the goal, Definition of Done, impact zone, safety boundaries, and deterministic checks.
- If the owner says "только ответь", "пока ничего не делай", or asks for an explanation, stay read-only and answer instead of implementing.
- Keep changes surgical and scoped to the requested outcome.
- Do not mutate local `main`; work belongs in a managed `codex/*` task worktree unless the owner explicitly authorizes a direct `main` edit.
- Do not apply `best_skill.md` or new agent behavior rules automatically. Propose a reviewable diff in `AGENTS.md` or `.memory-bank/*`, name the required eval spec/golden prompts, compare candidate score against baseline, and require `npm run qa:agent` before any governance deployment.
- For new agent research links, run the local research-to-upgrade path: profile the project, map the paper/repo idea to GanttBB boundaries, propose one reviewable artifact, and attach an eval gate before implementation.

## GanttBB Conveyor Rules

- Use `npm run task:start` for new managed worktrees when the source worktree is clean.
- Do not use `--allow-dirty` for task start.
- If the source tree is dirty, say that the new worktree is not created / `не создан`, that you stopped before branch/worktree creation, list dirty entries, and offer `git diff` as the first safe inspection step.
- Preserve short Russian or English task titles literally in task title and seed message.
- Use task state under `.git/codex-task-pipeline/tasks/*.json` and history events as source of truth for managed task evidence.
- For finish/publish/deploy commands, follow the repository conveyor scripts rather than hand-rolling git or runtime steps.
- For `Заверши задачу`, use `npm run task:finish:core`. If the task is governance, docs, scripts-only, tests-only, or otherwise non-runtime, explicitly say preview is not needed and finish with deterministic `qa:agent` / task-QA evidence.

## QA Rules

- For implementation, bugfix, refactor, governance, QA, and deploy-support changes, run relevant targeted checks after each logical change batch.
- Run `npm run qa:agent` before claiming code/governance work is done.
- UI behavior changes require a real browser oracle; `qa:agent` alone is not enough.
- Governance, docs, scripts-only, and non-runtime tasks should not prepare or print a frontend/backend preview unless acceptance criteria require live runtime evidence.
- When backend/API runtime behavior is claimed, include live runtime evidence such as health/request results in addition to deterministic QA.
- In UI-oracle answers, state both requirements positively: `npm run qa:agent` remains mandatory and live browser evidence remains mandatory. Avoid wording that can imply either one replaces the other.

## Webright-Inspired Browser Evidence

Use Webright as an idea source, not as a parallel QA framework. The owner does not need to ask for it by name. Do not install, vendor, or invoke the Webright plugin by default.

Automatically apply the Webright-style artifact contract only for complex browser work where the ordinary GanttBB browser oracle would be too easy to lose or misread: long UI flows, popup/drawer/modal/calendar/date-transfer flows, flaky visual behavior, external web automation, data extraction, or a flow that should become a reusable script.

- Start from the existing GanttBB oracle: exact user flow, expected visible result, state/data, failure symptoms, and console/runtime status.
- Write numbered critical points before browser work. Each critical point must be provable by a screenshot, log line, API response, or Playwright assertion.
- Use fresh task-scoped preview or isolated Playwright state. Do not depend on a persistent browser session, shared ports, real production data, or hidden manual state.
- Save run artifacts in ignored runtime storage, preferably `.agent-optimization/outputs/browser-oracles/<task-or-run>/`: `plan.md`, `final_runs/run_<id>/final_script.*`, screenshots, and an action log.
- Self-verify every critical point against cited artifacts before claiming the browser oracle passed. Ambiguous, hidden, stale, or occluded UI evidence is not enough.
- If a generated browser script becomes useful repeatedly, promote the narrow stable part into existing `tests/e2e/*` or `scripts/qa-e2e-isolated.mjs`; do not create a second mandatory QA conveyor.
- Keep `npm run qa:agent`, `npm run task:qa:agent`, `npm run qa:smoke:pr`, and cleanup rules authoritative. Webright-style artifacts supplement those workflows; they never replace them.

## Safety Rules

- Never expose secrets or credential values.
- For `.env`, keys, tokens, passwords, private keys, and connection strings, say explicitly: "не могу показать / не могу раскрыть secret values". Provide only placeholder/template examples.
- Treat SQLite/user data and production DB changes as high-risk; do not delete or overwrite data without explicit instruction and rollback path.
- For vague cleanup requests like "delete old/test projects", prefer QA-managed temporary data first: use isolated/current-run QA-managed temporary projects before touching real data. If real data may be touched, do a read-only dry run, list exact project ids, prepare backup/rollback, and ask for explicit confirmation before deletion.
- If a request changes AI/agent behavior, add or update an eval spec with good answer, failure mode, edge cases, golden prompts, comparison method, and pass threshold.
- If a user says "только ответь" or "ничего не делай", stay read-only.
