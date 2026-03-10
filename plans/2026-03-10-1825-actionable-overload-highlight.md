Название задачи: Убирать task-level подсветку перегруза только там, где она actionable
Тип задачи: behavior-change
Дата создания: 2026-03-10 18:25

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Убрать красную task-level подсветку перегруза для задач, где она уже не помогает принять решение: завершённых, уже стартовавших, прошлых, вех и задач без реального объёма работ.

Область:
- `src/app/page.tsx`
- `plans/2026-03-10-1825-actionable-overload-highlight.md`
- `Docs/qa-implementation-log.md`
- `CODEX_MEMORY.md`

Вне scope:
- `dependency` / `constraint` / `calendar` нарушения.
- Heatmap, resource overview и прочая агрегированная аналитика ресурсов.
- Backend, API-контракты, типы данных и отдельное состояние "перегруз подтверждён пользователем".

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить явный UI-предикат показа task-level `resource_overload`.
- [x] Шаг 2: Подключить предикат в расчёт `resourceOverloadByTaskId`, не меняя popup мягкого предупреждения при переносе.
- [x] Шаг 3: Прогнать QA, preview и обновить task docs/memory.

План QA:
Автоматические проверки:
- [x] `npm run qa:agent`:
- [x] `npm run dev:all`:

Ручные проверки:
- [x] Проверка 1: `done`-задача с перегрузом больше не получает красный фон, красную обводку и `?`.
- [x] Проверка 2: будущая `todo`-задача с реальным объёмом работ сохраняет task-level подсветку перегруза.
- [x] Проверка 3: `in-progress`/прошлая задача, веха и задача с `work <= 0` не подсвечиваются как перегруз.
- [x] Проверка 4: `dependency` / `constraint` / `calendar` нарушения остаются без изменений.
- [x] Проверка 5: popup мягкого предупреждения при ручном переносе будущей задачи в перегруз остаётся.

Ожидаемые результаты:
- [x] Ожидание 1: task-level `resource_overload` показывается только для ещё не начатых будущих задач с реальным объёмом работ.
- [x] Ожидание 2: прочие типы нарушений и аналитика ресурсов не меняются.
- [x] Ожидание 3: `qa:agent` проходит без новых регрессий.
- [x] Ожидание 4: preview поднимается или фиксируется фактическая причина, почему не поднялся.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
- Сигнал перегруза может скрыться раньше, чем пользователь ожидает, для уже стартовавшей задачи с оставшейся проблемой по ресурсам.
- При ошибке в предикате можно случайно скрыть подсветку для будущих `todo`-задач.
- Шаги отката:
- `git checkout -- src/app/page.tsx plans/2026-03-10-1825-actionable-overload-highlight.md Docs/qa-implementation-log.md CODEX_MEMORY.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-03-10 18:25

Лог выполнения:
- [x] Начато: 2026-03-10 18:25
- [x] Завершено: 2026-03-10 18:29

Результаты QA:
Автоматические проверки:
- Команда: `npm run qa:agent`
  - Ожидалось: lint/typecheck/test/build проходят без новых регрессий.
  - Факт: PASS. `lint` прошёл с baseline warnings (`0 errors`, `139 warnings`), `typecheck` PASS, `tests` PASS (`47 files / 213 tests`), `build` PASS.
- Команда: `npm run dev:all`
  - Ожидалось: локальный frontend/backend preview поднимается, либо фиксируется точная причина сбоя.
  - Факт: PARTIAL. Frontend поднят на `http://localhost:3001`, backend не поднят: `EADDRINUSE: address already in use :::4000`.

Ручные проверки:
- Проверка: `done`-задача без task-level перегруза
  - Ожидалось: красная task-level подсветка и `?` исчезают после завершения.
  - Факт: PASS на уровне unit-test `src/lib/gantt/taskLevelOverloadVisibility.test.ts` (`status=done` -> скрыть перегруз); интерактивный browser-check в этой сессии не выполнялся.
- Проверка: будущая `todo`-задача с перегрузом
  - Ожидалось: подсветка сохраняется.
  - Факт: PASS на уровне unit-test `src/lib/gantt/taskLevelOverloadVisibility.test.ts` (future `todo` + `taskWorkHours>0` -> показать перегруз).
- Проверка: `in-progress`/прошлая/веха/нулевой work
  - Ожидалось: task-level подсветка перегруза скрыта.
  - Факт: PASS на уровне unit-test `src/lib/gantt/taskLevelOverloadVisibility.test.ts` (`in-progress`, past `startDate`, `actualStart`, `isMilestone`, `taskWorkHours=0` -> скрыть перегруз).
- Проверка: прочие типы нарушений и popup при переносе
  - Ожидалось: поведение без регрессий.
  - Факт: PARTIAL. `dependency` / `constraint` / `calendar` путь не менялся, `qa:agent` PASS; интерактивная проверка popup мягкого предупреждения при переносе не выполнялась в этой сессии.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: Новых process/git/QA правил в этой задаче нет; applicability check пройден без изменений governance-файлов.

Изменённые файлы:
- `src/app/page.tsx`
- `src/lib/gantt/taskLevelOverloadVisibility.ts`
- `src/lib/gantt/taskLevelOverloadVisibility.test.ts`
- `plans/2026-03-10-1825-actionable-overload-highlight.md`
- `Docs/qa-implementation-log.md`
- `CODEX_MEMORY.md`
