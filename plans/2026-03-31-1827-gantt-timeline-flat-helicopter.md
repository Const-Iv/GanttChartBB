Название задачи: Переосмысление Ганта и Таймлайна: flat mode, dependency arrows, helicopter timeline
Тип задачи: behavior-change
Дата создания: 2026-03-31 18:27

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Добавить в модуль Ганта плоский режим leaf-задач, перевести вкладку Таймлайна в helicopter view по группам и эпикам и включить управляемый overlay стрелок зависимостей в Ганте.

Область:
- Persisted state для новых view-флагов.
- Новые/обновлённые helper-ы представления в `src/lib/gantt/*`.
- Интеграция новых режимов и dependency overlay в `src/app/page.tsx`.
- Unit-тесты для persisted state, flat/helicopter builder-ов и dependency overlay selection.
- QA-лог и оперативная память по результатам реализации.

Вне scope:
- WBS-коды, дополнительные outline-колонки и углубление иерархии.
- Изменение backend API, DTO, БД и модели `Task.dependencies`.
- Изменение логики расчёта критического пути.

Класс дефекта / системный риск:
- Разъезд представлений Ганта и Таймлайна при дублировании leaf-логики и отсутствие управляемого визуального слоя зависимостей в основном модуле планирования.

Инвариант:
- Плоский режим Ганта должен показывать тот же набор leaf-задач, что и прежний плоский таймлайн; helicopter timeline не должен раскрывать task-level шум; стрелки зависимостей должны рендериться только для видимых leaf-задач и не менять schedule/contracts.

Общий seam / точка системного исправления:
- `PersistedProjectViewState` + helper-ы `src/lib/gantt/*` + рендер/toolbar orchestration в `src/app/page.tsx`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина:
- Риск:
- План снятия долга:

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить новые persisted flags и view helper-ы для flat/helicopter режима.
- [x] Шаг 2: Интегрировать `gantt/grouped`, `gantt/flat`, `timeline/helicopter` и overlay зависимостей в `src/app/page.tsx`.
- [x] Шаг 3: Обновить unit-тесты и прогнать поэтапные deterministic-проверки.
- [x] Шаг 4: Обновить QA-лог, CODEX_MEMORY и финальный статус плана.

План QA:
Автоматические проверки:
- [x] Команда 1: `npm test -- src/lib/gantt/timelineView.test.ts src/lib/gantt/dependency-render.test.ts src/lib/projectViewState.test.ts --run`
- [x] Команда 2: `npm test -- src/lib/projectViewState.test.ts src/lib/gantt/dependency-render.test.ts src/lib/gantt/helicopterView.test.ts src/lib/gantt/timelineView.test.ts --run`
- [x] Команда 3: `npm run typecheck`
- [x] Команда 4: `npm run qa:agent`

Ручные проверки:
- [ ] Проверка 1: В Ганте переключить `Иерархия -> Плоский режим` и подтвердить совпадение leaf-набора с прежним flat behavior.
- [ ] Проверка 2: Во вкладке Таймлайн проверить helicopter view `Группа -> Эпик`, summary-progress и milestone markers.
- [ ] Проверка 3: Включить/выключить чекбокс `Зависимости` в обоих Gantt-режимах и проверить, что стрелки появляются/исчезают без сдвига layout.
- [ ] Проверка 4: Применить фильтры групп/сотрудников и проверить, что flat Gantt и dependency arrows используют только видимый набор.
- [ ] Проверка 5: Проверить независимость переключателей `Критический путь` и `Зависимости`.

Смежные варианты для регрессии:
- [ ] Вариант 1: Grouped Gantt со свёрнутыми ветками не рисует стрелки к невидимым leaf-задачам.
- [ ] Вариант 2: Flat Gantt сохраняет фильтрацию по группам/сотрудникам и hidden completed поведение.
- [ ] Вариант того же класса с другой формой входных данных: Helicopter timeline корректно работает на группе без эпиков или без leaf-задач.

Ожидаемые результаты:
- [x] Ожидание 1: Новые view flags корректно сохраняются/восстанавливаются из persisted view state.
- [x] Ожидание 2: Плоский режим Ганта и helicopter timeline используют разные builder-ы без дублирования бизнес-логики в рендере.
- [x] Ожидание 3: Стрелки зависимостей в Ганте появляются только по toggle и только для видимых leaf-задач.
- [x] Ожидание 4: Полный deterministic gate `npm run qa:agent` проходит либо падение явно классифицировано как baseline debt вне scope.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - Основная точка риска — большой orchestrator `src/app/page.tsx`, где легко смешать grouped/flat/helicopter-поведение.
  - Возможен baseline debt в полном `qa:agent`, не связанный с данным scope.
- Шаги отката:
  - Откатить изменения в `src/app/page.tsx`, `src/lib/gantt/*`, `src/lib/projectViewState.ts`, `src/lib/projectViewState.test.ts`, этом plan-файле, `Docs/qa-implementation-log.md`, `CODEX_MEMORY.md`.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-03-31 18:27

Лог выполнения:
- [x] Начато: 2026-03-31 18:27
- [x] Завершено: 2026-03-31 18:44

Результаты QA:
Автоматические проверки:
- Команда: `npm test -- src/lib/gantt/timelineView.test.ts src/lib/gantt/dependency-render.test.ts src/lib/projectViewState.test.ts --run`
  - Ожидалось: baseline по затронутым зонам проходит до кодовых изменений.
  - Факт: FAIL до старта тестов — отсутствовал `node_modules/vitest/vitest.mjs`; dependency recovery выполнен через `npm ci`, после recovery baseline PASS (`15/15`).
- Команда: `npm test -- src/lib/projectViewState.test.ts src/lib/gantt/dependency-render.test.ts src/lib/gantt/helicopterView.test.ts src/lib/gantt/timelineView.test.ts --run`
  - Ожидалось: seam-тесты новых view/helper-изменений проходят после реализации.
  - Факт: PASS (`4 files`, `21 tests`).
- Команда: `npm run typecheck`
  - Ожидалось: новые режимы/рендер не ломают типы.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: полный deterministic gate `lint -> typecheck -> tests -> build` проходит.
  - Факт: PASS (`lint PASS с warning-only baseline`, `typecheck PASS`, `tests PASS`, `build PASS`).

Ручные проверки:
- Проверка: preview endpoints
  - Ожидалось: локальный preview поднимается и frontend/backend URL отвечают.
  - Факт: PASS — frontend `http://localhost:3000/gant/` отвечает `200 OK`, backend health `http://localhost:4000/api/health` отвечает `{"ok":true}`.
- Проверка: интерактивный UI smoke по переключателям flat/helicopter/dependency overlay
  - Ожидалось: пользовательские переключатели визуально подтверждены в живом браузере.
  - Факт: SKIP в этой сессии — выполнены deterministic checks и HTTP preview reachability без интерактивного browser smoke.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: В рамках задачи новые mandatory-правила не добавлялись; проверка подтверждает, что обязательные правила не оставались только в `.cursorrules`.

Изменённые файлы:
- src/app/page.tsx
- src/lib/projectViewState.ts
- src/lib/projectViewState.test.ts
- src/lib/gantt/dependency-render.ts
- src/lib/gantt/dependency-render.test.ts
- src/lib/gantt/helicopterView.ts
- src/lib/gantt/helicopterView.test.ts
- plans/2026-03-31-1827-gantt-timeline-flat-helicopter.md
- Docs/qa-implementation-log.md
- CODEX_MEMORY.md
