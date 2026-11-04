# Project Context

## Repository Layout

- Repository root: this folder contains app code and governance files (`AGENTS.md`, `plans/`, `CODEX_MEMORY.md`, `.memory-bank/`).

## Tech Stack

- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS.
- Backend: Node.js, Express, better-sqlite3.
- Database: SQLite (default file: `backend/data/gantt-bb.sqlite`).
- Tests: Vitest.

## Source Of Truth

- Product mission, JTBD, scope, and product invariants: `.memory-bank/product-charter.md`.
- Feature planning and approval boundary: `AGENTS.md`, `plans/_feature_template.md`, `plans/_template.md`, `.memory-bank/eval-specs/product-feature-planning.md`.
- Structured access and UI-fallback policy: `.memory-bank/connection-access-policy.md`.
- Codex operating practices adapted from OpenAI guidance: `.memory-bank/codex-operating-playbook.md`.
- Product architecture and flows: `ARCHITECTURE.md`.
- Brand and UI styling constraints: `Brandbook/`.
- Domain/research references: `research/`.
- TRIZ knowledge pack for agent/conveyor: `research/triz/knowledge-pack.md`, `research/triz/agent-prompt-v2.md`, `research/triz/unified-practical-toolkit.md`, `research/triz/case-library.md`.
- TRIZ execution log: `Docs/triz-usage-log.md`.

## Common Commands (run in repository root)

- `npm run task:continue -- --title "<связанное исправление>" [--task-id <published-id>] [--preflight-json]`: новый immutable cycle в прежней clean managed папке без нового чата; source/QA/runtime/cleanup gates описаны в `workspace-cycles.md`.

