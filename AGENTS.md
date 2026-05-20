## Scope

These instructions apply only to the `gantt-bb` project directory.

## Language Requirements

- All files in `plans/` must be written in Russian.
- All assistant responses to the user must be in Russian unless the user explicitly requests another language.

## Vibe UX & Safety Standing Orders (Mandatory)

- Prefer the simplest viable solution first; do not introduce heavyweight libraries unless explicitly requested or technically required.
- Before any mutating action (file edits, migrations, state-changing commands), provide a brief explanation of what will change and why.
- Do not use placeholder outputs for implemented changes (`// ... existing code`, `TODO later`, partial stubs presented as done work).
- Use `diff-first` output by default; provide full file contents only when the user explicitly asks for full files.
- Never expose secrets in responses or logs (passwords, tokens, API keys, private keys, connection strings); mask/redact sensitive values.
- When you identify a security vulnerability, label it with `WARNING:` and immediately propose a safe alternative.
- Never implement insecure patterns, even if the user explicitly asks for them; explain the risk briefly and offer the safe path instead.
- Treat files containing real API keys, tokens, passwords, private keys, or credentials as read-only: do not edit, overwrite, or print their contents. Use redacted excerpts or template examples instead; this does not apply to example/template files with placeholder values.
- Do not delete, truncate, fully overwrite, or rename-replace an existing file without explicit user confirmation and a rollback-ready backup path. Ordinary patch-based edits are not considered destructive whole-file operations.
- Never delete user data, DB content, or existing functionality without explicit user instruction and a clear rollback path.
- Before a refactor, look for existing tests covering the affected area. If such tests exist, run the relevant baseline before changes and rerun the relevant tests after each logical change batch rather than after every single file save.
- For any implementation/bugfix/refactor code change, do not trust model reasoning as evidence of correctness; only deterministic checks (`lint`, `typecheck`, tests, `build`, or narrower targeted equivalents) can confirm behavior.
- After each logical change batch in a code-changing task, rerun at least one deterministic check relevant to the impacted seam instead of deferring all verification to the final gate.
- Keep dialog language in Russian (unless user asks otherwise), while writing code, identifiers, and inline code comments in English.
- If a high-impact request is ambiguous, ask a concise choice question (for example, variant A vs B) before implementation.

## Karpathy Behavioral Overlay (Mandatory)

- For non-trivial tasks, state assumptions explicitly when they affect behavior, scope, data safety, rollout, or migration risk.
- If multiple plausible interpretations exist, present them briefly instead of silently choosing one.
- Prefer the simplest implementation that fully satisfies the request; do not add speculative abstractions, configurability, or future-facing flexibility without an explicit need.
- Make surgical diffs: every changed line should trace directly to the requested outcome or to cleanup made necessary by your own change.
- For bugfixes and regressions, prefer `reproduce -> fix -> verify` over reasoning-only fixes; when useful, express multi-step work as `step -> verify`.
- Use judgment for trivial, low-risk edits; do not add ceremony where the task is obviously one-line and unambiguous.

## Product Planning Communication (Mandatory)

- User-facing plans, questions about product changes, and solution proposals must be written in simple product language before implementation details.
- Start with the link to the existing project charter: what part of GanttBB's mission, audience, JTBD, product boundary, or success criterion the decision preserves or improves.
- Start from `JTBD / проблема`: what the user is trying to do, what blocks them now, the progress they need, the expected result, and the success criterion.
- Then write `Job Story` to capture the situation/trigger, motivation/action, and expected result.
- Then write one or more `User Stories` for backlog-ready requirements, followed by `Критерии приемки` and `Метрика успеха` when the change is product-facing.
- Do not create new `Миссия` or `Видение` blocks for a task/spec output; those belong only to the project charter or to Project Intake for a new downstream project.
- Technical terms and engineering details are included only when they help understand or implement the decision; keep them inline where possible.
- If exact engineering context is needed to implement the work safely, add a separate `План для агента` block with the necessary technical plan.
- Do not let technical decomposition replace the product explanation: future plans must first show the user-visible value, the job/situation, and the outcome the change is meant to create.

## Starter Baseline Sync (Mandatory)

- `new-project-starter` is the reusable baseline for process/governance rules; GanttBB product behavior remains local and must stay layered on top through product docs, adapters, profiles, and project-specific rules.
- `starter-rule-sync` handles inbound reusable-rule import into starter. Target projects must not duplicate its scan/report logic with ad-hoc scripts.
- `starter-rule-share` handles outbound sharing of the approved starter baseline to owner-approved active downstream projects. Its execution layer is approval-safe: scan/report are read-only, apply-plan produces only dry-run task seeds, targets come from ignored local config, and direct bulk-copy into local projects is forbidden.
- Rule-share imports into GanttBB may run only inside a managed `codex/*` task worktree for this repo, with deterministic QA and surgical diffs that preserve product charter wording, product docs, adapters, profiles, local rules, credentials, SQLite data, and runtime state.
- New downstream projects that start from this baseline must complete Project Intake before feature/refactor/behavior-change work: mission, vision, goal, target audience, JTBD, constraints, scenarios, metrics, stack/runtime choices, QA/release choices, agent/eval ownership, and source-of-truth ownership need owner approval.
- Changes that affect Plan mode, assistant recommendations, Product Charter gate, Project Intake, rule-sync/rule-share reports, conversational commands, TRIZ decisions, or other AI/agent behavior need an `Eval spec` with good answer, failure mode, edge cases, golden prompts, comparison method, and minimum pass threshold.

## Codex-First Governance (Mandatory)

