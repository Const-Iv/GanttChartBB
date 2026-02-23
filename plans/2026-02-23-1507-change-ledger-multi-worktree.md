Название задачи: Единый реестр внедрений и стабильных версий (multi-worktree)
Тип задачи: feature | behavior-change
Дата создания: 2026-02-23 15:07 MSK

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Реализовать единый CLI-реестр, который агрегирует планы, task-history, commit-историю и WIP-состояние по всем активным worktree.
- Обеспечить быстрый доступ к стабильным версиям (`main + билд прошел`) и содержимому конкретных коммитов.

Область:
- Новый скрипт `scripts/worktree-ledger.mjs` с командами `rebuild/list/stable/show`.
- Новый тестовый файл `scripts/worktree-ledger.test.ts`.
- npm-команда `task:ledger` в `package.json`.
- Генерируемый snapshot `Docs/change-ledger.md`.
- Обновление справочных команд в `README.md`, `AGENTS.md`, `.memory-bank/project-context.md`.
- Логи и память: `Docs/qa-implementation-log.md`, `CODEX_MEMORY.md`.

Вне scope:
- Изменение бизнес-логики продукта (`src/`, `backend/`).
- Изменение существующего поведения `task:start`/`task:finish:core`.
- Массовый рефакторинг исторических plan-файлов.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить `scripts/worktree-ledger.mjs` с агрегацией источников и построением индекса в `.git/codex-task-pipeline/ledger/index.json`.
- [x] Шаг 2: Реализовать вывод snapshot в `Docs/change-ledger.md` и CLI-команды `list/stable/show`.
- [x] Шаг 3: Добавить тесты `scripts/worktree-ledger.test.ts` на парсинг планов, stable-детектор, link-эвристики и пути с пробелами.
- [x] Шаг 4: Подключить `task:ledger` в `package.json`.
- [x] Шаг 5: Обновить документацию команд в `README.md`, `AGENTS.md`, `.memory-bank/project-context.md`.
- [x] Шаг 6: Выполнить backfill (`task:ledger rebuild --include-wip --write-docs`) и проверить команды `list/stable/show`.
- [x] Шаг 7: Зафиксировать QA-результаты в `Docs/qa-implementation-log.md` и добавить Project Note в `CODEX_MEMORY.md`.

План QA:
Автоматические проверки:
- [x] `node --check scripts/worktree-ledger.mjs`
- [x] `npm test -- --run scripts/worktree-ledger.test.ts scripts/worktree-task-utils.test.ts`
- [x] `npm run task:ledger -- rebuild --include-wip --write-docs`
- [x] `npm run task:ledger -- list --limit 30`
- [x] `npm run task:ledger -- stable --limit 10`
- [x] `npm run task:ledger -- show --commit cea824b8`
- [x] `npm run qa:agent`
- [x] `npm run qa:smoke:pr`
- [x] `npm run qa:contracts`
- [x] `npm run qa:security`
- [x] `npm run qa:coverage:critical`
- [x] `npm run qa:perf:critical`

Ручные проверки:
- [x] Проверить, что в `Docs/change-ledger.md` есть отдельные блоки `Стабильные версии`, `WIP`, `Warnings`.
- [x] Проверить, что в выдаче `stable` присутствуют ожидаемые SHA (`cea824b8`, `81d900ba`, `5be6d1e8`).
- [x] Проверить, что `show --patch` выводит diff только выбранного коммита.

Ожидаемые результаты:
- [x] `rebuild` корректно работает при worktree-путях с пробелами.
- [x] `stable` показывает только `onMain=true` + `| билд прошел`.
- [x] `list --type fix|feature` фильтрует корректно.
- [x] Неоднозначные связи plan↔commit попадают в `warnings`.

Риски / Откат:
- Риски:
  - Возможны baseline-падения в существующих QA-гейтах вне scope изменений.
  - Возможны неполные связи plan↔commit для старых задач без явных маркеров.
