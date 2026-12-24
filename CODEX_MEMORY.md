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
- Prefer the simplest viable implementation first; avoid new heavyweight dependencies unless explicitly requested or technically justified.
- Before mutating files, provide a short explanation of what will change and why.
- Do not present placeholder snippets (`// ... existing code`, omitted blocks) as completed implementation.
- Use `diff-first` output by default and provide full file content only on explicit user request.
- For UI discussions, use canonical component terminology from [component.gallery/components](https://component.gallery/components/); if the term may be unclear or the user cannot recall it, include the reference link in the reply.
- Never expose secrets (passwords, tokens, API keys, private keys, connection strings) in chat/log excerpts; mask or redact sensitive values.
- Never delete user data or existing functionality without explicit user instruction and rollback-ready notes.
- Keep dialog language in Russian unless asked otherwise; keep code/comments/identifiers in English.
- For Codex work, governance changes are complete only when rules are stored in `AGENTS.md` and/or `.memory-bank/*`; `.cursorrules` cannot be the only mandatory source.
- Do not mutate the local `main` worktree without explicit user permission for that exact change. By default, implementation, bugfix, refactor, docs, and governance changes must be done in a separate managed worktree on a `codex/*` branch.
- If the current checkout is `main` and direct main mutation was not explicitly authorized, stop before file edits or state-changing commands and offer `npm run task:start` / `worktree-create`.
- Planning workflow (`plan -> approval -> implementation`) is mandatory only in Codex collaboration mode `Plan` (for feature/refactor/behavior-change tasks).
- In Codex collaboration mode `Default`, plan creation is optional and done only by explicit user request.
- New task plans use one owner-language Job Story without separate task-level JTBD/User Story blocks; context, inputs, expected result, acceptance criteria, verification, and applicable Eval spec remain separate, while project-level identity stays in the Product Charter or Project Intake.
- In Default-mode chat conveyor, `Создай новый worktree "<title>"`, `Заверши задачу`, and semantic merge requests (`слей в main`) must be handled through task scripts with state + history logging.
- For `Создай новый worktree "<title>"`, when the repository is dirty the conveyor must stop before branch/worktree creation, must not add `--allow-dirty`, and must print dirty-file diagnostics plus safe next-step commands (`git diff`, commit current work, or `git stash -u`).
- `task:start` must bootstrap local DB in new worktree by copying `backend/data/gantt-bb.sqlite` from local `main` worktree (fallback to repo-root DB) unless user explicitly passes `--no-copy-main-db`.
- During implementation in `codex/*`, run `task:qa:agent` to store QA checkpoint (`qaLastPassSha`) and prepare preview checkpoint (`previewPreparedSha` + runtime URLs) for current `HEAD`.
- Conveyor finish flow must reuse prepared preview when `HEAD == previewPreparedSha` (implicit approval, no repeated `--preview ok|skip`); if preview checkpoint is missing/stale, fallback to explicit preview gate (`npm run dev:all` + `--preview ok|skip`) with actual runtime URLs and backend startup reason.
- In Default-mode implementation/bugfix completion replies (outside explicit conveyor commands), run `npm run dev:all` before final report and provide factual frontend/backend URLs (or `не поднят` + concrete reason).
- For preview startup, if dependencies are missing, attempt auto-recovery first (`npm ci` and `npm --prefix backend ci` when backend deps are missing) before reporting startup failure.
- `qa:agent` must run dependency preflight and auto-run `npm ci` when required `node_modules/*` runtime files are missing; fail only if recovery did not restore dependencies.
- For any code-changing task, model reasoning is never sufficient proof of correctness; use deterministic checks on the impacted scope after each logical change batch.
- Before marking a code-changing task done or starting commit/finish/merge/publish, a full `npm run qa:agent` pass is mandatory; preview/manual smoke cannot replace it.
- Conveyor finish flow must reuse QA checkpoint (`HEAD == qaLastPassSha`) only for uncommitted task branch; after `commitSha` appears, task-QA is closed and later reruns/`--publish-main retry` must skip directly to publish state.
- For uncommitted task branch, `task:finish:core` must classify the first `qa:agent` failure via machine summary + `Docs/qa-baseline.md`: only `retryable_flake` may use 3-attempt chunks with explicit `--decision retry`; `baseline_debt`, `infra_blocker`, and `task_regression` must stop before commit with structured analysis and no skip-based commit.
- Conveyor finish flow must auto-merge committed `codex/*` task branch into local `main`, run `qa:agent` on local `main`, and push `origin/main` before cleanup confirmation.
- Shared operational snapshots (`Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md`, `CODEX_MEMORY.md`) are single-writer files on local `main`: task branches must capture append-only updates into runtime artifacts before commit, and publish/merge resume must reuse an existing same-task `MERGE_HEAD` instead of requiring manual `git commit --no-edit`.
- In local `main` publish stages (`task:finish:core`/`task:merge:main`), auto-commit tracked post-merge changes (if any) with mandatory `Ver.` format before push, then enforce clean working tree.
- If `origin/main` publish fails in finish flow, cleanup must be blocked until explicit retry `npm run task:finish:core -- --publish-main retry`.
- Conveyor history canonical source is runtime log `$(git rev-parse --git-common-dir)/codex-task-pipeline/history/events.ndjson`; `Docs/task-history.md` is a single-writer snapshot generated only on local `main` during publish.
- Conveyor start must attempt auto-open of a new Codex chat for the created worktree and surface a manual-switch warning if automation fails.
- Conveyor start must pass and auto-send the full seed request to the newly opened chat so work can continue there without manual retyping.
- Conveyor merge-to-main fallback command must execute `fetch -> pull --ff-only main -> merge --no-ff <local-or-origin/codex/*> -> qa:agent -> push origin main` with stop-on-error and retry command output.
- Conveyor cleanliness checks in local `main` publish/merge stages must allow only legacy dirty `Docs/task-history.md`: archive local copy to `.git/codex-task-pipeline/history/legacy/*`, restore file from `HEAD`, and continue pull; any other modified file stays blocking.
- Semantic deploy requests (`сделай деплой` / `выложи на сервер` / `обнови сервер` / `релиз`) must map to `npm run deploy:agent` with strict step order `1 -> 2`, stop-on-error, and resume command from failed step.
- Deploy rollout preflight is mandatory: run only from clean local `main` synchronized with `origin/main` (`git fetch origin main`, `HEAD == origin/main`) before any backend/frontend update.
- Production DB schema updates are manual-only via `npm run db:prod:status|backup|migrate|restore`; neither `task:*` nor `deploy:agent` nor backend production startup may auto-apply migrations.
- If deploy is blocked by pending migrations, response must include migration triage blocks: `pending ids`, `created at + commit`, `what changes (DDL/DML)`, `functional impact/risk`, and explicit `применять/не применять` recommendation with next command.
- Local DB reverse-sync (`worktree -> local main`) is manual-only via `npm run task:db:promote-local`; finish/merge conveyors must not auto-copy SQLite snapshots.
- Local deploy playbook `Docs/Инструкция по деплою проекта _Gantt-bb_.md` is sensitive/local-only and must remain git-ignored (never force-add/push).
- Plan templates in `plans/` must stay text-first and include explicit status checkboxes (`Не начато`, `В процессе`, `Завершено`).
- TRIZ escalation is mandatory on trigger conditions (`qa_repeat_stage`, `qa_chunk_exhausted`, `cross_module_conflict`, `historical_recurrence`), with evidence in runtime-history (`TRIZ_TRIGGER`) and `Docs/triz-usage-log.md`.
- `TRIZ-вклад` is reported once per completed task in the final completion response; do not duplicate it in commit messages or intermediate commit reports. If TRIZ was not used, explicitly state `не применялось (триггер не сработал)`.
- If QA creates temporary test projects/tasks/fixtures, cleanup is mandatory at the end of checks, and cleanup result must be captured in QA evidence/logs.
- Local Playwright QA (`qa:smoke:pr`, `qa:e2e:nightly`) must run on isolated SQLite copies (`tmp/qa-db-runs/*`), and every UI e2e test must create and cleanup its own temporary QA project; cleanup failure is blocking QA failure.
- In `task:qa:agent`, run `qa:smoke:pr` on relevant `ui/api/projects/state` diffs and block checkpoint/preview when smoke fails to prevent false-green status.

## Learned Rules






























































Template:
- Date:
- Context:
- Root cause pattern:
- Prevention rule:
- Verification check:

Entries:

- 2026-12-24 — При проверке сетевой нагрузки диагностики использовать фиксированную локальную сборку. В режиме разработки пересборка может отсоединить открытый редактор, а медленная обработка скрывает переполнение очереди. Проверка — 100 быстрых правок с подсчётом принятых событий, подтверждений и пропусков.

- 2026-12-03 — Разделяйте результат ежедневного копирования и последующей проверки версий. После ошибки обслуживания образы остаются видимы в журнале своей службы, подтверждённые копии сохраняют успешный статус. Проверка: сбой проверки образа не расходует попытки сервиса копирования, ошибка самой копии возвращает ошибку.

- 2026-11-04: В `calculateSchedule` родительские `float/isCritical` сводятся после окончательного CPM по конечным потомкам, отдельно от дат. Порядок строк не должен влиять на сведение; родители исключаются из процента. Guards: calculateSchedule.dependency/resourceCriticalPath/recalculateProject tests; контекст — `plans/2026-11-04-1943-parent-critical-summary.md`.

- 2026-11-04: При показе полной занятости сохранять task-only allocation для бюджета и net-capacity предупреждений; администрирование складывается отдельным helper карты с заменой плана фактом по категории/дате. Regression resourceLoadHours.test.ts покрывает явный ноль, календарь, горизонт, нулевую доступность и погрешность 100%.

- 2026-11-04 — When unchanged release-bundle tests fail on macOS while cleaning a temporary directory symlink, reproduce from clean main and verify the Node runtime boundary. Node 24.12.0 reproduced both failures; process-scoped Node 24.22.2 passed 23/23 unchanged tests. Continue full QA/native finish using that runtime, without changing system Node, patching rollback solely from the symptom or bypassing the gate.

- 2026-11-04 — Deploy identity rotation must reach the shared default and the deploy skill, not just one process environment. Default is the private ~/.ssh/gantt-bb-deploy-ed25519-20261103; DEPLOY_SSH_KEY stays explicit override. Never silently fall back to retired RSA paths. Verify resolveConfig from a worktree, regression tests and read-only SSH before claiming the rotation is effective; archive retired credentials only after accepted configuration and dependency audit.

- 2026-11-02 — Ставка сотрудника: явное назначение и загрузка снимка — разные операции. Все writers используют employee/project-day helper, последняя явная операция дня заменяет старую; effectiveDate не является временем назначения для выбора старого дубля. Проверка ввода до reducer dispatch предотвращает падение UI; effective backend patch нужен также для точного import rollback и stale-intent guard. Канонические источники: product-charter.md и architecture-map.md.

- 2026-11-02 — Добавление сотрудника: операция создания в длинной таблице должна сразу показывать существующий редактор и один раз переводить фокус на имя. Browser guard проверяет внутренний scroll, desktop/390px, повторное добавление, сохранение и восстановление UI. Нативный переход к роли завершает отложенный ввод через blur.

- 2026-10-15 — Operational appends must use the log's native section heading
  - Context: two new QA records used level-one headings and were parsed as edits to the last historical section; the native append-only guard correctly blocked publication.
  - Prevention rule: append QA/TRIZ records as independent level-two sections, without changing historical text or weakening the section-integrity guard.
  - Verification check: captureTopLevelDocArtifacts must report zero issues for each exact current/baseline log before native capture.

- 2026-10-15 — Operational capture must read complete historical Git blobs
  - Context: finish passed QA but pre-commit capture failed with ENOBUFS on a 1.06 MB QA log; no commit or publish occurred.
  - Prevention rule: Git readers that materialize operational history use the existing bounded 64 MiB buffer; retain fail-closed handling and never truncate logs or bypass capture.
  - Verification check: scripts/worktree-operational-docs.test.ts captures and syncs a real UTF-8 Git log above 1 MiB, preserving both history and the new entry.

- 2026-09-02 — Unknown apply outcomes must remain explicit
  - Context: A new generic period Apply error claimed that the project was unchanged even for network or post-apply failures.
  - Prevention rule: Confirm unchanged state only for known rejected writes; when the outcome is unknown, ask to reload and inspect current state before retrying.
  - Verification check: Three RED-to-GREEN unit cases, panel/API `32/32`, browser HTTP 409/502 then real Apply and import rollback; original protection remains enforced.

- 2026-09-02 — Period replan preserves protected import ownership
  - Context: Full client snapshots could replace reversible import history during period Apply.
  - Prevention rule: Materialize plan-owned fields over current server state once before comparison/hash/version/save; retain import history and rollback packages outside the plan-owned allowlist.
  - Verification check: Period replan/import rollback/route contracts `41/41`; panel/API `30/30`; isolated browser Apply then import rollback. After removing a route, regenerate Next route types before classifying missing generated imports as a source regression.

- 2026-09-11 — Полный Git inventory при continuation: `spawnSync` с буфером по умолчанию 1 МиБ давал ENOBUFS на чистой опубликованной задаче с 1,8 МБ ignored-путей. В workspace-cycles используется 64 МиБ, как в snapshot helper; ошибка чтения остаётся блокирующей. Regression проверяет большой inventory с коллизией и без неё, сохранность файла и отсутствие receipt при отказе. Обход continuation и усечение списка запрещены.

- 2026-09-10 — Полная readiness очистки GanttBB
  - Context: published state показывал выбор удаления до process/data/runtime readiness; отсутствовал native processCleanup adapter.
  - Prevention rule: использовать внешний runner и shared verifier, полную structured readiness до confirm, повторные process/data/container guards и terminal read-back снаружи source. Не заменять это inventory чатов или legacy fallback.
  - Verification check: disposable preview-confirm-status, SQLite bytes, unchanged remote refs, unknown process/private data/history/identity/digest/container guards; полный qa:agent. Timing failures перепроверять с контролируемым параллелизмом, не менять пороги ради PASS.

- 2026-08-30
  - Context: Reviewer проверил literal-input передачу task `20260830-150849-b455`, включая explicit empty raw seed и retry после preflight.
  - Root cause pattern: Пустое значение смешивалось с отсутствием и отправкой; JSON escaping ошибочно использовался как shell quoting.
  - Prevention rule: Сохранять raw input дословно, отдельно определять возможность передачи nonempty effective seed; retry quote должен сохранять literal bytes и не исполнять подстановки. Пустой first message не доказывает started turn.
  - Verification check: Real exports + stub npm в POSIX shell и zsh, mock open/fixture DB; final focused 43/43, native QA 1795 passed / 7 skipped, без live Codex/task:start.

- 2026-08-30 — Adoption evidence must match its native validator
  - Context: root review found selected `applied_adapted` records with plain file paths but no resolvable fragment or explanatory note.
  - Prevention rule: before declaring project-local adoption, verify status-specific native metadata: nonempty note and at least one project-local `file#fragment`; resolve every fragment against actual file contents while preserving unrelated records.
  - Verification check: RED missing anchors/notes, final focused 36/36 and native QA 1788 passed / 7 skipped; current source evidence in `tmp/confirmation-boundaries/qa-agent-final-summary.json`. This is metadata proof, not global rule-share readiness or live behavior.

- 2026-08-30 — Goal Seed и границы подтверждения
  - Context: перенесены только четыре source amendments из `new-project-starter@451391e5c6b992b4d5d895452fcc8102847cbd03`.
  - Prevention rule: сохранять уже данное разрешение и literal request; history/template не создают authority. Analysis-only не разрешает implementation/build/autofix/checkpoint, а локальная подготовка и project-owned recovery идут без повторного согласования подготовки с продолжением исходной задачи. Exact preview/digest/expiry/idempotency, message/attempt budgets, uncertain write/process и отдельные publication/activation/cleanup gates сохраняются.
  - Verification check: `scripts/confirmation-boundaries.test.ts` и `scripts/worktree-start.test.ts` — 32/32 PASS; canonical contract в `.memory-bank/code-rules.md`, manual rubric E1–E15 отдельно от agent trials. При handoff применять текущие canonical sources, а не исторические операционные записи о preview/auto-send.

- 2026-08-30
  - Context: Один worktree продолжался через reset прежнего QA/publication state, а historical selectors могли адресовать ту же папку.
  - Prevention rule: Разделять workspaceId и publication taskId; до новых edits использовать task:continue, сохранять immutable raw state/history/artifact receipt и проверять owner под lifecycle lock до любой mutation. Pending next-state drift проверять до checkout, не после.
  - Verification check: scripts/workspace-cycles.test.ts проверяет multiple cycles, retry, raw evidence drift, ignored collisions и stale-id CLI guards; full qa:agent остаётся отдельным gate.

- 2026-08-25
  - Context: Published multi-commit task без prior composed artifact застряла на cleanup после того, как более поздняя managed-задача законно изменила один original task path через clean merge.
  - Root cause pattern: Ordinary blob/composed/successor modes по отдельности не могли связать exact historical recorded merge с ordered accepted successor merges; конечный blob не доказывал отсутствие незаявленной mutate-and-restore истории.
  - Prevention rule: Восстанавливать historical root из canonical state, PASS commit/merge/publish history, strict task range и exact Git-generated merge; cleanup разрешать только через explicit ordered `--composed-successor` chain с canonical unique managed state/runtime provenance и commit-by-commit first-parent scan всех original paths.
  - Verification check: Temp-Git positive/negative tests, full CLI integration с bare origin и forced post-retry, current-main QA, immediate pre-removal revalidation, sealed inventory/pre/post read-back, local worktree/branch absence и preserved remote ref.

- 2026-08-24
  - Context: `qa:smoke:pr` сохранял optimizer screenshots в фиксированные tracked PNG и после успешного запуска делал canonical `main` dirty, блокируя cleanup и deploy preflight.
  - Root cause pattern: browser evidence пересекло tracked source boundary; повторный QA перезаписывал исторический файл вместо создания run-specific runtime artifact.
  - Prevention rule: Автоматические browser screenshots хранить только под profile-declared ignored `.agent-optimization/outputs/browser-oracles/<run>/`; tracked должны оставаться reusable assertions/helper, а не результаты конкретного запуска.
  - Verification check: regression guard подтверждает sanitized path и `git check-ignore`; реальный smoke обязан сохранить одинаковый pre/post `git status --porcelain` digest.

- 2026-08-20
  - Context: Scheduled `QA Nightly` упал на Key Metrics large-project performance после подключения административной аналитики к period-report seam.
  - Root cause pattern: Общий аналитический helper продолжал строить resource rows и обходить каждый день диапазона, хотя оба optional admin input массива отсутствовали и результат был доказанно нулевым.
  - Prevention rule: Для дорогих shared analytics сначала сохранять валидацию диапазона, затем применять точный O(1) no-input fast path; не заменять его benchmark-only условием, cache или ослаблением performance gate.
  - Verification check: `administrativeWorkload.test.ts` закрепляет exact zero result, а `keyMetrics.performance.test.ts`, `qa:perf:critical`, `qa:nightly` и `qa:agent` проходят при неизменном пороге `<400 ms`.

- 2026-08-18
  - Context: `task:finish:core` падал с `spawnSync git ENOBUFS` при merge forecast конфликтующего `src/app/page.tsx` размером больше стандартного subprocess buffer.
  - Root cause pattern: Классификатор auto-resolvable конфликтов читал оба blob для каждого обычного code conflict, хотя content comparison применим только к специальному `tsconfig.json`.
  - Prevention rule: В merge conflict classification читать blob contents только для явно разрешённых content-based policy paths; обычные code conflicts классифицировать fail-closed по пути без materialization больших файлов.
  - Verification check: `scripts/worktree-finish-core.test.ts` воспроизводит конфликт файла >1 MiB и подтверждает blocking forecast без `ENOBUFS`; `npm run qa:agent` проходит.

- 2026-08-07
  - Context: Scheduled `QA Nightly` стал красным после публикации нового high advisory для единственного транзитивного `js-yaml@4.3.0` в root dev/tooling graph.
  - Root cause pattern: Даже неизменившийся semver-совместимый lockfile node может стать небезопасным после обновления advisory database; вчерашний remote PASS не доказывает текущую безопасность.
  - Prevention rule: При новом security advisory сначала фиксировать exact runtime path и проверять, допускает ли parent patched версию; если допускает, обновлять только lock resolution, затем обязательно выполнять clean install, exact `npm ls`, full root audit, nightly и agent QA без direct dependency/override и без ослабления gate.
  - Verification check: `npm ls js-yaml --all` показывает только `4.3.1+`; `npm audit --json`, `npm run qa:security`, `npm run qa:nightly` и `npm run qa:agent` проходят, а remote closure привязана к exact published SHA.

- 2026-08-06
  - Context: `qa:smoke:pr` added two run-specific `tmp/qa-next-runs/smoke-*` type paths to tracked `tsconfig.json`, and the first finish continuation published them before cleanup.
  - Root cause pattern: isolated runtime cleanup removed DB and `distDir` artifacts but did not close the tracked configuration boundary created by Next startup.
  - Prevention rule: Local isolated smoke/nightly must snapshot `tsconfig.json` before Next starts and restore it only when the entire drift is the two exact current-run `QA_E2E_DIST_KEY` includes; wider drift remains untouched and blocks QA.
  - Verification check: positive/negative runner tests pass, real auth smoke passes, and pre/post `tsconfig.json` SHA-256 is identical.

- 2026-08-06
  - Context: Финальный QA decision-first планирования периода нашёл unit/source-string и E2E guards, которые всё ещё требовали старый шаг `4 Применение` и удалённую sticky action rail после утверждённого перехода к `4 Утверждение`.
  - Root cause pattern: Cross-surface UI guards были привязаны к заменённой реализации layout, а не синхронизированы с новым наблюдаемым продуктовым инвариантом.
  - Prevention rule: При утверждённой замене UI-структуры обновлять в одном batch компонентные, source-contract и изолированные browser guards на новые пользовательские инварианты; удалять старые layout-assertions можно только после read-back продуктового решения и с обязательным полным smoke-повтором.
  - Verification check: Профильные UI-тесты `7/7`, полный `qa:agent` `1055 passed / 2 skipped` и повторный изолированный smoke `27 passed / 3 skipped`.

- 2026-08-04 — Read-only delegation дополнительно требует trusted Authorization Gate без self-authorization из repo content и pre/post Git/runtime fingerprint для tracked, untracked и task-relevant ignored mutable state; если inventory или изоляция недоказуемы, root продолжает `single/sequential`.

- 2026-08-03 — Единый Adaptive Subagent Workflow заменяет формулировку 2026-07-28: после fail-closed Triviality Gate root применяет Delegation Eligibility Gate; `PASS 7/7` автоматически запускает 2–3 bounded workers depth `1`, а failed/unknown condition или недоступная role фиксирует `single/sequential` fallback. Shared writes, live actions, integration, publication и read-back остаются у одного последовательного владельца; portable governance не hardcode'ит provider/model mapping.

- 2026-07-31
  - Context: Исходная реализация безопасного отката импортов была конфликтно перенесена в новую опубликованную задачу, поэтому original commit не вошёл в ancestry `main`, хотя все 38 functional paths были приняты через successor.
  - Root cause pattern: ancestry-only cleanup не различает потерянную работу и owner-approved conflict-resolved supersession; объявлять такие commits эквивалентными небезопасно, а ручное удаление обходит state/inventory/runtime gates.
  - Prevention rule: Для rewritten successor использовать только ignored owner-confirmed manifest с immutable original/successor state hashes, exact SHA/path ranges, terminal runtime provenance, полным path coverage и запретом незаявленных поздних mutations/custom merge resolutions. Результат — `superseded_verified`, не equivalence.
  - Verification check: Positive/negative temp-Git fixtures, real 38-path proof, exact-original/current-main `qa:agent` + применимый smoke, sealed SQLite backup и штатные pre/post cleanup read-backs.

- 2026-08-05 — Понятный worktree-local scratch нельзя классифицировать по имени или содержимому и нельзя каждый раз перекладывать на владельца: tracked `.memory-bank/finish-profile.json` объявляет только exact `disposableLocalOnlyPaths` с reason; единый inventory для standard/successor/rewritten-successor фиксирует policy/content digest, file count и повторно сверяет ignored snapshot непосредственно перед removal. Любой preserve overlap, tracked content, symlink, malformed/undeclared path или drift остаётся fail-closed blocker; финальный выбор `Удалить / Оставить` не автоматизируется.

- 2026-07-28 — Adaptive Subagent Workflow живёт в `.memory-bank/subagent-workflow.md`: каждый нетривиальный plan/spec проходит семиусловный fail-closed Triviality Gate, выбирает `single | sequential | parallel/hybrid`, фиксирует ownership/sync/usage и сохраняет shared writes, live actions, integration, publication и read-back у одного последовательного владельца.

- 2026-07-24
  - Context: Два опубликованных Time Doctor worktree нельзя было удалить по ordinary blob-equivalence gate, потому что их shared paths законно изменили более поздние принятые задачи.
  - Root cause pattern: Один strict blob gate не различал неопубликованную потерю и принятую successor-эволюцию, а ручное удаление обходило бы task state, local-only inventory и post-cleanup verification.
  - Prevention rule: Обычный cleanup остаётся strict; successor-aware exception разрешается только для exact task и explicit published successor после owner approval, ancestry/path guards, current-main QA, sealed local-only backup и pre/post project verifier.
  - Verification check: Unit тесты проверяют accepted/rejected ancestry, path deletion/reintroduction, inventory blockers/no-overwrite и CLI validation; real cleanup считается успешным только после exact state/filesystem read-back.

- 2026-07-24
  - Context: GanttBB ошибочно счёл рабочий Time Doctor JWT ограниченным по тарифу/правам, потому что `/companies` вернул пустой список, хотя `Agent_Const` через `/authorization` видел активную компанию и проекты.
  - Root cause pattern: альтернативный catalog endpoint был принят за каноническую проверку доступа без сравнения с уже доказанным контуром того же credential.
  - Prevention rule: При переиспользовании внешнего credential сначала повторять canonical status/catalog seam рабочего клиента; пустой ответ другого endpoint не объявлять permission blocker без cross-check.
  - Verification check: `/authorization` и `/projects` через общий Keychain JWT дают непустой каталог; authorization-first/fallback и malformed payload закреплены targeted tests.

- 2026-07-24
  - Context: Первичная live-проверка Time Doctor ошибочно трактовала пустой список компаний как тарифный или permission blocker, хотя другой локальный клиент с тем же JWT видел рабочую компанию и проекты.
  - Root cause pattern: Проверка шла через несовпадающий authorization/API seam; пустой ответ одного endpoint был принят за доказательство отсутствия доступа без сравнения с каноническим запросом рабочего клиента.
  - Prevention rule: Перед выводом о правах Time Doctor сравнивать точный endpoint, заголовки и источник JWT с уже работающим локальным клиентом; пустой `/companies` сам по себе не доказывает permission blocker.
  - Verification check: Companion с JWT из Keychain вернул одну компанию и 355 проектов, browser oracle загрузил список без ошибок, а отдельный read-only report smoke подтвердил реальные строки отчёта.

- 2026-07-23
  - Context: `QA Nightly` стал красным на неизменившемся `next@16.2.6` graph после disclosure нового пакета Next.js advisories; прямой bump до `16.2.11` в dry-run одновременно снимал текущий finding и возвращал `sharp@0.34.5`, потому что вчерашний override был привязан к exact parent `next@16.2.6`.
  - Root cause pattern: Version-scoped child security overrides безопасно локализуют несовместимую ветку, но framework patch меняет parent identity; обновление только direct dependency делает прежнюю child-защиту неактивной и может повторно открыть недавно закрытый advisory.
  - Prevention rule: При каждом exact parent bump сначала проверять все parent-scoped overrides, переносить только релевантные selectors на новую версию и отклонять dry-run, который downgrade'ит patched child graph; после этого обязательны clean install, `npm ls`, full-root security, browser nightly и closing QA.
  - Verification check: `npm ls next eslint-config-next sharp --all` показывает `16.2.11 / 16.2.11 / 0.35.3`, `npm run qa:security`, `npm run qa:nightly` и `npm run qa:agent` PASS.

- 2026-07-21
  - Context: `QA Nightly` стал красным через сутки после полного dev/tooling audit hardening, потому что npm registry опубликовал новый high advisory для двух транзитивных `brace-expansion` major-линий.
  - Root cause pattern: Live advisory drift может сделать неизменившийся lockfile небезопасным между двумя scheduled runs; один глобальный override опасен, когда разные parent chains требуют несовместимые major-линии.
  - Prevention rule: Для advisory в нескольких major-линиях использовать nested npm overrides по parent condition и сохранять прежний точный parent pin через ключ `"."`; после patch обязательно выполнять clean install, full `qa:nightly` и удалённый GitHub read-back, не ослабляя dev-aware audit.
  - Verification check: `npm ls brace-expansion --all` показывает только `1.1.16` и `5.0.7` при parent `minimatch@3.1.5/9.0.8`; `npm run qa:security`, `npm run qa:nightly`, `npm run qa:agent` PASS.

- 2026-07-20
  - Context: `task:qa:agent` added task-specific preview type paths to `tsconfig.json`, and `task:finish:core` captured operational docs but committed the preview residue before the existing post-commit normalizer could run.
  - Root cause pattern: cleanup placed only after the commit boundary cannot prevent generated evidence from entering that commit; restoring a dirty baseline also preserves historical residue.
  - Prevention rule: Pre-commit operational capture must canonicalize preview-only `tsconfig.json` drift before changed-file selection, replace task-specific entries with existing wildcard entries, and preserve any non-preview config change as blocking/committable work.
  - Verification check: pre-commit capture regression test starts with historical and current preview paths, retains ordinary source changes, and leaves only canonical preview globs before commit.

- 2026-07-20
  - Context: `task:start --open-only` opened the exact project workspace and populated the Goal Seed in the composer, but the message was not submitted and no persisted task appeared in the project list.
  - Root cause pattern: workspace/composer visibility, prompt population, prompt submission, and persisted task creation are distinct states; describing `openedChat=false` as “the chat did not open” loses observable UI truth.
  - Prevention rule: Report each observed state separately: workspace opened, composer populated, message submitted or not, and persisted task/read-back verified or not. Only the last two prove that a task was actually started.
  - Verification check: Codex Desktop screenshot/read-back must distinguish a populated unsent composer from a task with a persisted first user message.

- 2026-07-17 — Rule import: `starter.evidence.person-evaluation-preservation`
  - Rule: Если задача включает оценку кандидата, подрядчика, исполнителя или другого человека по внешним материалам, агент должен сохранить использованные источники в локальный ignored evidence bundle или явно зафиксировать, что источник не удалось сохранить. Итоговая оценка должна ссылаться на два вида evidence: внешний/source link и локальный saved artifact либо явный статус `не удалось сохранить` с причиной, риском и следующим безопасным шагом. Временные папки, browser downloads, attachment temp folders и web-only страницы не считаются долговременным evidence. PII, контакты, резюме, transcripts, видео и raw candidate materials остаются только в ignored/local storage; tracked governance docs могут содержать только обезличенное правило, методику и краткий вывод без контактных данных.

- 2026-07-17 — Rule import: `starter.conveyor.local-cleanup-no-remote-branch-deletion`
  - Rule: Cleanup в starter является local-only: можно удалять только локальные worktrees, локальные branches, локальные stashes и task-state после явного owner choice; remote branches и remote refs (`origin/*`, GitHub branches) cleanup никогда не удаляет и не чистит.

- 2026-07-17 — Rule import: `starter.external-write.draft-approval-readback`
  - Rule: Любая запись во внешнюю систему проходит контур `draft -> явное подтверждение владельца -> execute -> read-back`: до подтверждения агент показывает точный объект и действие, после выполнения повторно читает созданный или изменённый объект и сообщает фактический результат. Read-only операции и локальные ignored artifacts не считаются внешней записью.

- 2026-07-17 — Rule import: `starter.conveyor.post-commit-evidence-isolation`
  - Rule: QA, preview и TRIZ после создания task commit не должны изменять tracked task worktree. Их результаты записываются в ignored task artifact bundle, связанный с exact `commitSha`. После merge single-writer publish stage синхронизирует только allowlisted operational evidence в `main` отдельным идемпотентным operational commit, а preview выполняется в изолированной копии или overlay-конфигурации. Любой другой post-commit diff блокирует finish. Reconciliation от exact `commitSha == HEAD` допускается только как fallback для legacy или неожиданного allowlisted residue; повторный finish должен быть no-op.

- 2026-07-17 — Rule import: `starter.dependencies.generated-artifact-recovery-and-cleanup`
  - Rule: Если dependency recovery или deterministic QA изменяет tracked generated dependency artifacts, finish перед task commit и local-main operational auto-commit восстанавливает только доказанные generated paths, не скрывает source/config/workflow/docs/tests/governance diffs и не пропускает QA gate. Удаление уже tracked dependency debt считается отдельной destructive cleanup-задачей с явным owner approval и rollback-ready plan. Перед merge или публикацией такого cleanup candidate commit, в котором generated dependency paths уже отсутствуют, проверяется из clean clone или изолированного checkout: tracked manifests и lock-файлы должны восстановить зависимости canonical deterministic install-командой под закреплённой поддерживаемой версией runtime/toolchain; после установки должны пройти полный QA, build и applicable native-runtime smoke. Отсутствующее или failed evidence блокирует cleanup.

- 2026-06-01
  - Context: `task:start` создал worktree и сообщил `seedMessageSent=true`, но Codex state не содержал нового thread с exact `cwd` и первым сообщением seed; на текущем Codex Desktop `Cmd+N` больше не является безопасным `New Chat` action.
  - Root cause pattern: UI automation and app-server stdout can look successful without creating a persisted Desktop-visible state row; only exact Codex state read-back proves handoff delivery.
  - Prevention rule: Start conveyor must trigger explicit `File -> New Chat`, separate `seedMessageAttempted` from `seedMessageSent`, and set `seedMessageSent=true` only after read-back by exact worktree `cwd` plus exact `first_user_message`; `codex exec` persisted rows are not valid Desktop-open proof because they do not appear as visible Codex App threads.
  - Verification check: `scripts/worktree-start.test.ts` covers New Chat menu usage, seed attempt vs sent, seeded read-back filtering, and app-server fallback. Manual check showed `codex exec` can create `source=exec` state rows that are not visible in Codex Desktop, so it must remain `unverified` for open semantics.

- 2026-05-18
  - Context: Time Doctor импорт x28/x29 показывал правильные часы и начисления сразу после apply, но после reload суммы падали, потому что hydration схлопывала назначения нескольких ресурсов на одной задаче.
  - Root cause pattern: Assignment normalization keyed only by `taskId`, so legitimate same-task/different-resource facts were treated as duplicates and later lost from budget totals.
  - Prevention rule: Assignment identity must include both `taskId` and `resourceId`; only duplicate records for the same task/resource may collapse during hydration.
  - Verification check: `src/lib/assignments/normalizeAssignments.test.ts`, related Time Doctor/budget targeted tests, browser reload oracle on the user's x29 JSON, and full `npm run qa:agent` PASS.

- 2026-05-07
  - Context: Пользователь указал, что UI-фичи не должны закрываться по коду, если агент сам не открыл браузер и не проверил реальное поведение; свежий пример — popup из drawer при переносе даты, где ошибки находил пользователь вручную.
  - Root cause pattern: UI interaction bugs often live in browser-only layer seams: overlay stacking, focus/close behavior, runtime errors, stale state, or real click paths that code review, unit tests, typecheck, and HTTP reachability do not exercise.
  - Prevention rule: Для любых user-visible UI changes включать browser oracle by default: открыть task preview / isolated Playwright / in-app browser, выполнить пользовательский flow, проверить visible result + console/runtime errors, затем итерировать до PASS или явного blocker.
  - Verification check: В QA evidence для UI-задачи есть browser oracle, URL/base URL, фактический результат интерфейса, console/runtime status и cleanup временных QA-сущностей при их создании.

- 2026-05-06
  - Context: При анализе `MBA RUS` closure-first сценарий дал сильное сокращение срока через what-if моделирование, но часть быстрых моделей сокращала срок только за счет недопустимого перераспределения смысловых ролей.
  - Root cause pattern: Ролевая взаимозаменяемость в сценарном оптимизаторе не равна организационной взаимозаменяемости: дизайнеров можно свободно менять между эпиками, монтажеров можно менять при наличии пула, а методисты и эксперты несут контекст и не должны автоматически заменять друг друга.
  - Prevention rule: Для сценарных what-if разборов сначала фиксировать матрицу взаимозаменяемости ролей, затем прогонять варианты `WIP / бюджет цикла / capacity / reassignment`; быстрые варианты, нарушающие смысловую ownership-модель, помечать как недопустимые, даже если forecast finish лучше.
  - Verification check: В отчете сравнения явно отделены допустимые варианты (`closure-first balance`, дизайнерская гибкость, capacity того же исполнителя) от недопустимых (`unlock experts/methodists`, старый безлимитный finish-first режим).

- 2026-05-06
  - Context: `MBA RUS` workspace JSON (~29MB) failed in UI restore with generic `Не удалось восстановить workspace проекта`, while backend logged `PayloadTooLargeError`.
  - Root cause pattern: Backend request body limit was smaller than valid exported workspace size, so parser-level `413` happened before route-level restore validation.
  - Prevention rule: Workspace restore body limit must be aligned with realistic exported project size and covered by a backend contract test above the old limit; do not rely on frontend fallback messages for restore diagnostics.
  - Verification check: `backend/tests/contracts/request-body-limit.test.mjs` posts a payload larger than 10MB and expects route-level JSON validation response, not parser-level `413`.

- 2026-05-06
  - Context: В проекте `MBA RUS` распределение Натальи Лаврик из scenario transfer ставило `ТЗ для методиста` для `Видео урок № 1.2` до завершения блока задач `Видео урок № 1.1`.
  - Root cause pattern: Scenario schedulers либо открывали будущие эпики line-major, либо после первого фикса могли слишком жёстко блокировать параллельность; оба варианта смешивают structural order с dependency order.
  - Prevention rule: Для scenario lines с `epicId` использовать shared closure-first WIP seam: structural order (`epicGroupOrder -> epicTypeOrder -> unitIndex -> line order`) остаётся приоритетом выбора, но не превращается в полную зависимость; на сотрудника максимум 5 активных блоков, новые блоки открываются только когда в активных нет доступной работы.
  - Verification check: `src/lib/scenarios/calculateResourceBasedSchedule.test.ts` и `src/lib/scenarios/planningConstraints.test.ts` покрывают WIP limit, blocked-current parallel start, active-before-new и group/epic order; JSON-regression по Наталье Лаврик показал max active blocks = 5 и ранние задачи `Курс № 1.1 / Видео урок` без разрыва до 27 мая.

- 2026-04-29
  - Context: Большой проект `MBA RUS` открывался медленно, а простое открытие могло сохранять нормализованное состояние вида и менять `updatedAt`.
  - Root cause pattern: Внутренние default/sync-обновления view state на project open смешивались с пользовательскими изменениями, а большой `/api/state` отдавался без compression.
  - Prevention rule: Read-only open готового проекта должен сравниваться с loaded baseline и не ставить `PATCH/PUT /api/state` без user interaction или entity changes; серверный no-op guard должен дополнительно не трогать `updatedAt` при пустом совпадающем patch.
  - Verification check: `npm run qa:smoke:pr -- --grep "read-only open"`, backend no-op contract, local large-copy browser check `updatedAtChanged=false`, `writes=[]`.

- 2026-04-22
  - Context: Пользователь уточнил, что в этом проекте используется только Codex, а повторный Codex Desktop popup предлагал импортировать BMAD skills из `.claude/skills`.
  - Root cause pattern: Claude-specific generated skill entrypoints were committed as the visible source, while Codex `.agents/skills` existed only as a local ignored copy, so new worktrees could keep re-triggering the import prompt.
  - Prevention rule: Для Codex-only BMAD setup держать коммитимый источник навыков в `.agents/skills`; `.claude/skills` не должен быть mandatory source и должен оставаться ignored, если внешний генератор создаст его снова.
  - Verification check: `test ! -d .claude/skills`, `test -d .agents/skills`, `rg --hidden -n '\.claude/skills|skills для Claude Code|Migrate skills' AGENTS.md README.md BMAD.md .memory-bank .cursorrules || true`.

- 2026-04-17
  - Context: После успешного `publish -> cleanup yes` finish мог застрять в состоянии, где `git` уже потерял регистрацию task worktree, но физический каталог ещё существовал, а повтор из `main` не мог найти нужный task state.
  - Root cause pattern: Cleanup seam предполагал, что git-registration и filesystem path всегда синхронны, а resume seam жёстко привязывал task state к текущей ветке вместо общего registry в `git-common-dir`.
  - Prevention rule: В shared finish seam считать `registration missing + path exists` recoverable detached-tail state: после проверки `git worktree list` удалять только этот path и делать `git worktree prune`, а cleanup/publish resume разрешать из `main` по единственному pending task state или только с явным `--branch`, если кандидатов несколько.
  - Verification check: `npm run task:test -- --run scripts/worktree-finish-core.test.ts --pool=threads --poolOptions.threads.singleThread`, `npm run typecheck`, `npm run qa:agent` PASS.

- 2026-04-17
  - Context: После нескольких завершённых задач в `~/.codex/worktrees/` оставались пустые каталоги `<taskId>`, хотя finish cleanup уже должен был удалять managed task container.
  - Root cause pattern: Cleanup seam удалял только текущий literally-empty container и не считал metadata-only Finder tails/старые orphan task-id directories частью того же hygiene-class, поэтому пустые каталоги прошлых задач продолжали копиться.
  - Prevention rule: В shared finish-cleanup seam после удаления текущего worktree/branch считать managed task-id контейнер “эффективно пустым”, если в нём остались только ignorable Finder metadata files, и дополнительно sweep-ить все orphan empty managed task-id directories под `~/.codex/worktrees/`, не трогая non-managed/non-empty folders.
  - Verification check: `scripts/worktree-task-utils.test.ts` покрывает metadata-only container cleanup и root-level orphan empty task-dir sweep; `scripts/worktree-finish-core.test.ts` + `npm run task:test -- --run scripts/worktree-task-utils.test.ts scripts/worktree-finish-core.test.ts --pool=threads --poolOptions.threads.singleThread` PASS.

- 2026-04-17
  - Context: Пользователь потребовал запретить старт нового task worktree из dirty source tree и больше не разрешать обход через `--allow-dirty`.
  - Root cause pattern: Два независимых слоя разрешали грязный старт: чат-конвейер сам добавлял `--allow-dirty`, а `task:start` принимал этот флаг и не возвращал пользователя к разбору оставшихся изменений.
  - Prevention rule: В shared start-preflight seam `task:start` всегда блокирует dirty tree и отдельно отклоняет сам `--allow-dirty`; диагностика должна перечислять staged/unstaged/untracked entries и предлагать безопасные варианты `git diff`, commit или `git stash -u` вместо автосоздания ветки.
  - Verification check: `scripts/worktree-start.test.ts` покрывает retry-command without `--allow-dirty`, rich dirty diagnostics, and deprecated-flag rejection; `scripts/worktree-task-utils.test.ts` сохраняет leading porcelain markers для корректного dirty report.

- 2026-04-17
  - Context: `task:finish:core -- --cleanup yes` мог зависнуть на merged локальной `codex/*` ветке, если каталог managed worktree уже удалили вручную и в git оставалась только stale `prunable` registration.
  - Root cause pattern: Cleanup flow, который считает отсутствие каталога hard-fail для `git worktree remove --force`, не доходит до branch deletion и копит stale local task branches even though work itself is already merged.
  - Prevention rule: В shared finish-cleanup seam сначала проверять существование managed worktree path; если path уже отсутствует, выполнять `git worktree prune --expire now`, освобождать registration и только потом удалять локальную task branch.
  - Verification check: `scripts/worktree-finish-core.test.ts` покрывает stale missing worktree cleanup, `npm run build` проходит после dependency recovery, `npm run qa:agent` PASS.

- 2026-04-15
  - Context: Manual `npm run deploy:agent` failed before step `1` because the default SSH-key path still pointed at the old `!AI стартапы` parent directory, while the actual key already lived under the renamed `!AI` directory.
  - Root cause pattern: Production helper scripts that rely on one hardcoded host-specific absolute path are brittle under local folder renames; the operator can have a valid key on disk and still hit a false-red preflight.
  - Prevention rule: Resolve default production SSH keys through a canonical-first candidate list on the shared `resolveConfig()` seam, keep explicit `DEPLOY_SSH_KEY` override highest-priority, and cover both canonical and legacy fallback paths with regression tests.
  - Verification check: `scripts/deploy-agent.test.ts` covers canonical default + legacy fallback, `scripts/db-prod-agent.test.ts` stays green on the shared seam, and `npm run qa:agent` PASS.

- 2026-04-15
  - Context: Пользователь выбрал новую дату старта сегмента в right drawer, но после клика задача оставалась на прежнем дне в drawer и `Ганте`.
  - Root cause pattern: Для segmented task недостаточно обновить raw `segments`; если manual segment edit меняет canonical task start, а task остаётся `ASAP`, derived `schedulePreview` пересчитывает его назад к `projectStart` и превращает date selection в UI no-op.
  - Prevention rule: Когда shared segment-edit seam меняет `schedule.startDate`, сразу повышать это изменение до `constraintType="MSO"` / `constraintDate=schedule.startDate`; иначе manual segment dates не переживают следующий scheduler/repreview pass.
  - Verification check: `src/lib/gantt/segments.test.ts` покрывает promotion/preserve paths, seeded Playwright smoke `PR smoke: shared segment date picker moves seeded task to selected day` проходит, `npm run task:qa:agent` PASS.

- 2026-04-15
  - Context: `QA Nightly` снова стал красным в течение недели после появления нового high advisory для `next@16.1.6`; прямой патч-апдейт до `16.2.3` снял security fail, но сразу вскрыл совместимость isolated Next runtime с `127.0.0.1` browser QA.
  - Root cause pattern: Live advisory-driven framework bumps могут чинить security gate и одновременно ломать shared browser-QA seam, если dev runtime зависит от implicit origin policy (`localhost` vs `127.0.0.1`) или если локальная оценка идёт не через тот же clean install flow, что использует CI.
  - Prevention rule: После любого Next.js security bump сначала выравнивать install seam через `npm ci`, затем гонять full nightly, и держать `next.config.ts` `allowedDevOrigins` совместимым с isolated QA/preview host `127.0.0.1`.
  - Verification check: `npm run qa:security`, `npm run qa:e2e:nightly -- --grep "Project CRUD/status smoke: create -> edit -> archive -> delete"`, `npm run qa:nightly`.

- 2026-04-10
  - Context: Manual `qa:smoke:prod` after deploy was both incomplete and unsafe: it initially depended on UI-created workspace/URL `projectId`, hardcoded only `/api/projects`, and still used broad prod cleanup semantics instead of current-run ownership.
  - Root cause pattern: Production QA helpers that mutate data can stay deceptively “green enough” locally, but if they do not encode managed-entity ownership, reverse-proxy route parity, and backend not-found parity on the same shared seam, they either touch the wrong prod scope or fail cleanup after the real user-visible action already succeeded.
  - Prevention rule: Manual prod smoke must create only current-run QA-managed projects with QA-prefixed ids/names via API route fallback `/api/projects -> /gant/api/projects`, must never run broad prod cleanup sweeps, and must treat backend delete `400 Project not found` as already-cleaned for current-run QA ids.
  - Verification check: `scripts/qa-project-policy.test.ts`, `scripts/qa-cleanup-projects.test.ts`, `scripts/qa-e2e-isolated.test.ts`, `npm run qa:agent`, and `npm run qa:smoke:prod -- --base-url http://18.199.37.133/gant` PASS with targeted cleanup of exactly one current-run QA project id.

- 2026-04-03
  - Context: Production `db:prod:status` / deploy preflight упал на `MODULE_NOT_FOUND`, потому что backend runtime импортировал shared helper из repo-root `src`, доступного локально, но отсутствующего в production runtime artifact.
  - Root cause pattern: Если `backend/src` тянет код за пределами собственного runtime boundary, local full-repo execution и contract tests могут оставаться зелёными, а production/container path падает только во время deploy или prod DB CLI.
  - Prevention rule: Backend runtime files под `backend/src` должны импортировать только то, что ship'ится вместе с backend runtime; shared frontend/backend CommonJS helpers держать канонически в `backend/src` и подключать во frontend через shim/adapter, плюс держать guard test на запрет backend -> repo-root `src` imports.
  - Verification check: `backend/tests/contracts/backend-runtime-import-boundary.test.mjs`, backend task-load contract tests, frontend `src/lib/schedule/taskLoadModel.test.ts`, `npm run qa:agent` PASS.

- 2026-04-03
  - Context: Пользователь показал, что сегменты и параметры задачи расходятся между `Гант/⋯` и отдельной вкладкой `Задачи`, потому что разные модули редактировали разные in-memory copies (`schedulePreview` vs raw task slices).
  - Root cause pattern: Если одна editable сущность имеет больше одного writable UI surface без общего reducer/store boundary, любые derived clones быстро превращаются во второй source of truth и начинают расходиться по маршрутам, drawer/popup и autosave.
  - Prevention rule: Для любой editable project entity сначала выделять один canonical reducer-backed store и единый mutation layer, а уже потом строить несколько окон/модулей поверх selectors; removed surfaces (`tasks` tab) должны мягко нормализоваться в живой canonical consumer (`gantt`).
  - Verification check: `src/lib/projectViewState.test.ts` фиксирует `activeTab="tasks" -> "gantt"`, `src/lib/gantt/segments.test.ts` покрывает shared duration-change seam, `npm run qa:agent` PASS, `npm run qa:smoke:pr` PASS на drawer-based task editing flow.

- 2026-04-03
  - Context: После перехода на right drawer пользователь сразу попросил редактировать там же название задачи и пояснить смысл полей сегмента/трудозатрат.
  - Root cause pattern: Когда одно и то же поле редактируется в нескольких UI surfaces, но commit/normalization логика остаётся только в старом inline-editor, новая форма легко начинает сохранять пустые или неочевидные значения по собственным правилам.
  - Prevention rule: Для общих editable полей вроде task name держать единый `draft -> commit` seam с одной нормализацией пустых значений и переиспользовать его во всех surfaces; если у формы есть неочевидные numeric inputs, рядом с ними нужен inline helper text по смыслу поля, а не только label.
  - Verification check: И inline editor в строке Ганта, и input в right drawer используют общий commit helper, `npm run qa:agent` PASS, `npm run qa:smoke:pr` PASS.

- 2026-04-03
  - Context: Пользователь поймал три связанные ошибки в drawer-сегментах: нельзя удалить сегмент, при norm `unitCount` и `loadHours` расходятся, а после изменения структуры сегментов без norm новый хвостовой сегмент остаётся пустым.
  - Root cause pattern: Когда segment metrics гидратятся локально из task totals, но topology-change path, norm-conversion path и remove-path не сходятся в одном shared seam, UI быстро начинает жить на частично auto-distributed и частично stale explicit значениях.
  - Prevention rule: Для segmented tasks держать один shared metric seam с тремя инвариантами: topology changes перераспределяют totals по всем сегментам, norm tasks синхронизируют `unitCount <-> loadHours`, а drawer/add/remove consumer-ы не реализуют собственную metric-логику отдельно.
  - Verification check: `src/lib/gantt/segments.test.ts` покрывает force distribution и remove helper, `npm run qa:agent` PASS, `npm run qa:smoke:pr` PASS на drawer add/delete smoke.

- 2026-04-03
  - Context: После исправления preview/QA seam первый ручной baseline в свежем task worktree всё ещё мог стартовать не через `qa:agent`, а напрямую через `npm test`, и снова падал на отсутствующих локальных зависимостях.
  - Root cause pattern: Dependency recovery, привязанная только к `qa:agent`/preview, оставляет дыру в fresh-worktree bootstrap: первый ручной targeted run воспринимает отсутствующий `node_modules` как продуктовый FAIL, хотя это ещё стадия окружения.
  - Prevention rule: Общий task-worktree dependency preflight должен жить на shared seam и вызываться из `task:start` и `task:test`, а не только из `qa:agent`; новый worktree считается готовым к работе только после root+backend bootstrap или явного bootstrap-fail state.
  - Verification check: `scripts/dependency-preflight.test.ts`, `scripts/task-test.test.ts`, `npm run task:test -- --run scripts/task-test.test.ts --pool=threads --poolOptions.threads.singleThread`, `npm run qa:agent`.

- 2026-04-03
  - Context: В свежем task worktree baseline preview/conveyor tests сначала упали не по коду, а по `MODULE_NOT_FOUND` для локальных `node_modules`, потому что worktree не наследует гарантированно установленные зависимости.
  - Root cause pattern: Изолированные worktree легко выглядят как "сломанный код", хотя причина в отсутствии локального dependency preflight перед таргетным QA/preview seam.
  - Prevention rule: Перед task-scoped preview/conveyor baseline в свежем worktree сначала выполнять dependency preflight (`npm ci` и `npm --prefix backend ci`, если runtime-файлы отсутствуют), и только затем классифицировать тестовый FAIL как кодовую регрессию.
  - Verification check: После dependency recovery rerun targeted preview/conveyor suite; только повторный FAIL считается признаком дефекта seam-а.

- 2026-04-03
  - Context: Пользователь уточнил, что хочет нативное platform-specific поведение undo/redo, а не смешение macOS и Windows shortcut-paths.
  - Root cause pattern: В cross-platform hotkey seam легко добавить “удобный” fallback и тем самым размыть привычную клавиатурную модель платформы, хотя пользователю важнее предсказуемое native-поведение, чем дополнительная совместимость.
  - Prevention rule: Для глобальных history hotkeys держать нативную platform-matrix как product contract: macOS только `Cmd+Z` / `Cmd+Shift+Z`, Windows `Ctrl+Z` / `Ctrl+Y` с допустимым `Ctrl+Shift+Z`; любые cross-platform fallback shortcuts добавлять только по явному запросу.
  - Verification check: `src/lib/history/moduleHistory.test.ts` явно фиксирует `mac Ctrl+Z -> null`, `mac Cmd+Z -> undo`, Windows `Ctrl+Z/Ctrl+Y/Ctrl+Shift+Z`, а после правки проходят targeted history test и полный `npm run qa:agent`.

- 2026-04-01
  - Context: Повторяющиеся publish-конфликты в `CODEX_MEMORY.md`, `Docs/qa-implementation-log.md` и `Docs/triz-usage-log.md` сочетались с тем, что `--publish-main retry` не умел безопасно завершать уже начатый merge локального `main`.
  - Root cause pattern: Когда shared operational snapshots живут как обычный tracked diff в каждой task-ветке, multi-worktree publish превращает append-only память/логи в merge-hotspot; если conveyor не различает “новый merge” и “тот же merge уже начат”, оператор снова вручную дожимает `MERGE_HEAD`.
  - Prevention rule: Для routine operational docs использовать runtime-artifacts-first flow: capture перед task commit, sync только на local `main`, а в publish/merge командах сначала определять существующий `MERGE_HEAD` и auto-finish только same-task docs-only/clean state, иначе падать с blocking file list.
  - Verification check: `scripts/worktree-operational-docs.test.ts`, `scripts/worktree-main-merge-state.test.ts`, conveyor suites, `npm run typecheck`, `npm run qa:agent`.

- 2026-04-01
  - Context: `task:finish:core` после успешного task commit/push вошёл в реальный merge локального `main`, обнаружил конфликт только на стадии `git merge` и оставил основной worktree в незавершённом merge-state, который пришлось вручную abort/rescue.
  - Root cause pattern: Publish-конвейер, который ищет blocking conflicts только после mutating `git merge`, превращает прогнозируемый code/`CODEX_MEMORY` конфликт в рабочее повреждение локального `main` и смешивает “диагностику” с “применением”.
  - Prevention rule: Перед любым publish merge в local `main` сначала делать non-mutating `git merge-tree --write-tree --name-only --no-messages` preflight; реальные merge-разрешения запускать только если конфликтов нет или если конфликтует исключительно auto-resolvable docs set.
  - Verification check: `scripts/worktree-finish-core.test.ts` покрывает blocking code-conflict и docs-only preflight cases; после merge-rescue проходят `npm test -- --run scripts/worktree-finish-core.test.ts scripts/worktree-doc-conflicts.test.ts`, `npm run qa:agent`, а повторный publish не оставляет `main` в conflict state при forecast-blocked кейсе.

- 2026-04-01
  - Context: После UI-правки project-page header/timeline задача была сначала закрыта без живого browser smoke, а затем isolated `qa:smoke:pr` вскрыл системные проблемы runner-а: общий `.next/dev/lock`, drift `tsconfig`, и brittle bootstrap для seeded project route.
  - Root cause pattern: Для project-page layout/collapse work легко переоценить `qa:agent + reachability`, хотя такие проверки не подтверждают итоговый DOM/render behavior и не ловят environment-leaking seams самого browser QA.
  - Prevention rule: Любую project-page UI правку, затрагивающую layout/visibility/navigation/collapse, закрывать только после live browser smoke; если isolated Playwright упирается в shared frontend artifacts или bootstrap-url drift, сначала чинить runner/test seam и только потом считать QA завершённым.
  - Verification check: В QA-логе есть isolated Playwright PASS по релевантному сценарию и отдельный `qa:smoke:pr PASS`; `tsconfig.json` не получает одноразовых port-specific include, а smoke поднимается без зависимости от общего `.next/dev/lock`.

- 2026-04-01
  - Context: Пользователь показал, что Daily-отчет выводил задачу на старую дату из `plannedDailyHours`, хотя в Ганте задача уже была перенесена на другой день.
  - Root cause pattern: Report generators читали explicit `plannedDailyHours` как фиксированные calendar keys, тогда как scheduling/load seam уже трактовал их как movable per-day profile, который должен привязываться к текущему окну задачи.
  - Prevention rule: Для period/weekly/team report generation сначала переносить `plannedDailyHours` на текущие working dates задачи и только потом фильтровать по day/week/cycle; старые ключи описывают порядок профиля, а не авторитетные даты отчета.
  - Verification check: Общий helper-regression + report regressions должны покрывать `stale plannedDailyHours -> current task window` для `periodReports`, `weeklyReports` и backend `period-plans` API.

- 2026-04-01
  - Context: GitHub `QA Nightly` on `main` repeatedly failed after schedule/core changes: `qa:coverage:critical` missed the new parent-rollup seam path, and `qa:perf:critical` compared Linux GitHub runners against a single local-style baseline.
  - Root cause pattern: Critical QA gates become false-red when they encode environment and seam assumptions implicitly: a hardcoded seed-test list stops following the real coverage surface, and a single perf baseline drifts across `darwin` vs `linux` runners.
  - Prevention rule: Keep critical QA gates profile-driven. Coverage must resolve required seed tests from a per-target manifest, and perf baselines must support environment-specific overrides (`platform-arch` plus `-gha` for GitHub Actions). Any change in a seam tracked by `qa:coverage:critical` or `qa:perf:critical` must rerun that dedicated gate explicitly; `qa:agent` alone is not enough evidence.
  - Verification check: `scripts/coverage-critical.test.ts` guards the schedule manifest, `src/lib/perf/perfBaseline.test.ts` guards environment resolution, and `npm run qa:coverage:critical`, `npm run qa:perf:critical`, `npm run qa:agent` all pass on `HEAD f297d006`.

- 2026-03-31
  - Context: Пользователь попросил убрать красную подсветку всей строки задачи при перегрузке/нарушениях и полностью скрывать нарушения у задач со статусом `done`.
  - Root cause pattern: Когда один `hasCriticalViolations` одновременно управляет и row-level accent, и task-level affordances, UI начинает смешивать product semantics: шумит полной строкой там, где нужен только локальный сигнал на самой задаче, и легко забывает отдельную display-policy для `done`.
  - Prevention rule: Для Gantt violations держать отдельный shared display-policy seam, который решает что именно показывать (`taskViolations`, `title`, `flags`) по статусу задачи; красный акцент применять только к task bar и `?`, а для `done` возвращать пустой видимый набор нарушений.
  - Verification check: `src/lib/gantt/taskViolationVisibility.test.ts` покрывает `todo blocking`, `todo overload`, `done hides all`, `in-progress unchanged`; `rg -n "bg-red-50 ring-2 ring-red-500/70 ring-inset|ring-2 ring-red-600 ring-offset-1|bg-red-400/40" src/app/page.tsx` подтверждает удаление row-level красного accent при сохранении bar-level; `npm run typecheck`, `npm run qa:agent`, preview frontend `http://localhost:3000/gant/`, backend health `http://localhost:4000/api/health`.

- 2026-03-31
  - Context: Пользователь увидел ложное критическое нарушение `Начать точно` для задачи со стартом `31.03`, потому что constraint и actual start совпадали по календарному дню, но отличались по внутреннему времени после ISO/UTC hydrate.
  - Root cause pattern: В date-only scheduling flows опасно сравнивать constraint и task dates через raw `getTime()`; сериализация `YYYY-MM-DDT00:00:00.000Z` и локальная полуночь одного дня дают разные timestamp-ы и создают ложные `MSO/MFO` и соседние constraint violations.
  - Prevention rule: Для всех task date constraints сравнивать только локальный календарный день на shared helper-seam и переиспользовать этот helper и в live violations, и в move-preview validations; не дублировать inline switch-логику с raw timestamp comparison в `page.tsx`.
  - Verification check: `src/lib/gantt/taskConstraintViolation.test.ts` покрывает `MSO/MFO same local day with different timestamps` и соседний `SNLT` case; `npm test -- --run src/lib/gantt/taskConstraintViolation.test.ts src/lib/dateUtils.test.ts --pool=threads --poolOptions.threads.singleThread`, `npm run typecheck`, `npm run qa:agent`, preview frontend `http://localhost:3002/gant/`, backend health `http://localhost:4000/api/health`.

- 2026-03-31
  - Context: Новый regression-test на хронологию `Таймлайна` сначала ложно падал, потому что дата `2026-03-01` попала на выходной и shared helper корректно выровнял её на следующий рабочий день.
  - Root cause pattern: Тесты, которые проверяют порядок или длительность через календарные даты, легко начинают утверждать “сырая дата из фикстуры”, хотя production seam работает с effective working dates после выравнивания.
  - Prevention rule: В schedule/timeline regression-тестах использовать явные рабочие даты, если цель не в проверке weekend-alignment; когда alignment как раз важен, явно проверять `effectiveStartDate/effectiveFinishDate`, а не исходный literal.
  - Verification check: `src/lib/gantt/timelineView.test.ts` использует рабочие даты в chronology-кейсах, а targeted `npm test -- --run src/lib/gantt/timelineView.test.ts --pool=threads --poolOptions.threads.singleThread` проходит без ложного weekend-shift fail.

- 2026-03-31
  - Context: Пользователь уточнил, что порядок из `Ганта` нужен в `Таймлайне` только для задач с полностью совпадающими датами начала и конца; предыдущий фикс слишком широко перенёс Gantt sequence на весь default-order.
  - Root cause pattern: Для двух связанных представлений опасно не только держать независимые comparator-seam-ы, но и безусловно переносить tie-break одного view на весь comparator другого view; локальное правило для одинаковых задач превращается в глобальную регрессию хронологии.
  - Prevention rule: Default `Таймлайн` должен оставаться chronology-first (`effectiveStartDate -> effectiveFinishDate`), а shared Gantt order использовать только как tie-break для задач с полностью совпадающими effective start/finish; alternate sorts должны fallback-иться на тот же chronology helper.
  - Verification check: `src/lib/gantt/timelineView.test.ts` покрывает приоритет `start -> finish`, exact same-day Gantt tie-break, dependency/title fallback и chronology fallback внутри assignee-sort; `src/lib/projectViewState.test.ts` по-прежнему проверяет legacy `date_* -> gantt`, а targeted `npm test -- --run src/lib/gantt/timelineView.test.ts src/lib/projectViewState.test.ts --pool=threads --poolOptions.threads.singleThread` и `npm run typecheck` PASS.

- 2026-03-31
  - Context: Пользователь заметил, что задачи на вкладке `Таймлайн` на текущем дне идут в ином порядке, чем на `Ганте`, потому что flat-view жил на отдельной сортировке по датам.
  - Root cause pattern: Для двух представлений одного task-list опасно держать независимые comparator-seam-ы; даже если рендер общий, отдельная сортировка в auxiliary view быстро ломает визуальную parity и делает один и тот же набор задач “разным” в глазах пользователя.
  - Prevention rule: Для упрощённых/плоских проекций `Ганта` использовать shared flat-order seam, производный от Gantt sequence, а не вводить второй “удобный” sort по датам; legacy persisted sort-моды мигрировать на новый shared mode, чтобы фикс применялся сразу без ручного reset view-state.
  - Verification check: `src/lib/gantt/timelineView.test.ts` покрывает flat Gantt order + dependency/title fallback, `src/lib/projectViewState.test.ts` проверяет legacy `date_* -> gantt`, targeted `npm test -- --run src/lib/gantt/timelineView.test.ts src/lib/projectViewState.test.ts --pool=threads --poolOptions.threads.singleThread` и `npm run typecheck` PASS.

- 2026-03-31
  - Context: Пользователь показал, что календарь выбора даты в popup карточки задачи открывается частично за самой карточкой и визуально “исчезает”.
  - Root cause pattern: Shared `CalendarPopover` рендерился через portal в `document.body`, но держал слой ниже host popup/dialog; portaling снял проблему `overflow`, но не снял stacking conflict.
  - Prevention rule: Для portaled date-picker overlays держать canonical shared layer выше task popup/modal dialog в `CalendarPopover` и фиксировать этот инвариант unit-тестом на shared class builder; не лечить регрессию локальными `z-index` патчами в `page.tsx`.
  - Verification check: `src/app/_components/CalendarPopover.test.ts`, `npm run task:qa:agent -- --preview-mode restart`, preview `http://localhost:3000/gant` и backend health `http://localhost:4000/api/health`.

- 2026-03-23
  - Context: В больших проектах и после импорта из сценариев нижняя карта загрузки сотрудников могла показывать сплошные `0.0ч`, хотя сам Гант и назначенные ресурсы оставались корректными.
  - Root cause pattern: UI-level performance guard подменял shared planned allocation пустой картой по complexity threshold (`tasks × assignments > 8000`), то есть деградировал не способ вычисления, а саму продуктовую истину.
  - Prevention rule: Для employee load/heatmap нельзя использовать zero-fallback как perf-стратегию; при дорогом пересчете нужно выносить тот же shared planned-allocation seam в worker/off-main-thread, хранить last-good snapshot и явно показывать `stale/computing/error`.
  - Verification check: parity test `plannedResourceLoadWorker` vs direct snapshot calc, large-project regression выше старого threshold, `npm run qa:agent`, `npm run qa:smoke:pr`, локальный preview frontend `http://localhost:3001/gant/` + backend health `http://127.0.0.1:4000/api/health`.

- 2026-03-23
  - Context: Пользователь задал группе сценария имя `Курс № 18`, но после переноса в проект эпики всё равно создавались как `1.1`, `1.2`, а дочерние задачи получали только локальный суффикс `1/2/...`.
  - Root cause pattern: Нумерация scenario-transfer была разорвана на два независимых seam-а: родительские эпики брали `index + 1` из порядка групп, а дочерние задачи строились по схеме `title + unitIndex`, игнорируя явный номер, уже введённый пользователем в имени группы.
  - Prevention rule: Для сценарного переноса выделять shared `transfer number / ordinal` helper: сначала извлекать явный числовой suffix из имени группы, затем fallback-иться на порядок группы, и тем же ordinal-ом именовать и parent epic, и child task.
  - Verification check: `src/lib/scenarios/scenarioEpicTransfer.test.ts` покрывает ручной номер группы и child-task prefix, `npm run task:qa:agent -- --preview-mode reuse` PASS, `npm run dev:all` поднимает preview на `3000/4000`.

- 2026-03-23
  - Context: Изолированный Playwright smoke для Time Doctor import сначала упал после успешного импорта, потому что проверка искала текст в строке таблицы, а имя задачи рендерится в editable `input`.
  - Root cause pattern: Для project-task grids текст ячейки может жить не в text node строки, а в form control value, поэтому row-level `hasText(...)` даёт ложный QA-fail даже когда пользовательский результат уже достигнут.
  - Prevention rule: В browser QA для editable task tables использовать role-based row selectors или точечные `input[value=...]`/control selectors по фактическому DOM seam; не считать `hasText` на строке универсальной проверкой для editable-name колонок.
  - Verification check: `tests/e2e/pr-smoke.spec.ts` проверяет импортированную задачу через `input[type='text'][value='...']`, а `npm run qa:smoke:pr -- --grep "PR smoke: time doctor import normalizes structured unknown title and applies import"` проходит на изолированной SQLite.

- 2026-03-20
  - Context: GitHub `QA Nightly` стабильно падал на `better_sqlite3.node: invalid ELF header`, хотя `backend/node_modules/better-sqlite3/package.json` физически присутствовал в checkout.
  - Root cause pattern: Для backend native dependencies недостаточно проверять только существование файлов в `backend/node_modules`; tracked/vendored build-артефакт из другой ОС может пройти file-presence preflight и упасть только в runtime при `require("better-sqlite3")`.
  - Prevention rule: Для QA/preview backend preflight валидировать фактическую загрузку native addon (`require("better-sqlite3")`) и при fail выполнять `npm --prefix backend ci`; `backend/node_modules/` держать в `.gitignore` и не считать его каноническим источником зависимостей.
  - Verification check: `scripts/dependency-preflight.test.ts` покрывает invalid-runtime и validation-only ветки, `scripts/qa-e2e-isolated.mjs`/`scripts/worktree-finish-core.mjs` используют runtime validator, `npm run qa:nightly` проходит локально.

- 2026-03-16
  - Context: Пользователь сообщил, что после ручного пересчета дедлайна кнопка на мгновение становилась `Расчет актуален`, а затем сама возвращалась в `Пересчитать`.
  - Root cause pattern: Timer-based suppression (`setTimeout(0)`) для self-authored React state sync race-condition prone; passive effect, который ставит dirty/stale flag, может выполниться позже таймера и повторно открыть только что закрытое состояние.
  - Prevention rule: Для derived freshness/dirty indicators не снимать suppression таймером; queue/consume suppression прямо в том эффекте, который маркирует состояние stale, чтобы внутренний sync-write не считался внешним пользовательским изменением.
  - Verification check: Есть shared helper на suppression queue/consume и regression-test, который подтверждает: queued suppressions расходуются по одной, после чего stale-marking снова разрешается.

- 2026-03-16
  - Context: Пользователь не мог изменить часы в левом столбце Ганта у задачи с явным сегментом: после ввода число сразу откатывалось назад.
  - Root cause pattern: Scheduler и allocation уже считали explicit `segments.loadHours` / `segments.unitCount` каноническим профилем, но manual task-level edit path менял только `task.work` / `task.workUnits`, поэтому следующий derived recalculation возвращал старую сумму сегментов и делал UI no-op.
  - Prevention rule: При ручном редактировании task-level total для сегментированной задачи синхронно ребалансировать explicit segment metrics на общем helper-seam до любого `recalculateProject`/autosave; не полагаться на изменение `task.work` в одиночку.
  - Verification check: `src/lib/gantt/segments.test.ts` держит proportional rebalance + zero-profile fallback + clear-on-zero, isolated Playwright smoke на temp SQLite подтверждает `8 -> 4` и сохранение после reload, `npm run qa:agent` PASS.

- 2026-03-16
  - Context: Пользователь показал, что после переноса задачи на выходной бар Ганта корректно занимает weekend day, но нижний блок загрузки оставляет на этом дне `0.0ч`.
  - Root cause pattern: Shared planned allocation helper считал календарную недоступность ресурса более сильным источником, чем канонический `task.manualWorkingDates`, поэтому ручной weekend move жил в окне задачи, но выпадал из `resourceLoadMap`.
  - Prevention rule: В planned allocation трактовать `manualWorkingDates` как authoritative scheduled dates для load-map accounting; на таких датах нельзя обнулять planned hours из-за non-working calendar, иначе ломается parity между Гантом и heatmap.
  - Verification check: `src/lib/schedule/resourceAllocation.test.ts` покрывает manual weekend cases и для `plannedDailyHours`, и для обычного `task.work`, а non-manual unavailable day остается в spillover; `npm run qa:agent` PASS.

- 2026-03-15
  - Context: Пользователь показал, что после переноса задачи на выходной `Гант` дорисовывает дополнительный будний сегмент, хотя во вкладке `Задачи` у этой задачи остается один явный сегмент.
  - Root cause pattern: После рефактора `recalculateProject` сохранилась проверка только на `plannedDailyHours`, а shared helper для explicit `segments.loadHours` потерялся; auto-duration и spillover-leveling снова начали растягивать задачи с фиксированным сегментным профилем.
  - Prevention rule: В scheduling recalculation считать explicit `segments.loadHours` таким же fixed daily profile, как `plannedDailyHours`, и пропускать через это правило и auto-duration, и spillover-leveling.
  - Verification check: `src/lib/schedule/recalculateProject.test.ts` держит кейс `MSO weekend + one explicit load segment`, где после `recalculateProject()` задача остается `1 day / 1 segment`, а `npm run qa:agent` проходит.

- 2026-03-15
  - Context: Первый `task:qa:agent -- --preview-mode restart` для этой задачи упал на `qa:smoke:pr`, потому что в worktree уже работал ручной `dev:all`, и новый `next dev` не смог взять `.next/dev/lock`.
  - Root cause pattern: Preview-backed QA в одном и том же worktree конфликтует сам с собой, если старый owner `next dev`/`dev:all` не остановлен до нового restart-цикла.
  - Prevention rule: Перед повторным `task:qa:agent --preview-mode restart` в том же worktree сначала останавливать существующий `dev:all/next dev` процесс или явно выбирать `--preview-mode reuse`; не допускать параллельных владельцев `.next/dev/lock`.
  - Verification check: После остановки старого preview `task:qa:agent -- --preview-mode restart` доходит до `qa:smoke:pr`, пишет `PREVIEW_READY` и сохраняет QA-checkpoint без lock-ошибки.

- 2026-03-15
  - Context: Пользователь заметил, что пунктирный shadow при переносе задачи на `Ганте/Таймлайне` больше не показывает полный сдвиг задачи и разрывы между сегментами.
  - Root cause pattern: Drag-preview path может обновить только окно задачи (`startDate/duration/breakDates`) и забыть про segment geometry, из-за чего WYSIWYG-preview и фактический move расходятся именно на split/gapped задачах.
  - Prevention rule: Для whole-task drag строить и хранить preview через общий segment-aware seam; если задача уже имеет explicit segments, после успешного move-gate применять те же moved segments к задаче, а не оставлять только window-only update.
  - Verification check: `src/lib/gantt/dragPreview.test.ts` покрывает сборку preview из explicit segments и clone/drop-path, а `npm run qa:agent` проходит после правки.

- 2026-03-15
  - Context: При открытии любого проекта локальный preview несколько раз в секунду возвращал экран к логотипу-заглушке и спамил `/api/state` на том же `projectId`.
  - Root cause pattern: Bootstrap `useEffect` был связан с callback-ами, чья identity менялась от mutable workspace state (`projectStartDate` / apply-view-state path), поэтому обычные state updates внутри проекта ошибочно выглядели как смена route-target.
  - Prevention rule: Для project/workspace bootstrap в React использовать явный route identity key и ref-based state applier; initial load-effect не должен зависеть от callback-ов, которые пересоздаются при изменении live workspace state.
  - Verification check: Headless repro на `/gant/p/:projectId` показывает только начальный burst `/api/state`, `project-app-loading` исчезает один раз и не возвращается, а seam-level test на load key проходит.

- 2026-03-15
  - Context: Пользователь сообщил, что Time Doctor import помечает нужные строки как `Другой проект`, а поле `Поиск задачи` не находит вручную выбранные merge-targets.
  - Root cause pattern: В import decision-flow легко смешать hard validation и soft heuristics: project mismatch уходит в `blocked`, а search-input фильтрует только precomputed resource-scoped suggestions, из-за чего manual override формально есть в UI, но фактически недоступен.
  - Prevention rule: Для import/manual-merge flow держать `blocked` только для структурно невалидных строк, а все override-able причины пропускать через decision model; ручной search для merge-targets должен искать project-wide и отдельно сохранять выбранный target вне текущей фильтрации.
  - Verification check: Focused planner tests подтверждают, что valid `other-project` rows становятся decisions, query находит project-wide target, а выбранный target не исчезает после смены search string.

- 2026-03-15
  - Context: Smoke по add-segment flow показал расхождение между raw `tasksData` и derived `schedulePreview.scheduledTasks`: вкладка `Задачи` держала два сегмента, а `Гант/Таймлайн` схлопывали их в один бар после `recalculateProject()`.
  - Root cause pattern: В scheduler pipeline легко сдвинуть `task.startDate` и забыть синхронно сдвинуть explicit `task.segments`, после чего canonical sync перестраивает окно задачи как один непрерывный сегмент.
  - Prevention rule: При изменениях в scheduling/recalc path для задач с explicit segments проверять не только raw state, но и derived `schedulePreview.scheduledTasks`; если scheduler двигает старт задачи, он должен двигать и `task.segments` до canonical sync.
  - Verification check: Перед завершением bugfix прогонять либо focused unit-test на `recalculateProject`, либо browser smoke, который подтверждает одинаковое число сегментов в `Tasks` и в `Gantt/Timeline`.

- 2026-03-15
  - Context: После выравнивания legacy `Автоотчета периода` пользователь отдельно уточнил, что базовый режим панели должен открываться сразу в `Daily`, а не в `Cycle`.
  - Root cause pattern: В больших UI-модулях легко исправить основной flow и пропустить дефолтный `useState`, из-за чего формально работающий экран всё равно стартует не в ожидаемом режиме.
  - Prevention rule: Для multi-mode панелей после behavior/UI правок отдельно проверять initial state (`useState` defaults) и подтверждать его живым DOM-считыванием в preview, а не только чтением кода.
  - Verification check: В preview первый `select` панели `Автоотчет периода` имеет `value="day"` без ручного переключения.

- 2026-03-15
  - Context: PR smoke repeatedly fell on project-page tab/add-group controls in headless dev runtime even after stable selectors were added; Playwright kept seeing detached header nodes and fresh QA projects often had no prerequisite structure for scroll/segment scenarios.
  - Root cause pattern: In dev smoke, project-page header controls are not a reliable setup seam: tabs/remount-heavy header DOM can invalidate click actionability, and fresh isolated QA projects may legitimately lack groups/segments/overflow required by deeper UI cases.
  - Prevention rule: For project-page smoke use canonical route/state seams for navigation (`?tab=...`) and treat missing seed prerequisites as explicit `skip`; do not couple smoke setup to unstable header controls when the scenario being verified is not header-control CRUD itself.
  - Verification check: `qa:smoke:pr` passes with project tab navigation through `?tab=...`, skipped cases cite missing seed prerequisites, and no QA fixture leaks remain after the run.

- 2026-03-15
  - Context: После cleanup orphan QA-проектов пользователь все еще видел `Codex QA ...` в уже открытом списке проектов, хотя backend API и SQLite были чистыми.
  - Root cause pattern: List view делал одноразовый fetch на mount и не перевалидировал данные, если сущности изменились внешним процессом (cleanup script, другая вкладка, QA runner).
  - Prevention rule: Для списков, чьи данные могут мутировать вне текущего компонента, добавлять revalidation seam на `focus/pageshow/visibilitychange` и включать post-cleanup UI refresh-check в QA.
  - Verification check: `projectListAutoRefresh` tests PASS, список проектов перечитывается после возврата фокуса/видимости, headless UI после cleanup показывает только актуальные записи.

- 2026-03-15
  - Context: Локальная рабочая SQLite накопила `QA project` / `QA debug` записи, хотя cleanup по правилам считался обязательным после e2e QA.
  - Root cause pattern: Формальное правило cleanup без runtime fail-fast guard легко обходится ad-hoc/local Playwright прогоном; один `finally` в happy-path helper не закрывает осиротевшие сущности после ручного/debug-сценария.
  - Prevention rule: Любой local browser QA, который создает тестовые сущности, должен либо идти через isolated DB (`QA_E2E_DB_PATH`), либо аварийно завершаться до создания данных; для recovery должен существовать отдельный sweep-command, удаляющий orphan QA-проекты по каноническому prefix.
  - Verification check: helper блокирует localhost QA без `QA_E2E_DB_PATH`, тесты покрывают policy/cleanup seam, а `npm run qa:cleanup -- --include-legacy --dry-run` показывает `0` после cleanup.

- 2026-03-15
  - Context: Повторяющиеся CSV/table bugs в Budget и Time Doctor раньше лечились локальными header/index поправками в UI, из-за чего одно исправление не переносилось на соседние формы входных данных.
  - Root cause pattern: Для табличного/CSV flow легко сделать точечный patch на один набор колонок или один порядок `row[n]`, оставив дублированную schema-логику в feature-layer и не сформулировав общий инвариант.
  - Prevention rule: Для любых bugs в parser/import/table mapping сначала выделять общий resolver/validator seam с canonical roles, confidence и ambiguity diagnostics; feature code должен потреблять semantic column map и не читать raw indices напрямую. Если общий seam в текущем scope невозможен, фикс обязан быть оформлен как `Exception` с причиной, риском, rollback и планом снятия долга.
  - Verification check: В diff есть shared resolver + минимум два consumer-а, QA matrix покрывает source case + 2 adjacent cases + 1 same-class different input shape, а финальные артефакты содержат либо `Systemic fix`, либо явный `Exception`.

- 2026-03-15
  - Context: Пользователь указал, что календарь выбора дат визуально совпадает только в сценариях, а в остальных экранах UI разъехался между дублированными popup-блоками и нативными `type="date"`.
  - Root cause pattern: Когда один и тот же date-picking flow реализован и как custom portal, и как browser-native input, визуал и поведение неизбежно расходятся, а точечный restyle не закрывает соседние сценарии.
  - Prevention rule: Для user-facing выбора дат держать единый shared seam (`CalendarPopover` / `InlineDatePicker`) и подключать все новые/исправляемые сценарии через него; не копировать календарную разметку инлайн и не возвращать `type="date"` в `src` без явного product-исключения.
  - Verification check: В `src` нет `type="date"`, popup-календари рендерятся через shared component, а минимальный unit test покрывает общую сетку/формат даты.

- 2026-03-13
  - Context: Пользователь повторно уточнил, что нужный формат относится не к новому блоку `Планы команды`, а к legacy `Аналитика -> Автоотчет периода`, где markdown по-прежнему выходил со старой шапкой и бюджетами.
  - Root cause pattern: В репозитории одновременно живут похожие reporting flows (`team plans`, `period auto-report`), и по названию "план" легко исправить соседний контур, не затронув реальный источник пользовательского файла.
  - Prevention rule: Если пользователь присылает фактический markdown/скрин из `Аналитики`, сначала трассировать точный generator path до функции рендера (`periodReports` vs `periodPlans`) и только потом менять формат.
  - Verification check: Перед финальным ответом либо unit-test, либо preview smoke должен подтвердить первые строки реального markdown (`# Daily/Weekly ...`) именно для нужного UI-контура.

- 2026-03-13
  - Context: Новый backend round-trip test на workspace persistence сначала показал, что `saveNamedState` теряет `viewState`, хотя live project already stored it in `projects.view_state`.
  - Root cause pattern: При export helper с override-объектом опасно передавать optional ключи со значением `undefined`, если downstream logic различает `hasOwnProperty(key)` и `key absent` и трактует наличие ключа как явный override.
  - Prevention rule: Для export/restore override-объектов собирать payload sparsely: добавлять optional keys только когда override действительно задан, и покрывать round-trip test-ом путь `persist live state -> named snapshot -> restore`.
  - Verification check: В tests есть regression на `saveNamedState(...undefined...)`/`restoreProjectWorkspace(...)`, а saved workspace `v2` сохраняет и возвращает `viewState` без потери.

- 2026-03-13
  - Context: Первый `qa:agent` на weekly feature упал на `react-hooks/set-state-in-effect` в новом `WeeklyReportPanel`, потому что default selected week синхронизировался через `useEffect`.
  - Root cause pattern: Для derived UI-selection state в React легко по привычке добавить синхронный `setState` в эффект, хотя состояние целиком выводимо из текущего props/state и должно считаться без эффекта.
  - Prevention rule: Если значение можно полностью вывести из `props + local state` (selected id, fallback option, resolved tab/week), использовать derived `useMemo`/local expression и не синхронизировать его через `useEffect -> setState`.
  - Verification check: Перед финальным QA гонять `eslint` по новым React-компонентам и отдельно проверять отсутствие `react-hooks/set-state-in-effect`.

- 2026-03-13
  - Context: Во время hardening-батча новые tests для legacy scenario migration сначала сломали `typecheck`, потому что legacy-shaped fixture был приведён напрямую к строгому `ScenarioLine`.
  - Root cause pattern: В compatibility-тестах прямой cast object literal к строгому runtime-типу может падать на этапе компиляции раньше, чем будет проверен реальный migration/fallback path.
  - Prevention rule: Для legacy-shaped fixtures в TypeScript tests использовать helper/type guard или `unknown` bridge вместо прямого приведения literal-объекта к строгому приложенческому интерфейсу.
  - Verification check: После добавления compatibility tests запускать `npm run typecheck` и проверять, что fixture-компиляция обходится без `as any`.

- 2026-03-12
  - Context: После доработки scenario comparison/optimizer `qa:agent` упал не на изменённых модулях, а на baseline perf guard `calculateScenarioMetrics`, хотя targeted tests и standalone build прошли.
  - Root cause pattern: При крупных изменениях вокруг сценарной аналитики репозиторный perf-baseline может выглядеть как регрессия фичи, даже если изменён только потребитель метрик, а не сам hot path.
  - Prevention rule: Для изменений в `src/lib/scenarios/*`, которые не модифицируют `calculateScenarioMetrics`, после targeted tests отдельно запускать `npm run typecheck`, профильные scenario-regression tests и фиксировать baseline perf-test как separate QA debt, если падает только `src/lib/perf/perf-critical.test.ts`.
  - Verification check: В `Docs/qa-implementation-log.md` есть отдельные стадии `targeted unit coverage`, `scenario regression tests`, `qa:agent` с явной классификацией perf-fail как baseline вне task-scope.

- 2026-03-12
  - Context: Finish-конвейер многократно упирался в `src/lib/perf/perf-critical.test.ts`, потому что perf guard выполнялся внутри обычного `npm test` и тем самым нарушал контракт `qa:agent` как детерминированного базового gate.
  - Root cause pattern: Критичный perf-guard, предназначенный для отдельного профиля `qa:perf:critical`, может случайно оказаться в общем test-suite и блокировать unrelated feature/doc tasks ложными baseline-fails.
  - Prevention rule: Perf baseline tests должны запускаться только при явном флаге/команде (`qa:perf:critical`) и не должны входить в базовый `npm test`, который используется внутри `qa:agent` и finish-conveyor.
  - Verification check: `npm run qa:agent` не исполняет `critical performance baseline`, а `npm run qa:perf:critical` по-прежнему запускает `src/lib/perf/perf-critical.test.ts`.

- 2026-03-12
  - Context: После добавления GitHub-native security checks локальный `zizmor` сразу поднял high-priority finding на workflow `uses:` references, закреплённые только на тегах.
  - Root cause pattern: При hardening GitHub Actions легко добавить новые security jobs, но оставить существующие action references на mutable tags, что создаёт supply-chain риск и мгновенно бьёт по `actions-security`.
  - Prevention rule: Любое изменение `.github/workflows/*` завершать локальным `actionlint` + `zizmor`; все `uses:` в затронутых workflow пиновать на commit SHA с комментарием версии тега.
  - Verification check: `actionlint` проходит, `zizmor` возвращает `No findings to report`, а все `uses:` в изменённых workflow имеют формат `owner/action@<sha> # vX`.

- 2026-03-13
  - Context: После feature-правки `reconciliation/page` finish-conveyor повторно падал на `perf-critical`, потому что `calculateScenarioMetrics` для простого scenario-forecast использовал полный CPM scheduler с backward-pass.
  - Root cause pattern: Общий helper может тянуть существенно более тяжелый алгоритм, чем нужен конкретному consumer-у, и baseline perf-gate проявляет это только на финальном детерминированном прогоне.
  - Prevention rule: Если consumerу нужны только `forecast start/finish/duration`, сначала проектировать отдельный lightweight forward-only расчет и лишь затем подключать общий CPM; при любом perf-fail обязательно прогонять и regression-тест модуля, и `perf-critical`.
  - Verification check: В diff есть явное отделение lightweight forecast от общего scheduler-пути, а QA содержит `npm test -- src/lib/scenarios/calculateScenarioMetrics.test.ts` и `npm test -- src/lib/perf/perf-critical.test.ts`.

- 2026-03-12
  - Context: Во время feature-задачи по `plan/fact` полный `qa:agent` упал на `perf-critical` для `calculateScenarioMetrics`, хотя затронуты были только `reconciliation` и analytics UI.
  - Root cause pattern: Общий deterministic gate может сигнализировать FAIL из-за baseline perf-долга вне changed scope, и без отдельной классификации это выглядит как регрессия текущего diff.
  - Prevention rule: Если `qa:agent` падает на perf/security baseline вне измененных модулей, обязательно сделать узкий re-run упавшего теста, отдельно прогнать `typecheck/build` по текущему diff и зафиксировать scope rationale в `Docs/qa-implementation-log.md` вместо безадресного FAIL.
  - Verification check: В QA-логе есть отдельные записи для `qa:agent`, узкого re-run baseline-теста, `typecheck/build`, и явно указано, что fail находится вне измененных файлов.

- 2026-03-31
  - Context: Deploy conveyor failed at step 1 because the default SSH key path still pointed to an old local `Vibe/...` location after the operator moved the key into `Yandex.Disk`.
  - Root cause pattern: Hardcoded local infrastructure paths in shared deploy defaults silently drift from the operator workstation layout and only fail at rollout time.
  - Prevention rule: When deployment credentials depend on a local absolute path, keep the tracked default aligned with the current operator storage location and prefer one canonical path used by both deploy and prod DB scripts.
  - Verification check: `rg -n "bbai-vibe\\.pem" scripts/deploy-agent.mjs scripts/db-prod-agent.mjs` shows the canonical Yandex.Disk path via `resolveConfig`, and `npm test -- --run scripts/deploy-agent.test.ts --pool=threads --poolOptions.threads.singleThread` passes.
  - Context: Во время интеграции нескольких open worktree `qa:smoke:pr` упал на baseline `project-crud-status` до завершения task-specific smoke-кейсов, хотя merged preview поднялся и все новые unit/regression tests прошли.
  - Root cause pattern: Агрегационный publish может наследовать unrelated smoke-failure из общего bootstrap-флоу, и без явной классификации такой FAIL выглядит как регрессия текущего merge-набора.
  - Prevention rule: Для conveyor-publish по агрегированной ветке сначала классифицировать первый упавший smoke-spec по области; если он вне changed feature surfaces, фиксировать spec/artifacts/scope note в QA-логе и отдельно подтверждать task-scoped coverage, а не помечать FAIL как безымянную регрессию merge-набора.
  - Verification check: В `Docs/qa-implementation-log.md` для интеграционного publish есть явные поля `failing spec`, `artifact path`, `scope rationale`, `preview URLs` и отдельный статус task-scoped tests.

- 2026-03-10
  - Context: В UI-задаче точечная правка прошла, но `npm run task:qa:agent` упал до старта checkpoint-а из-за `SyntaxError: Duplicate export`, а фолбэк `npm run qa:agent` затем уперся в baseline perf-test вне зоны изменений.
  - Root cause pattern: Конвейерная QA-обертка может ломаться на инфраструктурной ошибке скрипта раньше task-level проверки, и без явного фолбэка это скрывает реальный статус изменения.
  - Prevention rule: Если `task:qa:agent` падает до выполнения стадий, сразу запускать фолбэк `npm run qa:agent` и `npm run dev:all`, а в QA-логе отдельно классифицировать `wrapper failure` и `baseline failure` относительно task scope.
  - Verification check: В `Docs/qa-implementation-log.md` есть отдельные стадии для `task:qa:agent`, `qa:agent` и `dev:all` с явной причиной падения и runtime-URL preview.

- 2026-03-10
  - Context: Во время ручного fallback для `qa:smoke:pr` попытка заменить runtime статическим export-сервером дала ложный bootstrap и 404 на маршрутах `/gant/p/<projectId>` после создания проекта.
  - Root cause pattern: Static export может отдать `/gant/`, но не воспроизводит динамический project-route/runtime, который нужен smoke-тестам CRUD/Tasks/Gantt flows.
  - Prevention rule: Для ручного fallback `qa:smoke:pr` не подменять Next runtime статической раздачей `out`; если штатный isolated webServer заблокирован по портам, запускать smoke только на живом Next runtime или явно фиксировать QA как blocked-by-environment.
  - Verification check: Перед ручным smoke проверить, что после `Создать проект` маршрут `/gant/p/<projectId>` реально открывается и видна кнопка `Гант`; иначе не считать запуск валидным smoke.

- 2026-03-15
  - Context: После фикса segment parity dependency-тесты упали на `FS lag`/`FF behavior`, а `qa:smoke:pr` продолжал краснеть только потому, что старый preview уже занимал `3000/4000`.
  - Root cause pattern: Helper вокруг optional `task.segments` может незаметно вернуть stale task и откатить dependency-shifted `startDate`; параллельно локальный isolated smoke не должен предполагать, что общие dev-порты свободны.
  - Prevention rule: В scheduling helper-ветках без сегментов всегда сохранять уже пересчитанный `startDate`; для локального Playwright QA выделять отдельные frontend/backend порты на каждый прогон и передавать backend origin через `NEXT_PUBLIC_API_URL`.
  - Verification check: `src/lib/schedule/calculateSchedule.dependency.test.ts` PASS, `npm run qa:smoke:pr` PASS при занятом `localhost:3000/4000`, `npm run task:qa:agent -- --preview-mode restart` PASS.

- 2026-03-04
  - Context: Пользователь повторно указал на регрессию качества ответа при блокировке deploy по pending migration: был выдан только общий совет `запусти db:prod:migrate` без запрошенной конкретики.
  - Root cause pattern: Правило детального migration triage оставалось частично в оперативной памяти/QA-разделе и не было закреплено единым обязательным форматом во всех каноничных governance-источниках.
  - Prevention rule: При каждом `deploy`-блокере `pending migrations` обязательно выдавать 5-блочный triage: `id`, `дата+commit`, `что меняет`, `на что влияет`, `рекомендация + следующая команда`; после решения всегда показывать повторный `db:prod:status`.
  - Verification check: В ответе на deploy-blocker присутствуют все 5 блоков и отдельная строка со статусом `pendingCount` после действия (`migrate`/`skip`).

- 2026-03-02
  - Context: Пользователь потребовал исключить проверки на рабочих проектах/БД и добавить UI gate, потому что без UI можно получить ложный PASS для project create/archive/delete/status.
  - Root cause pattern: QA контур мог проходить без изоляции данных и без обязательной UI-валидации CRUD-потока проекта, что скрывает реальные регрессии и оставляет следы в рабочей базе.
  - Prevention rule: Локальные UI smoke/nightly запускать только на временной копии SQLite, каждый тест выполнять на fresh QA-проекте с обязательным cleanup; падение cleanup или UI smoke считать блокирующим FAIL.
  - Verification check: `qa:smoke:pr`/`qa:e2e:nightly` идут через `scripts/qa-e2e-isolated.mjs`, есть тест `tests/e2e/project-crud-status.spec.ts`, `task:qa:agent` условно запускает `qa:smoke:pr` и не пишет checkpoint при FAIL.

- 2026-03-02
  - Context: Пользователь указал, что отчёт `preview partial` из-за `.next/dev/lock` неприемлем и ожидал либо controlled restart, либо явный выбор reuse/restart перед продолжением.
  - Root cause pattern: Preview-automation пыталась стартовать `dev:all` поверх уже активного runtime, что давало полу-валидный результат вместо управляемого операционного решения.
  - Prevention rule: При конфликте preview-процессов вводить явный mode gate `ask|reuse|restart` (по умолчанию `ask`), и блокировать продолжение до явного выбора оператора.
  - Verification check: Скрипты `worktree-qa-agent` и `worktree-finish-core` поддерживают `--preview-mode`; тесты `scripts/worktree-preview-utils.test.ts`, `scripts/worktree-qa-agent.test.ts`, `scripts/worktree-finish-core.test.ts` проходят, `qa:agent` PASS.

- 2026-03-02
  - Context: Пользователь сообщил, что на проде новый проект не сохраняется в списке, а archive/delete в списке проектов стабильно возвращают ошибку.
  - Root cause pattern: Клиент и сервер жёстко зависели от `PATCH/PUT/DELETE`; при ограничениях reverse-proxy на mutating methods операции silently/явно падали без совместимого fallback пути.
  - Prevention rule: Для критичных mutating API (`state save`, `project archive/delete`) поддерживать fallback `POST + method override` на клиенте и middleware-переопределение метода на backend.
  - Verification check: Регрессии в `src/lib/api.httpMethodFallback.test.ts` (block `405` -> fallback `POST`), плюс `npm run qa:agent` PASS.

- 2026-03-02
  - Context: Пользователь сообщил, что после работы в нескольких worktree и деплоя на прод попала только часть изменений.
  - Root cause pattern: Deploy-конвейер обновлял backend из удалённого `origin/main`, но frontend собирал из локального дерева без preflight на чистоту/синхронизацию `main`, что позволяло выкатывать разные ревизии.
  - Prevention rule: Перед `deploy:agent` всегда блокировать rollout, если локальный `main` грязный или `HEAD != origin/main`; продолжать только после синхронизации (`git pull --ff-only origin main`) и чистого дерева.
  - Verification check: Регрессионные тесты `scripts/deploy-agent.test.ts` покрывают оба кейса (`main not synced`, `dirty tree`) и проходят вместе с happy-path.

- 2026-03-02
  - Context: Пользователь потребовал, чтобы при блокировке деплоя по pending DB migration агент не ограничивался командой `db:prod:migrate`, а сразу давал forensic-разбор (даты, содержимое, происхождение по задачам) и практический совет.
  - Root cause pattern: Операционный ответ на deploy preflight часто был бинарным (`есть pending -> мигрируй`) без достаточного контекста для безопасного решения на проде.
  - Prevention rule: При `deploy:agent` fail-fast из-за pending migrations всегда выполнять и показывать migration triage: список pending id, commit/дата добавления migration id, фактическое содержимое миграции (DDL/DML), ссылки на связанные task/QA записи и явную рекомендацию `применять/не применять` с оценкой риска.
  - Verification check: В ответе перед/вместо запуска `db:prod:migrate` присутствуют 4 блока: `pending ids`, `created at + commit`, `what changes`, `recommendation`; после этого фиксируется выбранное действие (migrate/skip) и итоговый `db:prod:status`.

- 2026-03-02
  - Context: После первого фикса пользователь сообщил, что drag всё ещё не работает (normal и Alt) на конкретном URL проекта с дальним горизонтальным скроллом.
  - Root cause pattern: Pointer math использовала `timelineStart.getBoundingClientRect().left` (уже с учётом scroll) и дополнительно прибавляла `scrollLeft`, из-за чего индекс дня зажимался в край и `offsetDays` становился `0`.
  - Prevention rule: Для расчёта дня указателя в скролл-контейнерах использовать одну систему координат: базовый `left` от контейнера + отдельный `scrollLeft`; не смешивать viewport-left потомков (которые уже включают scroll) с добавлением scroll повторно.
  - Verification check: Repro на `http://localhost:3000/gant/p/project-1771832570089-doqac/` проходит (normal drag меняет `startDate`), `npm run qa:agent` PASS.

- 2026-03-02
  - Context: При `Alt`-перетаскивании задача визуально попадала на выходной, но после `mouseup` откатывалась на рабочий день.
  - Root cause pattern: Drop-логика повторно пересчитывала preview по `event.altKey`; modifier-state в `mouseup` может не совпадать с последним отрисованным preview.
  - Prevention rule: Для drag с модификаторами применять на drop последний отображенный preview (WYSIWYG), а состояние `Alt` определять устойчиво (`event.altKey || keyboardState`), чтобы исключить рассинхрон между preview и commit.
  - Verification check: Регрессия покрыта `src/lib/gantt/dragPreview.test.ts` (`selectDropPreview`) + полный `npm run qa:agent` PASS.

- 2026-03-02
  - Context: Пользователь сообщил, что Undo/Redo работает нестабильно и потребовал отдельную логику для macOS/Windows только в активном окне.
  - Root cause pattern: Keyboard handler использовал общий `Ctrl|Cmd+Z` путь без platform-specific маппинга (`Ctrl+Y` на Windows) и без явного focus/visibility gate для окна.
  - Prevention rule: Для глобальных hotkeys всегда выделять platform-aware resolver (`mac/windows/other`) и пропускать обработку, если окно не в фокусе или не видно (`document.hasFocus()`, `visibilityState === "visible"`).
  - Verification check: Добавить unit-тесты на platform shortcut matrix и прогонять `qa:agent` после интеграции хэндлера в UI.

- 2026-02-25
  - Context: После фикса `plannedDailyHours` пользователь продолжал видеть старое поведение (`не изменилось`), а в локальной БД отсутствовала колонка `tasks.planned_daily_hours`.
  - Root cause pattern: Логика была добавлена в уже существующую миграцию `20260226_legacy_schema_bootstrap`; для БД, где эта миграция уже помечена `applied`, новый DDL больше никогда не запускался.
  - Prevention rule: Любое изменение схемы после релиза оформлять только новой миграцией с новым id; не дописывать DDL в тело уже applied-миграции.
  - Verification check: Добавлен backend регрессионный тест `backend/tests/contracts/db-migrations.test.mjs`, который воспроизводит «legacy applied + missing column» и проверяет, что `initDb()` добавляет `planned_daily_hours`.

- 2026-02-25
  - Context: Появился риск неявных изменений production SQLite при деплое и старте backend, что конфликтует с требованием ручного контроля рабочей структуры БД.
  - Root cause pattern: Автоматический schema-bootstrap в runtime и отсутствие явного DB preflight в deploy-конвейере смешивают rollout кода и lifecycle миграций.
  - Prevention rule: Для production запускать миграции только вручную через `db:prod:*`; в deploy добавлять fail-fast preflight на pending migrations, а backend startup в strict режиме должен завершаться ошибкой до запуска API.
  - Verification check: `deploy:agent` останавливается при `pendingCount > 0` с командой `db:prod:migrate`; `db-cli status/migrate` и startup strict-mode не выполняют автомиграции.

- 2026-02-25
  - Context: Пользователь сообщил о расхождении часов между сценарием и проектом (`unitCount=10`, `minutesPerUnit=2`, `5 эпиков`) и о ложной загрузке `10ч` в день после переноса.
  - Root cause pattern: Разные контуры использовали разные источники истины (в сценарии формула без `unitCount`, в проекте fallback от округлённых сегментов `duration × capacity`, в переносе — дата проекта вместо даты сценария).
  - Prevention rule: Для сценарных строк и переноса использовать единый helper часов (`unitCount × minutesPerUnit / 60`) и считать перенос от `scenario.startDate`; сегментные часы учитывать только при явно заданных `segments.loadHours`, иначе брать `task.work`/норматив.
  - Verification check: Регрессии в `calculateScenarioMetrics.test.ts`, `calculateResourceBasedSchedule.test.ts`, `resourceAllocation.test.ts` + `qa:agent` PASS.

- 2026-02-25
  - Context: Пользователь сообщил, что при создании нового worktree локальная БД пустая и для проверки каждый раз приходится создавать данные заново.
  - Root cause pattern: `backend/data/gantt-bb.sqlite` хранится отдельно в каждом worktree, а `task:start` не переносил рабочий snapshot из `main`.
  - Prevention rule: В `task:start` после `git worktree add` автоматически копировать SQLite-файл из локального `main`-worktree в новый worktree (с fallback на текущий repo-root и флагом opt-out `--no-copy-main-db`).
  - Verification check: В новом state/task-history фиксируются `dbBootstrap*` поля и при старте нового worktree создается непустой `backend/data/gantt-bb.sqlite` без ручного seed.

- 2026-02-25
  - Context: Пользователь потребовал, чтобы локальный preview поднимался до команды `Заверши задачу`, а после merge/publish в `main` дерево оставалось чистым за счет автокоммита.
  - Root cause pattern: Preview-gate был привязан только к `task:finish:core`, что вынуждало подтверждать проверку в конце; publish-пайплайн в `main` не имел встроенного автокоммита tracked-изменений.
  - Prevention rule: Поднимать preview в `task:qa:agent` и сохранять `previewPreparedSha`; в `task:finish:core` при совпадении `HEAD` и `previewPreparedSha` пропускать повторный preview-prompt. В publish-стадиях `main` (`task:finish:core` и `task:merge:main`) перед push автокоммитить tracked-изменения и валидировать чистое дерево после push.
  - Verification check: `task:qa:agent` пишет `PREVIEW_READY (source=qa_cycle)` и `previewPreparedSha`; `task:finish:core` пишет `preview_ok_auto` без запроса `--preview ok|skip` при том же `HEAD`; `PUSH_MAIN` содержит `autocommit_applied/autocommit_sha`, а `git status --porcelain` в `main` пустой после publish.

- 2026-02-25
  - Context: Пользователь зафиксировал, что агент завершал задачи без поднятого preview (frontend/backend URL не сообщались), а QA падал на отсутствующих зависимостях, хотя достаточно было установить пакеты.
  - Root cause pattern: Runtime preview и dependency preflight не были универсальным обязательным шагом для каждого completion/QA запуска.
  - Prevention rule: Перед финальным отчетом implementation/bugfix всегда запускать `npm run dev:all` и публиковать фактические URL; в `qa:agent` автоматически выполнять `npm ci` при отсутствии обязательных `node_modules/*` файлов.
  - Verification check: Финальный отчет содержит frontend/backend URL или `не поднят` с причиной; `qa:agent` перед stage loop выполняет dependency preflight и не падает на `MODULE_NOT_FOUND`, если установка зависимостей успешна.

- 2026-02-25
  - Context: Пользователь сообщил, что после CSV-импорта (Budget/Time Doctor) все задачи получают старт проекта и пустые часы в карточке.
  - Root cause pattern: Импорт создавал/обновлял задачи с `constraintType: ASAP` без `constraintDate` и без заполненного `task.work`, поэтому forward-pass перезаписывал старт, а UI не показывал часы.
  - Prevention rule: Для задач, создаваемых/обновляемых из CSV, всегда синхронизировать тройку полей: `startDate` + `constraintDate` (для `ASAP`) + `work` (сумма импортных часов).
  - Verification check: В коде импорта `Budget CSV` и `Time Doctor` проверять, что у новых/follow-up задач есть `constraintDate = schedule.startDate` и `work > 0`; для обновления `ASAP`-задач обновлять `constraintDate` при пересчёте расписания.

- 2026-02-24
  - Context: Пользователь уточнил, что TRIZ-вклад не нужно повторять в коммитах, и потребовал обязательную подчистку тестовых сущностей после QA.
  - Root cause pattern: QA/отчётный процесс допускал информационный шум (дубли TRIZ в commit-контексте) и накопление временных данных (QA-проекты/задачи) в БД.
  - Prevention rule: Фиксировать `TRIZ-вклад` только один раз в финальном ответе по завершению задачи; при QA с созданием временных сущностей всегда выполнять cleanup и логировать результат.
  - Verification check: В правилах нет требования дублировать TRIZ в commit message; e2e QA-хелпер удаляет созданный QA-проект через API после теста и падение cleanup становится видимым в прогоне.

- 2026-02-24
  - Context: `task:finish:core` падал на auto-merge/publish, потому что `Docs/task-history.md` постоянно оставался dirty в `main`.
  - Root cause pattern: Журнал событий конвейера велся в git-tracked docs-файле, что создавало системный конфликт между runtime-логированием и merge/pull стадиями.
  - Prevention rule: Хранить каноническую историю в runtime (`.git/codex-task-pipeline/history/events.ndjson`), обновлять `Docs/task-history.md` только через `task:history sync`, а в `main` при legacy dirty `Docs/task-history.md` автоматически архивировать копию и восстанавливать файл из `HEAD` перед pull.
  - Verification check: `task:finish:core` и `task:merge:main` проходят `pull/merge` без stash/pop; integration test подтверждает очистку dirty-state и наличие архива legacy-копии.

- 2026-02-24
  - Context: Пользователь потребовал обязательную эскалацию TRIZ при нахождении релевантных прошлых фиксов/планов, даже до повторного QA-падения.
  - Root cause pattern: Исторический контекст часто проверялся вручную и не переводился в детерминированный trigger, из-за чего повторные/рецидивные проблемы решались без TRIZ-разбора.
  - Prevention rule: Перед финальной стратегией всегда запускать history-scan по `plans/*`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`; любое релевантное совпадение помечать как `historical_recurrence` и фиксировать `TRIZ_TRIGGER`.
  - Verification check: В state обновляются TRIZ-поля (`trizStatus/trizTriggerReasons/*At`), в `Docs/task-history.md` есть `TRIZ_TRIGGER`, а в `Docs/triz-usage-log.md` появляется запись.
  - Context: Пользователь показал кейс, где при переносе задачи на занятый день не появлялось предупреждение, а в heatmap терялась часть плановых часов относительно баров Ганта.
  - Root cause pattern: Проверка перегруза была привязана к частному dependency-сценарию (`FS+lag=0`), а расчет доступности считал собственные часы задачи как внешнюю занятость; параллельно плановая аллокация обрезала часы по дневной емкости.
  - Prevention rule: Для move/resize-start проверять перегруз ресурса независимо от типа зависимости и считать доступность как `capacity - (totalLoad - ownTaskLoad)`; в planned allocation не обрезать часы по capacity, перегруз отражать предупреждением/индикатором.
  - Verification check: `resourceAllocation.test.ts` содержит регрессию на сохранение `3ч` при overlap (`2ч + 1ч`), `taskCanonical/resourceAllocation` tests PASS, `npm run qa:agent` PASS.

- 2026-02-24
  - Context: Headless browser QA по кейсу `25/26/27` падал на финальной проверке при визуально корректном состоянии (`1.0ч` и корректные бары).
  - Root cause pattern: Диагностический селектор строки ресурса цеплялся за popup назначения (`Остальные`) вместо heatmap-строки, а открытый popup вносил дополнительную неоднозначность.
  - Prevention rule: Для UI-инвариантов heatmap в e2e использовать селекторы, привязанные к структуре heatmap (`sticky left-0` ячейка строки), и перед финальными замерами принудительно закрывать popup/overlay (`Escape`).
  - Verification check: Browser-check сохраняет `task1Covers26=true`, `task2Covers27=true`, `heatmap25/26/27=1.0ч` в `/tmp/gantt-load-sync-check.json`.

- 2026-02-24
  - Context: Периодический рассинхрон между heatmap загрузки и визуалом бара Ганта в сценарии `2ч + 1ч` при ресурсе `1ч/день` (`25.02/26.02/27.02`).
  - Root cause pattern: Расчет окна/рабочих дат задачи и расчет resource allocation выполнялись разными путями; при legacy-конфликте `segments` и канонического окна данные в UI расходились.
  - Prevention rule: Для любой операции, меняющей тайминг задачи (`startDate/duration/breakDates/manualWorkingDates`), обязательно завершать изменение через единый sync-helper (`syncTaskToCanonicalSchedule`); heatmap/spillover считать только через единый модуль allocation.
  - Verification check: `taskCanonical.test.ts` и `resourceAllocation.test.ts` проходят на регрессии `25.02/26.02/27.02`; `qa:agent` PASS; dev-инвариант `isTaskCanonicalScheduleConsistent` не сигнализирует рассинхрон после пересчета.

- 2026-02-24
  - Context: В preview-gate пользователю выдавались статические `localhost:3000/4000`, хотя реальный порт frontend/backend в worktree отличался или backend не поднимался.
  - Root cause pattern: URL предпросмотра сохранялись как defaults и не переопределялись по фактическому запуску `dev:all`; параллельно `git status --porcelain` обрабатывался через `.trim()`, что ломало allowlist `Docs/task-history.md`.
  - Prevention rule: В finish preview-gate всегда резолвить URL из runtime-лога `dev:all` и выводить backend как `не поднят` с причиной, если старт неуспешен; для porcelain-статуса использовать только trim trailing whitespace (никогда не убирать ведущие пробелы статус-маркера).
  - Verification check: `task:finish:core` печатает фактический frontend URL и корректный backend status; allowlist для `Docs/task-history.md` срабатывает без искажения пути на первой строке.

- 2026-02-24
  - Context: Первый запуск `npm run qa:agent` в свежем worktree упал на `MODULE_NOT_FOUND` для `node_modules/eslint/bin/eslint.js`.
  - Root cause pattern: QA gate запускается до bootstrap зависимостей, и ошибка окружения маскирует фактический статус изменения.
  - Prevention rule: В новом worktree перед первым `qa:agent` выполнять preflight зависимости (`npm ci`, если `node_modules` отсутствует).
  - Verification check: `qa:agent` проходит стадию `lint (initial)` без `MODULE_NOT_FOUND` и продолжает typecheck/tests/build.

- 2026-02-24
  - Context: `qa:agent` упал на `typecheck` в `scripts/worktree-task-utils.test.ts` с `Type 'string' is not assignable to type 'never'` после добавления allowlist helper.
  - Root cause pattern: JavaScript helper с default `[]` без JSDoc при импорте в TypeScript может быть выведен как `never[]`, ломая типизацию вызовов.
  - Prevention rule: Для JS-export функций, которые используются в TypeScript, всегда добавлять JSDoc-типы параметров/returns, особенно для default empty arrays/objects.
  - Verification check: `npm run qa:agent` проходит `typecheck` после добавления JSDoc; в `splitDirtyFilesByAllowlist` `allowedFiles` выводится как `string[]`.

- 2026-02-24
  - Context: После разрешения `Docs/task-history.md` как non-blocking выяснилось, что `pull --ff-only origin main` все равно может падать на этом локальном изменении.
  - Root cause pattern: Условие preflight было ослаблено, но синхронизация с удаленным `main` не изолировала локальную правку системного лога от pull-обновления того же файла.
  - Prevention rule: Для merge/publish стадий в `main` перед `pull --ff-only origin main` автоматически stash-ить только `Docs/task-history.md` и после pull выполнять pop; при ошибке pop завершать с явной командой ручного восстановления.
  - Verification check: При dirty-only `Docs/task-history.md` конвейер проходит стадию pull, а локальные изменения в журнале возвращаются автоматически или выдается явный restore-command.

- 2026-02-24
  - Context: Пользователь сообщил, что `Docs/task-history.md` часто остается измененным и прерывает `task:merge:main`/publish preflight по dirty-check.
  - Root cause pattern: Строгая проверка чистоты дерева не различала системный журнал конвейера и реальные рабочие изменения.
  - Prevention rule: В preflight merge/publish разрешать незакоммиченный dirty-state только для `Docs/task-history.md`, но блокировать любой другой измененный файл с явным списком блокеров.
  - Verification check: `task:merge:main` и `task:finish:core` продолжают работу при единственном dirty-файле `Docs/task-history.md` и завершаются ошибкой при наличии иных файлов.

- 2026-02-24
  - Context: Пользователь изменил целевой поток на `worktree -> local main -> origin/main` и попросил перенести git-publish из deploy в conveyor работы с worktree.
  - Root cause pattern: Разделение merge и publish по разным конвейерам усложняет параллельную работу: merge происходит в finish, а публикация откладывается до deploy, что создает разрыв в трассировке.
  - Prevention rule: В `task:finish:core` после commit/push task-ветки обязательно выполнять lock-секцию `merge local main -> qa:agent(main) -> push origin/main`; при падении publish требовать `--publish-main retry` и блокировать cleanup.
  - Verification check: State содержит `mainPublish*` поля; история фиксирует `PUSH_MAIN`; `deploy:agent` запускается в диапазоне шагов `1 -> 2` без git push.

- 2026-02-24
  - Context: Пользователь попросил, чтобы команда `Заверши задачу` автоматически сливала task worktree в локальный `main`.
  - Root cause pattern: Finish-конвейер завершался на commit/push и cleanup, из-за чего локальный merge оставался отдельным ручным этапом.
  - Prevention rule: В `task:finish:core` после успешного commit/push обязательно выполнять auto-merge `codex/* -> local main` и логировать событие `MERGE_MAIN` с режимом `auto-local`.
  - Verification check: При запуске `npm run task:finish:core` state получает `localMainMergeStatus=done`, а в `Docs/task-history.md` появляется `MERGE_MAIN` с `mode: auto-local`.

- 2026-02-24
  - Context: User corrected start-conveyor expectation to avoid extra confirmation on dirty working tree.
  - Root cause pattern: Mandatory confirmation gate before `task:start` slows down the command flow for routine dirty-state starts.
  - Prevention rule: In Default-mode start command, auto-append `--allow-dirty` when uncommitted changes are detected and continue without additional approval prompts.
  - Verification check: Start flow reports dirty-state warning and successfully executes `npm run task:start ... --allow-dirty` in one pass.

- 2026-02-24
  - Context: User reported that Gantt header buttons (`Добавить группу` / `Фильтр`) regressed and no longer fit the sticky left block.
  - Root cause pattern: Large-file merge/consolidation (`src/app/page.tsx`) reintroduced pre-fix UI markup (long filter summary text inside compact control) after an earlier layout fix had already shipped.
  - Prevention rule: For UI regressions restored from history, verify the exact block with `git log -L` against known-good commit and remove now-dead helper state/labels tied only to reverted markup.
  - Verification check: In `src/app/page.tsx`, header controls keep compact classes (`h-10`, `w-[120px]`) and there is no runtime reference to `ganttFilterLabel`.

- 2026-02-24
  - Context: User corrected conveyor scope (`bugfix + feature`) and flagged duplicate QA concern between implementation and finish.
  - Root cause pattern: Finish gate re-runs `qa:agent` blindly even when the same `HEAD` already has a successful QA result.
  - Prevention rule: Persist QA checkpoint in task state (`qaLastPassSha`/`qaLastPassAt`) and reuse it in `task:finish:core`; run QA again only when `HEAD` changed or checkpoint is missing.
  - Verification check: `task:finish:core` logs `QA_REUSE` when `HEAD == qaLastPassSha`, otherwise performs 3-attempt QA chunk flow.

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

- 2026-02-20
  - Context: Feature task for segment drag/status completed, but `qa:agent` stopped on repository-wide lint baseline before later stages.
  - Root cause pattern: Deterministic gate can be blocked by historical lint baseline even when task-scoped tests/typecheck pass.
  - Prevention rule: For feature tasks, always run `npm test` + `npm run typecheck` before `qa:agent` to isolate task regressions from baseline lint blockers.
  - Verification check: QA log must include separate stage results for `test`, `typecheck`, and `qa:agent`, with explicit baseline/task classification.

- 2026-02-20
  - Context: Headless smoke initially failed because checks were run on `/` while app is served under basePath `/gant`.
  - Root cause pattern: Browser smoke scripts may hit framework 404 shell even when app itself is healthy under configured basePath.
  - Prevention rule: For UI smoke in this repo, always start from `/gant`, then open a project before asserting task-level UI elements.
  - Verification check: Smoke log includes explicit `projects-list:ok` and `open-project:*` steps before `tasks-view` assertions.

- 2026-02-20
  - Context: `qa:agent` failed first due missing dependencies and then on pre-existing repository-wide lint debt outside task scope.
  - Root cause pattern: QA run starts without dependency preflight and failure triage may conflate baseline debt with task regression.
  - Prevention rule: Before `qa:agent`, ensure dependencies are installed (`npm ci` if `node_modules` is absent); when failures are outside task scope, record baseline debt explicitly instead of broadening the fix scope.
  - Verification check: Confirm `node_modules/eslint/bin/eslint.js` exists before gate run and attach scope-based failure summary in `Docs/qa-implementation-log.md`.

- 2026-02-20
  - Context: User corrected governance expectation that mandatory plan creation should be tied to Codex mode, not inferred for all non-bugfix tasks.
  - Root cause pattern: Workflow rules were scoped by task type only, which forced plan overhead in `Default` mode.
  - Prevention rule: When governance references planning, always bind mandatory behavior to explicit collaboration mode (`Plan` vs `Default`) and keep `Default` plan-less unless user requests otherwise.
  - Verification check: `AGENTS.md`, `.memory-bank/code-rules.md`, and `CODEX_MEMORY.md` all contain aligned mode-based wording; no conflicting mandatory wording remains.

- 2026-03-13
  - Context: Multi-worktree finish repeatedly re-entered task-QA after failed publish and previously allowed `skip`-style continuation toward `| билд не прошел`, which user explicitly rejected.
  - Root cause pattern: Finish state machine mixed uncommitted task validation and committed publish recovery, while generated docs (`Docs/task-history.md`) were still treated like task-branch artifacts.
  - Prevention rule: After `commitSha` appears, treat task-QA as closed and allow only publish-stage resume; for uncommitted task branch classify the first QA failure and stop before commit for anything except `retryable_flake`. Generated history/docs snapshots must be single-writer on `main`, with auto-merge only for append-only docs.
  - Verification check: `shouldRunTaskQaPhase({ commitSha })` is `false`, `classifyQaFailure()` maps known baseline registry entries to `baseline_debt`, `task:finish:core` never offers `skip`, and publish-stage regenerates `Docs/task-history.md` only on `main`.

- 2026-02-20
  - Context: Worktree was created, but implementation still continued in original chat because workspace open does not implicitly migrate active thread context.
  - Root cause pattern: Automation opened target workspace but omitted explicit new-chat trigger and fallback notice.
  - Prevention rule: On `task:start`, trigger best-effort new chat (`Cmd+N`) after opening workspace and always return open-state diagnostics with manual fallback instruction.
  - Verification check: `task:start` output includes `openInfo` with `newChatRequested/newChatTriggered` and warning text when chat trigger fails.

- 2026-02-20
  - Context: User requested no manual repeat/search of the original request after worktree creation.
  - Root cause pattern: New chat creation alone does not transfer task intent context unless seed message is delivered automatically.
  - Prevention rule: `task:start` must accept `--seed-message` and attempt to auto-send it into the new chat (paste + Enter), with fallback warning when OS automation is blocked.
  - Verification check: `task:start` output includes `seedMessageRequested/seedMessageSent`; START history contains `seed_message_preview`.

- 2026-02-23
  - Context: Feature implementation for segment load/unit fields passed task-scoped tests and typecheck, but failed on repository-wide gates (`npm test`, `qa:agent`) due pre-existing baseline issues outside changed modules.
  - Root cause pattern: Running only one verification layer hides baseline blockers until final gate, complicating completion signals.
  - Prevention rule: For feature tasks, always run task-scoped tests + `typecheck` first, then run full `npm test` and `qa:agent` and classify failures as `baseline` vs `task-introduced` in QA log.
  - Verification check: `Docs/qa-implementation-log.md` must include separate stage entries for task-scoped tests, full tests, and deterministic gate with explicit scope classification.

- 2026-02-23
  - Context: User reported runtime crash `Cannot access 'getTaskSegments' before initialization` after segment-metrics feature merge.
  - Root cause pattern: `const` helper referenced before initialization inside hot render path (`TDZ`), caused by declaration-order coupling in large module.
  - Prevention rule: In large files, avoid cross-calling later `const` helpers from early hot-path functions; either use hoisted function declarations or local non-TDZ helpers.
  - Verification check: Repro stack trace no longer appears; `npm run typecheck` passes and bugfix entry is recorded in `Docs/qa-implementation-log.md`.

- 2026-02-23
  - Context: User explicitly corrected QA reporting expectation for browser checks (“если ручные проверки не запускались — это должно быть явно зафиксировано”).
  - Root cause pattern: QA summary mixed manual and headless validation without explicit status boundary, creating ambiguity.
  - Prevention rule: In every QA report, always separate `interactive manual` and `headless automation`; if manual was not run, state it explicitly with reason and list compensating checks.
  - Verification check: Plan file and `Docs/qa-implementation-log.md` contain separate bullets for manual vs headless checks with explicit PASS/SKIP status.

- 2026-02-23
  - Context: Scenario metrics tests started returning `forecastDurationDays=1` after FS same-day semantics rollout.
  - Root cause pattern: Synthetic decomposition chains that rely on sequential FS edges can collapse when global FS rule changes to same-day start.
  - Prevention rule: For synthetic preview tasks (not user-authored schedule), explicitly encode intended serialization (`lag=1` or equivalent) instead of inheriting global FS defaults.
  - Verification check: `src/lib/scenarios/calculateScenarioMetrics.test.ts` passes all duration/finish assertions (10/20/5/4/calendar cases).

- 2026-02-23
  - Context: После включения worker-типов в QA-контур `qa:agent` упал на `Cannot find name 'DedicatedWorkerGlobalScope'`.
  - Root cause pattern: Использование окружения-специфичных TS-типов без гарантии, что соответствующий lib включен в `tsconfig`.
  - Prevention rule: Для shared TypeScript кода (включая `src/workers/*`) использовать локальный typed-scope через `unknown` narrowing вместо прямой зависимости от `webworker` lib.
  - Verification check: `npm run typecheck` проходит без `tsconfig`-изменений, а файл worker не содержит `any`.
  - Context: Budget CSV import for service rows used `Ставка` instead of factual `Сумма`, which produced incorrect service фактические расходы when hourly rate is empty/not applicable.
  - Root cause pattern: Mixed CSV schemas (employees vs services) reused one numeric column mapping, so service-specific amount field was ignored.
  - Prevention rule: For mixed-entity CSV imports, map numeric fields by semantic header (`Сумма`/`amount` for services, `Ставка` for labor) and keep explicit fallback only for backward compatibility.
  - Verification check: Code review of import parser confirms separate `amountIndex` resolution and service amount parse path; QA log records service/happy-path/edge-case matrix.

- 2026-02-23
  - Context: Feature task for Gantt group filter completed with task-scoped checks green, but `qa:agent` failed early on repository baseline lint debt.
  - Root cause pattern: Deterministic gate can stop at shared baseline lint and hide whether task-specific regressions are controlled.
  - Prevention rule: For each frontend feature, run focused tests + `typecheck` before `qa:agent` and always log baseline-vs-scope classification when gate fails.
  - Verification check: `Docs/qa-implementation-log.md` includes separate stages for focused tests, `typecheck`, and `qa:agent` with explicit baseline attribution.

- 2026-02-23
  - Context: User corrected completion criteria after seeing `SKIP` for UI QA and requested to add real QA evidence.
  - Root cause pattern: Initial completion may rely only on code-level checks when feature acceptance requires user-visible UI scenarios.
  - Prevention rule: If UI checks are marked `SKIP` and user requests QA completion, run browser scenario validation in the same task and update plan + QA log with concrete artifacts.
  - Verification check: Current task stores headless UI report `/tmp/gantt-group-filter-qa.json` and PASS entry in `Docs/qa-implementation-log.md`.

- 2026-02-23
  - Context: In Gantt filter popup, “empty selection means all” was technically correct but visually ambiguous (unchecked list while all rows visible).
  - Root cause pattern: Implicit “all selected” state without explicit checkbox feedback causes UX confusion and false bug reports.
  - Prevention rule: For every filter that uses implicit-all semantics, render checkboxes as checked by default and ensure toggle handlers preserve intuitive deselection from that state.
  - Verification check: Headless UI check confirms side-by-side columns and default checked state for groups/resources/unassigned in popup.

- 2026-02-23
  - Context: User follow-up required mass actions in filter columns (“Сбросить все/Выбрать все”) after default checked-state rollout.
  - Root cause pattern: Multi-select filters without explicit bulk actions create high-friction reselection and perceived inconsistency.
  - Prevention rule: For each multi-select popup filter, provide both bulk actions (`Сбросить все`, `Выбрать все`) and verify both transitions in UI QA.
  - Verification check: Headless report `/tmp/gantt-filter-popup-check.json` must include PASS steps for default checked state, reset-all, and select-all in every filter column.

- 2026-02-23
  - Context: PR smoke gate (`qa:smoke:pr`) стабильно падал на ожидании фиксированного числового значения (`7.5`) и получал `NaN` в `tests/e2e/pr-smoke.spec.ts`.
  - Root cause pattern: UI smoke-сценарий опирается на жесткое числовое ожидание без предварительной валидации, что поле уже содержит валидное число (не `""`/`NaN`) в текущем seed/runtime состоянии.
  - Prevention rule: Для Playwright smoke, где проверяется числовое поле, сначала валидировать `Number.isFinite(parsedValue)` и readiness состояния, затем применять `toBeCloseTo` к бизнес-ожиданию.
  - Verification check: `qa:smoke:pr` должен проходить после добавления readiness-check (или явно классифицироваться как baseline debt в `Docs/qa-implementation-log.md` до стабилизации теста).

- 2026-02-23
  - Context: Пользователь зафиксировал требование к деплой-процессу через семантические команды и пошаговый конвейер с авто-переходом.
  - Root cause pattern: Ручной деплой без формализованной step-machine приводит к разнобою в порядке действий и неявной обработке ошибок.
  - Prevention rule: Для деплоя использовать единый скрипт `deploy:agent` с шагами rollout `1 -> 2`, явным `FAILED_STEP` и командой возобновления `--from-step`.
  - Verification check: `scripts/deploy-agent.test.ts` покрывает порядок шагов, stop-on-error и resume-поведение; docs/governance содержат семантический deploy-trigger.

- 2026-02-23
  - Context: Пользователь уточнил, что deploy-инструкция должна оставаться только локальной и не попадать на GitHub.
  - Root cause pattern: Принудительное добавление ignored-файла (`git add -f`) может случайно утечь локальные операционные инструкции в удаленную историю.
  - Prevention rule: Для локально-чувствительных инструкций использовать только git-ignored хранение; при коммитах никогда не применять `git add -f` к таким файлам.
  - Verification check: `git status --ignored=matching -- Docs/Инструкция по деплою проекта _Gantt-bb_.md` показывает `!!`, а в `git diff --name-only --cached` файл отсутствует.

- 2026-02-23
  - Context: Feature for module-scoped undo/redo passed scoped tests and typecheck, but deterministic gate failed immediately on repository lint baseline.
  - Root cause pattern: Single full-gate execution without scoped lint evidence can hide whether newly added files are clean when baseline debt is large.
  - Prevention rule: For feature tasks with new modules, run scoped eslint on changed/new files before `qa:agent` and record the result separately from repository baseline.
  - Verification check: QA log contains a dedicated stage with explicit command against changed files and PASS/FAIL status plus baseline classification for `qa:agent`.

- 2026-02-23
  - Context: QA-контур (`qa:agent`/`qa:coverage:critical`/`qa:perf:critical`) падал не из-за изменения кода, а из-за отсутствующего baseline-файла `Docs/qa-perf-baseline.json` в текущем worktree.
  - Root cause pattern: Infrastructure baseline artifacts могут отсутствовать в локальном дереве и маскировать task-level QA статус.
  - Prevention rule: Перед запуском full QA-контуров всегда делать preflight-check обязательных baseline-артефактов (`Docs/qa-perf-baseline.json` и аналогов) и отдельно маркировать такие падения как `baseline/environment`, не как task-regression.
  - Verification check: QA log содержит отдельную запись preflight/baseline-failure classification и не смешивает ее с функциональной регрессией измененных файлов.

- 2026-02-24
  - Context: В heatmap загрузки сотрудника день с планом показывался как `0ч`, если у сотрудника был факт на других датах.
  - Root cause pattern: Выбор источника часов (actual/planned) выполнялся по признаку непустого `actual`-map ресурса, а не по наличию значения на конкретную дату.
  - Prevention rule: Для daily load fallback выбирать источник строго per-date (`hasOwnProperty(dateKey)`): `actual` только при наличии записи на эту дату, иначе `planned`.
  - Verification check: `src/lib/schedule/plannedLoad.test.ts` содержит регрессию “actual only on other date -> use planned for target date”.

- 2026-02-24
  - Context: После добавления mini jump-кнопки в строку задачи `qa:smoke:pr` упал на неоднозначном `getByRole("button", { name: "Гант" })`.
  - Root cause pattern: Новый `aria-label` содержал токен существующей навигации (`Гант`), из-за чего broad role/name locator начал матчить новый control.
  - Prevention rule: Для новых icon-only кнопок использовать `aria-label`, который не дублирует generic названия табов/глобальной навигации, и обязательно прогонять smoke после изменения доступных имен.
  - Verification check: `npm run qa:smoke:pr` проходит после нейтрального `aria-label` без токена `Гант`.

- 2026-02-24
  - Context: В задаче по sticky-фиксам `qa:smoke:pr` упал с `Не найдена задача с сегментами для раскрытия` на части seed-наборов.
  - Root cause pattern: PR smoke зависит от опционального состояния данных (наличия задачи с сегментами) без гарантированного шага подготовки.
  - Prevention rule: Для smoke-сценариев с сегментами сначала создавать/подготавливать детерминированную задачу с сегментами (или использовать фиксированный fixture), а не полагаться на случайный seed проекта.
  - Verification check: `qa:smoke:pr` стабильно проходит на чистом проекте, созданном в рантайме теста.

- 2026-02-24
  - Context: Даже после перехода на новый проект smoke мог падать, потому что новый проект стартует пустым (без задач).
  - Root cause pattern: E2E helper опирался на предположение “в проекте уже есть задачи”, но это неверно для fresh project flow.
  - Prevention rule: Для UI smoke с задачами добавлять явный bootstrap данных в helper (создать группу/задачу при пустом проекте) перед проверками сегментов.
  - Verification check: `qa:smoke:pr` проходит в сценарии fresh project без предварительно сохраненных данных.

- 2026-02-24
  - Context: Пользователь уточнил семантику команды «слей в мейн»: требуется локальное вливание в `main`-worktree, а не push в `origin/main`.
  - Root cause pattern: Фраза «слей в мейн» была интерпретирована как публикация в удаленный `main` без отдельного подтверждения.
  - Prevention rule: Если пользователь пишет «слей в мейн» без явного указания на push/remote, выполнять merge/cherry-pick только в локальный `main` worktree; push делать только по отдельной команде.
  - Verification check: Перед завершением операции проверять, что локальный `main` содержит нужный commit, а `origin/main` не изменялся, если push не запрашивался.

- 2026-02-24
  - Context: После крупного рефакторинга `src/app/page.tsx` пропали критичные контролы строки задачи (inline дата старта и jump-кнопка на таймлайн).
  - Root cause pattern: Поведенческий UI-регресс в плотном монолитном файле не был зафиксирован контрактной проверкой на наличие ключевых task-card контролов.
  - Prevention rule: При любом рефакторинге task-card секции явно проверять сохранность контролов `gantt-task-start-date-input` и `gantt-task-jump-button` (или эквивалентных) до завершения задачи.
  - Verification check: В коде присутствуют оба data-testid, а `task:qa:agent` проходит после изменений.

- 2026-02-25
  - Context: В новом worktree первый запуск `qa:agent` упал на `MODULE_NOT_FOUND` (`node_modules/eslint/bin/eslint.js`), хотя кодовые изменения были корректными.
  - Root cause pattern: QA запускался до preflight-проверки зависимостей, и сбой окружения маскировал фактический статус задачи.
  - Prevention rule: Перед первым `qa:agent` в каждом новом worktree выполнять preflight `test -d node_modules || npm ci`.
  - Verification check: После preflight `npm run qa:agent` проходит lint/typecheck/tests/build в текущем worktree.

- 2026-02-25
  - Context: `qa:agent` дважды падал на `perf-critical` (`calculateScenarioMetrics` > +20%), при этом isolated запуск `npm test -- src/lib/perf/perf-critical.test.ts` проходил.
  - Root cause pattern: Микро-бенчмарк в составе полного test-run чувствителен к шуму окружения и может давать ложный FAIL без функциональной регрессии в измененных модулях.
  - Prevention rule: При падении `qa:agent` только на `perf-critical` обязательно запускать isolated perf test и классифицировать результат как `baseline/environment` до принятия решения о кодовом rollback.
  - Verification check: В QA-отчете должны быть обе записи: `qa:agent FAIL (perf-critical)` и `isolated perf PASS/FAIL` с явной классификацией причины.

- 2026-02-25
  - Context: При переносе сценария в проект задачи получали assignment `100%`, из-за чего стартовый день перегружался и появлялся красный `resource_overload`, хотя слот сценария уже был валиден.
  - Root cause pattern: Конвертация игнорировала дневной профиль `slot.hoursPerDay` и применяла фиксированную загрузку, что приводило к фронтлоаду часов в первый день в проектном planned-allocation.
  - Prevention rule: Для задач, созданных из рассчитанных слотов сценария, выводить `assignment.units` из часов первого дня слота относительно дневной емкости ресурса; fallback на `100%` использовать только при отсутствии валидного слота.
  - Verification check: Unit test на helper `resolveScenarioTransferAssignmentUnits` + `qa:agent PASS`; в кейсе `0.5ч` на первом дне и `4ч/день` емкости assignment должен быть `12.5%`.

- 2026-02-25
  - Context: Turbopack падал с паникой `Expected file content for file`, потому что Next воспринимал `.../src/app` как `project directory` и не находил `next/package.json`.
  - Root cause pattern: CLI `next dev/build/start` запускался без явного project dir и мог брать неверный корень при нестандартном контексте запуска.
  - Prevention rule: Для всех Next-команд в npm-скриптах всегда передавать явный корень проекта (`next <cmd> .`), чтобы исключить ошибочную root inference.
  - Verification check: В `package.json` скрипты `dev`, `build`, `start` содержат явный аргумент `.`; запуск `npm run dev` больше не зависит от контекста вызова.

- 2026-02-25
  - Context: После переноса сценария часть задач снова получала `resource_overload`, хотя сценарный `hoursPerDay` был рассчитан и валиден.
  - Root cause pattern: При конвертации сценария терялся явный дневной профиль слота, а проектная planned-allocation fallback-логика фронтлоадила часы в стартовый день.
  - Prevention rule: Для задач из scenario slots переносить `hoursPerDay` в явные `segments.loadHours` и в allocation-контуре приоритетно использовать explicit segment profile вместо fallback front-loading; в проверке перегруза брать `required` из `ownHoursForDate`, если он уже рассчитан.
  - Verification check: Регрессии в `transferUnits.test.ts` и `resourceAllocation.test.ts` + `npm run qa:agent` PASS.

- 2026-02-25
  - Context: Пользователь сообщил, что после переноса сценария календарные дни проекта расходятся со сценарием (`23/16` в сценарии против `30` в проекте), а перегруз остаётся в старом проекте.
  - Root cause pattern: При конвертации задач не обновлялся `projectStartDate`, поэтому метрики проекта считались от старого старта; дополнительно часть day-span расчётов использовала миллисекунды и была чувствительна к DST.
  - Prevention rule: В `convertScenarioToProject` всегда выставлять `projectStartDate` из `conversionSchedule.forecastStart`, а календарные day-span считать через UTC-day helper (без ms/DST дрейфа) в сценарном и проектном summary-контуре.
  - Verification check: После конвертации `Старт` проекта совпадает с `forecastStart`, `CP` дни не включают исторический «хвост», headless-проверка показывает `overloadCount = 0` для свежего переноса `MBA Rus test 5`.

- 2026-03-02
  - Context: Новый проект «пропадал» из списка, хотя UI открывал страницу проекта без ошибки.
  - Root cause pattern: Состояние БД могло быть `migration marker applied + missing physical column` (`tasks.planned_daily_hours`), из-за чего `PATCH /api/state` падал в транзакции, а фронт save-path не проверял `response.ok` и скрывал 500.
  - Prevention rule: Для schema-drift кейсов добавлять отдельную repair-миграцию с новым id (не менять уже applied id) и в API save-клиенте всегда считать non-2xx ошибкой с диагностикой.
  - Verification check: Контрактный тест `backend/tests/contracts/db-migrations.test.mjs` покрывает сценарий `applied marker + missing column`, а `npm run qa:agent` и `npm run dev:all` проходят после фикса.

- 2026-03-02
  - Context: После реализации расширенного импорта Time Doctor пользователь запросил повторную TRIZ-проверку и подтвердился риск скрытых противоречий.
  - Root cause pattern: В decision-driven импорте UI-gate считался по статичному snapshot, а apply выполнялся последовательно; дополнительно remap сотрудника в `staff` не пересчитывал scope кандидатов склейки для уже созданных решений.
  - Prevention rule: Для любого multi-step импорта с ручными решениями блокирующие проверки (`can confirm`) должны считаться тем же cumulative-контекстом, что и финальное применение, а изменения upstream-маппинга (staff/resource remap) обязаны триггерить пересчёт зависимых decision-кандидатов и эвристик.
  - Verification check: В planner есть регрессионные тесты на cumulative collision-policy gate и на recompute candidates после remap; финальный `qa:agent` PASS.

- 2026-03-02
  - Context: Пользователь сообщил, что новый проект не появляется в списке и изменения внутри проекта иногда не сохраняются при быстром уходе на список.
  - Root cause pattern: Создание проекта зависело от отложенного autosave после открытия `/p/<id>`, а flush дифф-очереди мог не успеть до навигации (особенно без промежуточной задержки), что оставляло проект/правки неперсистентными.
  - Prevention rule: Для сущностей, открываемых по route-first flow, всегда выполнять явный server-side create до перехода в workspace; autosave оставлять для последующих правок и добавлять teardown persist (`pagehide/visibilitychange` + unmount flush) как safety net.
  - Verification check: Headless regression `create -> instant nav to list` подтверждает `visibleInList=true` и `state exists`; сценарий `edit -> instant nav` подтверждает сохранение (`groupsCount=1`), `qa:agent` PASS.

- 2026-03-02
  - Context: На проде через домен `https://vibe.bbooster.io/gant/` операции `create/archive/delete` из списка проектов падали, хотя локально и direct API-path могли работать.
  - Root cause pattern: CORS-проверка сравнивала `Origin` с неканоничным `FRONTEND_ORIGIN` из env (IP-only или URL с path), из-за чего browser-requests с домена блокировались (`Origin not allowed by CORS`).
  - Prevention rule: Для production CORS нормализовать и дедуплицировать origin entries (`scheme://host[:port]`, без path/trailing slash, host-only -> `http+https`) и в env явно перечислять фактические domain origins, через которые реально открывается UI.
  - Verification check: `backend/tests/contracts/cors-origin-normalization.test.mjs` PASS, `npm run qa:agent` PASS, headless-prod flow `create -> edit -> archive -> delete` через домен проходит успешно.

- 2026-03-13
  - Context: Пользователь сообщил, что в `Аналитика -> Автоотчет периода` кнопки генерации и открытия текста визуально «ничего не делают», особенно в day-mode.
  - Root cause pattern: Inline day-date parsing внутри `page.tsx` легко ломается из-за over-escaped regex, после чего `selectedPeriodReportRange` становится `null` и CTA тихо остаются disabled без явного backend-fail.
  - Prevention rule: Для report/date input, который управляет availability CTA, использовать shared parser helper в core-модуле и закрывать его unit-тестом; не держать такие regex inline в UI-state derivation.
  - Verification check: `src/lib/reports/periodReports.test.ts` покрывает `parsePeriodReportDayValue("2025-04-02")`, а browser-check подтверждает `planDisabled=false`, `factDisabled=false` и открытие markdown modal в `Daily`.

- 2026-03-13
  - Context: Пользователь показал сформированный day-plan с `Плановые часы: 0.0 ч` для будущей даты `27.03.2026`, хотя на Ганте того же проекта уже были видны плановые бары и сегменты.
  - Root cause pattern: Плановая ветка auto-report использовала assignment `actualDaily/actualHours` как прокси для плана, поэтому будущие даты без факта обнулялись даже при наличии `plannedDailyHours` и `segments.loadHours`.
  - Prevention rule: Для period plan/report path считать план только из канонического task schedule в порядке `plannedDailyHours -> segments.loadHours -> task.work по working dates`; assignment actuals использовать только для fact-side расчета.
  - Verification check: `src/lib/reports/periodReports.test.ts` содержит регрессию на future day with zero actuals, а read-only проверка проекта `project-1771832570089-doqac` для `27.03.2026` возвращает ненулевой `plannedHours`.

- 2026-03-13
  - Context: Пользователь уточнил, что `Планы команды` расшариваются сотрудникам, поэтому заголовок и weekly-range должны строиться от выбранной даты, а финансовые данные в markdown и preview недопустимы.
  - Root cause pattern: Общий PM-oriented format team plans тянул в employee-facing документ лишние cost-метрики и опирался на reporting-period labels вместо явного user-selected start date.
  - Prevention rule: Для shareable team plans строить range/header от explicit selected date (`day = 1 day`, `week = start + 6 calendar days`), скрывать любые финансовые поля в markdown/preview и выводить employee sections как `full name + telegramTag` из `Resource`.
  - Verification check: `src/lib/periodPlans.test.ts` покрывает daily/weekly labels, а `backend/tests/contracts/period-plans.test.mjs` подтверждает weekly-from-date, `Telegram: @...` и отсутствие budget lines в markdown.

- 2026-03-15
  - Context: Пользователь сообщил, что Time Doctor import не автосклеивает задачу `task title + ФИО` и не находит target поиском по полному импортному названию.
  - Root cause pattern: Merge/search seam опирался на raw task labels и resource-scoped suggestions, из-за чего canonical equivalence между `task` и `task + imported resource suffix` терялась именно в auto-pick и full-query search.
  - Prevention rule: Для Time Doctor merge/search сначала строить canonical task-title keys (нормализовать punctuation и убирать хвост с ФИО, если он дублирует imported resource name), затем применять project-wide auto-pick только как fallback после resource-scoped unique match.
  - Verification check: `src/lib/import/timeDoctorImportPlanner.test.ts` покрывает кейс `BB6 ... — Константин Ившин -> BB6 ...`, а `npm run task:qa:agent -- --preview-mode reuse` сохраняет PASS checkpoint.

- 2026-03-16
  - Context: GitHub `QA Nightly` и `QA PR Gate` падали на isolated Playwright, потому что shared runner ожидал локальную `backend/data/gantt-bb.sqlite`, которой нет в чистом CI checkout.
  - Root cause pattern: QA runner, завязанный на локально игнорируемый seed-артефакт, превращает clean CI environment в ложный FAIL и маскирует реальный продуктовый сигнал.
  - Prevention rule: Для CI/browser QA shared isolated-DB runner должен уметь bootstrap fresh schema через штатный DB seam (`backend/src/db-cli.js migrate`) и не полагаться на committed/local-only SQLite snapshot.
  - Verification check: `scripts/qa-e2e-isolated.test.ts` покрывает path `missing source sqlite -> bootstrap`, а workflow YAML проходит локальный parse-check без syntax drift.

- 2026-03-16
  - Context: Пользователь сообщил, что в импорте Time Doctor поле `Поиск задачи` не находит short target, если вводить только префикс импортного названия (`ДРП` для строки `ДРП - админ`).
  - Root cause pattern: Manual search seam фильтровал кандидаты только по literal query, поэтому query-фрагмент, который явно указывает на imported source task, терял semantic context и скрывал короткие canonical target titles.
  - Prevention rule: Для Time Doctor manual search, если query является meaningful-фрагментом imported source task, сначала расширять search keys canonical source-task key-ами и только потом фильтровать candidates; иначе short target (`Админ`) не находится по source-prefix (`ДРП`).
  - Verification check: `src/lib/import/timeDoctorImportPlanner.test.ts` покрывает кейс `ДРП - админ -> Админ` для query `ДРП`, а `npm run qa:agent` сохраняет PASS.

- 2026-03-16
  - Context: После core-fix пользователь уточнил, что в модалке импорта при вводе в `Поиск задачи` визуально «ничего не происходит`, потому что filtered candidates жили только внутри закрытого native select.
  - Root cause pattern: UX полагался на скрытое изменение набора `option` в `<select>`, но не давал наблюдаемой feedback-loop вне закрытого control.
  - Prevention rule: Для searchable `input + native select` всегда показывать внешнюю feedback-loop (`Найдено: N`, `Ничего не найдено`, quick-pick chips/buttons`); hidden option filtering не считается достаточной индикацией.
  - Verification check: Headless browser repro на `http://127.0.0.1:3001/gant/p/project-1771832570089-doqac/?tab=budget` после ввода `дрп` показывает видимый empty-state `Ничего не найдено`, а `npm run qa:agent` остаётся PASS.

- 2026-03-16
  - Context: Пользователь сообщил, что в `Load` popup кнопка `Продолжить` выглядит мертвой и не даёт понятного результата.
  - Root cause pattern: Shared restore helper возвращал bare boolean, а confirm-modal не имел busy/error surface, поэтому любой backend/transport fail выглядел как no-op.
  - Prevention rule: Для destructive restore/import/replace flows shared API seam должен возвращать структурированный результат (`{ ok, error }`), а confirm UI обязан показывать busy + видимую ошибку; non-2xx restore нельзя схлопывать в silent `false`.
  - Verification check: `src/lib/api.httpMethodFallback.test.ts` покрывает success + backend `400` + transport throw для `restoreProjectWorkspace`, плюс `npm run qa:agent` PASS.

- 2026-03-16
  - Context: После включения явной ошибки в load-popup всплыла SQL-поломка `table resources has no column named telegram_tag` на локальной legacy SQLite.
  - Root cause pattern: Новая колонка была добавлена в уже released compatibility/bootstrap migration, поэтому старые БД с applied marker не получили физическое поле и ломались только в runtime write-path.
  - Prevention rule: Если released bootstrap/compat migration расширяется новой колонкой, обязательно выпускать отдельную repair migration и добавлять regression test на сценарий `applied marker + missing physical column` для конкретной таблицы.
  - Verification check: `backend/tests/contracts/db-migrations.test.mjs` проверяет восстановление `resources.telegram_tag`, а локальная `backend/data/gantt-bb.sqlite` после restart backend содержит эту колонку.

- 2026-03-23
  - Context: Во время рефактора Time Doctor decision model с `source/effective title` targeted test и `typecheck` сначала упали, потому что ручные preview-фикстуры и UI consumer всё ещё ссылались на удалённое поле `decision.taskName`.
  - Root cause pattern: При изменении shared import decision-shape planner часто обновляется первым, а вручную собранные test fixtures и `page.tsx` consumer-поля остаются на старом контракте и ломаются только на следующем deterministic check.
  - Prevention rule: После любого изменения shared import decision-model сразу искать и обновлять все ручные `preview.decisions` fixtures и UI consumer refs в том же change batch, до повторного `typecheck`.
  - Verification check: `rg "decision\\.taskName|taskName:" src/lib/import/timeDoctorImportPlanner.test.ts src/app/page.tsx` не возвращает stale decision-field usage, а `npm run typecheck` и `npm test -- --run src/lib/import/timeDoctorTitleRules.test.ts src/lib/import/timeDoctorImportPlanner.test.ts` проходят.

- 2026-03-24
  - Context: Пользователь не мог загрузить проект из сохраненного файла: restore падал с `UNIQUE constraint failed: plan_baselines.id`.
  - Root cause pattern: Workspace artifact table (`plan_baselines`) исторически жила с глобальным `PRIMARY KEY(id)`, а после перехода на project-scoped restore seam не получила отдельный repair migration и cross-project regression guard, поэтому легаси SQLite ломалась именно на импортируемых baseline IDs.
  - Prevention rule: Если workspace artifacts должны восстанавливаться в другой проект, их таблицы обязаны иметь project-scoped PK в физической схеме; при любом legacy `PRIMARY KEY(id)` сразу выпускать repair migration и regression test на cross-project restore с сохранением связей вроде `period_plan_versions.baseline_id`.
  - Verification check: `backend/tests/contracts/db-migrations.test.mjs` воспроизводит legacy `plan_baselines(id PRIMARY KEY)` и подтверждает repair до `(project_id, id)`, `backend/tests/contracts/db-json-safety.test.mjs` покрывает cross-project workspace restore, `npm run qa:agent` PASS.

- 2026-03-31
  - Context: Пользователь показал регрессию в Ганте: при переносе задачи влево сначала появлялось мягкое предупреждение о перегрузке, но после `Всё равно переместить` модал выбора `Переместить всю цепочку` уже не открывался и двигалась только одна задача.
  - Root cause pattern: Многошаговый confirmation-flow в UI был разрезан на независимые inline-ветки, и intermediate CTA (`resource_overload`) применял `updateTaskTiming` напрямую, минуя следующий обязательный выбор на том же mutation path.
  - Prevention rule: Для task-timing mutations с несколькими confirmation steps выносить порядок решений в shared helper и хранить явный `followUp` после мягкого предупреждения; intermediate confirm не должен напрямую мутировать задачу, если дальше по потоку есть ещё пользовательский выбор.
  - Verification check: `src/lib/gantt/taskTimingChangeFlow.test.ts` покрывает кейсы `hard block`, `overload -> whole-chain confirm`, `overload without successors`, `plain chain confirm`, `forward move`, а `npm run qa:agent` остаётся PASS.

- 2026-03-31
  - Context: Обязательный `qa:agent` сначала падал не на коде задачи, а на lint сканировании `.claude/worktrees/*`, плюс `spawnSync` ловил `ENOBUFS` из-за гигантского вывода по вложенным копиям репозитория.
  - Root cause pattern: QA config не зеркалила локальные nested-worktree ignore paths из `.gitignore`, поэтому deterministic gate анализировал чужие артефакты вне активного workspace.
  - Prevention rule: Все local-only nested worktree directories и аналогичные артефакты, исключённые из git (`.claude/worktrees/**` и связанные local-only файлы), нужно сразу зеркалить в ESLint/global QA ignores; иначе `qa:agent` может краснеть на внешних копиях вместо текущего дерева.
  - Verification check: После добавления `.claude/settings.json` и `.claude/worktrees/**` в `eslint.config.mjs` команды `npm run lint` и `npm run qa:agent` проходят без lint errors.

- 2026-03-31
  - Context: Пользователь показал, что эпик в Ганте держит `Работа в выходной` и неверный range, хотя дочерние задачи уже назначены на другие дни.
  - Root cause pattern: Parent-rollup обновлял summary-окно только частично и оставлял у эпика старые `manualWorkingDates`/`breakDates`, поэтому derived UI смешивал child-derived range со stale parent calendar overrides.
  - Prevention rule: Для parent/epic summary-task пересчитывать полный canonical window (`startDate`, `duration`, `breakDates`, `manualWorkingDates`, без stale `segments`) из union child working dates на shared scheduling seam; нельзя комбинировать child-derived range с сохранёнными parent overrides.
  - Verification check: `src/lib/schedule/recalculateProject.test.ts` покрывает и removal ложного stale-weekend, и propagation legitimate child-weekend, а `npm run task:qa:agent -- --preview-mode reuse` проходит.

- 2026-03-31
  - Context: Пользователь показал, что эпик в Ганте всё ещё проходил через task-level violation UI и рендерился разорванными кусками по child gaps, из-за чего summary-bar дробился, а popup нарушений визуально замирал при scroll/pan.
  - Root cause pattern: Когда parent/epic использует тот же render/display seam, что и leaf task, UI теряет distinction между summary-surface и actionable task-surface: эпик наследует `?`/critical affordances и split segment geometry, которые корректны только для конкретных задач.
  - Prevention rule: Для Gantt parent/epic держать отдельный summary render/display seam: violations у parent всегда скрывать, geometry строить как один continuous span между первой и последней child working date, а contextual popup закрывать на scroll/pan/resize, если anchor-сцена смещается.
  - Verification check: `src/lib/gantt/renderSegments.test.ts` покрывает `leaf gap` vs `parent continuous span`, `src/lib/gantt/taskViolationVisibility.test.ts` покрывает `parent hides all`, а `npm run qa:agent` + preview `http://localhost:3000/gant/` / backend `http://localhost:4000/api/health` проходят.

## Project Notes






























































Template:
- Date:
- Task:
- Decision:
- Impact:
- Follow-up:

Entries:

- 2026-12-24 — Журнал действий. Операторский поиск и ограничения описаны в `Docs/diagnostics-operator.md`. Сторонний сервис не подключён. Проверка результата переноса уже сохранённой работы во второй вкладке читает `moveOutcome`, а закрытие неопределённой попытки вызывает `moveClose`. Для сигнала о восстановлении сборщика проверять порядок времени на последовательно меняющихся часах.

- 2026-12-03 — Обслуживание сохранённых версий получает отдельную службу после успешной проверки ежедневных архивов. Регрессионный тест исполняет команды из обеих unit-файлов и проверяет их результаты независимо.

- 2026-11-04: C7 v6.2 исправлен локально: parent40/false -> 0/true; 108 родительских сводок обновляются без изменения листьев, дат или сохранённого проекта. 107/884=12%, 30.12.2026, бюджет15748.45/18110.72; evidence `tmp/parent-critical-20261104/`. Реализация и проверки — в плане сводной критичности; публикация не выполнялась.

- 2026-11-04
  - Task: Correct full-project administrative budget without modifying the BB6 plan.
  - Decision: Budget totals use the canonical projectDeadline; totalProjectDays remains a visual timeline range with padding.
  - Impact: Removed two extra administrative days from the local BB6 budget: $15,913.26 -> $15,748.45, with unchanged business-state SHA-256 and schedule.
  - Follow-up: Keep financial and display horizons separate; guard the budget wiring and inclusive last working day. Existing one-decimal currency formatting remains unchanged.

- 2026-11-04: Локальная карта BB6 v6/v6.1 исправлена: Константин 2 ч/нед., Никита 15 ч/нед.; данные/бюджет сохранены. Full task QA, browser и perf PASS; доказательства в Docs/context/BB6_Ступень_2/карта-все-часы-review-2026-11-04. Для поурочных связей USA ещё нужен обещанный список C-кодов; зависимости не менялись.

- 2026-11-02 — Task 20261102-140949-fc3c дополнен системной записью ставок: общий employee/project-day helper, editor/history/CSV/scenario/API, effective patch для rollback/revision и strict snapshots; offline recovery backup/candidate/receipt 21 PASS, UI/API/day/reload PASS. Общий QA: lint/typecheck и 2552 tests PASS, 2 прежних release rollback failures; без commit/publish/deploy и изменения пользовательской БД. Бизнес-инвариант в product-charter.md, seam в architecture-map.md.

- 2026-11-02 — Задача 20261102-140949-fc3c: исправлены раскрытие/прокрутка/фокус нового сотрудника, browser guards PASS. Общий QA BLOCKED: два неизменённых rollback-теста release-bundle на macOS (Path is a directory), подтверждено отдельным запуском; коммита/публикации нет. MBA RUS отдельно блокирует сохранение из-за двух ставок за один день; финансовые записи не изменялись.

- 2026-10-21
  - Task: Restore daily rate replacement in the team editor.
  - Decision: Removed duplicate-creation rejection from ordinary and confirmed rate drafts; both reuse existing `upsertResourceRate`, like load drafts. History date collisions and backend duplicate guards stay intact.
  - Impact: «Обновить» меняет ставку существующего дня, включая начальный 0; прошлые даты требуют штатного подтверждения. Браузерный regression сохраняется в `tests/e2e/team-rate-update.flow.ts`.
  - Follow-up: Не переносить запрет создания дублей на редактор замены ставки дня; результаты полного QA находятся в плане задачи.

- 2026-10-14
  - Task: Make local build the default deploy route and repair oversized release metadata transport.
  - Decision: Every deploy request routes through gantt-local-deploy without probing Actions/Artifacts or asking for build-source approval. SSH scripts use shared stdin transport in deploy/release and production-DB tooling; child commands retain EOF.
  - Impact: Git source synchronization, exact SHA/digest, sealed rollback, manual migrations and authoritative read-back remain mandatory. Informational questions do not authorize rollout.
  - Follow-up: Continue the authorized deployment through the canonical conveyor; show pending migrations and obtain the separate migration decision before applying them.

- 2026-10-15: Final dependency/import release candidate3a5860b8e3ee83adced778d264502201b47daad5865e01602f6af729f7e5563a passes7/7 after EOF-only normalization and repeated full QA2357PASS. Source snapshot and owned-path whitespace checks verified; no production write or publication.

- 2026-10-15: Dependency repair for Time Doctor release uses compatible Next16.3.8/Express4.22.3 and a guarded source fork for the unpatched braces advisory. Both audits0; pinned22/npm10 clean graph and current candidate Nightly7/7 PASS. Original import files preserved; MBA isolated oracle174 rows/244962 seconds/replay0. No production writes. npm11 deep graph false-invalid and Node24 SQLite GC crash are retained in task evidence rather than hidden by weaker gates.

- 2026-10-14
  - Task: Time Doctor batch parity and exact-second facts.
  - Decision: Completed lifecycle consumes shared sequential import assessment; task/resource/day groups and retained provenance preserve all source rows. Administrative fact merge stores8-digit hours while display/aggregate precision stays4.
  - Impact: MBA RUS05–13.10 preserved174 sources/244962 seconds in isolated QA; formerly dropped rows16/18 and one-second admin rounding drift fixed.
  - Follow-up: Production untouched. Existing dependency security audit22high/3critical blocks closing/commit; retain ignored spec/evidence and resolve dependency scope separately.

- 2026-10-15
  - Task: Publish readable period candidate explanations from approved plan `plans/2026-10-14-1520-period-card-explanations.md`.
  - Decision: Preserve saved proof identity; show TL;DR, complete task/dependency narratives and reconciled cost categories. Native finish recovery raises only the shared operational Git reader's bounded buffer to 64 MiB, covered by a real large-history capture/sync regression.
  - Impact: Presentation and conveyor read capacity; planning algorithm, task state format, project data and activation boundaries unchanged.
  - Follow-up: Runtime activation and worktree cleanup remain separate from publication.

- 2026-09-02
  - Task: Period replan Apply with reversible import history, plan `plans/2026-09-01-1611-period-replan-import-history-preservation.md`.
  - Decision: Server-side materialization and stable Russian recovery errors; owner explicitly opted out of a separate UI review for this exact bugfix and approved removal of its four files with stash backup.
  - Impact: No schema, production data or import rollback UX changes; unsafe full save and genuine stale checks remain enforced.
  - Follow-up: Feature code remains unpublished; publication, deployment and worktree cleanup are separate gates.

- 2026-09-10 — GanttBB process cleanup adapter подготовлен до READY_FOR_PUBLICATION: существующий внешний runner, project-owned data/runtime guards и native receipt; normal pending cycle, без app inventory. Полный QA PASS с VITEST_MAX_WORKERS=1 (1880 tests, 7 skipped), contracts 238 PASS. Публикация, установка, runtime activation и настоящая очистка не выполнялись; agent trials NOT VERIFIED.

- 2026-09-08 — Local QA Nightly candidate: repo-owned exact export, pinned workflow tools and seven fail-closed gates; canonical contract and activation draft in `.memory-bank/nightly-local-automation.md`. Candidate PASS is never scheduled evidence; publication, automation activation and GitHub schedule retirement remain separate gates. QA exports may contain transient reports, while source and exported tracked files must stay unchanged. Final proof belongs to exact-digest runtime reports.

- 2026-08-31
  - Task: Restore fresh planning optimization after a stale candidate-space checkpoint.
  - Decision: Added candidate-space fingerprint to fresh run identity, preserved the existing run ID only for compatible resume, advanced method/policy versions to v2, and removed the stale run ID from the review deep link.
  - Impact: A WIP-space change remains fail-closed for the old checkpoint but no longer causes a checkpoint revision conflict when the PM starts a fresh calculation.
  - Follow-up: Any future change to candidate generation, frontier semantics, or default optimization limits must update the corresponding fingerprint/version and include a regression proving `stale restore -> explicit fresh run`.

- 2026-08-30 — Локальная реализация границ подтверждений, task `20260830-150849-b455`.
  - Changed: existing Goal Seed parser/generator сохраняет raw spaces/CRLF/Unicode/пустой input/nested fences; четыре canonical rule/adoption amendments сохраняют source provenance, product identity и текущие operator contracts.
  - Evidence: focused 32/32, native QA 1784 passed / 7 skipped, manual rubric 15/15. Публикация, live behavior и agent trials не проверены.
  - Follow-up: native DB CLI test оставил ignored нулевой `backend/data/gantt-bb.sqlite`; root уведомлён, hash/path сохранены, файл не удалялся. Unrelated registry/dependency/runtime debt не исправлялся.

- 2026-08-30
  - Task: Постоянная рабочая папка и отдельные циклы публикации.
  - Decision: Native task:continue сохраняет папку/разговор, создаёт отдельные taskId/branch/evidence и immutable receipt; старый --continue-published отклоняется без reset.
  - Impact: Только conveyor/governance; Gantt UI/API/SQLite/runtime не меняются. Canonical contract: .memory-bank/workspace-cycles.md.
  - Follow-up: Publication/root integration и cleanup остаются отдельными gates; private/local-only данные не переносились.

- 2026-08-24
  - Task: Убрать tracked Playwright screenshot residue оптимизатора, который блокировал штатный worktree cleanup.
  - Decision: Четыре smoke-снимка переведены на общий run-specific ignored helper; 10 tracked PNG пакета `unified-adaptive-optimizer` удалены с rollback через Git history.
  - Impact: QA сохраняет визуальные доказательства без изменения tracked дерева; UI, API, SQLite и production runtime не менялись.
  - Follow-up: После публикации повторить repository-owned cleanup exact task IDs; remote refs сохранить.

- 2026-08-20
  - Task: Исправить scheduled `QA Nightly` failure в Key Metrics performance.
  - Decision: Добавлен ранний возврат из `buildAdministrativeWorkloadAnalytics`, когда нет ни административных норм, ни фактов; non-empty расчёт не изменён.
  - Impact: Локальная медиана exact 2 592 tasks / 2 426 assignments / 70 periods fixture снизилась с `252,1 ms` до `122,9 ms`; security/performance gates не ослаблялись.
  - Follow-up: После publish подтвердить исправление новым remote scheduled `QA Nightly` на опубликованном SHA; локальный PASS не подменяет GitHub Actions evidence.

- 2026-08-19
  - Task: Restore the complete authenticated local GanttBB flow, including the personal Time Doctor connector.
  - Decision: Added `npm run dev:full` as the safe local entrypoint: it parses only an allowlisted private auth env, derives a stable local connector-encryption key when none is provisioned, and binds both servers to `127.0.0.1`; the shared QA server now also supports explicit backend host binding.
  - Impact: Local development can exercise the same login gate, per-user data isolation, and backend Time Doctor connection flow as production without committing credentials or exposing the development servers to the LAN.
  - Follow-up: Use a separately provisioned `TIME_DOCTOR_CREDENTIALS_KEY_BASE64` for production and never copy the derived local key or the private auth env into tracked files.

- 2026-08-18
  - Task: Устранить `ENOBUFS` в merge forecast finish-конвейера на больших конфликтующих файлах.
  - Decision: `worktree-doc-conflicts` теперь читает содержимое только для content-based `tsconfig.json`; прочие code conflicts остаются блокирующими без `git show` blob.
  - Impact: Finish preflight сохраняет fail-closed семантику и больше не зависит от размера обычного конфликтующего файла.
  - Follow-up: Если появится новый auto-resolvable content policy, добавлять его только явным allowlist-путём с отдельным size-aware regression guard.

- 2026-08-18
  - Task: Make Time Doctor target candidates unambiguous and fail closed on live target drift.
  - Decision: Replaced only the target picker with a grouped accessible passport listbox, kept canonical project-wide matching intact, and added snapshot-passport versus live-target validation with a surgical candidate refresh.
  - Impact: PM может различить одинаковые задачи по epic, исполнителю, датам и статусу; изменённая или удалённая цель блокирует apply, а refresh сохраняет CSV и несвязанные решения без автоматического перевыбора.
  - Follow-up: Отдельно расследовать baseline saved-state browser restore hash drift по CPM/reporting periods; не смешивать его с Time Doctor import math или candidate refresh.

- 2026-08-18
  - Task: Сделать preview и сохранение импорта Time Doctor наблюдаемыми и правдивыми для каждой исходной строки.
  - Decision: Source-row decisions/receipts сохранены 1:1, effect summary показывает incoming/current/result/delta, progress forecast использует canonical rollup, а ставки нормализуются до одной записи сотрудника на календарный день до persistence; canonical-schedule diagnostics теперь проверяет только актуальный завершённый расчёт.
  - Impact: Isolated browser apply/reload подтверждает 28/28 receipts и exact seconds parity, legacy rate roundtrip сохраняет одну дневную ставку, ложный `mismatchCount: 18` исчез без отключения диагностики реальных schedule defects.
  - Follow-up: Реальный canonical mismatch должен оставаться dev-warning с reason/task samples; production/shared SQLite и пользовательские данные не затрагивались.

- 2026-08-07
  - Task: Restore QA Nightly after `GHSA-5p4m-2wfm-xmqj` flagged transitive `js-yaml@4.3.0`.
  - Decision: Updated only the root lock resolution to semver-compatible `js-yaml@4.3.1`; kept dependency manifests, product code and fail-closed security policy unchanged.
  - Impact: Clean root graph has zero advisories, and security/nightly/agent QA pass without UI, API, backend, SQLite or runtime behavior changes.
  - Follow-up: Verify a successful remote `QA Nightly` on the exact published SHA; do not treat local PASS as remote closure.

- 2026-08-06
  - Task: Завершить decision-first планирование периода и единый correct-version baseline.
  - Decision: Убран ручной второй источник плана; backend выбирает current Gantt или correct approved version, считает comparison и атомарно применяет план вместе с immutable correct version.
  - Impact: PM сначала видит готовность, риски и дельты, а изменения и Gantt открывает по запросу; stale revision, idempotent replay и rollback защищены общим backend-контрактом.
  - Follow-up: Сохранять `qa:perf:critical` обязательным перед публикацией изменений comparison seam на больших проектах.

- 2026-08-04
  - Task: Introduce two-level product feature planning for GanttBB.
  - Decision: Feature-level plans now capture charter link, problem, JTBD, the necessary Job Stories and product verification under one owner product approval; agent-owned task plans keep one Job Story each and require no second technical approval.
  - Impact: The owner approves the product outcome once, while Codex orchestrates decomposition, implementation and deterministic verification through the existing worktree, UI review, QA and safety gates.
  - Follow-up: After the first five feature tasks, review whether any material rework came from a missed product scenario and tune the feature template only from that evidence.

- 2026-07-31
  - Task: Безопасно закрыть исходный import-rollback worktree после conflict-resolved переноса реализации в опубликованную successor-задачу.
  - Decision: Добавлен взаимоисключающий `--successor-lineage <ignored-manifest.json>` в canonical `task:finish:core`; он доказывает explicit supersession, повторяет acceptance исходного commit и текущего main и не пишет equivalence evidence.
  - Impact: Неопубликованный original worktree можно удалить без повторного merge и без ложной commit-эквивалентности, сохранив strict default, SQLite backup, remote branch и pre/post runtime verification.
  - Follow-up: Manifest создаётся только после публикации механизма и связывается с новым exact `main`; любое изменение task state/main требует нового owner-confirmed manifest.

- 2026-07-24
  - Task: Добавить successor-aware cleanup для двух уже опубликованных Time Doctor worktree.
  - Decision: Добавлен отдельный explicit `--task-id + --successor-commit` режим в canonical `task:finish:core`; default cleanup не ослаблен, remote branches не удаляются.
  - Impact: Принятые successor-изменения больше не вынуждают оставлять stale local worktree, но deletion всё ещё требует lineage, current-main acceptance, local-only preservation и post-cleanup read-back.
  - Follow-up: Не переносить этот GanttBB-specific контур в Starter wholesale; если правило станет реузабельным, импортировать его только хирургически через approved rule-share.

- 2026-07-24
  - Task: Add `Connect Time Doctor` through the local companion while reusing the Agent_Const Keychain JWT.
  - Decision: Added mandatory Time Doctor project/date selection, authorization-first catalog loading, loopback-only browser/companion boundaries, and API-row serialization into the existing CSV preview/finalize planner.
  - Impact: GanttBB can load Time Doctor rows directly without exposing the JWT or duplicating import business logic; live read-only evidence confirmed one company, 354 projects, and a normalized report.
  - Follow-up: LaunchAgent installation and production deploy remain separate explicit owner actions; local task SQLite view-state drift must not be auto-promoted during finish.

- 2026-07-24
  - Task: Connect Time Doctor through a local Keychain-backed companion and integrate it with current main.
  - Decision: Added project/date selection before import, kept JWT local to the companion, converted API rows into the existing CSV preview/finalize seam, and reconciled current-main `sourceHash` with TD `projectNameOverride` in one shared preview builder.
  - Impact: Опубликованный GanttBB может получать строки отчёта напрямую из Time Doctor без передачи токена серверу; ручной CSV и API дают одинаковые preview-таблицы и используют один импортный контур.
  - Follow-up: Установка companion как LaunchAgent и production deploy остаются отдельными явно подтверждаемыми операционными действиями.

- 2026-07-23
  - Task: Restore QA Nightly after the Next.js 16.2.11 security advisory without reopening the Sharp advisory fixed the previous day.
  - Decision: Upgraded exact `next`/`eslint-config-next` pins to `16.2.11`, moved the version-scoped `sharp@0.35.3` override to parent `next@16.2.11`, regenerated the lockfile and verified the clean physical tree through full browser nightly and closing QA.
  - Impact: Root production/dev audit is `high=0`, `critical=0`; isolated App Router QA, `44/44` contracts, critical coverage/performance, `793` tests and static production build pass without UI/API/backend/DB/config changes.
  - Follow-up: Finish/publish through the managed conveyor, then require GitHub `QA Nightly` read-back on the published main SHA before calling the remote incident closed.

- 2026-07-17: из new-project-starter@a5a004a12c0fba151031b337db12a25bbcb36790 импортированы только approved missing reusable rules для gantt-bb; product charter identity, adapters, profiles и local/private state не менялись.

- 2026-06-09
  - Task: Recover nightly QA failures and harden the daily QA system.
  - Decision: Replaced stale Vitest `--poolOptions` usage in `qa:perf:critical`, made backend dependency preflight instantiate `better-sqlite3` with an in-memory database, routed `qa:agent` through the backend-aware dependency preflight, fixed a UTC-sensitive weekly report date assertion, made the optional Codex app-server fallback EPIPE-safe, upgraded pinned PR/nightly GitHub Actions to Node 24-compatible SHAs, aligned workflow-lint with Go `1.24` for `actionlint@v1.7.11`, and made PR `dependency-review` skip only when GitHub Dependency Review is unavailable for the repository.
  - Impact: The exact local and GitHub-dispatched nightly profile reaches `PASS`, backend native ABI drift is caught and recovered before API/E2E/contract checks, PR-gate date tests are timezone-stable, optional app-server fallback failures degrade to diagnostics instead of uncaught process errors, workflow-lint no longer fails on a stale Go toolchain, and unavailable GitHub Security platform features no longer keep PR QA permanently red while `qa:security` remains mandatory.
  - Follow-up: Once this task is published to `main`, verify the next scheduled `qa-nightly.yml` run in GitHub Actions; if generated `backend/node_modules` keeps appearing dirty after recovery, handle untracking/regeneration policy as a separate dependency-artifact cleanup task.

- 2026-06-01
  - Task: Restore automatic Codex chat handoff for managed worktree creation.
  - Decision: Added the `codex://new?path=<exact worktreePath>` Desktop handoff to `task:start`, kept exact read-back as the success proof, and updated the shared `$worktree-create` skill fallback to create/read back a local thread only after registering the same managed path.
  - Impact: Новый task worktree снова открывается в Codex Desktop без ручного поиска папки, while task state, branch, DB bootstrap, and Goal Seed delivery stay tied to the one conveyor-created worktree.
  - Follow-up: If Codex exposes a stable native API that both registers a project path and submits the prompt into a visible Desktop thread, replace the GUI/deep-link handoff with that API while preserving exact cwd/seed read-back.

- 2026-06-01
  - Task: Add local Skill Cleaner audit for Codex/OpenClaw skills.
  - Decision: Added `npm run agent-skills:audit` backed by `scripts/skill-cleaner.mjs`, default no-log reporting, ignored `.agent-optimization/reports/` output, trust cards, routing docs, and eval coverage.
  - Impact: GanttBB can inspect duplicate skills, prompt-budget pressure, long descriptions, trust-card coverage, roots, and explicit-log unused candidates without mutating personal Codex skill roots or plugin config.
  - Follow-up: Cleanup actions remain manual and should review kept copy/source-of-truth before deleting or disabling any skill.

- 2026-06-01
  - Task: Stabilize Codex Desktop new-chat verification for `task:start`.
  - Decision: Replaced the ambiguous `Cmd+N` automation with explicit `File -> New Chat`, extended read-back to match exact seed `first_user_message`, and kept only Desktop/app-server paths as valid open verification.
  - Impact: Conveyor no longer reports seed delivery based only on keystrokes, fallback stdout, or `source=exec` state rows; a created task worktree is verified only when Codex state confirms a Desktop-visible handoff for the intended cwd and seed.
  - Follow-up: If Codex exposes a stable native create-thread API that writes the same Desktop-visible state contract, replace UI automation with that API.

- 2026-05-20
  - Task: Add BMAD Quick Dev Implementation Notes behavior.
  - Decision: Embedded `## Implementation Notes` into the active BMAD Quick Dev spec artifact and guarded it with `.memory-bank/eval-specs/implementation-notes.md` plus a focused markdown contract test.
  - Impact: Agents can record underspecified decisions, tradeoffs, deviations, and follow-up risks without creating a separate `implementation-notes.*` source of truth or duplicating QA/task history.
  - Follow-up: Keep these notes sparse; if they start becoming progress logs, tighten `scripts/bmad-quick-dev-notes.test.ts` and the eval spec.

- 2026-05-18
  - Task: Fix Time Doctor reload losing multi-resource assignment facts.
  - Decision: Added shared `normalizeTaskAssignments` and replaced UI hydration's task-only assignment cleanup with task/resource identity; duplicate same task/resource assignments still collapse to the latest copy.
  - Impact: Imported Time Doctor totals now stay stable after refresh: x28 preserves `31:26`, and x29 browser oracle preserves `52:43 / $602.7` before and after reload.
  - Follow-up: If future imports need assignment identity beyond resource/task, extend the shared normalizer first and keep reload parity covered by a focused test.

- 2026-05-18
  - Task: Fix Time Doctor import losing later rows when a shared target is marked done during the same apply.
  - Decision: Added `shouldApplyTimeDoctorRegularTargetDecision` so `finalizeTimeDoctorImport` skips only targets that were already `done` at import-start; tasks that become `done` inside the same CSV apply no longer block later included rows. Added planner unit guard and isolated browser smoke for the exact same-run completion class.
  - Impact: Time Doctor preview totals and final persisted `actualDaily` stay aligned for multi-resource rows targeting one task; completed-before-import tasks still use the resolve/completed-conflict path.
  - Follow-up: The attached x28/x29/CSV evidence implies full CSV effect around `52:43 / $602.7`, while the user expected `52:24 / $599`; if that exact target must hold, clarify the intended exclusion/rounding source separately from the now-fixed row-drop bug.

- 2026-05-18
  - Task: Share approved starter baseline rules into gantt-bb.
  - Decision: Synced reusable starter governance from starter HEAD `f5d6935464d521199b5a09900f4f739c1ed3cbbe` into local canonical and mirror surfaces without replacing gantt-bb product charter identity.
  - Impact: Added shared guardrails for rule-sync ledger, current-run rule-share selection, publish evidence, external data verification, skill source link flow, full rule-import owner questions, unique project identity, concise responses, Russian final/English progress, and read-only subagent summaries.
  - Follow-up: Keep project-specific runtime, deploy, UI, data, and product decisions in gantt-bb surfaces; future starter-rule-share runs must remain owner-selected and preserve downstream charter wording.

- 2026-05-07
  - Task: Make iterative delivery and UI browser verification default governance for Codex tasks.
  - Decision: Added Default Goal Loop + UI Browser Oracle rules to `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `plans/_template.md`, and `.memory-bank/eval-specs/default-goal-loop.md`.
  - Impact: Ordinary executable prompts now imply iterative delivery to `Definition of Done`; UI tasks must be verified in a real browser and cannot be closed by code/tests/reachability alone.
  - Follow-up: Watch the next UI task completion for evidence quality: browser oracle, URL/base URL, console/runtime status, and cleanup notes should be present without user prompting.

- 2026-05-06
  - Task: Restore large `MBA RUS` workspace JSON into the preview DB.
  - Decision: Raised backend JSON body limit to `64mb`, added a body-limit contract test, restarted preview, and restored the file into project `project-1778073673988-vrvip`.
  - Impact: The live backend now accepts the 29MB workspace restore request; preview DB contains `MBA RUS` with 3124 tasks, 9 resources, 1 scenario, and 5 plan baselines.
  - Follow-up: If exports grow beyond 64MB, prefer a streaming/upload endpoint instead of repeatedly increasing global JSON body limits.

- 2026-05-06
  - Task: Исправить распределение задач по Наталье Лаврик в сценарии `MBA RUS`.
  - Decision: Вынесен shared `scenarioSchedulingOrder` helper; base resource scheduler и optimized planning перешли на closure-first WIP: сначала готовая работа в активных блоках сотрудника, затем ограниченное открытие новых блоков в пределах default лимита 5.
  - Impact: Наталья больше не получает разрыв `23 апреля -> 27 мая` внутри `Курс № 1.1 / Видео урок`; при блокировке текущего урока другим исполнителем она может взять соседний урок/группу, но без открытия шестого активного блока.
  - Follow-up: Если product захочет управлять WIP-лимитом в UI/API, добавлять настройку поверх текущего internal default, не менять поведение строк без `epicId` задним числом.

- 2026-04-29
  - Task: Ускорить и обезопасить открытие большого проекта `MBA RUS`.
  - Decision: Added API response compression, client read-only autosave guards based on loaded baseline + user interaction, server no-op `updatedAt` guard, Gantt lookup/render hot-path reductions, and regression coverage for compression/read-only open.
  - Impact: Local `MBA RUS` copy opens without state writes, compressed state response is below 150 KB, and simple viewing no longer changes project modification time.
  - Follow-up: If 3000+ task interaction still feels heavy after deploy, the next scoped optimization should be Gantt row virtualization or staged row rendering rather than more persistence changes.

- 2026-04-22
  - Task: Перевести BMAD skill entrypoints с Claude на Codex-only setup.
  - Decision: Removed tracked `.claude/skills`, made `.agents/skills` the documented BMAD entrypoint location for Codex, and updated `.gitignore` so regenerated Claude skills stay ignored while Codex skills remain visible to git.
  - Impact: Новые task worktrees должны получать Codex skills напрямую и больше не должны показывать popup импорта из Claude skills.
  - Follow-up: `.cursor/skills` и `CLAUDE.md` оставлены нетронутыми как отдельная совместимость; удалять их стоит только отдельным явным решением.

- 2026-04-22
  - Task: Добавить календарный span групп в Ганте.
  - Decision: Added shared `taskDateWindow` helpers, reused them in helicopter timeline summaries and Gantt group summary bars, and extended PR smoke to assert group duration bars.
  - Impact: В Ганте группы теперь показывают видимый календарный бар с названием группы и количеством календарных дней, аналогично summary-представлению в таймлайне.
  - Follow-up: Если позднее группе понадобится progress/actual-hours summary, переиспользовать тот же date-window seam вместо дублирования расчёта дат в UI.

- 2026-04-22
  - Task: Унифицировать цвет текста групп и эпиков в таймлайне.
  - Decision: Set helicopter timeline group/epic row text to pure black and changed group progress fill to a light overlay so black text remains readable.
  - Impact: Названия, проценты и мета-текст групп/эпиков в таймлайне теперь одного максимально чёрного тона.
  - Follow-up: Если появятся новые timeline summary labels, помечать их тем же `data-timeline-helicopter-text` guard и держать computed color at `rgb(0, 0, 0)`.

- 2026-04-22
  - Task: Add scenario cycle-budget and deadline planning constraints.
  - Decision: Stored `Scenario.planningConstraint` as optional JSON, isolated constrained scheduling in `src/lib/scenarios/planningConstraints.ts`, kept scenario transfer anchored to `ScenarioCalculatedSlot.resourceId` plus `hoursPerDay`, and added repair migration `20260422_scenarios_planning_constraint` for already-migrated local SQLite files.
  - Impact: Сценарии теперь могут считать budget-per-cycle раскладку и deadline preview без смены API routes; перенос в проект использует constrained slot как источник истины для дат, исполнителя и daily load; загрузка старых локальных сейвов больше не падает на missing `scenarios.planning_constraint`.
  - Verification check: Regression `backend/tests/contracts/scenario-planning-constraint-migration.test.mjs` covers `applied marker + missing column`, and the user JSON save restored through preview API with `200 OK` after forced preview restart.
  - Follow-up: Если deadline mode понадобится для автоматического multi-assignee распределения одной строки, расширять scheduler отдельно; текущая модель намеренно сохраняет invariant `1 строка = 1 исполнитель`.

- 2026-04-21
  - Task: Зафиксировать правило защиты local `main` от неявных изменений.
  - Decision: Added main-worktree protection to `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/project-context.md`, and `CODEX_MEMORY.md`; updated the stale dirty-start memory rule so it matches the current `task:start` no-`--allow-dirty` contract.
  - Impact: Future routine implementation, bugfix, refactor, docs, and governance work defaults to a separate managed `codex/*` worktree unless the user explicitly authorizes a direct `main` mutation for the exact task.
  - Follow-up: If this rule should be enforced by script rather than assistant behavior only, add a start/edit preflight guard or git hook in a separate task worktree.

- 2026-04-17
  - Task: Уточнить канонические правила постановки E2E-задач для ИИ без изменения runtime/QA-conveyor.
  - Decision: Added mandatory E2E framing rules in `.memory-bank/qa-playbook.md` (`browser reproduction`, `test oracle`, `data matrix`, `artifact contract`, `stability after action`) plus a guidance-only appendix with prompt templates/checklist, and added pre-E2E analysis rules in `.memory-bank/code-rules.md` for `semantic ambiguity`, `concrete culprit`, and separation of broad feature coverage from narrow regression guards.
  - Impact: Новые E2E-задачи теперь формулируются через явные поведенческие правила и data/artifact contracts, а сложные feature/browser bugs должны сначала снимать двусмысленность и сужаться до конкретного culprit before regression coverage is considered complete.
  - Follow-up: Если эти правила начнут повторно всплывать в review/QA логах, следующий безопасный шаг — вынести их в отдельный team-facing playbook snippet или task template, не раздувая `AGENTS.md`.

- 2026-04-17
  - Task: Make finish cleanup idempotent when task-state resume comes from `main` and git registration is already detached from the filesystem path.
  - Decision: Added `resolveFinishTaskState()` for shared task-registry resume, added detached-path cleanup fallback in `scripts/worktree-finish-core.mjs`, covered both with temp-repo regression tests, and revalidated the full gate with `npm run qa:agent`.
  - Impact: `Заверши задачу` can now recover from half-removed worktrees without manual `git branch -D && rm -rf`, and cleanup/publish retry can continue from local `main` when there is a single pending task state.
  - Follow-up: Keep `--branch` mandatory for ambiguous multi-task resume instead of inferring the target task from heuristics.

- 2026-04-17
  - Task: Make finish cleanup resilient when the managed worktree directory was already deleted outside the conveyor.
  - Decision: Added a shared cleanup helper in `scripts/worktree-finish-core.mjs` that prunes stale git worktree registrations before branch deletion, locked it with a temp-repo regression test, and recovered a broken local `next` install via `npm ci` before final QA.
  - Impact: `Заверши задачу` can now finish local cleanup for stale/missing managed worktrees instead of leaving merged `codex/*` branches stuck behind `prunable` registrations.
  - Follow-up: If similar stale-state cleanup is needed from `main` for old abandoned tasks, the next safe step is a dedicated maintenance command by `taskId`/branch rather than broad branch sweeps.

- 2026-04-15
  - Task: Make production deploy helpers tolerant to local SSH-key path drift after operator folder renames.
  - Decision: Replaced the single default SSH-key path in `scripts/deploy-agent.mjs` with canonical-first candidate resolution, kept the current `!AI` location canonical, and added regression tests for canonical default plus legacy fallback while leaving `DEPLOY_SSH_KEY` override intact.
  - Impact: Future `deploy:agent` and `db:prod:*` runs no longer depend on one brittle absolute path and keep working after the recent local directory rename without requiring a manual env override.
  - Follow-up: If the operator path changes again, extend the same candidate list on the shared resolver seam or move the canonical path into a local non-committed env/config file instead of duplicating hardcoded paths across scripts.

- 2026-04-15
  - Task: Make managed task worktrees visually distinct in Codex Desktop and prune leftover local task folders on finish cleanup.
  - Decision: Added helper-driven worktree paths `~/.codex/worktrees/<taskId>/<project>-<task-slug>` in `task:start` and pruned the empty managed task container after `task:finish:core -- --cleanup yes`.
  - Impact: Новые task worktrees больше не выглядят как одинаковые `gantt-bb` в боковой панели Codex, а cleanup не оставляет пустые каталоги задач в `.codex/worktrees`.
  - Follow-up: Если позже появятся явные workspace labels на стороне Codex Desktop, использовать тот же helper-driven naming seam, а не вводить второй независимый источник имени.

- 2026-04-15
  - Task: Починить выбор даты сегмента в right drawer, который визуально не двигал задачу.
  - Decision: Replaced remaining user-facing native date inputs with shared `InlineDatePicker/CalendarPopover`, added stable calendar portal hooks for e2e/outside-click guards, and promoted segment-driven start shifts to `MSO` so `schedulePreview` preserves the user-selected day.
  - Impact: Клик по дате в drawer теперь реально двигает задачу и сохраняется после reopen; `src/app` больше не держит browser-native `type="date"` controls рядом с shared picker seam.
  - Follow-up: Если появятся новые date-edit flows в монолитном `page.tsx`, выносить их сразу на shared picker + constraint seam, а не повторять локальные input/date-reset path’ы.

- 2026-04-15
  - Task: Restore nightly QA after the latest Next.js security advisory without weakening browser QA.
  - Decision: Upgraded `next`/`eslint-config-next` to `16.2.3`, reran root install via clean `npm ci`, added `allowedDevOrigins: ["127.0.0.1"]` in `next.config.ts`, and documented the isolated QA origin rule in `.memory-bank/qa-playbook.md`.
  - Impact: Nightly no longer fails on the security gate, isolated Playwright keeps working on Next 16.2.x, and the full `qa:nightly` chain is green again.
  - Follow-up: If the repo later standardizes all local previews on a single host, revisit whether `allowedDevOrigins` can stay narrow or be centralized with preview host configuration instead of drifting per script.

- 2026-04-10
  - Task: Harden manual prod smoke so it never touches existing prod data and still passes behind reverse-proxy routes.
  - Decision: Switched prod smoke to API-created current-run QA-managed project ids, removed broad prod sweeps in favor of run-registry cleanup, added `/api/projects -> /gant/api/projects` create fallback, and normalized backend `400 Project not found` cleanup responses as already-cleaned.
  - Impact: Manual prod smoke is now both safe and operationally green: it mutates only its own QA project, cleans up that exact project, and no longer produces false negatives from proxy route or delete-not-found shape.
  - Follow-up: If future prod QA scenarios create subordinate entities (tasks, groups, attachments), extend the same current-run registry ownership model to those entity ids instead of introducing list-based cleanup again.

- 2026-04-08
  - Task: Move preview review out of `task:finish:core` and into the pre-finish completion reply.
  - Decision: Removed the interactive preview gate from `scripts/worktree-finish-core.mjs`, normalized legacy `pendingPreviewDecision` state for non-blocking finish, and updated repo governance so completion replies must show preview right after `TRIZ-вклад` using the exact `Preview готов:` snippet.
  - Impact: `Заверши задачу` больше не останавливается на `preview ok/skip`, а preview становится предсказуемой частью completion flow до publish-команды.
  - Follow-up: Если понадобится дополнительная автоматизация around completion replies, следующий безопасный шаг — отдельный helper/script для чтения current preview URLs из task state, а не возврат preview-gate внутрь finish conveyor.

- 2026-04-08
  - Task: Auto-resolve legacy preview-path `tsconfig.json` conflicts in the finish conveyor.
  - Decision: Added a shared legacy preview `tsconfig` normalizer/resolver in `scripts/worktree-doc-conflicts.mjs`, reused it in publish preflight (`worktree-finish-core`), MERGE_HEAD resume detection, and actual merge conflict resolution, and locked the seam with temp-repo regression tests.
  - Impact: Finish/publish no longer blocks on safe task-specific preview include-path drift between older task branches and current `main`; only real `tsconfig` changes outside that normalization remain manual blockers.
  - Follow-up: If more generated preview artifacts ever need merge exceptions, add them only through the same shared classifier/resolver seam with explicit tests, not by broadening the generic “code conflicts are safe” rule.

- 2026-04-03
  - Task: Consolidate grouped Gantt UI around the existing task drawer and remove duplicate task surfaces.
  - Decision: Removed the standalone segment popup, rewired leaf-segment click to open the right drawer, moved `Epic/Sub` creation into explicit drawer actions, standardized the group color trigger, and aligned grouped leaf-row typography/indent with the shared flat-row visual seam.
  - Impact: В `Ганте` теперь меньше расходящихся UI-поверхностей: grouped header стал чище, leaf task click-path идёт через один drawer, а grouped leaf rows больше не живут на отдельном subtask-визуале.
  - Follow-up: Следующий безопасный шаг — вынести left-column row styling и drawer action markup из монолитного `page.tsx` в отдельные shared subcomponents, чтобы следующий UI-цикл не требовал правок по огромному JSX-блоку.

- 2026-04-03
  - Task: Restore deployable backend task load model boundary for production preflight and rollout.
  - Decision: Moved the canonical `taskLoadModel` into `backend/src/lib`, turned `src/lib/schedule/taskLoadModel.js` into a frontend/CommonJS shim, rewired backend runtime imports to stay inside `backend/src`, and added a guard test that blocks new backend imports from repo-root `src`.
  - Impact: Production DB/deploy preflight no longer depends on repo-root file layout, while frontend keeps the old import path and the shared task-load behavior stays covered by backend contracts plus frontend seam tests.
  - Follow-up: Если появятся новые shared runtime helpers для backend и frontend, следующий безопасный шаг — сразу заводить их в backend-owned/runtime-safe seam или отдельный package boundary, а не переиспользовать repo-root `src` напрямую из `backend/src`.

- 2026-04-03
  - Task: Перевести workspace на единый canonical store и убрать отдельную вкладку `Задачи` в пользу drawer-редактора задачи.
  - Decision: Added `src/lib/workspace-store/*`, rewired `src/app/page.tsx` domain/view/scenario slices to one reducer-backed store with a single autosave diff pass, stopped writing `schedulePreview.scheduledTasks` back into `tasksData`, replaced the `⋯` popup with a right drawer, moved segment editing into that drawer, and normalized legacy `tasks` route/view state to `gantt`.
  - Impact: Внутри одного workspace все editable project entities теперь читаются и редактируются из одного in-memory source, `Гант`/`Таймлайн`/drawer больше не живут на независимых копиях, а legacy `Задачи` surface исчез из навигации и render tree.
  - Follow-up: Следующий безопасный шаг — вынести оставшиеся reducer wrapper’ы из монолитного `src/app/page.tsx` в отдельный hook/provider слой и дожать browser smoke до explicit `?tab=tasks -> gantt + open drawer + segment edit` сценария без вспомогательных compatibility helpers.

- 2026-04-03
  - Task: Сделать название задачи редактируемым прямо в right drawer и пояснить спорные поля сегментов/трудозатрат.
  - Decision: Reused a shared `setTaskNameDraft/commitTaskName` seam for both the Gantt row editor and the drawer header, normalized empty names to `Без названия`, and added inline helper copy under `Тип и трудозатраты` and `Сегменты`.
  - Impact: Имя задачи теперь можно менять из drawer без расхождения с основной строкой задачи, а смысл правых полей у типа и числовых полей сегмента виден прямо в интерфейсе.
  - Follow-up: Если пользователи продолжат путаться в сегментных датах, следующий безопасный шаг — перевести старт сегмента с native input на тот же shared date-picker seam, который уже используется в остальных местах.

- 2026-04-03
  - Task: Починить drawer-сегменты: delete, norm sync и перераспределение totals после изменения структуры.
  - Decision: Added shared `distributeSegmentMetricTotalByDuration/removeTaskSegment` helpers in `src/lib/gantt/segments.ts`, rewired drawer metric sync so norm tasks keep `unitCount` and hours aligned, and switched segment topology changes to forced total redistribution across all segments.
  - Impact: Из drawer теперь можно удалять сегменты, norm-driven задачи больше не держат stale segment hours поверх units, а add/remove/duration changes без norm не оставляют пустой последний сегмент при том же общем объёме работы.
  - Follow-up: Если продукт захочет убрать двусмысленность полностью, следующий безопасный шаг — сделать `Часы` read-only для norm tasks и явно обозначить `unitCount` как единственный editable source of truth.

- 2026-04-03
  - Task: Replace shared-port preview gate with task-scoped auto-isolated preview runtime.
  - Decision: Reworked `worktree-preview-utils` so task conveyor preview allocates dedicated frontend/backend ports per task, launches through the existing isolated dev runner with its own Next `distDir`, stores ports/distDir in task state, and no longer asks `ask|reuse|restart` to deal with foreign `3000/4000` sessions.
  - Impact: `task:qa:agent` and fallback preview in `task:finish:core` no longer block on shared `.next/dev/lock` or occupied default ports; each task gets its own local preview runtime that can be stopped safely without touching other worktrees.
  - Follow-up: Add an integration test that boots two task previews in parallel and verifies distinct port pairs plus clean shutdown on finish.

- 2026-04-03
  - Task: Bootstrap dependencies automatically for fresh task worktrees and targeted task-local tests.
  - Decision: Extended `scripts/dependency-preflight.mjs` with a shared root/backend task-worktree bootstrap helper, wired `scripts/worktree-start.mjs` to persist dependency bootstrap status in task state/history, and added `npm run task:test` as the canonical targeted vitest wrapper for fresh `codex/*` worktrees.
  - Impact: Новый worktree теперь сам поднимает `node_modules` до первого запуска, а ручные таргетные тесты больше не путают environment bootstrap-fail с кодовой регрессией.
  - Follow-up: Добавить end-to-end integration test для `task:start` на temp git worktree, чтобы отдельно зафиксировать state/history при bootstrap-fail и bootstrap-pass.

- 2026-04-03
  - Task: Restore native platform-specific undo/redo shortcuts after user clarification.
  - Decision: Reverted the temporary macOS `Ctrl+Z` fallback in `src/lib/history/moduleHistory.ts`, kept canonical `Cmd+Z` / `Cmd+Shift+Z` for macOS and `Ctrl+Z` / `Ctrl+Y` with compatible `Ctrl+Shift+Z` for Windows, and locked the matrix in `src/lib/history/moduleHistory.test.ts`.
  - Impact: Undo/redo снова соответствует привычной клавиатурной модели платформы: Mac и Windows ведут себя по-разному, но предсказуемо.
  - Follow-up: Если потребуется визуальная подсказка shortcut-ов в UI, лучше брать подпись из этого shared resolver/platform seam, а не дублировать строки руками в компонентах.

- 2026-04-01
  - Task: Системно убрать publish-hotspot для shared operational docs и сделать resume publish/merge идемпотентным.
  - Decision: Добавлен runtime artifact store `codex-task-pipeline/artifacts/<taskId>`, helper `scripts/worktree-operational-docs.mjs`, detect/resume helper для `MERGE_HEAD`, а `task:finish:core`/`task:merge:main` теперь синхронизируют `qa/triz/memory` snapshots только на local `main`.
  - Impact: Обычные task-ветки больше не несут tracked diff по `Docs/qa-implementation-log.md`, `Docs/triz-usage-log.md` и append-only секциям `CODEX_MEMORY.md` в publish merge-path; `--publish-main retry` и fallback merge умеют продолжать уже начатый merge того же task-branch без ручного rescue.
  - Follow-up: Расширить sandbox/e2e покрытие полным publish path через временный git-репозиторий с реальным `finish -> merge -> sync artifacts -> push` сценарием.

- 2026-03-31
  - Task: Remove full-row violation highlight and hide all violations for done tasks.
  - Decision: Added shared `getTaskViolationVisibility` in `src/lib/gantt/taskViolationVisibility.ts`, rewired `src/app/page.tsx` to consume that display-policy instead of inline merged flags, removed the row-level red accent, and kept alert styling only on the task bar and `?` icon for active tasks.
  - Impact: Активные задачи по-прежнему показывают локальный red-alert на самом баре и `?`, но весь ряд больше не красится целиком; у `done` задач исчезают все violation affordances, включая popup и inline-блок в карточке.
  - Follow-up: Если позже появится отдельный список/панель нарушений вне Ганта, её нужно сразу подключать к `getTaskViolationVisibility`, а не дублировать status-aware политику в новом UI-контуре.

- 2026-03-31
  - Task: Remove false `Начать точно` critical violations caused by timestamp drift inside one local day.
  - Decision: Extracted shared `getTaskConstraintViolation` in `src/lib/gantt/taskConstraintViolation.ts`, rewired `src/app/page.tsx` to reuse it for both live and move-preview checks, and locked the seam with unit tests for same-day/different-time constraints.
  - Impact: Если `constraintDate` и фактический старт/финиш попадают на один локальный календарный день, UI больше не показывает ложное красное нарушение только из-за разницы `00:00` vs `03:00` после ISO hydration.
  - Follow-up: Если constraint-валидация будет использоваться вне `page.tsx`, следующим шагом стоит перевести и другие consumers на тот же shared helper, а не копировать switch по типам ограничений.

- 2026-03-31
  - Task: Restore whole-chain confirmation after overload acknowledgment during backward task move.
  - Decision: Added shared `resolveTaskTimingChangeFlow` seam with regression tests, rewired `src/app/page.tsx` to preserve follow-up chain confirmation after `resource_overload`, and mirrored `.claude/worktrees/**` into ESLint ignores so mandatory QA no longer lints nested local copies.
  - Impact: При переносе задачи влево через перегрузку пользователь снова получает второй выбор `только эта задача / вся цепочка`, а обязательный `qa:agent` теперь проверяет только активный workspace и проходит детерминированно.
  - Follow-up: Когда появится стабильный browser smoke для whole-task drag, добавить UI-проверку сценария `overload warning -> confirm -> whole-chain modal -> move chain`, чтобы не полагаться только на helper/unit seam.

- 2026-03-31
  - Task: Make parent epic range derive from child working dates instead of stale weekend overrides.
  - Decision: Added `buildParentWindowFromChildren` in `src/lib/schedule/calculateSchedule.ts`, rewired parent rollup to derive `startDate/duration/breakDates/manualWorkingDates` from child working dates, cleared stale parent `segments`, and added regression tests for both false and legitimate weekend cases.
  - Impact: Эпики в Ганте снова показывают корректный derived range и не подсвечивают `Работа в выходной`, если weekend-date не подтверждается ни одной дочерней задачей.
  - Follow-up: Когда появится отдельный browser smoke для parent-epic geometry/popup, добавить UI-проверку `?` popup + summary-bar range на seeded multi-day epic, чтобы не опираться только на core regression suite.

- 2026-03-31
  - Task: Align Timeline task order with the flat Gantt sequence.
  - Decision: Reworked `src/lib/gantt/timelineView.ts` so the default Timeline order is derived from the shared flat Gantt sequence (`group.order -> task.order`) with dependency/title fallback for ambiguous siblings, switched persisted/default `timelineSortMode` to `gantt`, and migrated legacy `date_*` view-state to the new mode.
  - Impact: `Таймлайн` теперь показывает leaf-задачи в том же порядке, что и `Гант` без строк групп/эпиков, а сохранённые старые view-state не требуют ручного сброса, чтобы получить новый порядок.
  - Follow-up: Полный `qa:agent` по-прежнему блокируется внешним lint/env debt (`QAB-001` + `.claude/worktrees/*` noise); если нужен зелёный общий gate, следующая отдельная задача должна изолировать lint scope от этих локальных worktree-артефактов и не раздувать лог до `ENOBUFS`.

- 2026-03-31
  - Task: Restore chronology-first Timeline ordering with Gantt tie-break only for exact matches.
  - Decision: Replaced the flat-Gantt default comparator in `src/lib/gantt/timelineView.ts` with shared chronology-first ordering (`effectiveStartDate -> effectiveFinishDate -> ganttOrderIndex`), reused the same helper as the assignee-sort fallback, added regression coverage, and renamed the user-facing sort label in `src/app/page.tsx`.
  - Impact: `Таймлайн` снова читается как хронология задач, а задачи с одинаковыми exact start/finish датами больше не перемешиваются случайно и получают стабильный tie-break как в `Ганте`.
  - Follow-up: Internal persisted mode name `gantt` сохранён ради совместимости view-state; если позже будут менять persisted sorting enum, стоит отдельно синхронизировать имя режима с его product-смыслом.

- 2026-03-24
  - Task: Repair legacy `plan_baselines` primary key drift that blocked loading a project from a saved file.
  - Decision: Added shared `ensurePlanBaselinesTableSchema` in `backend/src/db.js`, shipped migration `20260324_plan_baselines_project_scope_repair`, and locked the seam with migration + cross-project workspace restore regression tests.
  - Impact: Existing local databases now auto-repair `plan_baselines` on backend restart, so saved workspace files with plan baselines and period plans can load into another project without `UNIQUE constraint failed`.
  - Follow-up: If any future workspace artifact table changes from global IDs to project-scoped IDs, add the repair migration and cross-project restore test in the same task instead of extending an old bootstrap path.

- 2026-03-23
  - Task: Make employee load heatmap always recalculate without zero-fallback on large projects.
  - Decision: Extracted planned-load math into shared snapshot/worker seams, moved employee load recompute off the main thread, removed the empty-map perf bypass from `src/app/page.tsx`, added last-good `fresh/stale/computing/error` state, and wired header `Пересчитать` into force-refresh for the load map too.
  - Impact: После импорта из сценариев и других крупных изменений карта загрузки больше не обнуляется из-за threshold guard; UI сохраняет последнюю валидную карту, явно показывает статус пересчета и использует ту же математику в worker и direct fallback.
  - Follow-up: Если похожие тяжелые derived-map расчеты появятся в других панелях, переносить их на тот же snapshot+worker pattern вместо новых UI bypass-ов.

- 2026-03-23
  - Task: Make scenario-to-project transfer respect manual group numbers in epic and task naming.
  - Decision: Added shared `transferNumber/ordinal` helpers in `src/lib/scenarios/scenarioEpicTransfer.ts`, taught `src/app/page.tsx` to reuse them for both parent epics and child tasks, and added regression tests for manual group suffixes like `Курс № 18`.
  - Impact: При переносе сценария группа с именем `Курс № 18` теперь создаёт `Урок № 18.1`, `Урок № 18.2` и дочерние задачи вида `18.1 ТЗ на слайды`, вместо сброса к `1.x`.
  - Follow-up: Когда появится стабильный browser smoke для сценарного переноса, добавить UI-проверку полного флоу `редактирование имени группы -> перенос -> проверка имён в проекте`, чтобы не опираться только на helper/unit seam.

- 2026-03-16
  - Task: Make Time Doctor task search visibly responsive in the modal.
  - Decision: Kept the planner search seam intact and added visible search feedback in `src/app/page.tsx`: result count, empty state, and quick-pick buttons under the input so users can observe and select matches without opening the native select first.
  - Impact: В `Импорт Time Doctor` ввод в `Поиск задачи` больше не выглядит «мертвым»: пользователь сразу видит, что найдено, ничего не найдено, или может кликнуть по quick-pick задаче.
  - Follow-up: Если этот pattern останется продуктовым стандартом, стоит вынести searchable-select feedback в shared UI seam вместо повторения инлайном в `page.tsx`.

- 2026-03-16
  - Task: Restore Time Doctor task search for source-task prefix queries.
  - Decision: Added `buildTimeDoctorSearchKeys` to `timeDoctorImportPlanner`, so manual search augments literal query with canonical source-task keys when the input matches a meaningful fragment of the imported title; added regression coverage for `ДРП - админ -> Админ`.
  - Impact: В модалке импорта Time Doctor short target-задачи снова находятся даже по префиксу импортного source-task, без расширения dropdown до неуправляемого fuzzy-search.
  - Follow-up: Добавить browser smoke на модалку Time Doctor, чтобы проверить реальный input/select flow, а не только planner seam.

- 2026-03-16
  - Task: Preserve manual weekend load in the Gantt heatmap.
  - Decision: Updated `calculatePlannedResourceAllocation` to honor `manualWorkingDates` in load-map accounting and added regression coverage for both explicit `plannedDailyHours` and regular `task.work` weekend moves.
  - Impact: Нижний блок загрузки больше не показывает `0.0ч` на вручную разрешенном выходном дне, а обычные недоступные дни без manual override сохраняют прежнюю spillover-семантику.
  - Follow-up: Если продукт захочет показывать в heatmap и план на non-manual calendar exceptions, следующим шагом нужно разделить `intent load` и `leveling spillover` в отдельные outputs, а не усложнять текущий helper.

- 2026-03-15
  - Task: Fix weekend move parity for explicit segment load profiles.
  - Decision: Restored `hasExplicitSegmentLoadProfile`, wired it into `recalculateProject` auto-duration and spillover-leveling, and added regression coverage for the MSO weekend case plus helper detection.
  - Impact: `schedulePreview` больше не добавляет будние сегменты поверх ручного weekend-сегмента с `loadHours`; Гант и список сегментов снова используют одну и ту же геометрию.
  - Follow-up: Если всплывет похожий кейс для explicit segments без `loadHours`, нужно отдельно решить, считать ли саму segment geometry фиксированным профилем или по-прежнему разрешать авто-растягивание по `task.work`.

- 2026-03-15
  - Task: Restore segment-aware move shadow on Gantt and Timeline.
  - Decision: Expanded `src/lib/gantt/dragPreview.ts` to carry segments/build schedule from them, rendered preview as dashed segment blocks in `src/app/page.tsx`, and reapplied moved explicit segments after a successful whole-task move gate.
  - Impact: При переносе задачи пунктир снова показывает полный будущий shape, включая gaps, а committed move не теряет explicit split-структуру.
  - Follow-up: Если move/resize logic будет выноситься из `src/app/page.tsx`, первым кандидатом на extraction остаётся общий drag-preview/controller seam, чтобы не дублировать pointer+segment rules.

- 2026-03-15
  - Task: Stop project-page loading flicker caused by bootstrap reload loop.
  - Decision: Added `buildProjectWorkspaceLoadKey` and switched `src/app/page.tsx` bootstrap/reload flow to route-key + ref-based `applyWorkspaceState` instead of mutable callback dependencies.
  - Impact: Открытие проекта больше не возвращает UI к loading-logo на обычных state updates, а локальная repro-проверка сократила `/api/state` трафик с repeated bursts до initial one-shot load.
  - Follow-up: При следующей декомпозиции `src/app/page.tsx` вынести bootstrap/persistence orchestration в отдельный hook, чтобы route identity и workspace mutation concerns оставались разделены.

- 2026-03-15
  - Task: Restore manual project start date editing in the header for existing projects.
  - Decision: Re-enabled the project start calendar trigger with a confirmation popup, introduced `projectStartDateSync` to move only default-like dependent fields, and stopped page-level recalculation from overwriting `projectStartDate` with `projectRollup.startDate`.
  - Impact: Пользователь снова может вручную менять старт проекта без потери этого значения после пересчета; analytics/team/weekly defaults двигаются только пока остаются в default-like состоянии.
  - Follow-up: Добавить интерактивный browser smoke на кейс `смена старта -> cancel/confirm -> сохранение в шапке -> кастомный интервал не затирается`, чтобы закрыть UI-подтверждение не только unit-покрытием.

- 2026-03-15
  - Task: Preserve explicit task segments in `schedulePreview` after add-segment flow.
  - Decision: Shifted `task.segments` together with scheduler-driven `startDate` changes inside `src/lib/schedule/calculateSchedule.ts` and added regression coverage in `src/lib/schedule/recalculateProject.test.ts`.
  - Impact: После `Добавить сегмент` raw `tasksData` и derived `schedulePreview.scheduledTasks` снова совпадают по split-структуре, поэтому `Гант/Таймлайн` не схлопывают сегменты в один бар.
  - Follow-up: Conveyor finish все еще блокируется существующим baseline debt в `src/lib/schedule/calculateSchedule.dependency.test.ts`; publish можно продолжить только после отдельного решения этого долга или обновления baseline-policy.

- 2026-03-15
  - Task: Set `Daily` as the default mode for legacy `Автоотчет периода`.
  - Decision: Changed the initial `periodReportKind` state in `src/app/page.tsx` from `cycle` to `day` and verified the default via headless preview DOM check.
  - Impact: `Аналитика -> Автоотчет периода` now opens in the user’s primary `Daily` mode without manual switching.
  - Follow-up: If the panel gets extracted from `page.tsx`, keep the default mode explicit in the extracted component props/tests to avoid silent regressions.

- 2026-03-15
  - Task: Stabilize PR smoke on project-page navigation and fresh QA seeds.
  - Decision: Added routable project-tab seam via `?tab=...`, rewired Playwright helpers to switch tabs through URL state, and converted fresh-project prerequisite assumptions into explicit seed-state skips instead of driving unstable header controls.
  - Impact: `qa:smoke:pr` no longer fails on detached project-page tab clicks in this task scope; isolated smoke now stays deterministic with honest skips for missing groups, segments, insert lines, or horizontal overflow.
  - Follow-up: If those skipped gantt/segment scenarios must become mandatory on fresh projects, add a stable API/state bootstrap seam instead of recreating setup through remount-heavy dev header buttons.

- 2026-03-15
  - Task: Auto-refresh project list after external cleanup and make stale-list verification explicit in QA.
  - Decision: Added `projectListAutoRefresh` seam with `focus/pageshow/visibilitychange` revalidation, wired `ProjectsList` to it, and updated QA/code rules so backend cleanup is not considered complete until the visible list is rechecked.
  - Impact: Внешнее удаление QA-проектов больше не застревает в открытой вкладке как ложный пользовательский баг; список проектов подтягивает актуальное состояние после возврата к экрану.
  - Follow-up: Если появятся другие externally-mutated list views, перевести их на тот же lifecycle seam вместо одноразового mount-fetch.

- 2026-03-15
  - Task: Prevent local QA DB pollution and add orphan cleanup sweep.
  - Decision: Added `qa-project-policy` fail-fast guard for localhost Playwright runs without `QA_E2E_DB_PATH`, switched temporary project naming to `Codex QA ...`, added `npm run qa:cleanup` sweep utility, and cleaned `33` legacy QA projects from the local DB after creating a rollback backup.
  - Impact: Working SQLite больше не должна тихо засоряться временными QA-проектами из стандартного e2e-контура, а старый мусор теперь удаляется отдельной поддерживаемой командой.
  - Follow-up: Если понадобятся ad-hoc debug browser scripts вне `withQaWorkspace`, не создавать свои произвольные QA-prefix; использовать текущий policy-seam или сразу запускать cleanup sweep после эксперимента.

- 2026-03-15
  - Task: Build shared import-core and systemic bugfix governance for Budget / Time Doctor imports.
  - Decision: Added `columnResolver` with semantic roles and ambiguity diagnostics, split Budget import into a reusable planner, moved Time Doctor to the same resolved-column seam, surfaced manual column overrides in import previews, and synced governance/templates/memory so bug closure now requires `defect class + invariant + reusable guard`.
  - Impact: Перестановка колонок, синонимы заголовков, mixed labor/service CSV и headerless fallback теперь обрабатываются одним core-слоем вместо точечных UI-патчей; low-confidence mapping больше не применяется молча.
  - Follow-up: Стабилизировать Playwright workspace/tab navigation и снять `fixme` с новых import smoke tests, чтобы включить их в реальный PR gate.

- 2026-03-13
  - Task: Reformat legacy `Автоотчет периода -> План периода` for employee sharing.
  - Decision: Updated `src/lib/reports/periodReports.ts` so legacy `plan` markdown now uses `Daily/Weekly/Cycle/Quarter План ...`, weekly is anchored by the selected date, financial metrics are removed, and employee rows are grouped into personal blocks with `telegramTag`; aligned the analytics preview in `src/app/page.tsx` and added regression coverage in `src/lib/reports/periodReports.test.ts`.
  - Impact: Legacy analytics report now matches the employee-facing shareable format instead of the old financial template, while analytical `plan-fact` output remains unchanged.
  - Follow-up: If product keeps both `Планы команды` and legacy `Автоотчет периода`, the next cleanup step is a shared formatter/range helper to remove duplicated presentation rules.

- 2026-03-13
  - Task: Implement full DB-backed workspace persistence and exact Save/Load restore.
  - Decision: Added `PersistedProjectViewState` + `projects.view_state`, expanded `/api/state` and `/api/saves` to work with workspace `v2`, introduced transactional `restore-workspace`, and wired `src/app/page.tsx` autosave/reload flow to persist filters/toggles/tabs/checkmarks alongside core project data.
  - Impact: После reload восстанавливается не только `ProjectSnapshot`, но и persistable UI workspace state; named `Save` хранит полный workspace в БД без автоскачивания, а `Load`/JSON restore возвращают project state, `viewState`, scenarios, baselines и period plan versions одним round-trip.
  - Follow-up: Когда освободятся внешние preview-порты `3000/4000`, прогнать живой browser smoke по matrix `reload -> save -> load -> download v2` и при необходимости вынести workspace-restore orchestration из `src/app/page.tsx` в отдельный seam.

- 2026-03-13
  - Task: Implement weekly report flow in Analytics with legacy markdown import and persisted history.
  - Decision: Added weekly state/persistence fields to `ProjectSnapshot`, stored weekly data in `projects` JSON columns with migration `20260313_projects_weekly_fields`, extracted `weeklyReports` engine for parser/rollup/recommendations/markdown, and integrated dedicated `WeeklyReportPanel` into `Analytics`.
  - Impact: Проект теперь хранит weekly profile/history/line config, может импортировать legacy archive, строить weekly по группам и milestone-задачам, предлагать narrative drafts и выгружать `weekly`/`archive` markdown.
  - Follow-up: Следующий этап должен закрыть живой browser smoke матрицу для `Analytics -> weekly` и при необходимости вынести weekly state/helpers из `src/app/page.tsx` в отдельный seam, чтобы не наращивать hotspot-монолит.

- 2026-03-13
  - Task: Harden QA artifacts, SQLite JSON safety, and page seams.
  - Decision: Moved critical coverage output to OS temp with a clean-tree self-check, introduced context-aware JSON parsing in `backend/src/db.js`, and extracted typed scenario/resource/plan-fact helpers from `src/app/page.tsx` while syncing governance to `STAR + profile data + repo-RAG`.
  - Impact: Репозиторий больше не получает tracked QA-артефакты от coverage, битый SQLite JSON не теряется за fallback-ами без контекста, а hotspot-логика `page.tsx` частично сегментирована без изменения публичных контрактов.
  - Follow-up: Следующий этап должен продолжить декомпозицию `src/app/page.tsx` / `backend/src/db.js` и отдельно разобрать baseline/out-of-scope fail `tests/e2e/project-crud-status.spec.ts`.

- 2026-03-13
  - Task: Harden governance rules for security warnings and safe file/refactor handling.
  - Decision: Synced `AGENTS.md`, `.memory-bank/code-rules.md`, and `.memory-bank/qa-playbook.md` so security findings now require `WARNING:` + safe alternative, real secret-bearing files are read-only, destructive whole-file operations require confirmation + rollback path, and refactors must reuse existing test baselines per logical change batch.
  - Impact: Agent behavior for security triage, credential-bearing files, and refactor QA is stricter and less ambiguous without adding new enforcement tooling.
  - Follow-up: If these standing orders drift in practice, promote them into automated lint/check tooling instead of widening prompt text further.

- 2026-03-13
  - Task: Remove finish-conveyor perf blocker for the period plan/fact task.
  - Decision: Replaced scenario forecast scheduling in `src/lib/scenarios/calculateScenarioMetrics.ts` with a lightweight forward-only pass plus catalog-index caching, while keeping the period plan/fact table work unchanged.
  - Impact: `qa:agent` снова проходит без ослабления perf-baseline, а `task:finish:core` можно продолжать без `skip`.
  - Follow-up: Если в будущем для scenario metrics понадобятся late dates/float, добавлять это отдельным режимом, а не возвращать backward-pass в default forecast path.

- 2026-03-13
  - Task: Stabilize multi-worktree finish/publish state machine and generated docs handling.
  - Decision: Split uncommitted task-QA from publish recovery, removed skip-based failed-QA commits from `task:finish:core`, moved `Docs/task-history.md` regeneration to `main` publish stage, and auto-resolve only append-only docs conflicts (`qa-implementation`, `triz-usage`, regenerated `task-history`).
  - Impact: `--publish-main retry` is now publish-only, failed task-QA blocks commit with structured analysis, and parallel worktrees no longer fight over generated history snapshots in task branches.
  - Follow-up: Add a higher-level sandbox test for full `task:finish:core` publish retry path across two real worktrees after current script-level coverage stabilizes.

- 2026-03-12
  - Task: Strengthen period plan/fact analytics table in the reconciliation flow.
  - Decision: Extended `buildPlanFactByPeriods` with deterministic period ordering, stable labels for `resource/group/epic/task`, and `Итого по периоду` rows, then rewired the analytics table in `src/app/page.tsx` to sort/render those rows without duplicating calculations.
  - Impact: Пользователь получил управляемую period table с разрезами, закрепленными total-строками, понятным empty-state и отдельной сервисной таблицей без изменений backend/API/DB.
  - Follow-up: При следующем живом browser smoke прогнать матрицу `период × разрез × метрика` и решить, стоит ли переиспользовать тот же data-shape в `Автоотчете периода`.

- 2026-03-11
  - Task: Add a critical-path visual toggle to the Gantt toolbar.
  - Decision: Added session-level `showCriticalPathVisuals` in `src/app/page.tsx` and routed CP badges, CP border/palette, and CP tooltip text through `showCriticalPathAccent` while leaving `hasCriticalViolations` styling independent.
  - Impact: Пользователь может убрать визуальный шум критического пути в `Гант` и `Таймлайн` без влияния на CPM calculations, header stats, analytics, и warning/highlight по нарушениям.
  - Follow-up: Если переключатель окажется востребованным, можно вынести его в persistable view settings и добавить отдельный browser smoke с seeded violation-сценарием.

- 2026-03-10
  - Task: Consolidate open worktrees into one conveyor publish branch.
  - Decision: Collected diffs from the `today` color tweak, actionable overload visibility, shared Gantt/Timeline filters, and task-segment shared-base work into one integration worktree and prepared publish through the finish conveyor with a live preview gate.
  - Impact: Параллельные незакоммиченные worktree сведены в единое runtime-состояние для `main`; QA/logging теперь показывают отдельно task-scoped passes и baseline blockers.
  - Follow-up: После публикации проверить, нужны ли cleanup/архивация исходных source-worktree, чтобы не держать дубль незакоммиченной работы.

- 2026-03-10
  - Task: Limit task-level overload highlighting to actionable future tasks only.
  - Decision: Added `taskLevelOverloadVisibility` helper + unit test and used it in the Gantt overload map so completed, started/past, milestone, and zero-work tasks no longer receive red task-level overload styling.
  - Impact: Перегруз на задаче стал планировочным сигналом только для будущих `todo` задач; analytics/resource overview и move-warning popup не менялись.
  - Follow-up: При следующем browser smoke цикле проверить UI-сценарий `toggle done -> пропадает ?/red highlight` и отдельный сценарий `manual move into overload -> warning popup`.

- 2026-03-10
  - Task: Unify Gantt and Timeline filters and add hide-completed behavior.
  - Decision: Reused one shared task-view filter state in `src/app/page.tsx`, merged filter UI into one modal, added `showCompleted` to `filterTasksForGantt`, and extended `buildTimelineTaskRows` with group/completed filters.
  - Impact: `Гант` и `Таймлайн` теперь применяют одинаковые группы/сотрудников/`Без сотрудника`/`Показывать завершенные`; при скрытии завершенных пустые родительские ветки и завершенные группы исчезают без backend changes.
  - Follow-up: Провести живой browser smoke по чеклисту фильтров, потому что в текущей сессии preview поднялся только частично (`frontend ok`, `backend port 4000 occupied`).

- 2026-03-04
  - Task: Harden deploy-blocker communication for pending DB migrations and promote it to canonical rules.
  - Decision: Synced mandatory migration triage format across `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, and `CODEX_MEMORY.md`.
  - Impact: При блокировке деплоя по миграциям агент обязан давать операционный разбор с датой/commit, влиянием и рекомендацией, а не только команду `db:prod:migrate`.
  - Follow-up: При следующем таком инциденте проверить, что в ответе есть полный triage и post-check `db:prod:status`.

- 2026-03-04
  - Task: Add busy UX to the header recalculation button (`Пересчитать`).
  - Decision: Wrapped `recalculateProjectNow` with action-key busy helper and applied standard spinner + dim + local disable/`aria-busy` on the button.
  - Impact: Кнопка пересчета в header теперь визуально показывает выполнение и блокируется от повторного клика до завершения операции.
  - Follow-up: При ручной UI-проверке подтвердить, что busy-состояние корректно снимается при быстром повторном нажатии и при переключении stale/actual состояний.

- 2026-03-04
  - Task: Add busy indicators for critical long-running UI actions in `page.tsx` and `ProjectsList.tsx`.
  - Decision: Introduced action-key-based busy wrappers (`runWithBusy`) with optional `yieldBeforeRun`, unified spinner/dim styles, local button locking (`disabled` + `aria-busy`), and kept original button labels unchanged.
  - Impact: Пользователь теперь видит явный статус выполнения на критичных кнопках (Save/Load, analytics, scenarios, optimizer, budget/time-doctor imports, project list confirmations) без изменения API-контрактов.
  - Follow-up: Выполнить ручной браузерный UX-прогон по чеклисту из плана и проверить, что все busy-состояния снимаются корректно на ошибках.

- 2026-03-02
  - Task: Harden QA protocol with isolated SQLite e2e runner, strict per-test cleanup, and conditional conveyor UI smoke gate.
  - Decision: Added `scripts/qa-e2e-isolated.mjs` (+ unit tests), routed `qa:smoke:pr`/`qa:e2e:nightly` through isolated DB copies, added manual `qa:smoke:prod`, enforced fresh-project + fail-hard cleanup in `tests/e2e/helpers.ts`, added `project-crud-status` smoke, and integrated diff-based `qa:smoke:pr` in `task:qa:agent`.
  - Impact: UI QA no longer mutates working local DB, temporary projects are guaranteed to be cleaned or fail the run, and conveyor cannot report QA PASS for relevant changes without passing UI smoke.
  - Follow-up: Add integration test for `task:qa:agent` run path that simulates smoke FAIL and asserts checkpoint/preview are not written.

- 2026-03-02
  - Task: Resolve production domain CORS mismatch that blocked project lifecycle operations.
  - Decision: Applied production env hotfix for `FRONTEND_ORIGIN` to include the real domain origin, then hardened backend parsing in `backend/src/index.js` (`normalizeCorsOriginEntry` + `parseCorsOrigins`) and added regression tests in `backend/tests/contracts/cors-origin-normalization.test.mjs`.
  - Impact: На проде через `https://vibe.bbooster.io/gant/` снова проходят создание проекта, сохранение изменений, архивирование и удаление; риск повторения из-за path/legacy CORS значений снижен.
  - Follow-up: Добавить в операционный deploy-check явную валидацию фактических domain origins в production `.env` перед backend restart.

- 2026-03-02
  - Task: Add explicit preview conflict mode gate (`ask/reuse/restart`) for QA/finish workflows.
  - Decision: Implemented preview environment detection in `scripts/worktree-preview-utils.mjs` (`.next/dev/lock`, frontend/backend listen pids), added `normalizePreviewMode`, wired `--preview-mode` into `scripts/worktree-qa-agent.mjs` and `scripts/worktree-finish-core.mjs`, and added regression tests (`scripts/worktree-preview-utils.test.ts` + arg parser updates).
  - Impact: При активном локальном dev runtime конвейер больше не отдаёт неявный `PARTIAL`: по умолчанию запрашивается явный выбор (`reuse`/`restart`), а при выборе `restart` выполняется controlled restart перед preview-gate.
  - Follow-up: Добавить интеграционный тест `task:finish:core` на сценарий `lock exists + --preview-mode restart` с проверкой, что новые процессы реально подняты и конфликт снят.

- 2026-03-02
  - Task: Stabilize project list mutating flows under HTTP method restrictions in production.
  - Decision: Added frontend `fetchWithMethodOverride` fallback (`PATCH/PUT/DELETE` -> `POST` with `X-HTTP-Method-Override` + `_method`) for `saveProjectChanges/saveProjectState/setProjectArchived/deleteProject`, and backend middleware in `backend/src/index.js` to apply method override before routing.
  - Impact: Если proxy блокирует `PATCH/PUT/DELETE`, проекты всё равно сохраняются, а archive/delete в списке продолжают работать через совместимый `POST`-канал.
  - Follow-up: Расширить тот же fallback на другие mutating endpoints (`plans/scenarios`) после отдельной проверки продовых access-логов.

- 2026-03-02
  - Task: Prevent partial production rollout after multi-worktree delivery.
  - Decision: Added deploy source preflight in `scripts/deploy-agent.mjs` (branch `main`, clean working tree, `HEAD == origin/main` after fetch) and regression tests in `scripts/deploy-agent.test.ts`; synced governance in `AGENTS.md` and `.memory-bank/code-rules.md`.
  - Impact: Deploy now stops before any rollout when local source is stale/dirty, preventing backend/frontend release from different commits.
  - Follow-up: Optionally add deploy runtime-history event logging for easier forensic tracing of production rollouts.

- 2026-03-02
  - Task: Fix Undo/Redo shortcut routing for active window with platform split (macOS/Windows).
  - Decision: Added `resolveHistoryHotkeyPlatform` + `resolveHistoryDirectionFromHotkey` in `src/lib/history/moduleHistory.ts`, covered them in unit tests, and switched `src/app/page.tsx` hotkey handler to use focus/visibility gate before applying undo/redo.
  - Impact: `Cmd+Z/Cmd+Shift+Z` (macOS) and `Ctrl+Z/Ctrl+Y` (Windows) now resolve deterministically, while undo/redo is blocked for non-active/non-visible windows.
  - Follow-up: Add browser-level smoke for dual-window scenario to confirm no background-window shortcut side effects in interactive run.

- 2026-02-25
  - Task: Fix scenario transfer regression caused by migration id reuse (`planned_daily_hours` missing in existing DBs).
  - Decision: Added dedicated migration `20260225_tasks_planned_daily_hours`, added backend regression test for legacy-applied DBs, and revalidated transfer flow (`Scenarios -> В проект + план`) on `project-1772030272076-ax8as`.
  - Impact: На существующих локальных БД поле `planned_daily_hours` теперь появляется гарантированно; после повторного переноса сценария перегруз исчезает (`overloadCount=0`), задачи не дробятся визуально, старт проекта синхронизирован с `05.03.2026`.
  - Follow-up: Добавить стабильный e2e smoke для сценария подтверждения переноса (`checkbox + Подтвердить перенос`) с инвариантами `no overload` и `plannedDailyHours persisted`.

- 2026-02-25
  - Task: Complete scenario-to-project transfer v2 without visual one-day splitting and with stable calendar metrics.
  - Decision: Replaced slot-to-segment transfer with `plannedDailyHours`, made allocation prioritize this profile with task-window remap, persisted the field in SQLite (`planned_daily_hours`), synced project start from `forecastStart`, and switched scenario/project calendar-day math to UTC-safe helper.
  - Impact: Новый перенос сценария даёт `overloadCount = 0`, не дробит задачи визуально на «служебные» однодневные куски и убирает раздувание длительности из-за старого `projectStartDate`/DST-ошибок.
  - Follow-up: Добавить e2e smoke «Scenarios -> В проект + план» с инвариантами: `no overload`, `projectStart == forecastStart`, `projectLengthDays` без DST-сдвига.

- 2026-02-25
  - Task: Preserve scenario day-by-day slot profile during scenario-to-project conversion.
  - Decision: Added `buildScenarioTransferSegments` and attached slot-based segments (`loadHours`) in `convertScenarioToProject`; updated `calculatePlannedResourceAllocation` to honor explicit segment profiles and updated overload check to use `ownHoursForDate` when available.
  - Impact: Базовый перенос сценария больше не фронтлоадит часы по умолчанию; проектная загрузка следует рассчитанным слотам сценария и снижает ложные `resource_overload` предупреждения.
  - Follow-up: Добавить e2e сценарий «scenario -> project» с проверкой отсутствия `resource_overload` на стартовых датах и паритета `hoursPerDay` между scenario slots и project load-map.

- 2026-02-25
  - Task: Separate local/prod DB lifecycle and enforce manual-only production migrations.
  - Decision: Added backend migration/status CLI (`db:status`, `db:migrate`, `db:integrity-check`, `db:backup`, `db:restore`), root DB agents (`db:prod:*`, `task:db:promote-local`), deploy preflight on pending migrations, and strict production startup policy (`DB_STRICT_SCHEMA=1`, `DB_AUTO_MIGRATE=0`, non-wildcard `FRONTEND_ORIGIN`).
  - Impact: Production DB schema cannot be changed implicitly by `task:*`, `deploy:agent`, or backend startup; local reverse-sync `worktree -> main` is explicit and protected by lock/backup/integrity-check/rollback.
  - Follow-up: Add integration test that simulates pending prod migrations in deploy preflight and validates explicit stop with remediation command.

- 2026-02-25
  - Task: Fix Turbopack root inference crash in dev/build/start scripts.
  - Decision: Updated `package.json` to run Next with explicit project dir (`next dev .`, `next build .`, `next start .`) instead of implicit cwd-only resolution.
  - Impact: Ошибка `Expected file content for file` / `couldn't find next/package.json from .../src/app` больше не воспроизводится из-за неверного определения корня проекта.
  - Follow-up: При следующем обновлении Next проверить, что явный аргумент `.` сохранён во всех npm-скриптах и не перезаписан шаблонами.

- 2026-02-25
  - Task: Remove overload spikes after scenario-to-project conversion.
  - Decision: Added helper `resolveScenarioTransferAssignmentUnits` and switched `convertScenarioToProject` to derive assignment `units` from first-day `slot.hoursPerDay` versus resource daily capacity instead of hardcoded `100%`.
  - Impact: После переноса сценария задачи больше не получают искусственный стартовый перегруз; при дефиците дневной емкости проект автоматически растягивает duration/переносит остаток на следующие рабочие дни.
  - Follow-up: Добавить интеграционный e2e сценарий конвертации с проверкой отсутствия `resource_overload` для стартовых дней импортированных задач.

- 2026-02-25
  - Task: Implement auto period reports (Daily/Weekly/Cycle/Quarter) with one-click plan baseline and plan-fact comparison in Analytics.
  - Decision: Added dedicated report engine `src/lib/reports/periodReports.ts` (range resolver, plan/plan-fact aggregation, markdown builder, auto-baseline naming) and integrated new Analytics UI/actions in `src/app/page.tsx` (`Сформировать план периода`, `Сформировать план-факт`, markdown modal with copy/download).
  - Impact: Пользователь может фиксировать baseline выбранного периода одной кнопкой, затем строить план-факт по тому же периоду после импорта Time Doctor/ручного закрытия задач без изменения публичных API-контрактов.
  - Follow-up: Добавить узкий UI integration test на fallback baseline-selection (auto-prefix -> manual select) и smoke-проверку markdown export-кнопок.

- 2026-02-25
  - Task: Move preview to QA cycle and add main auto-commit cleanliness gate in worktree conveyor.
  - Decision: Added shared preview helper (`scripts/worktree-preview-utils.mjs`), moved preview preparation to `task:qa:agent` (`previewPreparedSha`), updated `task:finish:core` to auto-accept prepared preview for same `HEAD`, and added tracked auto-commit + clean-tree enforcement in `task:finish:core`/`task:merge:main` before/after push to `origin/main`.
  - Impact: Пользователь проверяет frontend/backend до команды `Заверши задачу`, финализация не дублирует preview-подтверждение на неизменном `HEAD`, а локальный `main` после publish остается чистым с явной трассировкой автокоммита в runtime-history/state.
  - Follow-up: Добавить интеграционный тест `task:finish:core` на автопереход `previewPreparedSha==HEAD` без `--preview ok|skip` и отдельный sandbox-тест на автокоммит tracked-изменений в `main` перед push.

- 2026-02-25
  - Task: Add dependency preflight and mandatory runtime preview reporting for task completion.
  - Decision: Added `scripts/dependency-preflight.mjs`, integrated dependency recovery into `scripts/deterministic-feedback-loop.mjs` and preview bootstrap in `scripts/worktree-finish-core.mjs`, and synced governance rules in `AGENTS.md` + `.memory-bank/*`.
  - Impact: QA now auto-recovers missing root dependencies via `npm ci`, and completion flow consistently provides actionable frontend/backend runtime URLs for manual validation.
  - Follow-up: Добавить integration-тест сценария preview-start при отсутствующих `backend/node_modules`, чтобы зафиксировать auto-recovery для backend зависимости.

- 2026-02-25
  - Task: Fix CSV import schedule anchoring and task hours for Budget + Time Doctor flows.
  - Decision: Updated import builders in `src/app/page.tsx` to persist imported start via `constraintDate` (for `ASAP`) and populate `task.work` from aggregated CSV hours for created/follow-up tasks; for updated Time Doctor `ASAP` tasks, refresh `constraintDate` on recomputed schedule.
  - Impact: Импортированные задачи больше не схлопываются к дате старта проекта и показывают фактические часы в карточке, что выравнивает визуал Ганта с данными CSV.
  - Follow-up: Добавить узкий unit/integration check для импортов (Budget + Time Doctor) на инварианты `startDate/constraintDate/work`, чтобы регресс не возвращался при правках `page.tsx`.

- 2026-02-24
  - Task: Align TRIZ reporting scope and enforce QA test-data cleanup.
  - Decision: Updated governance rules so `TRIZ-вклад` is emitted once per completed task, and added Playwright helper flow (`withQaWorkspace` + API cleanup) to remove temporary QA projects after e2e checks.
  - Impact: Финальные отчеты стали менее шумными (без дублирования TRIZ в commit-контексте), а smoke/nightly проверки перестают оставлять тестовый мусор в рабочей БД.
  - Follow-up: При расширении e2e-сценариев использовать `withQaWorkspace` как стандартный entrypoint для автоподчистки тестовых сущностей.

- 2026-02-24
  - Task: Eliminate persistent `Docs/task-history.md` unstaged blocker in finish/merge conveyor.
  - Decision: Migrated conveyor history to runtime NDJSON (`.git/codex-task-pipeline/history/events.ndjson`), added `task:history sync` snapshot flow, wired pre-commit sync in `task:finish:core`, replaced main-stage stash/pop with legacy archive+restore normalization, and updated ledger to consume runtime history.
  - Impact: `main` merge/publish stages no longer depend on git-tracked runtime log mutations; `Docs/task-history.md` is now a controlled snapshot, while runtime events stay canonical and deduplicated.
  - Follow-up: After 1-2 stable iterations, remove obsolete docs-direct assumptions and stale notes about stash/pop workflow.
  - Task: Fix move-overload warnings and planned-hour loss between heatmap and Gantt.
  - Decision: Extended planned allocation with `taskResourceLoadMap`, removed capacity auto-trim in allocation, generalized overload detection for backward moves, and switched daily load fallback to per-date `actual/planned`.
  - Impact: Перенос на перегруженный день теперь стабильно попадает в предупреждение, а суммарные плановые часы не теряются и остаются согласованными между загрузкой и визуалом Ганта.
  - Follow-up: Прогнать интерактивную ручную проверку пользовательского сценария на UI (`24/25/26/27.02.2026`, ресурс `1ч/день`) и зафиксировать скрин-артефакт.

- 2026-02-24
  - Task: Unify canonical task schedule and planned resource allocation for heatmap/Gantt consistency.
  - Decision: Added `src/lib/schedule/taskCanonical.ts` (single canonical sync for task window + segments), added `src/lib/schedule/resourceAllocation.ts` (single planned allocation engine), and integrated both into `src/app/page.tsx` for snapshot normalization, timing updates, auto-duration leveling, and planned load calculation.
  - Impact: Gantt bar dates and load heatmap are now derived from one scheduling basis; legacy conflicts are auto-healed on load/update without API/DB contract changes.
  - Follow-up: Добавить браузерный e2e smoke на кейс `25.02/26.02/27.02` (ресурс `1ч/день`, задачи `2ч` + `1ч`) для визуальной фиксации регрессии.

- 2026-02-24
  - Task: Remove visual dependency arrows from Gantt timeline.
  - Decision: Deleted dependency path calculation and SVG dependency overlay in `src/app/page.tsx`, preserving dependency data/edit flows.
  - Impact: На таймлайне больше не рисуются линии/стрелки связей между задачами; логика зависимостей для планирования и валидации сохранена.
  - Follow-up: Если понадобится обратимый флаг, вынести рендер стрелок в feature toggle вместо полного удаления JSX-блока.

- 2026-02-24
  - Task: Add task-history auto-stash around pull in merge/publish conveyor.
  - Decision: Implemented temporary stash/pop for `Docs/task-history.md` before/after `pull --ff-only origin main` in `task:merge:main` and `task:finish:core`, preserving strict block for all other files.
  - Impact: Конвейер main-sync устойчив к «висящему» task-history и не требует ручного stashing в штатном сценарии.
  - Follow-up: Добавить интеграционный тест с эмуляцией конкурирующего обновления `Docs/task-history.md` между локальным и origin/main.

- 2026-02-24
  - Task: Unblock merge/publish conveyor when only task history log is dirty.
  - Decision: Added allowlist-based dirty-file preflight (`Docs/task-history.md`) in `task:merge:main` and `task:finish:core`, plus shared porcelain parser tests.
  - Impact: Авто-конвейер больше не прерывается на системном логе, но сохраняет строгую блокировку для любых других локальных изменений.
  - Follow-up: Добавить интеграционный тест на preflight-поведение в git-sandbox для `task:merge:main` и `task:finish:core`.

- 2026-02-24
  - Task: Move git publish from deploy conveyor into worktree finish conveyor.
  - Decision: Implemented `task:finish:core` locked section (`fetch/pull -> merge local main -> qa:agent(main) -> push origin/main`) with new resume flag `--publish-main retry`, and switched `deploy:agent` to rollout-only steps `1 -> 2`.
  - Impact: Parallel worktree flow now publishes from local `main` immediately after successful finish, while deploy remains infrastructure rollout only.
  - Follow-up: Add integration test with temporary git sandbox for lock contention (`main-publish.lock`) and publish retry scenario.

- 2026-02-24
  - Task: Restrict `origin/main` push to deploy conveyor and add preview gate before finish.
  - Decision: Updated `task:merge:main` to local-only merge + `qa:agent`, moved guaranteed `origin/main` push to `deploy:agent` step `0`, and added `task:finish:core` preview gate with `npm run dev:all` + `--preview ok|skip`.
  - Impact: User gets deterministic local verification URLs before final QA/commit while remote publication is centralized in deploy conveyor.
  - Follow-up: Add dedicated helper command to stop/reuse preview server if long-running `dev:all` sessions become noisy across multiple tasks.

- 2026-02-24
  - Task: Add auto local main merge to `task:finish:core`.
  - Decision: Extended finish flow with deterministic `codex/* -> local main` merge step, state fields (`localMainMergeStatus/localMainMergeCommitSha/localMainMergedAt`), and `MERGE_MAIN` history event (`mode=auto-local`).
  - Impact: Command `Заверши задачу` now completes local integration into `main` without separate manual merge command; cleanup remains explicitly confirmed.
  - Follow-up: Decide whether `task:merge:main` should be kept only for remote publication (`origin/main`) or simplified for already locally merged tasks.

- 2026-02-24
  - Task: Restore task row controls for start date editing and jump-to-timeline.
  - Decision: Reintroduced `updateTaskStartDateInline` / `jumpToTaskStartDate` and restored inline date input + mini jump button between task title and delete control.
  - Impact: Возвращён прямой UX-поток управления стартом задачи из карточки и быстрый переход к дате задачи на таймлайне.
  - Follow-up: Добавить узкий UI smoke/assert на присутствие этих контролов в task-card, чтобы исключить повторный регресс при рефакторингах.

- 2026-02-24
  - Task: Implement universal task conveyor updates (QA checkpoint wrapper + conditional finish QA + merge-to-main command).
  - Decision: Added `task:qa:agent` and `task:merge:main`, updated `task:start` state schema, and extended `task:finish:core` with SHA-based QA reuse.
  - Impact: Task execution for bugfix/feature/refactor/docs now needs fewer manual git steps and avoids duplicate QA on unchanged commits while preserving mandatory merged-state QA before `main` push.
  - Follow-up: Wire semantic chat command `Слей в main` directly in assistant runtime flow and optionally add integration tests with temporary git sandbox.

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
  - Decision: Initial transition moved planning enforcement away from bugfix-only gate and converted plan templates to text-first status-checklist format (later superseded by mode-based rule).
  - Impact: Established checklist-based planning format and reduced bugfix overhead; final enforcement later moved to explicit `Plan` mode.
  - Follow-up: Keep only the latest mode-based planning rule in active governance sections.

- 2026-02-20
  - Task: Implement FS same-day dependency behavior with lag-from-completion semantics.
  - Decision: Added shared FS dependency rules helper and applied it to manual move validation + CPM forward/backward passes; unified risk icon to `?` and expanded overload violation text with per-resource hours.
  - Impact: Successor tasks can start on predecessor completion day for `FS lag=0` while preserving soft overload warning and red risk highlighting; scenario semantics are regression-guarded by tests.
  - Follow-up: Run browser manual checks for drag/drop scenarios and reduce baseline lint debt so `qa:agent` can execute full chain beyond lint.

- 2026-02-20
  - Task: Implement precise segment drag/drop, inline segment rows in Tasks UI, and first-class segment persistence.
  - Decision: Added `TaskSegment.status`, moved segment math into `src/lib/gantt/segments.ts`, synchronized task progress/status with segment statuses, and persisted `tasks.segments` in SQLite with legacy auto-conversion.
  - Impact: Segment behavior is now deterministic across Gantt and Tasks views, including split/merge rules and overlap handling; data model supports multi-segment lifecycle explicitly.
  - Follow-up: Complete manual browser verification matrix and reduce repository lint baseline so full `qa:agent` can pass end-to-end.

- 2026-02-20
  - Task: Run headless smoke verification for segment UI after implementation.
  - Decision: Smoke executed via `next dev` on `/gant` with Playwright Chromium, including project-open flow, tasks-tab navigation, segment expansion, and segment status toggle check.
  - Impact: Added automated evidence that inline segment rendering and status->progress synchronization work on real UI path.
  - Follow-up: Move this smoke path into a committed script/test target to avoid ad-hoc command assembly.

- 2026-02-20
  - Task: Enable default “Загрузка” checkbox state in Gantt module.
  - Decision: Set `showHeatmap` initial React state to `true` in `src/app/page.tsx`.
  - Impact: Gantt opens with load overlay enabled by default; no API/backend contract changes.
  - Follow-up: Run browser-level smoke check in an environment with interactive UI access.

- 2026-02-20
  - Task: Re-scope planning governance to Plan-mode-only enforcement.
  - Decision: Updated mandatory planning rule in `AGENTS.md`, `.memory-bank/code-rules.md`, and `CODEX_MEMORY.md` so `plan -> approval -> implementation` is required only in collaboration mode `Plan`.
  - Impact: In `Default` mode, Codex can execute directly unless the user explicitly requests a plan, reducing overhead for quick/parallel worktree tasks.
  - Follow-up: Keep workflow docs consistent when adding automation/conveyor flows triggered from chat requests.

- 2026-02-20
  - Task: Implement chat conveyor for automatic worktree start/finish in Default mode.
  - Decision: Added `task:start` and `task:finish:core` scripts with git-common-dir state, QA chunk retries, explicit `retry/skip` gate, and local cleanup confirmation.
  - Impact: User can drive parallel worktree execution through short chat commands while preserving MVP commit format and QA traceability.
  - Follow-up: Add optional integration tests for finish lifecycle in a temporary git sandbox repository.

- 2026-02-20
  - Task: Ensure start conveyor opens a new chat context for created worktree.
  - Decision: Extended `task:start` with best-effort Codex new-chat trigger via macOS automation and added explicit fallback warning path.
  - Impact: Reduces chance of continuing work in original chat after worktree creation while remaining resilient when OS automation permissions are unavailable.
  - Follow-up: Consider app-native deep-link support for deterministic thread creation when such API becomes available.

- 2026-02-20
  - Task: Auto-transfer request text into new worktree chat.
  - Decision: Added `--seed-message` support to `task:start` and macOS automation flow to create new chat and auto-send message via paste + Enter.
  - Impact: User can continue immediately in new chat without manually repeating the original request.
  - Follow-up: Validate reliability under stricter macOS Accessibility/Automation permissions and document required grants.

- 2026-02-23
  - Task: Add segment-level manual load/unit fields and in-Gantt segment popup editor.
  - Decision: Extended `TaskSegment` with `loadHours/unitCount`, updated frontend/backend normalization, synchronized task-level `work/workUnits` from segments, and added single-click segment popup editing in Gantt with drag-safe click detection.
  - Impact: Segment data now carries operational hours/units consistently across Tasks and Gantt, and segment edits are possible directly from timeline bars without breaking drag/split behavior.
  - Follow-up: Execute manual browser matrix for popup UX and drag interactions; reduce repository lint/test baseline debt so `qa:agent` and full `npm test` can pass end-to-end.

- 2026-02-23
  - Task: Fix runtime TDZ crash in `getTaskWorkHours`.
  - Decision: Replaced early call to late-initialized `getTaskSegments` with task-local helper `getTaskSegmentHours`, removing declaration-order dependency.
  - Impact: Gantt/task schedule path no longer crashes on render due `ReferenceError`.
  - Follow-up: Keep UI smoke coverage available in repo tooling (install/add browser automation dependency or scripted manual checklist).

- 2026-02-23
  - Task: Close QA gap for segment popup after user correction.
  - Decision: Installed `playwright` + Chromium locally and executed headless smoke for popup edit/sync/drag plus TDZ runtime check.
  - Impact: Added concrete browser-level evidence for new segment fields and click-vs-drag behavior while preserving explicit note that interactive manual checks were not run in this session.
  - Follow-up: Move inline smoke snippets into committed script target and add explicit ALT-split scenario.

- 2026-02-23
  - Task: Fix collapsed scenario forecast duration after FS same-day behavior.
  - Decision: For synthetic unit-task chain in scenario preview, switched internal dependency lag from `0` to `1` to preserve day-by-day serialization.
  - Impact: Scenario forecast duration/finish metrics again reflect workload and weekly capacity; full unit suite restored to green.
  - Follow-up: Add explicit regression coverage for synthetic-chain semantics if preview model changes again.

- 2026-02-23
  - Task: Implement Zero Regression v1 QA contour.
  - Decision: Разблокирован `qa:agent` (scoped lint overrides + hard-error fixes), добавлены PR/nightly Playwright тесты, contract/security/coverage/perf гейты, baseline реестр и CI workflows.
  - Impact: Репозиторий получил многоуровневый автоматический QA-контур с отдельным контролем baseline-долга и проверкой API parity/security/perf/critical coverage.
  - Follow-up: Удалить временные baseline-исключения из `Docs/qa-baseline.md` в заявленные сроки и стабилизировать flaky-rate nightly e2e на истории запусков.
  - Task: Fix Budget CSV import for services without hourly rate.
  - Decision: Added `Сумма`/`amount` column detection and switched service import path to use amount value (with fallback to `Ставка` for legacy files).
  - Impact: Service fact costs imported into budget now match CSV factual amounts instead of hourly-rate column semantics.
  - Follow-up: Add isolated parser-level tests for budget CSV mapping to lock behavior without relying on large `page.tsx` integration context.

- 2026-02-23
  - Task: Add group filter into Gantt shared filter popup and apply group/resource intersection in rendering pipeline.
  - Decision: Introduced `filterTasksForGantt` helper, extended popup with group draft/apply states, and aligned dependencies/Y-positions with `visibleTasks` + `ganttRenderableGroups`.
  - Impact: Gantt now supports selective group rendering without touching API contracts or heatmap behavior; hidden-group dependency lines are no longer drawn.
  - Follow-up: Run interactive manual browser checks for filter UX scenarios (group-only, group+resource, reset behavior, hidden-empty groups).

- 2026-02-23
  - Task: Refine Gantt filter popup UX after user feedback.
  - Decision: Reworked popup layout to side-by-side columns (groups/resources) and implemented explicit default checked state for implicit “all selected” mode.
  - Impact: Filter behavior is now visually transparent; users see that all groups/employees are selected by default and can deselect directly.
  - Follow-up: If baseline lint debt is reduced, re-run full `qa:agent` to get green deterministic gate.

- 2026-02-23
  - Task: Add bulk action buttons in Gantt filter popup columns.
  - Decision: Added `Сбросить все` and `Выбрать все` for both group and resource columns, with explicit draft-mode handling for `all selected` vs `fully cleared`.
  - Impact: Users can quickly clear and restore large filter sets without repetitive clicks; popup state is now predictable and test-covered in headless QA.
  - Follow-up: Re-run full deterministic gate after repository lint baseline is remediated.

- 2026-02-23
  - Task: Implement unified change ledger for plans/tasks/commits/stable versions across multiple worktrees.
  - Decision: Added `task:ledger` CLI (`rebuild/list/stable/show`) with machine index in `.git/codex-task-pipeline/ledger/index.json` and generated snapshot `Docs/change-ledger.md`.
  - Impact: История внедрений, стабильные версии (`main + билд прошел`) и WIP-состояния worktree стали доступны через единый поисковый интерфейс.
  - Follow-up: Stabilize failing `qa:smoke:pr` assertion (`NaN` vs expected load value) and improve deterministic plan↔commit linking for legacy history.

- 2026-02-23
  - Task: Implement deploy conveyor `deploy:agent` with strict rollout steps `1 -> 2`.
  - Decision: Added `scripts/deploy-agent.mjs` and `scripts/deploy-agent.test.ts`, npm command `deploy:agent`, stepwise error handling with resume command, and updated deploy/governance docs.
  - Impact: Деплой переведен в единый управляемый сценарий с авто-переходом по шагам и остановкой на первой ошибке.
  - Follow-up: При следующем прод-деплое подтвердить операционный path на боевом окружении и скорректировать defaults через env при необходимости.

- 2026-02-23
  - Task: Implement module-scoped Undo/Redo with per-tab history isolation.
  - Decision: Added `src/lib/history/moduleHistory.ts` with scope mapping, section-level diff/apply, conflict-safe skip policy, and integrated it in `src/app/page.tsx` with scope-specific stacks, keyboard guard for editable fields, and history reset on project/snapshot load.
  - Impact: `Cmd/Ctrl+Z` and `Cmd/Ctrl+Shift+Z` now work within the active module context (`gantt/tasks/catalog/budget/analytics/scenarios`) without cross-module rollback leakage.
  - Follow-up: Run interactive browser matrix for cross-tab and conflict scenarios; keep deterministic gate tracking separate from baseline lint debt.

- 2026-02-23
  - Task: Bugfix visual layers and dependency arrows in Gantt.
  - Decision: Introduced deterministic Gantt layer constants, moved insert `+` to sticky boundary behavior, added dependency-render helper with `last-segment -> first-segment` anchors and cross-group visual filtering, plus smoke/unit coverage updates.
  - Impact: Sticky header/left-column overlap risk reduced, left column interactions preserved during horizontal scroll, dependency arrows constrained to in-group rendering.
  - Follow-up: Provide stable smoke seed with guaranteed segments/insert-lines and restore missing perf baseline file to unblock full green QA contour.

- 2026-02-23
  - Task: Restore and ship c619 package for planned-load/Gantt synchronization on dependent-task moves.
  - Decision: Brought back `plannedLoad` helper + tests + related UI/e2e updates from stash into `main`, preserving newer deploy-governance rules.
  - Impact: Heatmap/load calculations now use the same planned-allocation model as Gantt move flow; PR smoke and deterministic gate are green.
  - Follow-up: After production confirmation, safely drop stale c619 stash entry to avoid reapplying obsolete snapshots.

- 2026-02-24
  - Task: Fix employee load display when task overlaps exist and actual data is present on other days.
  - Decision: Added `resolveResourceLoadHoursForDate` and switched page load lookup to date-level fallback (`actual` for same day, otherwise `planned`), plus regression tests.
  - Impact: Пересечение задач (например 2ч + 2ч) снова корректно отображается в блоке загрузки, даже если у сотрудника есть fact-данные в истории.
  - Follow-up: При следующем UI smoke добавить явный кейс “actual on D1 + planned on D2” в e2e-путь heatmap.

- 2026-02-24
  - Task: Add inline start-date field and jump-to-start control in Gantt task row.
  - Decision: Added non-parent task controls (`type=date` + mini jump button), wired inline update through `manual-start` semantics, and stabilized e2e via `data-testid` for row controls and scroll container.
  - Impact: В длинных таймлайнах теперь можно быстро редактировать дату старта и перейти к задаче в календарной сетке без ручной прокрутки.
  - Follow-up: При будущей декомпозиции `src/app/page.tsx` вынести row-controls в отдельный компонент и закрыть visual regression snapshot для top-row плотности.

- 2026-02-24
  - Task: Fix Gantt sticky left column and header overlap artifacts.
  - Decision: Introduced unified sticky z-index constants, moved insert-line `+` button into sticky left zone, and converted heatmap headers/empty states to sticky rows.
  - Impact: Ключевые элементы левого столбца больше не уезжают при горизонтальном скролле, а шапка Ганта остаётся поверх sticky-строк без наездов.
  - Follow-up: baseline debt `QAB-004` закрыт в последующем bugfix по стабилизации `qa:smoke:pr`.

- 2026-02-24
  - Task: Stabilize PR smoke on empty-project seed.
  - Decision: Updated e2e helper to bootstrap minimal task data (group + task) when Tasks table is empty before segment checks.
  - Impact: `qa:smoke:pr` больше не зависит от случайного состояния существующих проектов и стабильно проходит на fresh project.
  - Follow-up: При дальнейшем рефакторинге вынести bootstrap-шаг в отдельный reusable helper для nightly/PR smoke.

- 2026-02-24
  - Task: Validate report about manual drag lock after moving task start date via calendar/date input.
  - Decision: Ran targeted headless reproduction matrix on fresh route-based project snapshots (`/gant/p/<id>`); no functional lock found.
  - Impact: Confirmed expected behavior: normal drag works after calendar/date edits; backward drag on predecessor tasks opens chain-move guard (`Есть зависимые задачи`) and requires explicit confirmation.
  - Follow-up: If user still sees lock, collect exact task id + direction (+/-) + modal/screenshot to isolate non-standard dataset conditions.

- 2026-02-24
  - Task: Restore dependency dropdown ordering priority for task links.
  - Decision: Reapplied dependency candidate ordering in task popup: same epic first, then same group, then all others alphabetically (`ru` locale).
  - Impact: При выборе зависимостей сначала показываются наиболее релевантные задачи из контекста текущей задачи, что уменьшает время поиска.
  - Follow-up: При следующем UI smoke добавить явную проверку порядка элементов в dependency dropdown.

- 2026-02-24
  - Task: Unify local and remote `main` with pending worktree changes.
  - Decision: Consolidated staged changes from `c619` and active `main`, resolved merge conflicts in QA/memory/e2e helpers, restored required perf baseline artifact, and validated with `qa:agent`.
  - Impact: `main` and `origin/main` are synchronized at one commit (`MVP 2.51`) with green deterministic gate.
  - Follow-up: Optionally clean stale side branches/worktrees after final manual review of Gantt UX changes.

- 2026-02-24
  - Task: Restore compact Gantt header buttons for add-group/filter.
  - Decision: Reapplied known-good layout from `73b64d1c` (`h-10` add button + `h-10 w-[120px]` filter button) and removed long inline summary label from the filter button.
  - Impact: Buttons again fit the sticky left header block and no longer push layout width.
  - Follow-up: Add a UI smoke assertion for header button layout (compact widths/no inline summary text) to catch future merge regressions.

- 2026-02-24
  - Task: Stabilize finish preview URLs and task-history allowlist in worktree conveyor.
  - Decision: Updated `task:finish:core` to resolve frontend/backend URLs from live `dev:all` log, report backend startup failures explicitly, and normalized porcelain handling to preserve leading status markers in `task:finish:core`/`task:merge:main`.
  - Impact: Пользователь теперь видит актуальные адреса предпросмотра, а `Docs/task-history.md` больше не становится ложным блокером publish из-за обрезки пути.
  - Follow-up: Добавить интеграционный e2e тест конвейера с эмуляцией `EADDRINUSE` для backend и dirty-only `Docs/task-history.md`.

- 2026-02-24
  - Task: Integrate mandatory TRIZ layer into conveyor and governance.
  - Decision: Added TRIZ knowledge-pack (`research/triz/*`), conveyor trigger engine (`scripts/triz-trigger.mjs`), state fields/events (`TRIZ_TRIGGER`/`TRIZ_APPLIED`), and synchronized mandatory rules in AGENTS/memory/mirror docs.
  - Impact: Repeated and cross-module issues now auto-escalate to TRIZ with traceable evidence in `Docs/task-history.md` and `Docs/triz-usage-log.md`.
  - Follow-up: Add integration test that simulates historical recurrence detection from real ledger/QA-log dataset.

- 2026-02-25
  - Task: Add epic-level bulk units input in scenario editor.
  - Decision: Added `updateScenarioEpicUnits` and a new control `Единиц всем` in epic header, with propagation of entered value to every task line within the selected epic.
  - Impact: Пользователь задает количество единиц один раз на уровне эпика вместо ручного редактирования каждой строки задачи.
  - Follow-up: Добавить UI smoke/e2e-проверку массового обновления units по эпику (включая mixed-state placeholder `разные`).

- 2026-02-25
  - Task: Auto-fill scenario line units from catalog norms.
  - Decision: Added `getScenarioDefaultUnitsForTaskType` in `src/app/page.tsx` (priority: `workNorm.unitCount` -> `taskType.defaultUnits`) and applied it when matching task type by title and when adding tasks from epic templates.
  - Impact: Новые строки сценария сразу получают `кол-во единиц` из норматива, и итоговые часы/стоимость считаются сразу без ручного ввода units.
  - Follow-up: При необходимости отдельно мигрировать legacy-сценарии с `units=0`, чтобы они подхватывали актуальные нормы автоматически.

- 2026-02-25
  - Task: Move catalog norms into task type cards and rename quick epic creation block.
  - Decision: Removed standalone `Нормативы` tab from dictionary navigation and embedded norm fields (`кол-во`, `единица`, `мин/ед`) directly into each task type card in `src/app/page.tsx`; renamed heading to `Быстрое создание эпика в проект`.
  - Impact: Редактирование норматива стало контекстным рядом с конкретным типом задачи, без переключения между вкладками.
  - Follow-up: При следующем UI-smoke проверить удобство ввода нормативов на узкой ширине экрана.

- 2026-02-25
  - Task: Fix scenario-to-project hour mismatch and packing for low-capacity resources.
  - Decision: Unified scenario math through `getScenarioNormHoursPerTask`, switched conversion base date to `scenario.startDate` (fallback `projectStartDate`), preserved slot start dates without global weekend forcing, and prevented implicit segment hydration from overriding tiny `task.work` values.
  - Impact: Сценарий и проект теперь используют одинаковую базу расчёта часов; малые часы не превращаются в искусственные `duration × capacity`, а перенос остаётся плотным в рамках календаря ресурса.
  - Follow-up: Добавить целевой headless UI-сценарий с кейсом `unitCount=10/minutes=2/5 эпиков/10ч-нед`, чтобы автоматически проверять совпадение сумм между вкладкой сценариев и Гантом проекта.

- 2026-02-25
  - Task: Bootstrap DB from `main` when creating new worktree.
  - Decision: Extended `scripts/worktree-start.mjs` with automatic DB copy (`backend/data/gantt-bb.sqlite`) from local `main` worktree to the new worktree, with fallback resolution and opt-out flag `--no-copy-main-db`; added helper tests in `scripts/worktree-start.test.ts`.
  - Impact: Новые worktree по умолчанию стартуют с рабочими данными для локальной проверки, без ручного пересоздания БД.
  - Follow-up: При необходимости добавить интеграционный тест `task:start` с реальным `git worktree` sandbox для проверки end-to-end копирования.

- 2026-02-25
  - Task: Implement side-by-side scenario comparison extension with team optimizer.
  - Decision: Added dedicated scenario analysis modules (`comparisonAnalysis`, `optimizer`), integrated baseline deltas + recurring service cash-flow + top-2 charts into `src/app/page.tsx`, and implemented optimizer popup with safe apply patch to project catalog + scenario assignments.
  - Impact: Сравнение сценариев теперь показывает командный срез (роли/headcount/weekly load), стоимость 1% и помесячный cash flow; оптимизатор в 3 режимах дает детерминированные рекомендации и применяет их в текущую модель без изменения scope (`lines/units/dependencies`).
  - Follow-up: Добавить интерактивный headed e2e-сценарий для проверки popup `Оптимизировать -> Применить` и зафиксировать UX-поведение на 3+ сценариях с baseline-переключением.

- 2026-02-25
  - Task: Add dual-mode Bottleneck analysis block in Analytics (`past_fact` and `hybrid_forecast`).
  - Decision: Added `src/lib/analytics/bottleneck.ts` with pure calculations for CP load %, backlog days, deadline-impact Top-3 (+1 day simulation), and weekly resource heatmap; integrated controls and result tables in `src/app/page.tsx` Analytics tab.
  - Impact: Пользователь получает автоматический анализ узких мест по ресурсам и задачам с переключением «история vs прогноз» без изменений backend/API контрактов.
  - Follow-up: При следующем цикле добавить headless UI smoke для переключения режимов bottleneck и валидации weekly heatmap tooltip-данных.

- 2026-02-25
  - Task: Integrate Vibe UX/Safety standing orders into Codex-primary governance.
  - Decision: Added mandatory Vibe UX/Safety rules to `AGENTS.md` and `.memory-bank/code-rules.md`, added soft compliance capture in `.memory-bank/qa-playbook.md` and both plan templates, and kept `.cursorrules` as mirror-only.
  - Impact: Agent communication became more predictable (`diff-first`, no placeholders, brief pre-change explanation) with stronger safety against secret leakage and unintended data/function deletion.
  - Follow-up: Periodically audit plan/QA artifacts for `Standing Orders compliance (soft)` drift and tighten automation only if repeated non-compliance appears.

- 2026-03-02
  - Task: Fix project creation persistence failure in projects list.
  - Decision: Added repair migration `20260302_legacy_schema_repair_pass` to restore `tasks.planned_daily_hours` in drifted DBs and extended `backend/tests/contracts/db-migrations.test.mjs` with `applied-marker + missing-column` regression; updated `src/lib/api.ts` save methods to fail explicitly on non-2xx responses with short error body diagnostics.
  - Impact: Новый проект больше не «теряется» из-за скрытого DB migration drift, а фронт больше не скрывает серверные save-ошибки.
  - Follow-up: Add an end-to-end UI smoke for `ProjectsList -> Новый проект -> return to list` that validates project row persistence after first autosave.

- 2026-03-02
  - Task: Fix Alt weekend drag/drop regression in Gantt move flow.
  - Decision: Added stable weekend-modifier fallback (`event.altKey || isAltPressed`) and `selectDropPreview` helper to commit the exact live preview shown to user at drop time.
  - Impact: Перенос задачи на выходной по `Alt` больше не откатывается на рабочий день при отпускании мыши; поведение preview и итоговой фиксации синхронизировано.
  - Follow-up: Добавить browser e2e-кейс с явной проверкой weekend-drop по `Alt` для не-unit покрытия UI-событийных нюансов.

- 2026-03-02
  - Task: Restore drag on deep horizontal scroll and Alt fallback when split is inapplicable.
  - Decision: Reworked timeline pointer origin (`container left + TASK_NAME_WIDTH`), removed scroll double-counting for day index, and added Alt fallback to move when segment split cannot be created (`duration=1` / edge splitOffset).
  - Impact: Обычный drag снова работает на дальнем скролле; Alt-drag больше не “глохнет” для однодневных сегментов и корректно переносит на выходной через `manualWorkingDates`.
  - Follow-up: Добавить e2e-сценарий на deep-scroll drag + Alt weekend move в nightly/PR smoke.

- 2026-03-02
  - Task: TRIZ follow-up for Time Doctor decision-flow contradictions.
  - Decision: Added cumulative assessment helper (`buildTimeDoctorDecisionAssessments`) and remap-aware decision recompute (`recomputeTimeDoctorDecisionForResource`), plus resolver-aware completed-conflict derivation.
  - Impact: Блокировка шага `tasks` теперь совпадает с фактическим apply-поведенем, а remap сотрудника в `staff` корректно обновляет scope склейки и конфликтные решения.
  - Follow-up: Добавить e2e тест на сценарий `new resource -> remap existing -> merge target selection -> confirm`.

- 2026-03-02
  - Task: Time Doctor import `tasks` step moved to decision-driven flow with merge candidates, checkbox overrides, and conflict policy control.
  - Decision: Added `src/lib/import/timeDoctorImportPlanner.ts` (preview/decision heuristics/collision assessment/completed conflicts) and rewired `src/app/page.tsx` to apply user choices (`include`, selected target, `sum|replace`) in `finalizeTimeDoctorImport`.
  - Impact: Пользователь может вручную исключать/включать эвристически обработанные строки, выбирать задачу для склейки через поиск и обязан явно задать политику для включенных конфликтов до подтверждения шага.
  - Follow-up: Добавить e2e smoke на модалку импорта Time Doctor (override include/exclude, searchable target selector, mandatory collision policy gate).

- 2026-03-02
  - Context: Пользователь подтвердил, что после первого релиза групп эпиков UI всё ещё неинтуитивен: чтобы менять разные группы, приходилось переключать общий селектор группы.
  - Root cause pattern: Управление добавлением эпиков было централизовано в одном глобальном блоке (`выбор группы + тип + count`), а не локализовано в контексте каждой группы.
  - Prevention rule: Для иерархических сценарных сущностей (`group -> epic -> line`) проектировать UI по принципу локального контекста: операции добавления/редактирования выполняются внутри соответствующей секции группы, без глобального переключателя.
  - Verification check: В сценарном редакторе все группы видны одновременно в таблице, у каждой группы есть собственные inline-поля добавления эпика, а кнопка `Строка без эпика` явно отделена.

- 2026-03-02
  - Task: Implement grouped scenario-to-project epic transfer with typed naming and legacy-safe reconstruction.
  - Decision: Added scenario epic/group metadata (`ScenarioLine` + `ScenarioEpic`), introduced helper module `scenarioEpicTransfer` (reconstruct/group/format functions), updated scenario UI with quick group builder and grouped epic assignment, and rewrote `convertScenarioToProject` to rebuild project groups from scenario structure.
  - Impact: Эпики больше не сваливаются в одну группу и не именуются дефолтным `Эпик`; при переносе формируются имена вида `<тип эпика> № <группа>.<индекс>`, а строки без эпика уезжают в группу `Без эпиков`.
  - Follow-up: Добавить headed e2e сценарий для ручной матрицы `5 групп + несколько типов эпиков в группе + orphan-lines`.

- 2026-03-02
  - Task: UX follow-up for scenario epic groups after user validation.
  - Decision: Reworked scenarios table to show all groups in order with inline group controls (`template + base name + count + add epic`) and removed global group-switch block.
  - Impact: Редактирование и добавление эпиков выполняется в одном окне без переключений контекста; структура `группа -> эпики -> строки` читается последовательно.
  - Follow-up: Добавить targeted UI smoke для проверки сценария `5 групп + 3 эпика в группе 1` (видимость всех групп и inline add-flow).

- 2026-03-02
  - Task: Fix project create/list persistence and teardown autosave losses on fast navigation.
  - Decision: Added explicit `POST /api/projects` (backend route + db function + frontend API call from `ProjectsList`) and hardened project autosave teardown in `src/app/page.tsx` (`projectId`-bound pending queue + flush/snapshot persist on unmount/pagehide/visibilitychange).
  - Impact: Проект появляется в списке сразу после создания (даже без ручных правок), а изменения внутри проекта не теряются при быстром переходе обратно в список.
  - Follow-up: Добавить dedicated Playwright smoke в `qa:smoke:pr` на сценарии `create->instant list` и `edit->instant list`.

- 2026-03-04
  - Task: Add dedicated Timeline tab with task-level parity to Gantt.
  - Decision: Implemented `timeline` tab state/history mapping (`timeline -> gantt` scope), extracted/used `buildTimelineTaskRows` for flat leaf ordering (`date_*`/`assignee_*` + employee filters), reused shared `renderTask` with `viewMode` switch to disable group/epic/hierarchy UI and vertical reorder in timeline, and added timeline-only `+ Задача` modal with mandatory group selection.
  - Impact: Пользователь получил отдельный упрощенный плоский таймлайн по датам/сотрудникам с теми же task-level edit/drag/resize/split handlers, без визуализации групп и эпиков.
  - Follow-up: Провести ручную parity-матрицу в браузере (date/duration/progress, assignee/units, dependencies, drag/resize/split, create/delete) и зафиксировать результат smoke.

- 2026-03-10
  - Task: Adjust Gantt `today` highlight to light green.
  - Decision: Replaced timeline `today` background classes in `src/app/page.tsx` from blue to light green while preserving the existing milestone/deadline priority logic.
  - Impact: Текущий день в шапке и сетке Ганта теперь визуально выделяется светло-зеленым, без изменения поведения таймлайна.
  - Follow-up: Если понадобится более точное попадание в бренд-палитру, вынести цвет `today` в общую UI-константу/токен, чтобы не держать Tailwind-класс инлайн.

- 2026-03-10
  - Task: Add segment creation in Tasks tab with shared base for Gantt and Timeline.
  - Decision: Added shared helper `appendTaskSegment`, wired Tasks-tab `Добавить сегмент` into existing canonical segment update pipeline, added explicit segment column labels, and extended unit/e2e coverage for shared-base behavior.
  - Impact: Сегменты, созданные из вкладки `Задачи`, теперь сразу живут в общей `task.segments` модели и отображаются тем же способом в `Ганте` и `Таймлайне`.
  - Follow-up: После освобождения preview/smoke runtime повторно прогнать полноценный browser smoke на живом Next runtime, чтобы закрыть environment-blocked часть QA.

- 2026-03-12
  - Task: Harden Codex review policy and GitHub-native PR checks.
  - Decision: Added Codex code review severity rules to `AGENTS.md` and `.memory-bank/qa-playbook.md`, created `Docs/codex-code-review.md`, and extended PR/nightly workflows with `workflow-lint`, `dependency-review`, `codeql`, `actions-security`, plus SHA-pinned action references.
  - Impact: PR pipeline now has repository-level review/security policy and GitHub-native checks for workflow syntax, dependency drift, code scanning, and Actions supply-chain risks.
  - Follow-up: When the existing perf baseline debt is stabilized, rerun the full PR gate on a clean branch and enable the new checks in GitHub branch protection.

- 2026-03-12
  - Task: Implement team period plans (`Daily / Weekly / Cycle`) with draft/publish/markdown flow.
  - Decision: Added dedicated `period_plan_versions` persistence/API/generator layer and a separate `Планы команды` UI block, while keeping existing period analytics intact.
  - Impact: PM теперь может сгенерировать, опубликовать и скопировать Markdown-версию командного плана из проекта, а команда видит опубликованный срез в одном месте без изменения самих задач.
  - Follow-up: Если продукт подтвердит сценарий, перевести legacy-блок `Автоотчет периода` на thin-wrapper над новым слоем, чтобы убрать двойной UX и двойную вычислительную логику.

- 2026-03-12
  - Task: Refresh scenario comparison with role-level team mix analytics and Pareto optimizer.
  - Decision: Rebuilt `comparisonAnalysis` around role demand/capacity/utilization/shortage insights, replaced single-result optimizer with Pareto candidate frontier, and updated scenario popup/apply flow to use the selected candidate.
  - Impact: Пользователь видит bottleneck-роли прямо в сравнении сценариев и получает несколько trade-off вариантов (`дешевле / быстрее / баланс`) вместо одного эвристического ответа.
  - Follow-up: Добавить headed browser smoke на popup `Оптимизировать` с выбором кандидата и проверкой фактического пересчёта сравнения после `Применить`.

- 2026-03-13
  - Task: Fix `Автоотчет периода` day-mode and move the panel to the top of Analytics.
  - Decision: Added shared `parsePeriodReportDayValue` in `src/lib/reports/periodReports.ts`, switched `src/app/page.tsx` to use it for day-range resolution, and extracted the panel into `renderPeriodAutoReportPanel()` so it renders first in Analytics.
  - Impact: В `Daily` режиме отчёт снова генерируется, markdown modal открывается штатно, а пользователь видит блок `Автоотчет периода` сразу вверху аналитики.
  - Follow-up: Если legacy `Автоотчет периода` останется в продукте, следующий логичный шаг — перевести его на thin-wrapper над новым слоем командных планов, чтобы убрать дублирование UX/логики.

- 2026-03-13
  - Task: Align future day auto-report plan with planned task schedule instead of assignment fact fallback.
  - Decision: Split planned and actual collectors in `src/lib/reports/periodReports.ts`, derived planned daily hours from `plannedDailyHours/segments/work`, and kept `plan-fact` actuals on assignment fact data.
  - Impact: `Daily` auto-report for будущих дат теперь совпадает с видимыми барами Ганта и больше не показывает ложные `0.0 ч`, когда факт еще не начался.
  - Follow-up: Если legacy `Автоотчет периода` остается, стоит вынести общий task-schedule rollup helper для reuse между `daily/weekly/team plan` потоками и не дублировать fallback-порядок источников.

- 2026-03-13
  - Task: Reformat team plans for employee sharing and add Telegram identity to resources.
  - Decision: Added `resolveTeamPlanRange` for explicit `Daily/Weekly` labels from selected date, switched `TeamPlansPanel` preview to employee blocks without money, and extended `Resource`/SQLite with `telegramTag` reused by backend markdown generation.
  - Impact: Сотрудники получают shareable daily/weekly markdown с понятной шапкой и личным блоком `ФИО + Telegram`, а weekly больше не зависит от заранее заведенных reporting periods.
  - Follow-up: Если потребуется публикация team plans наружу, следующим шагом стоит вынести markdown-layout в отдельный shared formatter, чтобы не держать presentation-правила частично в UI и частично в backend.

- 2026-03-15
  - Task: Restore dependency semantics after segment-shift fix and isolate smoke runtime from preview ports.
  - Decision: Fixed the no-segments branch in `calculateSchedule.ts`, allowed dev API calls to honor `NEXT_PUBLIC_API_URL`, and moved local smoke to dedicated frontend/backend ports with a stable QA webServer wrapper.
  - Impact: Core dependency scheduling is back to its original behavior, while `qa:smoke:pr` and `task:qa:agent` no longer fail just because another preview already occupies `3000/4000`.
  - Follow-up: Если захотите дожать это до конца конвейера, следующим шагом можно повторно вызвать `Заверши задачу`: checkpoint уже готов.

- 2026-03-15
  - Task: Unify all user-facing date pickers to the scenario-style calendar.
  - Decision: Added shared `calendarDatePicker` helpers plus `CalendarPopover` / `InlineDatePicker`, then rewired every user-facing date selection in `src/app/page.tsx`, `TeamPlansPanel`, and `WeeklyReportPanel` to the same seam.
  - Impact: Календарь теперь выглядит и ведет себя единообразно во всех пользовательских сценариях выбора дат, без смеси browser-native picker и нескольких копий portal-разметки.
  - Follow-up: Следующий безопасный шаг — постепенно вынести оставшиеся date-related row editors из `page.tsx` в более мелкие экранные компоненты, но без смены shared seam.

- 2026-03-15
  - Task: Restore manual override for Time Doctor `other-project` rows and make merge-target search work project-wide.
  - Decision: Reworked `timeDoctorImportPlanner` so valid foreign-project rows enter the decision flow with `sourceProjectName`, normalized project matching, and project-wide target search that preserves manually chosen tasks outside the current filter.
  - Impact: Пользователь снова может вручную включать нужные строки из других TD-проектов и реально находить задачу для склейки по части имени, без ослабления hard-block для битых CSV-строк.
  - Follow-up: Добавить отдельный browser smoke на Time Doctor modal, когда текущий PR smoke baseline позволит проверять не только fallback-column override, но и manual merge search.

- 2026-03-15
  - Task: Fix Time Doctor merge for canonical task titles with trailing assignee suffix.
  - Decision: Added canonical task-title helpers to `timeDoctorImportPlanner`, taught auto-pick/search to ignore trailing imported assignee suffixes, and allowed project-wide auto-select only as a fallback after resource-scoped matches.
  - Impact: Импорт Time Doctor снова автосклеивает существующую задачу, даже если CSV приносит `название + ФИО`, и manual search по полному импортному title находит тот же target.
  - Follow-up: Добавить browser smoke на модалку Time Doctor для suffix-case, когда PR smoke baseline сможет стабильно проверять modal search.

- 2026-03-16
  - Task: Stabilize GitHub PR/nightly QA around isolated DB bootstrap and workflow security scope.
  - Decision: Updated `scripts/qa-e2e-isolated.mjs` to `copy-or-bootstrap` a fresh QA SQLite via backend `db-cli`, added regression coverage in `scripts/qa-e2e-isolated.test.ts`, narrowed `zizmor` to `.github/workflows`, and removed `codeql` from active PR/nightly workflows until repository code scanning is enabled.
  - Impact: GitHub Actions no longer depends on ignored local SQLite for browser QA and should stop producing permanent false-red security failures from vendored workflows or disabled repo features.
  - Follow-up: Remove tracked `backend/node_modules` from git and reintroduce `codeql` only after GitHub code scanning is explicitly enabled for the repository.

- 2026-03-16
  - Task: Fix silent no-op in workspace load confirmation.
  - Decision: Changed `restoreProjectWorkspace` to return structured success/error results, surfaced pending-load modal busy/error feedback in `src/app/page.tsx`, and added restore regression tests.
  - Impact: `Load -> Продолжить` now either restores workspace or tells the user why it cannot proceed, instead of looking dead.
  - Follow-up: When isolated browser smoke for workspace navigation is stable, add a headed scenario for `load saved state/file -> confirm -> success/error feedback`.

- 2026-03-16
  - Task: Repair legacy SQLite drift for `resources.telegram_tag`.
  - Decision: Added migration `20260316_resources_telegram_tag_repair` in `backend/src/db.js` and extended `backend/tests/contracts/db-migrations.test.mjs` to reproduce `legacy resources table without telegram_tag`.
  - Impact: Existing local databases now gain the missing column on backend restart, so workspace restore no longer dies on resource inserts.
  - Follow-up: If another resource/catalog column is added through compatibility code, mirror it immediately with the same repair-migration pattern instead of relying on the old bootstrap body.

- 2026-03-16
  - Task: Fix stale-state race for the Gantt deadline recalculation button.
  - Decision: Replaced timer-based rollup stale suppression in `src/app/page.tsx` with deterministic queue/consume helpers in `src/lib/schedule/projectRollupStaleness.ts` and added regression coverage.
  - Impact: Manual project recalculation now keeps the button in `Расчет актуален` until the next real schedule edit instead of flipping back due to a React effect race.
  - Follow-up: If similar fresh/dirty indicators appear in other panels, reuse the same consume-on-effect seam instead of introducing new timer-based suppressors.

- 2026-03-16
  - Task: Fix left-column manual hours edit for segmented Gantt tasks.
  - Decision: Added shared `rebalanceSegmentMetricTotal` in `src/lib/gantt/segments.ts` and wired task-level `work/workUnits` edits in `src/app/page.tsx` through that seam so explicit segment metrics rescale with the edited total.
  - Impact: Часы в левом столбце Ганта больше не отскакивают назад на задачах с explicit segment profile; сохранённое состояние и reload теперь держат одно и то же значение.
  - Follow-up: Добавить отдельный PR/browser smoke на seeded segmented task для left-column hours edit, чтобы не опираться только на focused unit tests + ad hoc isolated smoke.

- 2026-03-20
  - Task: Restore GitHub nightly/PR QA after backend native dependency drift.
  - Decision: Added runtime validation for backend native deps in `scripts/dependency-preflight.mjs`, routed `qa-e2e-isolated` and preview preflight through that guard, added explicit backend install/cache steps to PR/nightly workflows, and ignored `backend/node_modules/` for future commits.
  - Impact: Nightly/PR QA no longer trusts vendored `backend/node_modules` blindly and can recover by reinstalling backend deps for the current runner before isolated DB bootstrap.
  - Follow-up: Получить отдельное подтверждение на destructive cleanup и удалить уже tracked `backend/node_modules/**` из git tree, чтобы убрать оставшийся repo-bloat/env-leak debt.

- 2026-03-16
  - Task: Strengthen deterministic feedback loop governance across Codex rule sources.
  - Decision: Synced `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, and `CODEX_MEMORY.md` so deterministic checks are the only correctness evidence, logical batch reruns are mandatory for all code mutations, and preview/manual smoke never replace `qa:agent`.
  - Impact: The repository now states a no-trust-to-model policy explicitly without changing runtime scripts or public interfaces.
  - Follow-up: If the team later wants a stricter lint policy, evaluate whether warnings should remain non-blocking or move into a separate debt-burndown gate.

- 2026-03-23
  - Task: Apply rule-driven Time Doctor title normalization with legacy merge compatibility.
  - Decision: Added shared `timeDoctorTitleRules` helper, extended Time Doctor decisions with `sourceTaskName/effectiveTaskName/taskRuleMatch`, and switched planner/UI finalize flow to canonical task names while matching legacy titles through shared alias keys.
  - Impact: Импорт Time Doctor теперь показывает и создаёт задачи по новому naming format (`17.6 тезисы`, `Курс 17.6 Слайды` и т.д.), но merge/search продолжает находить legacy-задачи вроде `Ст. 1 К17.6 ТЕЗИСЫ`.
  - Follow-up: Когда browser smoke для import modal станет стабильным, добавить headed-проверку `source title -> effective title` preview и finalize на реальных TD-примерах.

- 2026-03-23
  - Task: Remove raw fallback for structured unknown Time Doctor titles and lock it with isolated smoke.
  - Decision: Extended `timeDoctorTitleRules` with generic `course.lesson + tail` normalization, reused the same alias seam for legacy merge/search, and added isolated Playwright smoke for `TD -> Импорт` preview plus finalize.
  - Impact: Даже незнакомые TD-типы с распознаваемой структурой больше не создаются как сырые `ст 1 К...`; импорт переводит их в канонический `Курс {course}.{lesson} {tail}`, подбирает legacy target и имеет browser guard на изолированной БД.
  - Follow-up: Если появятся реально бесструктурные новые TD-типы без `course.lesson`, следующий безопасный шаг — отдельный explicit UX-policy для них, а не угадывание группы/имени по свободному тексту.

- 2026-03-31
  - Task: Fix calendar popover hidden behind the task popup.
  - Decision: Raised the shared `CalendarPopover` layer to `z-[2100]`, extracted a reusable class builder, and added a regression test for the shared overlay seam.
  - Impact: Date pickers inside the Gantt task popup and high-layer dialogs now render above their host overlays instead of slipping behind them.
  - Follow-up: Если overlay taxonomy продолжит расти, следующий безопасный шаг — вынести popup/dialog layer numbers в единый shared map/constants seam.

- 2026-03-31
  - Task: Update the default deploy SSH key path after the local key moved into Yandex.Disk.
  - Decision: Changed `scripts/deploy-agent.mjs` `DEFAULT_CONFIG.sshKey` to the current Yandex.Disk absolute path so both deploy and prod DB helpers resolve the same canonical key via `resolveConfig`.
  - Impact: `deploy:agent` and `db:prod:*` no longer fail immediately on the stale `Vibe/...` key location when no `DEPLOY_SSH_KEY` override is provided.
  - Follow-up: If the key location changes again, prefer setting `DEPLOY_SSH_KEY` in the local environment instead of editing tracked rollout defaults.

- 2026-03-31
  - Task: Hide epic violations and render epic bars as continuous summary spans in Gantt.
  - Decision: Added shared `buildTaskRenderSegments` in `src/lib/gantt/renderSegments.ts`, made `getTaskViolationVisibility` parent-aware, rewired `src/app/page.tsx` to consume the new summary seam, and closed the violations popup on scroll/pan/resize.
  - Impact: Эпики больше не показывают task-level `?`/critical popup, их бар заполняет весь диапазон между первой и последней дочерней датой, а floating popup нарушений не должен зависать при перемотке Ганта.
  - Follow-up: Когда будет доступен стабильный headed/browser smoke для пользовательского проекта, добавить ручной или e2e сценарий `open epic -> open violations popup on child -> pan/scroll -> popup closes`, чтобы закрыть последний purely-visual риск не только unit/regression guard’ами.

- 2026-04-01
  - Task: Stabilize nightly critical coverage/perf gates for the shared schedule seam.
  - Decision: Switched `scripts/coverage-critical.mjs` to a per-target manifest, added regression tests for coverage target composition, introduced `src/lib/perf/perfBaseline.ts` with environment-aware baseline resolution, and calibrated `Docs/qa-perf-baseline.json` for `linux-x64-gha`.
  - Impact: Nightly failures on `main` are no longer expected from stale schedule coverage seeds or from comparing GitHub Linux runners against a single local baseline; the remaining local nightly blocker is now a separate Turbopack panic in isolated e2e runtime.
  - Follow-up: Investigate the `qa:e2e:nightly` Turbopack panic (`Failed to write app endpoint /page`) as an isolated infra issue without mixing it back into coverage/perf governance.

- 2026-04-01
  - Task: Prevent publish-stage merge conflicts from dirtying local `main` during task finish.
  - Decision: Added `git merge-tree` preflight with blocking/auto-resolvable conflict classification in `scripts/worktree-finish-core.mjs`, locked it with temp-repo regression tests, and documented the rule in `AGENTS.md` plus `.memory-bank/project-context.md`.
  - Impact: Finish/publish now stops on forecasted code or `CODEX_MEMORY` conflicts before entering a real merge, so local `main` no longer needs manual `merge --abort` just to report blocking files.
  - Follow-up: If the team later wants even less manual rescue, the next safe step is a dedicated operator flow for conflict-resolution hints or branch rebase guidance, not code auto-merge beyond the append-only docs set.

- 2026-04-01
  - Task: Move flat leaf-view into Gantt, add dependency arrows overlay, and turn Timeline into helicopter view.
  - Decision: Added persisted `ganttPresentationMode/showDependencyArrows`, introduced shared `helicopterView` and dependency-overlay helpers, and rewired `src/app/page.tsx` into `gantt/grouped`, `gantt/flat`, and `timeline/helicopter` render branches.
  - Impact: Плоский task-by-task режим больше не привязан к отдельной вкладке, `Таймлайн` стал executive summary по группам и эпикам, а зависимости теперь можно включать отдельным Gantt toggle без изменения schedule contracts.
  - Follow-up: Когда появится интерактивный browser smoke для project page, стоит добавить живую проверку `grouped -> flat -> timeline` plus dependency overlay toggle, потому что сейчас этот слой закрыт focused unit tests + deterministic gate + HTTP preview reachability.

- 2026-04-01
  - Task: Add per-group collapse to helicopter timeline and split the gantt/timeline toolbar into two lines.
  - Decision: Reused shared `groups.isCollapsed` inside `src/lib/gantt/helicopterView.ts` and `src/app/page.tsx`, then added batch `collapse/expand groups` actions that touch only group state and leave epic collapse untouched.
  - Impact: `Таймлайн` теперь повторяет group-collapse поведение Ганта, а temporal/group controls в верхней панели разделены на две линии и меньше конфликтуют друг с другом по ширине.
  - Follow-up: Когда появится живой browser smoke для responsive toolbar, добавить проверку layout и wrap-сценариев хотя бы для `1280px` и `mobile`, потому что сейчас визуальный слой закрыт deterministic gate + runtime reachability, но не автоматическим viewport-smoke.

- 2026-04-01
  - Task: Harden isolated browser QA for project-page toolbar/collapse changes.
  - Decision: Moved local Playwright frontend runtime to stable QA-specific `distDir`, added seeded PR smoke for `gantt/timeline` two-row toolbar and helicopter group collapse, and tightened repo QA rules so project-page layout/collapse work cannot ship without live browser evidence.
  - Impact: `qa:smoke:pr` больше не зависит от общего `.next/dev/lock`, новый toolbar/collapse flow имеет реальный browser guard, а process-level QA now rejects reachability-only evidence for this UI class.
  - Follow-up: Следующий безопасный шаг — при желании убрать warning про `allowedDevOrigins` в isolated Next runtime, но это уже отдельный infra-polish, а не blocker текущего smoke.

- 2026-04-01
  - Task: Repack Gantt sticky task header so mode switch lives inside the left pane and task actions move to the top toolbar.
  - Decision: Replaced the sticky left header contents in `src/app/page.tsx` with a full-width `Иерархия / Плоский` segmented switch and moved grouped/flat task actions into the top Gantt toolbar; extended isolated PR smoke to assert the new placement and mode switching.
  - Impact: Левая фиксированная колонка больше не тащит на себе `Добавить группу` / `Фильтр`, поэтому header лучше укладывается в `TASK_NAME_WIDTH` и перестаёт конфликтовать с календарной частью.
  - Follow-up: Если захочется дальше дожать responsive слой, следующий безопасный шаг — добавить viewport-specific smoke на узкие ширины, чтобы ловить wrap/overflow раньше пользователя.

- 2026-04-01
  - Task: Move the Gantt checkbox/toggle block into the second toolbar row.
  - Decision: Shifted `Загрузка / Зависимости / Критический путь` from the first Gantt toolbar row into a dedicated right-aligned secondary-row container and updated the isolated toolbar smoke to assert that placement.
  - Impact: Первая строка шапки Ганта стала легче по ширине, а overlay toggles теперь живут в более устойчивом месте рядом с secondary controls.
  - Follow-up: Если понадобятся дальнейшие layout-правки, имеет смысл довести smoke до viewport assertions по x/y box positions, а не только по наличию нужных контролов.

- 2026-04-01
  - Task: Restore Gantt dependency arrows with Asana-like routing.
  - Decision: Reconnected the dormant dependency overlay in `src/app/page.tsx`, rebuilt the geometry seam in `src/lib/gantt/dependency-render.ts` around explicit `last-segment -> first-segment` anchors with rounded elbows/detours, and keyed arrow colors off exact dependency violations instead of generic row/task status.
  - Impact: Вкладка `Гант` снова показывает intra-group dependency-стрелки между видимыми задачами; обычные связи серые, нарушенные конкретные связи розово-красные, а sticky-left/task-bar layering остаётся кликабельным.
  - Follow-up: When a stable headed preview pass is available, add a visual smoke for `forward`, `backward detour`, and `split segments` dependency arrows so the seam is guarded not only by unit geometry tests.

- 2026-04-01
  - Task: Fix stale plannedDailyHours drift in daily and related report generators.
  - Decision: Added shared `buildTaskWindowMappedPlannedDailyHours` for frontend report generators, switched `periodReports` and `weeklyReports` to it, mirrored the same window-remap logic in backend `periodPlans`, and locked the behavior with regression tests.
  - Impact: Daily/weekly/cycle/team markdown reports now follow the current Gantt task window even when explicit planned profiles still store old date keys from earlier moves or scenario slots.
  - Follow-up: Если другие analytics/workload views начнут агрегировать explicit daily profiles по датам, переводить их на тот же window-remap seam, а не читать raw `plannedDailyHours` keys напрямую.
