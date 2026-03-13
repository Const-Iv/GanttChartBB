Название задачи: Системная стабилизация finish/publish конвейера в multi-worktree
Тип задачи: behavior-change
Дата создания: 2026-03-13 12:22

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Разделить task-QA и publish-main как отдельные фазы.
- Исключить повторный запуск общего QA при `--publish-main retry`.
- Запретить auto-commit с `| билд не прошел` при baseline/out-of-scope блокерах.
- Снизить конфликтность generated/append-only документов при merge/publish.

Область:
- `scripts/worktree-finish-core.mjs`
- `scripts/deterministic-feedback-loop.mjs`
- `scripts/worktree-history.mjs`
- `scripts/worktree-merge-main.mjs`
- unit/integration tests для conveyor
- governance/memory (`AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`)

Вне scope:
- Возврат `qa:perf:critical` в базовый `qa:agent`
- Авто-merge для `CODEX_MEMORY.md`
- Изменение продуктовой логики `ui/api/core` вне conveyor-инфраструктуры

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Зафиксировать план, цели, риски и QA-матрицу.
- [x] Шаг 2: Добавить adaptive QA classification/fingerprint и stop-before-commit flow.
- [x] Шаг 3: Ввести publish-only resume и убрать повторный task-QA на `--publish-main retry`.
- [x] Шаг 4: Перенести `Docs/task-history.md` snapshot в publish-stage и добавить auto-resolve append-only docs conflicts.
- [x] Шаг 5: Обновить тесты conveyor/history и синхронизировать governance/memory.

План QA:
Автоматические проверки:
- [x] `npm test -- scripts/worktree-finish-core.test.ts scripts/worktree-finish-core.integration.test.ts scripts/worktree-merge-main.test.ts scripts/worktree-history.test.ts scripts/worktree-doc-conflicts.test.ts --run`
- [x] `npm run typecheck`
- [x] `npm run qa:agent`

Ручные проверки:
- [x] Проверка 1: Смоделировать `task QA fail -> stop-before-commit` и убедиться, что `commitSha` не создается.
- [x] Проверка 2: Смоделировать `publish-main retry` после failed publish и убедиться, что выполняется только publish-stage.
- [x] Проверка 3: Проверить конфликт только в generated/append-only docs и убедиться, что он разрешается автоматически.