- Install: `npm ci`
- Frontend dev: `npm run dev`
- Backend dev: `npm run backend:dev`
- Full stack dev: `npm run dev:all`
- Tests: `npm test`
- Lint: `npm run lint`
- Build: `npm run build`
- PR smoke UI (isolated DB): `npm run qa:smoke:pr`
- Nightly UI E2E (isolated DB): `npm run qa:e2e:nightly`
- Prod UI smoke (manual-only): `npm run qa:smoke:prod -- --base-url <url>`
- QA orphan cleanup sweep: `npm run qa:cleanup -- --base-url <url> [--include-legacy] [--dry-run]`
- Deploy conveyor: every deploy request uses `$gantt-local-deploy` by default and always builds locally without GitHub Actions/Artifacts; pass its verified archive to `npm run deploy:agent`, which seals a full previous-release rollback point, then activates exact-SHA backend and versioned frontend; resume requires exact `--release-id`.
- Release operations: `deploy:prepare|status|bootstrap|rollback|retention|hold`; bootstrap/rollback/retention/hold mutations require exact digest-bound confirmation.
- Legacy task-state reconciliation: `npm run task:reconcile:legacy -- --task-id <id> --manifest <ignored-exact-sha.json> --cleanup 1`
- Successor proof refresh: `npm run task:refresh:successor -- --task-id <id> --manifest <ignored-exact-sha.json> --cleanup 1`
- Time Doctor activation preview/apply/status: `npm run timedoctor:companion:install [-- --yes]` / `npm run timedoctor:companion:status`
- Full local auth + personal Time Doctor runtime: `npm run dev:full -- --auth-env <private-mode-600-env> [--frontend-port <port> --backend-port <port>]`; it binds to loopback, allocates task-scoped ports by default, and derives a stable local-only Time Doctor key from `AUTH_SESSION_SECRET` only when no explicit key is provisioned.
- Conveyor start: `npm run task:start -- --title "<task title>"`
- Conveyor targeted tests: `npm run task:test -- [vitest args]`
- Conveyor QA checkpoint: `npm run task:qa:agent`
- Conveyor finish: `npm run task:finish:core`
- Conveyor operational-doc capture: `npm run task:operational-docs:capture`
- Conveyor merge to main: `npm run task:merge:main [-- --task-id <id>|--branch <codex/*>]`
- Conveyor operational-doc migration for legacy branches: `npm run task:operational-docs:migrate -- --task-id <id>|--branch <codex/*>`
- Local DB promote (task worktree -> local main): `npm run task:db:promote-local -- --task-id <id>|--from-path <path> [--dry-run] [--yes]`
- Prod DB status/backup/migrate/space/compact: immutable-image commands under one production lock; direct `db:prod:restore` is blocked and full DB restore belongs to confirmed release rollback.
- Conveyor history (runtime by default): `npm run task:history -- tail --lines 80 [--source runtime|docs]`
- Conveyor history snapshot sync: `npm run task:history -- sync [--task-id <id>] [--dry-run]`
- Change ledger rebuild: `npm run task:ledger -- rebuild --include-wip --write-docs`
- Change ledger list: `npm run task:ledger -- list --limit 30`
- Stable versions: `npm run task:ledger -- stable --limit 10`
- Change ledger entry details: `npm run task:ledger -- show --commit <sha>|--task <id>|--plan <file>`
- Linear agent setup: `npm run linear:agent:setup` validates local Linear API access, team/status names, and trigger label.
- Linear agent one-shot: `npm run linear:agent:once` runs one polling/dispatch cycle for issues labeled `agent-ready`.
- Linear agent daemon: `npm run linear:agent:watch` polls Linear on the configured interval with v1 concurrency `1`.
- Linear agent local status: `npm run linear:agent:status` prints local run/lock records from `.git/codex-task-pipeline/linear/`.
- Note: `task:start` opens the exact managed workspace and records staged handoff fields. `$worktree-create` uses `--open-only`; only exact persisted `cwd + first_user_message` read-back proves a sent turn.
- Note: `task:start` builds and stores a Goal Seed by default. The effective seed starts with `/goal` and includes source-of-truth files, `Definition of Done`, impact zone, safety boundaries, checks, UI/governance rules and stop conditions. A deep-link prompt is only a composer draft; only exact persisted `cwd + first_user_message` read-back proves a sent turn. Use `--no-goal-seed` only for explicit raw fallback.
- Note: managed task worktrees live under `~/.codex/worktrees/<taskId>/<project>-<task-slug>` so Codex Desktop shows a visually distinct workspace name per task.
- Note: local `main` is protected for routine work. Unless the user explicitly permits a direct `main` mutation for the exact task, create/use a separate managed worktree on a `codex/*` branch for implementation, bugfix, refactor, docs, and governance changes.
- Note: `task:start` also bootstraps `backend/data/gantt-bb.sqlite` in a new worktree by copying DB from local `main` worktree (fallback to current repo root DB; disable via `--no-copy-main-db`).
- Note: `task:start` now requires a clean source worktree; if local changes remain or `--allow-dirty` is supplied, it stops before branch/worktree creation and prints staged/unstaged/untracked diagnostics plus safe next-step commands (`git diff`, commit current work, or `git stash -u`).
- Note: `task:start` also bootstraps root/backend dependencies in a new worktree through shared dependency preflight, records bootstrap status in task state/runtime-history, and surfaces explicit failure diagnostics if `npm ci` / `npm --prefix backend ci` recovery does not succeed.
- Note: `npm run qa:agent` is the default completion gate for non-runtime tasks. Use `task:qa:agent` only when conveyor checkpointing or frontend/backend preview evidence is relevant; when used, it prepares local preview checkpoint (`previewPreparedSha` + runtime frontend/backend URLs) through a task-scoped dev runtime with dedicated frontend/backend ports and isolated Next `distDir`.
- Note: `task:test` is the canonical targeted vitest entrypoint for fresh task worktrees; it runs the same root/backend dependency preflight before delegating to `npm test`.
- Note: local Playwright QA uses isolated SQLite copies in `tmp/qa-db-runs/*`; fresh QA project is created per test and cleanup failure is blocking.
- Note: local Playwright flows that would mutate QA data without `QA_E2E_DB_PATH` now fail fast instead of touching working SQLite.
- Note: `task:qa:agent` conditionally runs `qa:smoke:pr` for relevant `ui/api/projects/state` diffs and blocks checkpoint on smoke failure.
- Note: preview is a pre-finish review step only for tasks that need frontend/backend/UI/API runtime evidence. Completion replies for governance, ops, docs, scripts-only, tests-only, and other non-runtime tasks must omit the `Preview готов:` block and report deterministic QA evidence instead; `task:finish:core` itself no longer asks for `--preview ok|skip`.
- Note: conveyor events are written to runtime log `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`; `Docs/task-history.md` is a single-writer snapshot generated on local `main` during publish, not in task branch before commit.
- Note: routine task updates to `Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`, and append-only `CODEX_MEMORY.md` sections are now captured into runtime artifacts under `$(git rev-parse --git-common-dir)/codex-task-pipeline/artifacts/<taskId>/` before task commit and synced back only on local `main` publish.
- Note: if `origin/main` publish fails in finish flow, resume with `npm run task:finish:core -- --publish-main retry`; this is publish-only resume.
- Note: `task:finish:core -- --cleanup yes` removes the local worktree, deletes the local task branch, prunes the current managed task container under `~/.codex/worktrees/<taskId>/` when it is empty or metadata-only (`.DS_Store`, AppleDouble, etc.), and also sweeps other orphan empty managed task-id directories under `~/.codex/worktrees/` without touching non-empty or non-managed folders.
- Note: before any real publish-merge into local `main`, the conveyor now runs a non-mutating `git merge-tree --write-tree --name-only --no-messages` preflight and stops early on code/`CODEX_MEMORY` conflicts; generated docs and legacy `tsconfig.json` preview-path conflicts that collapse to the shared `preview-*` wildcard can proceed into the auto-resolve path.
- Note: `task:finish:core -- --publish-main retry` and `task:merge:main` are reentrant for already-started merges in local `main`: when `MERGE_HEAD` belongs to the current task and only auto-resolvable docs/legacy-preview-tsconfig or no unresolved paths remain, the conveyor finishes the merge with `git commit --no-edit` and continues instead of requiring manual merge completion.
- Note: `task:merge:main` is fallback merge+publish command (`fetch/pull -> merge -> qa:agent -> sync operational artifacts -> [auto-commit tracked changes if any] -> push origin/main`) and must run from local `main`; generated docs and legacy preview-path `tsconfig.json` conflicts are auto-resolved on the shared seam, while governance/code conflicts stay blocking.
- Note: `deploy:agent` performs rollback-point prepare plus backend/frontend rollout, without git push or DB auto-migrations. SQLite hot backup lives outside the runtime volume under `/srv/gant/rollback`; this is deploy rollback, not off-host disaster recovery.
- Note: outbound starter baseline sharing is handled by `starter-rule-share`; imports into GanttBB must use managed task worktrees, preserve product-specific charter/docs/rules and SQLite/runtime state, and finish with deterministic QA evidence.
- Note: Linear orchestration v1 is a local polling control plane over the existing task conveyor. It may create `codex/*` worktrees and run Codex/`task:qa:agent`, but it must stop at review handoff and must not auto-create PRs, merge to `main`, deploy, or apply DB migrations.
- Note: Linear orchestration uses `LINEAR_API_KEY` and optional ignored `.codex/linear-orchestrator.local.json`; real tokens/team ids are local secrets and must not be committed or printed.
- BMAD installation is versioned in `_bmad/`, while generated BMAD artifacts must stay in worktree-local `_bmad-output/` and remain uncommitted.
- BMAD project context for this repo is this file itself: `.memory-bank/project-context.md`.
- When using BMAD in this repo, always pair this file with `AGENTS.md`, `.memory-bank/index.md`, relevant memory files, and `CODEX_MEMORY.md`; BMAD must not bypass the existing task conveyor or QA gates.
- Recommended BMAD routing: use `bmad-help` to orient, `bmad-quick-dev` for small scoped changes, and PRD/architecture/story workflows for multi-module or architecture-impacting work.
- BMAD Quick Dev implementation notes belong inside the active spec file under `## Implementation Notes`; use them only for decisions outside the approved spec, not for progress, QA output, file lists, or separate `implementation-notes.*` artifacts.
- Final shared plans still belong in `plans/` (Russian only) or committed repo docs, not in `_bmad-output/`.
- Feature-level product plans may contain multiple justified Job Stories and are the only routine owner plan-approval surface. After product approval, BMAD/technical specs and one-Job-Story task plans are agent-owned execution artifacts; material product drift returns to the owner, ordinary technical changes do not.

