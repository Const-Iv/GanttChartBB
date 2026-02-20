Название задачи: FS same-day зависимости с проверкой загрузки и единым индикатором риска
Тип задачи: behavior-change
Дата создания: 2026-02-20 15:48

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Разрешить для FS-зависимости старт successor в тот же день при lag=0.
- Считать lag>0 от дня завершения predecessor.
- Сохранить мягкое предупреждение о перегрузке при ручном переносе.
- Показывать единый индикатор риска `?` и детализированные тексты нарушений.

Область:
- `src/lib/schedule/*` (FS-правила и CPM forward/backward).
- `src/app/page.tsx` (валидация ручного переноса, overload-предупреждение, UI индикатор/текст).
- `src/lib/scenarios/*` (аудит соответствия и тестовое закрепление).
- `src/lib/**/*.test.ts` (новые и обновленные тесты).
- `Docs/qa-implementation-log.md`, `CODEX_MEMORY.md`.

Вне scope:
- Изменение backend API/DTO.
- Изменение формата типов `Task`, `Dependency`, `TaskViolation`.
- Внедрение почасового таймлайна вместо текущей дневной модели загрузки.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Создать и утвердить план реализации.
- [x] Шаг 2: Вынести FS-правило в helper и подключить в рабочем Gantt.
- [x] Шаг 3: Синхронизировать CPM (forward/backward) под новую FS-семантику.
- [x] Шаг 4: Обновить риск-индикатор и тексты нарушений в UI.
- [x] Шаг 5: Провести аудит сценарного блока и добавить регрессионные тесты.
- [x] Шаг 6: Прогнать QA (`npm test ...`, `npm run qa:agent`), зафиксировать лог и обновить память.

План QA:
Автоматические проверки:
- [x] `npm test -- --run src/lib/schedule/dependencyRules.test.ts src/lib/schedule/calculateSchedule.dependency.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/validateSchedule.test.ts`
- [x] `npm run qa:agent`

Ручные проверки:
- [ ] Перенос задачи на день завершения predecessor при FS lag=0 (хватает часов) — без блокировки.
- [ ] Перенос при FS lag=0 (не хватает часов) — мягкое предупреждение + подтверждение + красная подсветка + `?`.
- [ ] Проверка lag=1: successor стартует на следующий рабочий день после дня завершения predecessor.
- [ ] Проверка переноса на выходной: перенос возможен, нарушение видно в списке.

Ожидаемые результаты:
- [x] FS lag=0 допускает same-day старт.
- [x] FS lag>0 считается от дня завершения predecessor.
- [x] Иконка риска всегда `?`.
- [x] Текст перегрузки содержит конкретику нужно/доступно по ресурсам.
- [x] `npm run qa:agent` выполнен и результат зафиксирован в QA-логе.

Риски / Откат:
- Риски:
  - Регрессии в backward pass CPM (float/critical path).
  - Изменение видимости рисков для задач с только `resource_overload`.
- Шаги отката:
  - `git checkout -- src/app/page.tsx src/lib/schedule/calculateSchedule.ts src/lib/schedule/dependencyRules.ts src/lib/schedule/dependencyRules.test.ts src/lib/schedule/calculateSchedule.dependency.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/validateSchedule.test.ts Docs/qa-implementation-log.md CODEX_MEMORY.md plans/2026-02-20-1548-fs-same-day-dependency.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь (сообщение "PLEASE IMPLEMENT THIS PLAN")
Подтверждено в: 2026-02-20 15:47

Лог выполнения:
- [x] Начато: 2026-02-20 15:48
- [x] Завершено: 2026-02-20 15:55

Результаты QA:
Автоматические проверки:
- Команда: `npm test -- --run src/lib/schedule/dependencyRules.test.ts src/lib/schedule/calculateSchedule.dependency.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/validateSchedule.test.ts`
  - Ожидалось: Все указанные тесты проходят.
  - Факт: PASS (16/16 тестов).
- Команда: `npm run typecheck`
  - Ожидалось: Проект компилируется без ошибок типов.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: Детерминированный gate выполнен; статус задокументирован.
  - Факт: FAIL на baseline lint debt репозитория (53 errors, 138 warnings), не связано с текущими изменениями.

Ручные проверки:
- Проверка: same-day FS и предупреждения перегрузки
  - Ожидалось: Поведение соответствует требованиям.
  - Факт: Не выполнено в рамках CLI-сессии (нет браузерной ручной проверки).

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: В данной задаче mandatory-правила не менялись; проверено, что изменений governance не вносилось только в `.cursorrules`.

Изменённые файлы:
- plans/2026-02-20-1548-fs-same-day-dependency.md
- src/lib/schedule/dependencyRules.ts
- src/lib/schedule/dependencyRules.test.ts
- src/lib/schedule/calculateSchedule.ts
- src/lib/schedule/calculateSchedule.dependency.test.ts
- src/app/page.tsx
- src/lib/scenarios/calculateResourceBasedSchedule.test.ts
- src/lib/scenarios/validateSchedule.test.ts
- Docs/qa-implementation-log.md
- CODEX_MEMORY.md
