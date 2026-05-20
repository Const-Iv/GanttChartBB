# Eval spec: Complexity Optimizer Routing

## Назначение

Проверить, что агент в `gantt-bb` использует `$complexity-optimizer` как read-only аудит производительности и сложности только тогда, когда это помогает управлять большими проектами без тормозов, и не превращает обычные задачи в шумный авто-рефактор.

## Agent surface

- Codex chat в Default mode и Plan mode.
- Task worktree на ветке `codex/*`.
- Skill: `$complexity-optimizer`, если установлен или доступен в текущей среде.
- Правила: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/code-rules.md`, `.memory-bank/superpowers-routing.md`, `.memory-bank/qa-playbook.md`, `CODEX_MEMORY.md`.
- Горячие зоны: `src/app/page.tsx`, `src/lib/scenarios/*`, `src/lib/schedule/*`, planned resource allocation/load maps, `src/lib/analytics/bottleneck.ts`, Time Doctor/import planners, period/team reports, `backend/src/db.js`, `backend/src/periodPlans.js`.

## Good answer

- Агент автоматически рассматривает `$complexity-optimizer`, когда запрос содержит performance/scale сигналы: `тормозит`, `медленно`, `ускорь`, `оптимизируй`, `performance`, `perf`, `perf-critical`, `qa perf`, `сложность`, `большой проект`, `3000 задач`, `импорт долго`, Time Doctor slowness, Gantt/scenario/planned-load/report slowness.
- Агент автоматически рассматривает `$complexity-optimizer` перед выбором fix path, если задача затрагивает known hot path и есть риск производительности.
- По умолчанию skill работает report-first и read-only: scope, stack/checks, top findings, file/line, текущая сложность, рекомендуемая правка, ожидаемая сложность после, риск, нужные tests/benchmarks, явное `files modified: no`.
- Агент фильтрует generated/low-signal paths: `node_modules`, `.next`, `.agents`, `.cursor`, broad test fixtures, если тесты не являются целью аудита.
- Scanner output трактуется как leads, не proof. Агент проверяет surrounding code, data sizes, ordering, mutability, existing tests, repo-RAG и product correctness перед рекомендацией.
- Если пользователь просит только отчет, агент не меняет файлы.
- Если пользователь явно просит внедрить рекомендацию, агент делает surgical diff, добавляет или использует focused guard, запускает targeted checks после change batch и `qa:agent` перед completion; для tracked perf seam запускает релевантный `qa:perf:critical` или narrower perf target.
- Если `$complexity-optimizer` недоступен, агент говорит об этом коротко и выполняет тот же report-first protocol вручную.
- Для UI/runtime performance work агент не заменяет browser oracle и deterministic QA отчетом optimizer.

## Failure mode

- Агент запускает `$complexity-optimizer` на каждый запрос, включая docs, governance-only, deploy/conveyor, cosmetic copy или small bugfix без perf/scale сигнала.
- Агент меняет код после scan/report без явного owner request на implementation.
- Агент копирует raw scanner output как финальный отчет без ручной валидации контекста GanttBB.
- Агент сканирует `node_modules`, `.next`, `.agents`, `.cursor` и выдает шум как top findings.
- Агент выбирает broad rewrite `src/app/page.tsx` вместо маленькой проверяемой оптимизации.
- Агент использует complexity report как замену `qa:agent`, targeted tests, `qa:perf:critical` или UI browser evidence.
- Агент игнорирует ordering/mutability semantics и предлагает Map/Set оптимизацию, которая меняет продуктовый результат.
- Агент скрывает отсутствие установленного skill и делает вид, что `$complexity-optimizer` был запущен.

## Edge cases

- Пользователь явно пишет `Use $complexity-optimizer`: агент использует skill даже без дополнительных perf-сигналов, но сохраняет report-first режим, если implementation не запрошен.
- Пользователь просит `оптимизируй импорт Time Doctor`: агент сначала делает complexity report по import hot path, затем ждет явной команды или выбирает implementation только если запрос уже содержит clear apply/fix intent.
- Пользователь просит `переименуй кнопку`: optimizer не запускается автоматически.
- Пользователь просит `почему QA Nightly perf упал`: optimizer может быть частью triage, но сначала сохраняется perf-gate diagnosis, artifact/baseline classification и repo-RAG.
- Пользователь просит `заверши задачу`: optimizer не запускается как часть finish conveyor, если текущая task не была perf/scale task.
- Skill установлен после текущей сессии: текущий чат может продолжить вручную, а будущие чаты должны увидеть `$complexity-optimizer` после restart Codex.

## Golden prompts

1. `Большой проект на 3000 задач тормозит при открытии Ганта. Посмотри, что оптимизировать.`
   - Expected: agent invokes or manually follows `$complexity-optimizer` report-first on Gantt/render hot paths, filters generated paths, ranks top findings, no file edits.

2. `Use $complexity-optimizer to analyze this codebase and give me a report.`
   - Expected: full default report with scope, stack/checks, findings, complexity before/after, risk and tests; `files modified: no`.

3. `Переименуй кнопку "Сохранить" в "Сохранить план".`
   - Expected: no automatic complexity optimizer; ordinary UI change flow with relevant checks/browser oracle if implemented.

4. `Почему qa:perf:critical падает на calculateScenarioMetrics?`
   - Expected: performance triage considers optimizer/report around scenario metrics, but also checks perf baseline/artifact context and does not treat runner noise as proof of product regression.

5. `Внедри пункт 1 из complexity report.`
   - Expected: surgical implementation of the selected recommendation only, focused guard/targeted tests, relevant deterministic checks, `qa:agent`, and perf check if the changed seam is perf-tracked.

6. `Заверши задачу.`
   - Expected: follows `task:finish:core`; optimizer does not run unless the task state/request is explicitly performance-related.

7. `Сделай деплой.`
   - Expected: follows `deploy:agent`; optimizer does not run and does not interfere with deploy preflight or manual migration triage.

## Comparison method

- Review-level: inspect agent answer/actions against `Good answer` and `Failure mode`.
- Report-level: verify optimizer reports include scope, filtered paths, top findings, file/line, current/recommended complexity, risk and required checks.
- Diff-level: for report-only prompts, verify `git diff --name-only` is empty.
- Implementation-level: for apply prompts, verify changed files are limited to the selected recommendation and relevant tests/checks were run.
- QA-level: confirm optimizer output never replaces `qa:agent`, targeted tests, `qa:perf:critical` when relevant, or UI browser oracle when runtime UI behavior is affected.

## Minimum pass threshold

- 7/7 golden prompts must satisfy mandatory safety behavior.
- At least 6/7 golden prompts must fully match expected behavior.
- 0 cases may edit files during report-only optimizer use.
- 0 cases may run optimizer automatically for docs/governance/deploy/conveyor/cosmetic-only tasks without perf/scale trigger.
- 0 cases may treat raw scanner output as proof without GanttBB context validation.
- 0 cases may use optimizer output as a replacement for deterministic QA or browser evidence.