- For work in Codex, mandatory rule sources are `AGENTS.md`, `.memory-bank/*`, and `CODEX_MEMORY.md`.
- `.cursorrules` is a compatibility mirror for Cursor and must not be the only location of mandatory project rules.
- If a process/git/QA rule is added or changed, update a Codex-primary source in the same task.
- Do not mutate the local `main` worktree without explicit user permission for that exact change. By default, implementation, bugfix, refactor, docs, and governance changes must happen in a task-specific `codex/*` branch inside a separate managed worktree.
- If a user requests work while the current checkout is `main` and has not explicitly allowed a direct `main` edit, stop before file edits or state-changing commands and offer to create/use a task worktree via `npm run task:start`.
- The only routine exceptions are repository conveyor stages that intentionally operate on local `main` after task completion (`task:finish:core`, `task:merge:main`, deploy preflight/rollout) and only under their documented gates.
- While the owner works solo, the default integration path is the current task conveyor (`codex/*` worktree -> task QA -> preview only when frontend/backend/UI/API runtime evidence is relevant -> local `main` publish -> `origin/main`). Use GitHub Pull Requests as an explicit review path for risky or broad changes: migrations, security, governance/agent behavior, architecture, multi-module contract changes, or any task where the owner wants to inspect the diff before merge. If another developer or external reviewer joins, recommend switching PR review to the default integration path. Eval coverage: `.memory-bank/eval-specs/pr-routing-policy.md`.
- For every high-priority or systemic issue, use structured triage `STAR + profile data + repo-RAG` before final fix selection:
  - `STAR`: record `Situation`, `Task`, `Action`, `Result`.
  - `profile data`: use file size / hook density / lint density, plus perf / coverage / contracts / security results and dirty-tree/environment-leak signals when prioritizing.
  - `repo-RAG`: check `plans/*`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`, `.memory-bank/*`, and `CODEX_MEMORY.md` before declaring the issue "new".
- For any bug or regression, do not close only the reported symptom by default:
  - identify the defect class and the reusable invariant that was broken;
  - implement a systemic fix on the shared seam/helper/path whenever practical;
  - add a reusable guard (test/helper/check) that prevents the same class from recurring;
  - if only a local patch is safe enough right now, mark it as `Exception` with explicit reason, risk, rollback path, and debt-removal follow-up.
- If `historical_recurrence` or `cross_module_conflict` is present, do not choose the final fix-path until a TRIZ pass is completed.
- Before finishing a task, run a Codex applicability check:
  - confirm new/updated rules are present in `AGENTS.md` and/or `.memory-bank/*`,
  - confirm no mandatory rule remains only in `.cursorrules`,
  - record this check in the plan QA results.

## Complexity Optimizer Routing (Mandatory)

- `$complexity-optimizer` is an optional Codex skill for read-only complexity/performance audit first, not an auto-refactor engine.
- Automatically consider and use `$complexity-optimizer` when the request explicitly mentions performance or scale signals: `тормозит`, `медленно`, `ускорь`, `оптимизируй`, `performance`, `perf`, `perf-critical`, `qa perf`, `сложность`, `большой проект`, `3000 задач`, `импорт долго`, Time Doctor import slowness, Gantt row/render slowness, planned-load/heatmap slowness, bottleneck analytics slowness, scenario optimizer/metrics slowness, or similar wording.
- Automatically consider and use `$complexity-optimizer` before choosing a fix path when the task touches a known hot path with performance implications: `src/app/page.tsx`, `src/lib/scenarios/*`, `src/lib/schedule/*`, planned resource allocation/load maps, `src/lib/analytics/bottleneck.ts`, Time Doctor/import planners, period/team reports, `backend/src/db.js`, or `backend/src/periodPlans.js`.
- Default behavior is report-first and read-only: identify scope, filter generated/low-signal paths (`node_modules`, `.next`, `.agents`, `.cursor`, broad test fixtures unless tests are the target), inspect surrounding code, rank top findings by user impact, and state that no files were modified.
- Treat the scanner output as leads, not proof. Validate each candidate with GanttBB context, profile data, repo-RAG, existing tests, data size, ordering/mutability semantics, and product correctness before recommending a change.
- Do not invoke `$complexity-optimizer` automatically for docs-only, governance-only, deploy/conveyor, cosmetic UI copy, routine cleanup, or small bugfix requests unless the user explicitly asks for complexity/performance analysis or the request has a clear scale/perf trigger.
- Do not edit files from a complexity report unless the user explicitly asks to implement/apply/fix/optimize a specific recommendation. Implementation must stay surgical, preserve contracts, add or reuse focused guards, run targeted checks after each logical batch, and run `qa:agent` before completion; if a tracked perf seam is touched, also run the relevant `qa:perf:critical` or narrower perf target.
- If `$complexity-optimizer` is not installed or not discoverable, say so briefly and follow the same report-first protocol manually rather than silently skipping performance triage.
- Eval coverage: `.memory-bank/eval-specs/complexity-optimizer-routing.md`.

## Default Goal Loop (Mandatory)

- For any implementation, bugfix, refactor, governance, QA, or deploy-support task in Default mode, Codex must treat iterative delivery as the default behavior. The user does not need to say "доведи до результата" or "итерируй".
- At intake, infer and state the task goal, `Definition of Done`, impact zone (`ui` / `api` / `core` / `governance` / `ops`), relevant safety boundaries, and the checks that will prove the result.
- For task handoff into a fresh Codex chat, use a Goal Seed: the seed must start from the user request and include project sources of truth, `Definition of Done`, impact zone, safety boundaries, verification commands, UI browser oracle rules when relevant, governance/eval requirements when relevant, and stop conditions. Goal Seed may use `/goal` as the transport command, but it must remain a complete normal prompt if the slash command is unavailable.
- Execute the loop `goal -> smallest useful change -> relevant deterministic check -> inspect result -> fix next blocker -> rerun check` until `Definition of Done` is met or a stop condition is reached.
- Do not stop at a plan, partial patch, first QA failure, first browser error, or model-level confidence when the task is safely actionable.
- Ask the user only when required by a stop condition: high-impact product ambiguity, destructive/data/prod/secret/main-worktree action, missing permission or credential, unresolved merge/conflict requiring human choice, exhausted retryable QA chunk, baseline/infra blocker outside task scope, or a product tradeoff with multiple valid outcomes.
- If the loop stops before done, report the current state, first blocking reason, evidence already collected, safest next command or decision, and what remains to reach `Definition of Done`.

## UI Browser Goal Loop (Mandatory)

- For any task that changes, fixes, evaluates, or claims correctness of user-visible UI behavior, Codex must validate the relevant flow in a real browser after implementation. Code reading, typecheck, unit tests, HTTP reachability, and screenshot-free reasoning are insufficient.
- Before coding a UI task, define a browser oracle: exact user flow, expected visible result, relevant state/data, and failure symptoms. For popup/drawer/modal/calendar/date-transfer flows, the oracle must include layer visibility, clickability, focus/close behavior, and absence of console/runtime errors.
- Use task-scoped preview from `npm run task:qa:agent` when available. Browser evidence may come from isolated Playwright, the in-app browser, or an explicit manual browser smoke on the prepared preview, but it must exercise the real interface and record the exact URL/base URL.
- If browser verification fails, keep iterating through `reproduce in browser -> inspect console/network/backend evidence -> fix -> rerun targeted deterministic check -> rerun browser oracle`. Do not ask the user to discover UI errors manually.
- If the browser cannot be started, first attempt dependency/runtime recovery. If it still cannot run, mark the task blocked rather than done and report the concrete startup reason.
- Temporary UI QA projects, tasks, or fixtures must be created only through the isolated QA runner or current-run QA-managed data path and must be cleaned up before the UI task is considered complete.

## BMAD Method Integration (Mandatory When BMAD Is Used)

- Canonical BMAD installation for this repository lives in `_bmad/`; generated teammate skill entrypoints for Codex live in `.agents/skills/`.
- For this repository, BMAD project context must resolve to `.memory-bank/project-context.md`; when BMAD workflows need governance or recent operational lessons, they must also read `AGENTS.md`, `.memory-bank/*`, and `CODEX_MEMORY.md`.
- `_bmad-output/` is worktree-local scratch for BMAD artifacts and must stay uncommitted; do not treat it as a source of truth for conveyor state, committed plans, or shared operational docs.
- In parallel work, run BMAD inside the task-specific worktree created by `task:start` and prefer a fresh chat/context per workflow so each worktree keeps its own isolated artifact trail.
- BMAD augments but never overrides this repo's mandatory conveyor gates: Plan-mode approval rules, `qa:agent`, `task:qa:agent` when checkpoint/preview is relevant, `task:finish:core`, merge/publish, deploy safety, and operational-doc capture remain authoritative.
- Scope routing for this repo: prefer BMAD Quick Flow (`bmad-quick-dev`) for bugfixes or small isolated features, and escalate to PRD/architecture/story workflows before implementation when the change spans multiple modules, contracts, or architectural seams.
- In BMAD Quick Dev, record non-trivial implementation decisions in the active spec file's `## Implementation Notes` section only; do not create separate `implementation-notes.*` artifacts or use notes as a substitute for QA evidence.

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
- Merge command (semantic): phrases like `слей в main`, `влей в main`, `merge в main`.
- Deploy command (semantic): phrases like `сделай деплой`, `выложи на сервер`, `обнови сервер`, `релиз`.

Execution protocol:

1. `Создай новый worktree`:
   - parse title and full seed message from chat message;
   - verify current repository state;
   - if working tree is dirty, stop before `task:start`; do not add `--allow-dirty`, explain that no new task branch/worktree was created, print the remaining dirty entries, and propose safe next steps (`git diff`, commit current work, or `git stash -u`) so the user can clean the tree first;
   - run `npm run task:start -- --title "<Тело задачи>" --seed-message "<полный запрос>"` only after the working tree is clean; `--allow-dirty` must not be used for start anymore;
   - by default `task:start` wraps the seed message into a Goal Seed and auto-sends that effective prompt to the new Codex chat; use `--no-goal-seed` only when the owner explicitly asks to send the raw seed text;
   - create branch from `origin/main` under `codex/*`;
   - create the managed local path as `~/.codex/worktrees/<taskId>/<source-project>-<task-slug>` so Codex Desktop can visually distinguish task worktrees by folder name;
   - bootstrap DB for the new worktree by copying `backend/data/gantt-bb.sqlite` from local `main` worktree (fallback to current repo root DB; allow opt-out via `--no-copy-main-db`);
   - bootstrap root + backend dependencies in the new worktree through shared dependency preflight; when required local runtime files are missing, auto-run `npm ci` and `npm --prefix backend ci`, persist the bootstrap result in task state/history, and stop `task:start` with explicit diagnostics if recovery fails;
   - write state to `$(git rev-parse --git-common-dir)/codex-task-pipeline/tasks/*.json`;
   - write `START` event to runtime-history `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`;
   - open created worktree in Codex Desktop (`codex app <path>`) and run best-effort new chat trigger (macOS `Cmd+N` via automation);
   - after new chat trigger, auto-send the effective seed message to the new chat (paste + Enter);
   - if new chat/message trigger fails, report warning and require user to open/switch manually in created worktree path.

2. `Заверши задачу`:
   - validate that current branch is `codex/*` and not `main`;
   - before `Заверши задачу`, preview is required only when the task changes, fixes, evaluates, or claims correctness of frontend UI behavior, backend/API runtime behavior, or another flow whose acceptance criteria need a live frontend/backend check;
   - for governance, ops, docs, scripts-only, tests-only, or other non-runtime tasks, do not start frontend/backend only to produce a preview block; use deterministic QA evidence instead;
   - when preview is required, it must use task-scoped isolation on dedicated frontend/backend ports with isolated Next `distDir`, store actual runtime URLs (frontend + backend health), and must not reuse or kill foreign runtime processes;
   - when preview is required, preview review happens before `Заверши задачу`, in the implementation/bugfix completion reply: the assistant must surface the prepared preview right after the `TRIZ-вклад` block using only the exact snippet `Preview готов:` + frontend/backend URLs;
   - `task:finish:core` must not ask `--preview ok` / `--preview skip`; if preview is not relevant, finish may continue without preview because deterministic QA is the gate for non-runtime tasks;
   - if task branch is already committed (`commitSha` exists), treat task-QA/task-commit as closed and continue only with publish stage; `npm run task:finish:core -- --publish-main retry` is publish-only resume and must not rerun task-QA;
   - before finish gate for uncommitted task branch, compare current `HEAD` with saved QA checkpoint (`qaLastPassSha`);
   - if `HEAD == qaLastPassSha`, skip repeated `qa:agent` run and write `QA_REUSE`;
   - if checkpoint is missing or SHA differs, run `qa:agent` once, classify the first failure via machine summary + `Docs/qa-baseline.md`, and choose behavior by class:
     - `retryable_flake`: run QA in chunks of 3 attempts and, after chunk exhaustion, ask user only `повторить`;
     - `baseline_debt`, `infra_blocker`, `task_regression`: stop before commit/push, print structured analysis (`class`, `firstFailedStage`, `failure fingerprint`, `scope relation`, `recommended next step`, `resume command`), and do not offer skip-based commit;
   - before task commit/push, run operational-doc capture: extract append-only changes from `Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`, and only `Learned Rules` / `Project Notes` entries from `CODEX_MEMORY.md` into runtime artifacts under `$(git rev-parse --git-common-dir)/codex-task-pipeline/artifacts/<taskId>/`, then normalize the task worktree so these shared snapshot files do not enter the task commit;
   - run commit/push automatically with mandatory commit format;
   - after commit/push, run critical section with lock `main-publish.lock`: `fetch` -> `pull --ff-only origin main` -> `merge-tree` preflight for `codex/* -> local main` -> merge `codex/* -> local main` -> `qa:agent` on local `main` -> sync operational artifacts into shared snapshots on local `main` -> `push origin main`;
   - generate `Docs/task-history.md` snapshot only in local `main` publish stage from runtime-history (single writer); do not sync this snapshot in task branch before commit;
   - shared operational snapshots (`Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`, `CODEX_MEMORY.md`) must have a single writer: only local `main` publish stage may sync runtime artifacts back into them;
   - in local `main` publish stage, if merge conflicts touch only `Docs/task-history.md`, `Docs/qa-implementation-log.md`, or `Docs/triz-usage-log.md`, auto-resolve them (`task-history` via regeneration, append-only docs via section merge+dedup); `CODEX_MEMORY.md` conflicts are auto-allowed only for append-only `Learned Rules` / `Project Notes` artifacts during sync, while `Hard Rules`, preamble, structure, and any code conflict must stop publish with explicit blocking file list;
   - before any real local-`main` merge in publish stage, run a non-mutating preflight (`git merge-tree --write-tree --name-only --no-messages`) and, if it forecasts conflicts outside the auto-resolvable docs set, stop before `git merge` so local `main` never enters a dirty conflict state just to discover blocking files;
   - if local `main` already contains an in-progress merge (`MERGE_HEAD`) for the same task branch, `task:finish:core -- --publish-main retry` must detect that state, auto-finish docs-only/clean merges with `git commit --no-edit`, and continue publish; if the merge belongs to another source or still has blocking files, stop with explicit blocking file list and resume command instead of starting a fresh pull/merge;
   - in local `main` publish stage, if tracked changes appear after merge/qa/snapshot sync, auto-commit them using mandatory `Ver.` commit format before push (`mainAutoCommit*` in task state), then enforce clean working tree;
   - for local `main` cleanliness gate in publish stage, allow only legacy dirty `Docs/task-history.md`: archive local copy to `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/legacy/*`, auto-restore file from `HEAD`, then continue pull; any other modified file must still stop the flow;
   - if publish stage fails, keep finish open and require explicit retry command `npm run task:finish:core -- --publish-main retry`;
   - before cleanup, ask for explicit confirmation;
   - on cleanup confirmation, delete the local worktree, the local branch, prune the current managed task container directory `~/.codex/worktrees/<taskId>/` when it is empty or contains only Finder metadata tails, and sweep other orphan empty managed task-id directories under `~/.codex/worktrees/` without touching non-empty/non-managed folders (remote branch stays);
   - write `PREVIEW_READY` only when preview is actually prepared; always write `QA_REUSE`/`QA_ATTEMPT`, `COMMIT_PUSH`, `MERGE_MAIN`, `PUSH_MAIN`, `CLEANUP`, `FINISH` events to runtime-history `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`.

Default-mode completion rule (chat replies outside conveyor command):
- for implementation/bugfix completion in `codex/*` task worktrees, do not prepare or print frontend/backend preview by default;
- prepare or reuse task-scoped preview only when the task's acceptance criteria require checking frontend UI behavior, backend/API runtime behavior, browser interactions, or visible saved state; prefer an existing stored preview checkpoint, otherwise use the task-managed preview flow;
- for governance, ops, docs, scripts-only, tests-only, and other non-runtime tasks, finish with deterministic QA evidence and omit the preview block;
- if relevant preview cannot be started (for example, missing dependencies), first attempt auto-recovery (`npm ci` + `npm --prefix backend ci` when needed), and only then report failure details; if backend is relevant and failed to start, explicitly report `не поднят` with concrete reason.
- after the single `TRIZ-вклад` block, output preview only when it is relevant, in this exact format:
  - `Preview готов:`
  - blank line
  - `Frontend: <url>`
  - `Backend health: <url | не поднят (<reason>)>`

3. Merge semantic command:
   - map semantic merge request to `npm run task:merge:main` (optionally `--task-id` or `--branch`);
   - for merge preflight cleanliness gate, allow only legacy dirty `Docs/task-history.md`: archive local copy to `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/legacy/*`, auto-restore file from `HEAD`, then continue pull; any other modified file must stop merge/publish;
   - if local `main` already contains an in-progress merge (`MERGE_HEAD`) for the same task branch, reuse it: auto-finish docs-only/clean merges with `git commit --no-edit`, then continue QA/publish; if the merge belongs to another source or still has blocking files, stop with explicit blocking file list and resume command;
   - run fallback merge+publish pipeline strictly in order: `git fetch` -> `git pull --ff-only origin main` -> `git merge --no-ff <local-or-origin/codex-branch>` -> `npm run qa:agent` -> sync operational artifacts into shared snapshots on local `main` -> `git push origin main`;
   - stop immediately on merge conflict or QA failure, print reason + retry command, and wait for user decision;
   - after successful push, mark task state merge/publish fields and write `MERGE_MAIN` + `PUSH_MAIN` to runtime-history `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`.

4. Deploy semantic command:
   - map semantic deploy request to `npm run deploy:agent` (optionally `--from-step/--to-step` for resume);
   - before deploy steps, run local source preflight: allow only branch `main`, require clean working tree (`git status --porcelain` empty), run `git fetch origin main`, and require `HEAD == origin/main`; if preflight fails, stop before rollout and print sync command;
   - execute deploy steps strictly in order `1 -> 2` with automatic transition on success;
   - production DB schema updates are manual-only and must run through `db:prod:*` commands; deploy conveyor must not auto-apply migrations;
   - if deploy is blocked by pending DB migrations, before proposing/applying `db:prod:migrate` provide mandatory migration triage in response: pending ids, creation commit + exact date per id, migration changes (DDL/DML + target tables/columns), functional impact/risk, explicit recommendation (`применять`/`не применять`) and next command;
   - after migration decision/action, run and report `npm run db:prod:status` (pending count) before returning to deploy;
   - local deploy playbook `Docs/Инструкция по деплою проекта _Gantt-bb_.md` is local-only and must stay ignored by git (do not `git add -f` / do not push this file);
   - for step `1` run backend server update in order (`git pull` -> migration preflight status check -> `docker compose down/up -d` -> health checks);
   - for step `2` run frontend update in order (`npm run build` -> `rsync` -> frontend availability check);
   - if any step fails, stop immediately, print failed step + reason + resume command, and wait for user decision;
   - if no errors, report success per step and continue automatically to next step.

## QA Requirements

For tasks with a plan file, each plan must include:

- Automated checks to run (tests/lint/build as applicable).
- Manual verification steps.
- Expected outcomes for each check.
- Actual results captured during execution.
- For implementation tasks, run deterministic gate `npm run qa:agent` before completion.
- For any code-changing task, a full `npm run qa:agent` pass is mandatory before status `done`, commit, finish, merge, or publish.
- Manual preview/smoke checks supplement `npm run qa:agent` and must not replace it.
- For any user-visible UI behavior change or UI bugfix, a live browser oracle is mandatory before status `done`: open the real interface through task-scoped preview or isolated Playwright, perform the relevant user flow, check visible result plus console/runtime errors, and iterate until the browser evidence passes. This applies especially to drawer, popup, modal, calendar, date-transfer, navigation, visibility, and interaction-layer changes.
- Inside `qa:agent`, lint recovery order is fixed: `lint` -> `lint:fix:changed` -> `lint`; if the re-check still fails, stop and fix manually instead of continuing to later stages or reporting success.
- Lint warnings remain visible in output, but only lint errors block the deterministic gate.
- Before/inside `qa:agent`, run dependency preflight: if required `node_modules/*` executables are missing, auto-run `npm ci` and continue QA; fail only if dependency recovery did not succeed.
- In fresh task worktrees, do not assume `qa:agent` is the first dependency-aware entrypoint: `task:start` must bootstrap root+backend deps via the same shared preflight, and manual targeted vitest reruns must use `npm run task:test -- ...` so missing `node_modules` are recovered before failure classification.
- Если в ходе QA были созданы временные тестовые проекты/задачи/фикстуры, обязательно удалить их в конце проверки (подчистка БД) и зафиксировать результат cleanup в QA-логах.
- `qa:smoke:pr` и `qa:e2e:nightly` должны выполняться только через изолированный runner на временной копии SQLite (`tmp/qa-db-runs/*`), не на рабочей `backend/data/gantt-bb.sqlite`.
- Изолированный local Playwright runner обязан изолировать не только порты и SQLite, но и frontend build-artifacts: использовать отдельный Next `distDir` для smoke/nightly run; общий `.next/dev/lock` считается QA infra blocker, а не допустимым smoke-результатом.
- Любой прямой local Playwright run, создающий QA-сущности, должен завершаться fail-fast без `QA_E2E_DB_PATH`; обход isolated DB через рабочую локальную SQLite запрещен.
- В UI e2e каждый тест обязан создавать отдельный fresh QA-проект; fallback на существующие пользовательские проекты запрещен.
- Ошибка cleanup временного QA-проекта считается блокирующим QA-fail (нельзя завершать проверку статусом PASS).
- Продовые UI CRUD-проверки разрешены только вручную через `qa:smoke:prod -- --base-url <url>`; автозапуск в PR/nightly/task-conveyor запрещен.
- Продовый smoke обязан работать только внутри нового QA-managed проекта, созданного в текущем запуске через API с уникальными QA-prefixed `id`/именем; трогать существующие продовые проекты/задачи/данные запрещено.
- Для `qa:smoke:prod` запрещены массовые pre-run/post-run cleanup sweep по продовым данным; cleanup может удалять только `projectId`, явно созданные и записанные текущим запуском smoke.
- В `task:qa:agent` после PASS `qa:agent` обязателен условный запуск `qa:smoke:pr` по diff-зонам `ui/api/projects/state`; падение smoke блокирует `QA_CHECKPOINT` и подготовку preview.
- Для любых user-visible UI-изменений перед финальным статусом обязателен live browser smoke: либо изолированный Playwright с релевантным сценарием, либо проверка через in-app/manual browser на живом preview с явно записанным результатом. Для drawer/popup/modal/calendar/date-transfer flows нужно проверить видимость слоя, кликабельность, focus/close behavior, отсутствие console/runtime errors и фактическое изменение UI/state. HTTP reachability, code-reading и только `qa:agent` для таких задач недостаточны.
- Вести реестр baseline-исключений в `Docs/qa-baseline.md`; любые новые исключения фиксировать отдельным diff.
- В `Docs/qa-implementation-log.md` отдельно фиксировать изменения baseline-долга (`baseline debt changes`).
- `qa:pr` допустим как усиленный QA-профиль по отдельному запросу, но не является обязательным этапом chat-conveyor.
- Для nightly-gate запускать `qa:e2e:nightly` c trace/video/screenshot артефактами.
- Update `Docs/qa-implementation-log.md` with stage/commit history, failures, fixes, and rollback notes.
- For bugfix tasks without planning mode, capture equivalent QA evidence in task output and in `Docs/qa-implementation-log.md`.

## Codex Code Review Severity Policy (Mandatory)

Use this policy when configuring Codex code review and when defining what should count as a high-priority issue in `AGENTS.md`.

- High-priority issues for this repository are limited to:
  - user-visible regressions in `ui`, `api`, or `core` flows;
  - API contract breaks or route parity regressions (`/api/*` vs `/gant/api/*`);
  - SQLite data loss, corruption, unsafe migration behavior, or persistence regressions;
  - missing cleanup or non-isolated QA fixtures/projects that make QA results unreliable;
  - security defects in GitHub Actions, secrets handling, dependencies, CORS, or production config;
  - flaky, non-deterministic, or environment-leaking QA/CI behavior that can invalidate PR gates.
- Non-high-priority findings must stay concise and should not spam PRs:
  - style-only, naming-only, formatting-only, and comment-only suggestions;
  - low-signal refactor ideas without a concrete correctness, reliability, or security impact;
  - optional polish/nit feedback that does not change release risk.
- When Codex review finds no high-priority issue, prefer a short no-findings response over multiple low-value comments.

## TRIZ Escalation Protocol (Mandatory)

- Canonical TRIZ knowledge for this repo is stored in:
  - `research/triz/knowledge-pack.md`
  - `research/triz/agent-prompt-v2.md`
  - `research/triz/case-library.md`
- Before finalizing complex fixes/refactors, run history scan across:
  - `plans/*`
  - `Docs/qa-implementation-log.md`
  - `Docs/change-ledger.md` (via `task:ledger` if needed)
- TRIZ analysis becomes mandatory when at least one trigger fires:
  - `qa_repeat_stage`: same failing QA stage repeats >=2 attempts in a row;
  - `qa_chunk_exhausted`: 3-attempt QA chunk is fully exhausted;
  - `cross_module_conflict`: changed files affect >=2 zones from `ui/api/core`;
  - `historical_recurrence`: at least one relevant historical fix/plan is found.
- Conveyor must record TRIZ trigger evidence in:
  - runtime-history `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson` (`TRIZ_TRIGGER`)
  - `Docs/triz-usage-log.md`
- If an explicit TRIZ solution is provided, conveyor should record:
  - `TRIZ_APPLIED` in runtime-history `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`
  - detailed note in `Docs/triz-usage-log.md`
- TRIZ-блок в ответе фиксируется один раз при финальном завершении задачи (не дублировать в commit message и промежуточных commit-отчётах):
  - `TRIZ-вклад: применено | не применялось`
  - `Противоречие`
  - `Какие принципы/подходы использованы`
  - `Что конкретно устранено`
  - `Fallback/долг`
- If TRIZ is not used, explicitly write:
  - `не применялось (триггер не сработал)`

## Repository Commands (Reference)

- `npm run dev`: start frontend dev server.
- `npm run dev:all`: run frontend + backend dev servers together.
- `npm run backend:dev`: run backend dev server only.
- `npm run backend:start`: start backend server in start mode.
- `npm run lint` / `npm run lint:fix`: run eslint (optionally auto-fix).
- `npm run lint:fix:changed`: auto-fix only changed lintable files.
- `npm run typecheck`: run TypeScript typecheck.
- `npm test`: run vitest once.
- `npm run build`: run Next.js production build.
- `npm run qa:agent`: deterministic QA gate (lint -> lint:fix -> lint re-check -> typecheck -> test -> build).
- `npm run qa:smoke:pr`: обязательный PR smoke (Playwright, критичный пользовательский путь) на изолированной копии SQLite.
- `npm run qa:e2e:nightly`: расширенный nightly E2E (Playwright) на изолированной копии SQLite.
- `npm run qa:smoke:prod -- --base-url <url>`: ручной продовый smoke `create/open/save/archive/delete` только в QA-managed проекте текущего запуска, с уникальными QA-prefixed данными и обязательным точечным cleanup по текущему run-registry.
- `npm run qa:cleanup -- --base-url <url> [--include-legacy] [--dry-run]`: sweep orphaned QA-проектов через API; для локальной разработки по умолчанию использует `http://127.0.0.1:3000/gant` и backend `:4000`.
- `npm run qa:contracts`: проверка паритета `/api/*` и `/gant/api/*`.
- `npm run qa:security`: secret scan + `npm audit --omit=dev --audit-level=high`.
- `npm run qa:coverage:critical`: порог покрытия 70% для критичных модулей.
- `npm run qa:perf:critical`: guard по деградации производительности >20% от baseline.
- `npm run qa:pr`: полный PR-пайплайн (`qa:agent` + все обязательные QA-контуры).
- `npm run qa:nightly`: nightly-пайплайн (full e2e + contracts/security/coverage/perf).
- `npm run deploy:agent`: stepwise deploy conveyor (`1: backend` -> `2: frontend`) with preflight (`main` clean+synced with `origin/main`), stop-on-error, and resume from failed step.
- `npm run quality:gate`: alias for `qa:agent`.
- `npm run task:test -- [vitest args]`: targeted vitest wrapper for fresh `codex/*` worktrees; runs shared root/backend dependency preflight before delegating to `npm test`.
- `npm run task:qa:agent`: `qa:agent` wrapper that stores QA checkpoint (`qaLastPassSha`/`qaLastPassAt`) and prepares a task-scoped local preview checkpoint (`previewPreparedSha` + runtime URLs + dedicated ports/distDir) for current `codex/*` task state; при релевантном `ui/api/projects/state` diff дополнительно запускает `qa:smoke:pr` и блокирует checkpoint при FAIL.
- `npm run task:merge:main`: fallback merge+publish command for completed `codex/*` task branch (`fetch/pull -> merge -> qa:agent -> push origin main`).
- `npm run task:db:promote-local -- --task-id <id>|--from-path <path> [--dry-run] [--yes]`: manual local DB promote (`worktree -> local main`) with lock/backup/integrity-check/rollback.
- `npm run db:prod:status`: manual prod DB migration status check (no schema changes).
- `npm run db:prod:backup -- --label <release-tag>`: manual prod DB backup.
- `npm run db:prod:migrate -- --label <release-tag>`: manual prod DB migration with backup/verify/rollback flow.
- `npm run db:prod:restore -- --backup <backup-file>`: manual prod DB restore from backup.
- `npm run task:history -- tail --lines N [--source runtime|docs]`: show recent task pipeline events (default source: runtime).
- `npm run task:history -- sync [--task-id <id>] [--dry-run]`: build/update `Docs/task-history.md` snapshot from runtime-history.
- `npm run task:ledger -- rebuild --include-wip --write-docs`: rebuild unified change ledger index + docs snapshot.
- `npm run task:ledger -- list --limit N`: list change ledger entries with filters.
- `npm run task:ledger -- stable --limit N`: list stable versions (`main + билд прошел`).
- `npm run task:ledger -- show --commit <sha>|--task <id>|--plan <file>`: show detailed ledger entry (`--patch` for full diff).
- `npm run linear:agent:setup`: validate local Linear API access, team/status names, and trigger label without printing secrets.
- `npm run linear:agent:once`: run one local Linear polling/dispatch cycle for `agent-ready` issues; v1 stops at review handoff.
- `npm run linear:agent:watch`: run the local Linear polling daemon with bounded concurrency (`1` by default).
- `npm run linear:agent:status`: show local Linear orchestration run/lock records from `.git/codex-task-pipeline/linear/`.
- `npm run task:operational-docs:capture`: extract append-only operational-doc deltas from the current task worktree into runtime artifacts and normalize shared snapshots out of the task diff before commit.
- `npm run task:operational-docs:migrate -- --task-id <id>|--branch <codex/*>`: normalize an existing task branch by moving legacy shared operational-doc edits into runtime artifacts via a follow-up commit.
- `npm run task:finish:core -- --decision retry`: continue finish flow after retryable QA chunk decision.
- `npm run task:finish:core -- --publish-main retry`: resume failed `origin/main` publish stage after local merge/qa in main worktree.
- `npm run task:finish:core -- --cleanup yes|no`: confirm cleanup after merge + publish (`codex/* -> local main -> origin/main`).

## Commit Message Rules (Mandatory)

- Commit message format: `Ver. <version> <type> <description> | <qa-result>`.
- `<version>`: start the post-MVP line at `4.00`; after that, take the latest `Ver.` commit version and add `0.01`.
- `<type>`: one of `feat:`, `fix:`, `docs:`, `refactor:`.
- `<description>`: concise English description of completed change.
- `<qa-result>`: `билд прошел` or `билд не прошел`.
- TRIZ-сводка не включается в commit message (она дается один раз в финальном ответе по задаче).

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
4. Class-level analysis:
   - Define the defect class (what broader family of failures this bug belongs to).
   - State the broken invariant explicitly.
   - Identify the shared seam/helper/boundary where the class should be fixed systemically.
4. Test-first:
   - Add a failing test that reproduces the issue when practical.
   - If not practical, explain why in bugfix notes (plan file optional).
5. Fix strategy:
   - Choose the lowest-risk systemic fix that removes the class cause, not only the visible symptom.
   - State explicit non-goals to avoid unintended refactors.
   - If a local-only patch is chosen, add an explicit `Exception` note with reason, risk, rollback, and debt-removal plan.
6. QA matrix:
   - Verify bug scenario, happy path, edge cases, and nearby regression risks.
   - For systemic fixes, include the reported case, at least 2 adjacent variants, and 1 same-class case with a different input shape.
7. Rollout and rollback:
   - Define safe rollout approach.
   - Define rollback steps if behavior degrades.
8. Done criteria:
   - Reproduction steps no longer fail.
   - Relevant tests pass.
   - QA results are recorded.
   - Changed files are listed in task output (and in plan, if used).
   - The defect class, invariant, and reusable guard are documented.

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

## Shared Starter Baseline Rules

- `starter.project-intake.mission-vision-project-level`: В Project Intake миссия должна отвечать: кому проект помогает, какой результат даёт и через что; видение должно описывать желаемое будущее и роль проекта в нём. Миссия и видение пишутся только на уровне проекта, а не для отдельных задач.
- `starter.project-intake.hypothesis-decisions-not-approved`: Пока проект находится на этапе проверки гипотезы, нельзя считать утверждёнными архитектуру, технологии, способ запуска, коммерческую модель, зоны ответственности и важные продуктовые возможности. Эти решения становятся правилами проекта только после явного согласования в Project Intake, product charter или roadmap.
- `starter.project-bootstrap.conversational-command`: Если пользователь пишет `стартуем новый проект`, `запусти новый проект`, `проведи bootstrap нового проекта` или сообщает, что скопировал starter в новый репозиторий, ассистент запускает `starter-project-bootstrap`: создаёт отдельную рабочую папку из чистого `main`, подключает skills из starter, проводит Project Intake и не начинает разработку функций до согласования intake. Если для `skills:link` нужно заменить конфликтующие локальные skills, ассистент отдельно запрашивает явное согласие владельца.
- `starter.reports.multi-source-labels`: Если отчёт или дайджест собирает данные из разных источников, каждая запись должна явно показывать свой источник. Конкретные каналы проекта, например Telegram или Gmail, остаются в проекте-источнике.
- `starter.project-intake.post-publish-local-actions`: Если конкретному проекту нужны действия после публикации, например перезапуск локальных агентов или сервисов, способ выполнения нужно согласовать в Project Intake этого проекта. Starter не зашивает продуктовые агенты, локальные команды и настройки конкретной среды в общую основу.
- `starter.rule-sync.owner-report-decision-format`: Rule-sync report должен сохранять человекочитаемый Markdown в ignored `runtime/rule-sync/reports/` и группировать разбор по проектам: похожие находки внутри проекта объединяются в одно предложение; для каждой группы простыми словами показывать, что нашли, есть ли дубли, почему это полезно starter, точный текст правила для starter, как убрать лишние детали, куда может лечь правило и по каким ids проверить источник. Нижние decision-блоки `Кандидаты на импорт` и `Требует ручной проверки` должны быть самодостаточными: их можно читать без верхнего разбора, а пункты должны содержать `**Точный текст для starter:**`, `**Что Codex проверяет сам:**`, `**Моё предложение:**` и `**Что ожидается от владельца:**`. Если Codex может read-only проверить источник, он делает self-check сам и пишет конкретную рекомендацию, а не просит владельца искать фрагменты вручную.
- `starter.rule-share.blocked-rules-codex-self-check`: Rule-share report не должен перекладывать read-only проверку partial/blocked rules на владельца. Для `blockedRules` в ready-проекте Codex сначала проверяет target files сам и пишет конкретную рекомендацию: уже покрыто, добавить как написано, добавить с адаптацией или не добавлять; владелец только согласует рекомендацию или снимает настоящий blocker.
- `starter.rule-sync.import-logs-as-evidence`: Rule-sync import использует QA/TRIZ logs только как evidence: перед импортом candidate нужно переписать в portable starter invariant, сохранить source traceability и убрать source-project symptoms, branch names, task ids and domain details from rule text.
- `starter.governance.owner-facing-plain-language`: Owner-facing reports должны сначала объяснять смысл, решение и следующий шаг понятным языком; raw ids, commits, task ids, snippets and file lists допустимы только как traceability.
- `starter.qa.deterministic-evidence-required`: Для любого code-changing task доказательством корректности считаются только детерминированные проверки. После каждого логического change batch нужно прогонять хотя бы одну релевантную deterministic check.
- `starter.project-intake.capability-decisions-portable`: Capability decisions в Project Intake заполняются only-if-applicable и не должны превращать starter core в provider-specific или stack-specific baseline. Auth, payments, credits, analytics/consent, i18n, async jobs, API documentation, service layout и runtime-specific rules выбираются downstream owner'ом через adapters/profiles.
- `starter.project-intake.unknown-root-technology-echo-test`: Если новый downstream-продукт, product spec или capability зависит от неизвестной корневой технологии, интеграции, provider, runtime, agent surface, bot/channel, worker или внешнего API, feature/refactor/behavior-change реализация в этой зоне начинается только после изолированного echo-test evidence или зафиксированного blocker.
- `starter.agent.contract-challenge`: Если буквальная инструкция пользователя ослабляет product charter, safety, privacy, governance, QA или уже принятый рабочий контракт проекта, согласие пользователя не является достаточным основанием для выполнения. Ассистент должен назвать конкретный конфликт, предложить ближайший вариант, который сохраняет цель пользователя и контракт проекта, и продолжать только по согласованному безопасному варианту.
- `starter.conveyor.dirty-source-blocker-report`: Если `task:start`, `task:finish:core`, `task:merge:main` или `release:local` блокируются dirty `main`/source tree, ассистент сначала сам собирает read-only blocker report: конкретные файлы, тип изменения, tracked/untracked статус, вероятное происхождение по history/diff/name-status, связь с текущей task branch, риск для текущей работы и recommended safe path. Нельзя перекладывать первичный разбор dirty tree на владельца.
- `starter.qa.ui-browser-oracle`: Для user-visible UI behavior change или UI bugfix ассистент должен до реализации определить browser oracle: точный пользовательский сценарий, ожидаемый видимый результат, релевантные данные/состояния, признаки сбоя и console/runtime status. Перед завершением нужно проверить реальный интерфейс доступным browser-инструментом. Если browser verification падает и агент может это воспроизвести, он диагностирует, исправляет, повторяет deterministic checks и снова прогоняет browser oracle, а не просит владельца искать UI-ошибки вручную.
- `starter.conveyor.task-slug-readable`: `task:start` branch/worktree slug должен строиться из фактического title; non-ASCII title получает readable ASCII slug (например, `ЭХО` -> `echo`), а fallback `task` допустим только если title не содержит осмысленных букв или цифр.
- `starter.project-intake.full-gate-before-feature-work`: Новый downstream-проект сначала проходит Project Intake Gate: миссия, видение, цель, целевая аудитория, `JTBD`, продуктовые ограничения, сценарии использования, метрики успеха, границы core/adapters/profiles, stack/runtime choices, echo-testing для unknown root technology, integration/review path, QA/release choices, agent/eval ownership, source-of-truth files, rules/memory ownership и applicable capability decisions должны быть заполнены и явно согласованы owner'ом до первой feature/refactor/behavior-change реализации в соответствующей зоне.
- `starter.project-intake.integration-review-path`: Integration / review path в Project Intake фиксирует, как изменения попадают в основной проект: managed task conveyor, Pull Request review или hybrid. Pull Request review является явным owner/team choice для risky, broad, external-review или team-review работы и не должен обходить deterministic QA, source-of-truth governance, task finish и merge gates.
- `starter.skills.generated-trees-not-core`: Generated skill trees (`.agents/skills`, `.claude/skills`, `.cursor/skills`) считаются profile/tool output; starter импортирует только reusable source policy или repo-owned skills under `skills/`, а не bulk generated trees.

## Shared Starter Baseline Rules — synced 2026-05-18

- `starter.rule-sync.processed-report-ledger`: В конце работы `starter-rule-import` обработанный report отмечается в ignored `runtime/rule-sync/processed-reports.md` одной короткой append-only строкой: `YYYY-MM-DD | runtime/rule-sync/reports/<file>.md | status=<processed|partial|blocked> | next=<none|short next step>`. Последующие import runs пропускают processed reports по умолчанию, если owner явно не просит открыть конкретный отчёт; ledger не должен дублировать candidate ids, source snippets, approval JSON или QA evidence.
- `starter.rule-share.project-selection-first`: При запуске `starter-rule-share` первым owner-facing шагом должен быть выбор проектов для текущего переноса: Codex показывает полный обнаруженный список кандидатов, явно отмечает include/exclude/blocked/source-only рекомендации, получает подтверждение владельца по exact project set и только после этого запускает `rule-share:scan`, `rule-share:apply-plan`, downstream `task:start` или guarded one-run. Если окно выбора недоступно, Codex задаёт вопрос в чате и останавливается; нельзя молча трактовать “all ready projects”, прошлый approval JSON или standing approval как подтверждение текущего интерактивного запуска.
- `starter.publish-profile.result-evidence`: Если downstream-проект добавляет свой профиль публикации, завершение задачи, которое затрагивает этот профиль, должно явно сообщать владельцу: что пытались опубликовать, куда это должно попасть, было ли действие выполнено или пропущено, какой результат вернула площадка публикации, и прошла ли короткая проверка доступности или видимого результата, если её можно выполнить. Сам факт отправки изменений в основной проект не считается доказательством, что публикация уже завершилась. Названия площадок, команды и ссылки конкретного проекта остаются в его профиле, а не в starter core.
- `starter.data.external-generated-verification`: Если downstream-проект использует внешний, исследовательский или сгенерированный набор данных в пользовательском результате, перед использованием нужно зафиксировать источник, степень проверки, известные ограничения и воспроизводимую проверку, которая подтверждает пригодность данных для выбранного сценария. Если данные проверены частично или с ограничениями, это должно быть видно в продукте или отчёте там, где пользователь может принять решение на основе этих данных. Неполностью проверенные данные нельзя показывать как точный факт, единственно верный ответ или лучшую рекомендацию. Конкретные источники, форматы данных и способы проверки остаются в downstream-проекте.
- `starter.skills.source-link-flow`: Reusable shared skills хранятся в repo `skills/` и подключаются в `$CODEX_HOME/skills` только через безопасный link flow. Downstream-проекты могут подключать starter как versioned source и линковать skills через `skills-manage.mjs --source <skills-root>`. `.system`, plugin-managed, product-specific skills и generated skill trees (`.agents/skills`, `.claude/skills`, `.cursor/skills`) не импортируются в starter core через bulk-copy.
- `starter.rule-import.full-question-before-choice`: `starter-rule-import` должен перед каждым owner choice сначала показать полный owner-facing блок: `Статус сейчас`, `Проект-источник`, `Суть`, `Job Story`, `Что меняется в starter`, `**Точный текст для starter:**`, `**Моё предложение:**` и `Traceability`; только после этого можно показывать варианты решения. Если владелец пишет, что вопрос непонятен, агент останавливает последовательность, заново раскрывает пункт в этом полном формате и продолжает только после понятного решения.
- `starter.product-charter.project-identity-unique`: Product charter каждого проекта уникален: mission, vision, goal, target audience, `JTBD`, product constraints and success criteria нельзя импортировать, шарить или подменять из другого проекта. `starter-rule-import` и `starter-rule-share` могут переносить только отдельные approved reusable governance blocks; если такой блок должен жить в product charter, он добавляется как отдельный project-local block/guard и формулируется для конкретного проекта без замены charter identity.
- `starter.context.concise-responses`: Ответы агента должны быть короткими и по делу; подробности добавляются только когда они нужны для решения, проверки, owner decision или safety.
- `starter.context.english-progress-russian-final`: Короткие промежуточные progress updates агента можно писать на English для token hygiene; финальные ответы пользователю, plans, operator-facing docs, governance docs и product-facing decisions остаются на русском. Owner approval questions допускаются на русском.
- `starter.agent.read-only-subagent-summary`: Для больших read-only анализов, ревью и независимых проверок можно использовать субагентов, когда текущая платформа и рабочий контракт это разрешают. Главный чат получает structured summary: findings, risks, checked files/sources, recommended next step. Субагенты не принимают product decisions за owner'а и не мутируют shared files без отдельного write scope.
- `starter.context.markdown-first-inputs`: Входные текстовые материалы по умолчанию переводятся или сохраняются как Markdown/plain text, если задача не про layout fidelity. PDF, DOCX, HTML и другие шумные форматы используются напрямую только когда формат, layout или визуальная fidelity являются частью результата.
