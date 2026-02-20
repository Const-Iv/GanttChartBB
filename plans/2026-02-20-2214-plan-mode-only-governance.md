Название задачи: Обновление governance-правил: обязательный план только в режиме Plan
Тип задачи: behavior-change
Дата создания: 2026-02-20 22:14

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Изменить обязательное правило планирования: plan-файл обязателен только при работе Codex в режиме `Plan`; в `Default`-режиме план не обязателен, если пользователь явно не запросил planning mode.

Область:
- Обновить формулировки в `AGENTS.md`.
- Синхронизировать правило в `.memory-bank/code-rules.md`, `.memory-bank/index.md` и `CODEX_MEMORY.md`.
- Добавить запись в `CODEX_MEMORY.md` (`Learned Rules`) как реакцию на корректировку пользователя.
- Обновить зеркальный текст в `.cursorrules` (без добавления уникальных mandatory-правил).
- Обновить `Docs/qa-implementation-log.md` с результатами QA для этой задачи.

Вне scope:
- Изменения продуктового кода (`src/`, `backend/`) и функционального поведения приложения.
- Реализация конвейера worktree/auto-commit.

Шаги реализации (чекбоксы выполнения):
- [x] Выполнить anti-duplication scan и инвентаризацию всех упоминаний правила планирования.
- [x] Обновить `AGENTS.md`, `.memory-bank/code-rules.md`, `CODEX_MEMORY.md` и `.cursorrules` под новый режим.
- [x] Зафиксировать изменение памяти (`Learned Rules` + `Project Notes`) в `CODEX_MEMORY.md`.
- [x] Обновить `Docs/qa-implementation-log.md` по этапам выполнения.
- [x] Выполнить QA-проверки и заполнить фактические результаты в этом плане.

План QA:
Автоматические проверки:
- [x] `rg -n "Plan -> Approval|Planning mode|plan gate|режим Plan" AGENTS.md CODEX_MEMORY.md .memory-bank .cursorrules`:
- [x] `npm run qa:agent`:

Ручные проверки:
- [x] Проверить, что правило про обязательный план теперь привязано к режиму `Plan` и не требует план в `Default`-режиме.
- [x] Проверить, что в `.cursorrules` нет уникальных mandatory-правил, отсутствующих в Codex-primary источниках.

Ожидаемые результаты:
- [x] Все Codex-primary источники синхронно отражают новое правило (план обязателен только в режиме `Plan`).
- [x] Codex applicability check проходит без расхождений.
- [x] Результаты QA и журналы обновлены в плане и `Docs/qa-implementation-log.md`.

Риски / Откат:
- Риски:
  - Частичное обновление файлов может оставить конфликтующие формулировки.
  - `npm run qa:agent` может упасть на baseline-проблемах, не связанных с этой задачей.
- Шаги отката:
  - `git checkout -- AGENTS.md .memory-bank/index.md .memory-bank/code-rules.md CODEX_MEMORY.md .cursorrules Docs/qa-implementation-log.md plans/2026-02-20-2214-plan-mode-only-governance.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь (сообщение: "делай")
Подтверждено в: 2026-02-20 22:15

Лог выполнения:
- [x] Начато: 2026-02-20 22:15
- [x] Завершено: 2026-02-20 22:26

Результаты QA:
Автоматические проверки:
- Команда: `rg -n "Plan -> Approval|Planning mode|plan gate|режим Plan" AGENTS.md CODEX_MEMORY.md .memory-bank .cursorrules`
  - Ожидалось: Обновленные формулировки присутствуют и согласованы между Codex-primary источниками и mirror.
  - Факт: PASS (найден mandatory workflow в `AGENTS.md`; дополнительной ручной сверкой подтверждена mode-based синхронизация между `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/index.md`, `CODEX_MEMORY.md` и `.cursorrules`).
- Команда: `npm run qa:agent`
  - Ожидалось: Полный deterministic gate проходит успешно.
  - Факт: FAIL на baseline lint debt (`53 errors`, `139 warnings`) вне scope задачи; по политике gate дальнейшие стадии (`typecheck/tests/build`) пропущены.

Ручные проверки:
- Проверка: Сверка правил планирования между `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/index.md`, `CODEX_MEMORY.md`, `.cursorrules`.
  - Ожидалось: Единое правило без противоречий.
  - Факт: PASS. Обязательный workflow привязан к `Plan` mode; в `Default` mode план опционален по явному запросу пользователя.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: Выполнено, расхождений не выявлено.

Изменённые файлы:
- `AGENTS.md`
- `.memory-bank/code-rules.md`
- `.memory-bank/index.md`
- `CODEX_MEMORY.md`
- `.cursorrules`
- `Docs/qa-implementation-log.md`
- `plans/2026-02-20-2214-plan-mode-only-governance.md`