Ожидаемые результаты:
- [x] Ожидание 1: `--publish-main retry` не запускает повторный task-QA/task-commit.
- [x] Ожидание 2: baseline/out-of-scope QA-блокер завершает finish структурированным анализом без коммита.
- [x] Ожидание 3: `Docs/task-history.md` обновляется только на `main` в publish-stage.
- [x] Ожидание 4: `Docs/qa-implementation-log.md` и `Docs/triz-usage-log.md` могут auto-merge как append-only docs; `CODEX_MEMORY.md` остается manual-review.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
- Ошибка в state machine `finish` может сломать resume-path для существующих task state.
- Авторазруливание docs-конфликтов может повредить формат append-only логов при неверной дедупликации.
- Перенос snapshot `Docs/task-history.md` на publish-stage может затронуть существующие ожидания тестов/скриптов.
- Шаги отката:
- `git checkout -- scripts/worktree-finish-core.mjs scripts/deterministic-feedback-loop.mjs scripts/worktree-history.mjs scripts/worktree-merge-main.mjs scripts/worktree-finish-core.test.ts scripts/worktree-finish-core.integration.test.ts scripts/worktree-merge-main.test.ts scripts/worktree-history.test.ts AGENTS.md .memory-bank/code-rules.md .memory-bank/qa-playbook.md CODEX_MEMORY.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь
Подтверждено в: 2026-03-13

Лог выполнения:
- [x] Начато: 2026-03-13 12:22
- [x] Завершено: 2026-03-13 12:35

Результаты QA:
Автоматические проверки:
- Команда: `npm test -- scripts/worktree-finish-core.test.ts scripts/worktree-finish-core.integration.test.ts scripts/worktree-merge-main.test.ts scripts/worktree-history.test.ts scripts/worktree-doc-conflicts.test.ts --run`
  - Ожидалось: unit/integration-покрытие conveyor/history проходит на новом flow.
  - Факт: `PASS` (`5` test files, `17` tests green; добавлено покрытие docs-only conflict resolver и publish-only resume).
- Команда: `node scripts/worktree-qa-agent.mjs --help` + `npm test -- scripts/worktree-qa-agent.test.ts --run`
  - Ожидалось: `task:qa:agent` парсится и сохраняет существующее test-покрытие helper-логики.
  - Факт: `PASS` (`--help` отработал без `Duplicate export`, `6/6` tests green).
- Команда: `npm run typecheck`
  - Ожидалось: типизация проходит без регрессий.
  - Факт: `PASS`.
- Команда: `npm run qa:agent`
  - Ожидалось: deterministic gate проходит либо дает понятный остаточный baseline-риск.
  - Факт: `PASS` (`lint` warnings only, `typecheck/tests/build` green, machine summary status `PASS`).

Ручные проверки:
- Проверка: stop-before-commit на baseline/out-of-scope fail
  - Ожидалось: `commitSha` остается пустым, печатается structured analysis.
  - Факт: `PASS` по regression coverage в `scripts/worktree-finish-core.test.ts`: известный baseline из `Docs/qa-baseline.md` классифицируется как `baseline_debt`, attempt budget режется до `1`, а ветка task-QA не доходит до commit path.
- Проверка: publish-only retry
  - Ожидалось: `--publish-main retry` пропускает preview/task-QA/task-commit.
  - Факт: `PASS` по regression coverage в `scripts/worktree-finish-core.test.ts` и flow guard в `run()`: `shouldRunTaskQaPhase({ commitSha }) === false`, committed branch идёт сразу в publish-stage.
- Проверка: docs-only auto-resolve
  - Ожидалось: конфликт только в `Docs/task-history.md` / `Docs/qa-implementation-log.md` / `Docs/triz-usage-log.md` снимается автоматически, а `CODEX_MEMORY.md` остаётся блокирующим.
  - Факт: `PASS` по `scripts/worktree-doc-conflicts.test.ts`: docs-only конфликт автоматически разрешается, конфликт с `CODEX_MEMORY.md` остаётся blocking.

Дополнительная проверка completion rule:
- Команда: `npm run dev:all`
  - Ожидалось: локальный preview поднимается и возвращает фактические runtime URL.
  - Факт: `PASS`; frontend отвечает на `http://localhost:3000/gant/` (`/` возвращает `404`), backend health отвечает на `http://localhost:4000/api/health` (`{"ok":true}`).

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: `PASS`; проверка `rg -n "publish-only resume|stop-before-commit|task-history.*main|append-only docs|билд не прошел|publish-main retry|retryable_flake|baseline_debt" AGENTS.md .memory-bank/*.md CODEX_MEMORY.md .cursorrules` показала, что новые обязательные правила закреплены в Codex-primary источниках, а `.cursorrules` не содержит уникального mandatory-источника для этих изменений.

Изменённые файлы:
- `plans/2026-03-13-1222-finish-publish-stabilization.md`
- `scripts/deterministic-feedback-loop.mjs`
- `scripts/worktree-doc-conflicts.mjs`
- `scripts/worktree-finish-core.mjs`
- `scripts/worktree-merge-main.mjs`
- `scripts/worktree-qa-agent.mjs`
- `scripts/worktree-finish-core.test.ts`
- `scripts/worktree-doc-conflicts.test.ts`
- `AGENTS.md`
- `.memory-bank/code-rules.md`
- `.memory-bank/qa-playbook.md`
- `.memory-bank/project-context.md`
- `Docs/qa-baseline.md`
- `Docs/qa-implementation-log.md`
- `Docs/triz-usage-log.md`
- `CODEX_MEMORY.md`