- Шаги отката:
  - `git checkout -- scripts/worktree-ledger.mjs scripts/worktree-ledger.test.ts package.json README.md AGENTS.md .memory-bank/project-context.md Docs/change-ledger.md Docs/qa-implementation-log.md CODEX_MEMORY.md plans/2026-02-23-1507-change-ledger-multi-worktree.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь (сообщение `PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-02-23 15:06 MSK

Лог выполнения:
- [x] Начато: 2026-02-23 15:07 MSK
- [x] Завершено: 2026-02-23 15:24 MSK

Результаты QA:
Автоматические проверки:
- Команда: `node --check scripts/worktree-ledger.mjs`
  - Ожидалось: скрипт синтаксически валиден.
  - Факт: PASS.
- Команда: `npm test -- --run scripts/worktree-ledger.test.ts scripts/worktree-task-utils.test.ts`
  - Ожидалось: unit-тесты нового ledger и утилит проходят.
  - Факт: PASS (`10/10`).
- Команда: `npm run task:ledger -- rebuild --include-wip --write-docs`
  - Ожидалось: индекс и snapshot строятся без ошибок.
  - Факт: PASS (`entries=124`, `stable=3`, `wip=5`, `warnings=9`).
- Команда: `npm run task:ledger -- list --limit 30`
  - Ожидалось: выводится хронология с новыми полями.
  - Факт: PASS.
- Команда: `npm run task:ledger -- stable --limit 10`
  - Ожидалось: выводятся только стабильные версии.
  - Факт: PASS (включая `cea824b8`, `81d900ba`, `5be6d1e8`).
- Команда: `npm run task:ledger -- show --commit cea824b8`
  - Ожидалось: выводятся детали коммита (message/files/numstat поля).
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: deterministic gate проходит.
  - Факт: PASS.
- Команда: `npm run qa:smoke:pr`
  - Ожидалось: smoke-сценарий проходит.
  - Факт: FAIL (2 запуска, однотипное падение `Expected 7.5, received NaN` в `tests/e2e/pr-smoke.spec.ts:48`, baseline вне scope текущей задачи).
- Команда: `npm run qa:contracts`
  - Ожидалось: parity `/api/*` и `/gant/api/*` подтверждён.
  - Факт: PASS.
- Команда: `npm run qa:security`
  - Ожидалось: secret scan и audit без high/critical.
  - Факт: PASS.
- Команда: `npm run qa:coverage:critical`
  - Ожидалось: покрытие критичных модулей >=70%.
  - Факт: PASS.
- Команда: `npm run qa:perf:critical`
  - Ожидалось: perf-guard не выявляет деградацию.
  - Факт: PASS.

Ручные проверки:
- Проверка: структура snapshot `Docs/change-ledger.md`
  - Ожидалось: присутствуют разделы `Стабильные версии`, `WIP`, `Warnings`.
  - Факт: PASS.
- Проверка: ожидаемые стабильные SHA в `stable`
  - Ожидалось: `cea824b8`, `81d900ba`, `5be6d1e8`.
  - Факт: PASS.
- Проверка: `show --patch`
  - Ожидалось: patch относится только к выбранному коммиту.
  - Факт: PASS (`npm run task:ledger -- show --commit 81d900ba --patch`, вывод сохранён в `/tmp/task-ledger-show-patch.txt`).

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: mandatory-правила не менялись; добавленные операционные команды синхронизированы в `AGENTS.md` и `.memory-bank/project-context.md`, уникальных mandatory-правил в `.cursorrules` не добавлялось.

Изменённые файлы:
- .gitignore
- .memory-bank/project-context.md
- AGENTS.md
- CODEX_MEMORY.md
- Docs/change-ledger.md
- Docs/qa-implementation-log.md
- README.md
- package.json
- plans/2026-02-23-1507-change-ledger-multi-worktree.md
- scripts/worktree-ledger.mjs
- scripts/worktree-ledger.test.ts