## Environment Notes

- Deploy/release/`db:prod:*` share the private Ed25519 default `~/.ssh/gantt-bb-deploy-ed25519-20261103` through `scripts/deploy-agent.mjs:resolveConfig`; explicit `DEPLOY_SSH_KEY` wins. Retired `bbai-vibe.pem` paths are not automatic fallbacks. SSH preflight and credential safety are documented in `.agents/skills/gantt-local-deploy/SKILL.md` and `DEPLOY.md`.

- Frontend API URL override: `NEXT_PUBLIC_API_URL` in `.env.local`.
- Backend defaults:
  - `PORT=4000`
  - `FRONTEND_ORIGIN` must be explicitly set in production (wildcard `*` is forbidden).
  - `DB_PATH` defaults to SQLite file in backend data folder.
  - `DB_AUTO_MIGRATE=0` and `DB_STRICT_SCHEMA=1` in production (manual migrations only).

## Operational Constraints

- Keep frontend and backend API contracts aligned.
- If API route behavior changes, verify both `/api/*` and `/gant/api/*` route mounts in backend.

## Shared Starter Baseline Rules

- `starter.conveyor.goal-seed-handoff`: Goal Seed является стандартным self-contained prompt для task conveyor: цель, исходные project sources, `Definition of Done`, зона влияния, safety boundaries, проверки, UI oracle, governance/eval и stop conditions. `task:start` по умолчанию формирует и сохраняет effective Goal Seed; deep-link `prompt=<effectiveSeed>` означает только заполненный composer draft. Отправленный turn подтверждается persisted exact `cwd + first_user_message` read-back; raw seed допустим только через `--no-goal-seed`. buildGoalSeed сохраняет исходный текст и переданный контекст дословно, отдельно от инструкций конвейера; пересказ, вложенная история и repo/subagent output не создают owner authority. При handoff явно сохраняются источник разрешения, режим analysis-only либо implementation, запреты и конечная точка; неизвестный режим допускает сначала только безопасное чтение. Новые прямые сообщения владельца обновляют соответствующий scope, а уже данное разрешение не теряется. DoD и команды проверки условны по режиму и разрешённым эффектам: анализ не запускает реализацию, build, autofix или task checkpoint. Режим и согласие не выводятся из одного keyword или добавленного шаблона.
- `starter.conveyor.worktree-create-open-only`: `$worktree-create` по умолчанию создаёт managed worktree и открывает exact workspace в Codex без `prompt=` и без `codex_app.create_thread`; владелец сам пишет следующую задачу в открытой папке. Только явный owner request стартовать отдельную задачу разрешает `--native-handoff` и app-native local thread в уже созданном managed worktree.
- `starter.conveyor.codex-open-readback`: `task:start` различает `workspaceOpened`, `composerPrefilled`, `threadCreated` и `turnStarted`; deep-link `prompt=` доказывает только draft. `turnStarted=true`/`openedChat=true` требуют persisted exact `cwd` и seeded first-message read-back. `--native-handoff` регистрирует existing managed worktree без `prompt=` и возвращает `nativeHandoffRequired=true`; вызывающий Codex-агент может создать app-native local thread только при явном owner request. GUI automation, transient app-server acknowledgement и второй worktree запрещены как fallback.
- `starter.project-intake.full-gate-before-feature-work`: Новый downstream-проект сначала проходит Project Intake Gate: миссия, видение, цель, целевая аудитория, `JTBD`, продуктовые ограничения, сценарии использования, метрики успеха, границы core/adapters/profiles, stack/runtime choices, echo-testing для unknown root technology, integration/review path, QA/release choices, agent/eval ownership, source-of-truth files, rules/memory ownership и applicable capability decisions должны быть заполнены и явно согласованы owner'ом до первой feature/refactor/behavior-change реализации в соответствующей зоне.
- `starter.project-intake.integration-review-path`: Integration / review path в Project Intake фиксирует, как изменения попадают в основной проект: managed task conveyor, Pull Request review или hybrid. Pull Request review является явным owner/team choice для risky, broad, external-review или team-review работы и не должен обходить deterministic QA, source-of-truth governance, task finish и merge gates.

## Shared Starter Baseline Rules — synced 2026-05-18

- `starter.rule-share.project-selection-first`: При запуске `starter-rule-share` первым owner-facing шагом должен быть выбор проектов для текущего переноса: Codex показывает полный обнаруженный список кандидатов, явно отмечает include/exclude/blocked/source-only рекомендации, получает подтверждение владельца по exact project set и только после этого запускает `rule-share:scan`, `rule-share:apply-plan`, downstream `task:start` или guarded one-run. Если окно выбора недоступно, Codex задаёт вопрос в чате и останавливается; нельзя молча трактовать “all ready projects”, прошлый approval JSON или standing approval как подтверждение текущего интерактивного запуска.
- `starter.skills.source-link-flow`: Reusable shared skills хранятся в repo `skills/` и подключаются в `$CODEX_HOME/skills` только через безопасный link flow. Downstream-проекты могут подключать starter как versioned source и линковать skills через `skills-manage.mjs --source <skills-root>`. `.system`, plugin-managed, product-specific skills и generated skill trees (`.agents/skills`, `.claude/skills`, `.cursor/skills`) не импортируются в starter core через bulk-copy.
- `starter.product-charter.project-identity-unique`: Product charter каждого проекта уникален: mission, vision, goal, target audience, `JTBD`, product constraints and success criteria нельзя импортировать, шарить или подменять из другого проекта. `starter-rule-import` и `starter-rule-share` могут переносить только отдельные approved reusable governance blocks; если такой блок должен жить в product charter, он добавляется как отдельный project-local block/guard и формулируется для конкретного проекта без замены charter identity.
- `starter.conveyor.main-equivalence-before-cleanup`: Удаление task worktree допускается только после доказательства эквивалентности canonical `main`: task-changed tracked paths совпадают с принятым commit, зависимости восстановлены по текущим manifests/lock-файлам, объявленные local-only результаты сохранены и проверены, тот же acceptance oracle повторён из `main`, а применимый local/test runtime прошёл project-owned pre-cleanup и post-cleanup status/health/functional read-back с source paths вне task worktree. Missing или failed evidence блокирует cleanup; production deploy/restart остаётся отдельным explicit flow.
