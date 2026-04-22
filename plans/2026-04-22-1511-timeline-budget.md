Название задачи: Бюджетные затраты в таймлайне
Тип задачи: feature
Дата создания: 2026-04-22 15:11

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

User Story:
- Как руководитель, я хочу на вкладке Таймлайн видеть плановые затраты по выбранным периодам, чтобы быстрее решать, какой проект делать.

Job Story:
- Когда я переключаю таймлайн на недели, циклы или кварталы, я хочу видеть план бюджета по колонкам периода, чтобы оценивать проект без перехода в аналитику или бюджетную вкладку.

JTBD:
- Ситуация: руководитель смотрит helicopter timeline и выбирает периодный масштаб.
- Прогресс, который нужен пользователю: сразу понять плановую стоимость проекта, групп, эпиков и сервисов в выбранном периоде.
- Ожидаемый результат: Таймлайн показывает плановые затраты в периодных колонках, а Гант остается без бюджетных подписей.
- Критерий успеха: в Таймлайне на масштабе Циклы/Кварталы видны total проекта, суммы по группам/эпикам и отдельная строка сервисов; в Ганте этих элементов нет.

Цель:
- Добавить timeline-only отображение плановых затрат по бюджетам без API/DB изменений.

Область:
- Core helper для расчета budget model по периодам.
- Timeline helicopter UI в `src/app/page.tsx`.
- Unit-тесты helper-а и targeted regression checks.

Вне scope:
- Изменение backend/API/DB контрактов.
- Изменение вкладки Гант.
- Plan/fact, fact/actual и выбранные plan baselines.
- Размазывание сервисов по группам или эпикам.

Класс дефекта / системный риск:
- Cross-view leakage: бюджетные подписи могут случайно попасть в Гант из-за общего контейнера timeline/gantt.
- Calculation drift: бюджетные суммы могут разойтись с уже существующим periodReports расчетом.

Инвариант:
- Плановые затраты таймлайна должны считаться из текущего project snapshot по тем же источникам, что periodReports: плановые часы задач, ставки сотрудников и `serviceExpenses.kind === "plan"`.

Общий seam / точка системного исправления:
- Новый `src/lib/gantt/timelineBudget.ts` как thin layer над `buildPeriodPlanReport` и task hierarchy.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина: -
- Риск: -
- План снятия долга: -

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Снять targeted baseline по periodReports/helicopter тестам.
- [x] Шаг 2: Добавить helper `timelineBudget` и unit-тесты.
- [x] Шаг 3: Подключить timeline-only budget labels и service row в `src/app/page.tsx`.
- [x] Шаг 4: Выполнить targeted checks, typecheck, full task QA и browser smoke.
- [x] Шаг 5: Записать QA-факты, итоговый статус и changed files.

План для агента (только если без технического контекста реализация будет неоднозначной):
- Контекст реализации: `buildPeriodPlanReport` уже считает labor/service totals по `PeriodReportRange`; `buildTimelineHelicopterRows` строит строки групп/эпиков; `timelineColumns` имеет period columns для `week/cycle/quarter`.
- Порядок действий: сначала расчетная модель и тесты, затем UI labels, затем проверка отсутствия labels в Ганте.
- Технические ограничения: показывать бюджет только при `activeTab === "timeline"` и `ganttTimelineScale !== "day"`; не мутировать project snapshot; не использовать фактические часы.

План QA:
Автоматические проверки:
- [x] `npm run task:test -- --run src/lib/reports/periodReports.test.ts src/lib/gantt/helicopterView.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] `npm run task:test -- --run src/lib/gantt/timelineBudget.test.ts src/lib/reports/periodReports.test.ts src/lib/gantt/helicopterView.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] `npm run typecheck`
- [x] `npm run task:qa:agent`

Ручные проверки:
- [x] На preview открыть `?tab=timeline`, переключить Циклы и Кварталы, проверить budget labels в header, group/epic rows и строку сервисов.
- [x] На preview открыть `?tab=gantt`, проверить отсутствие budget labels.
- [x] Проверить, что budget text не перекрывает bar/header на desktop viewport.

Смежные варианты для регрессии:
- [x] Вариант 1: период с labor + services показывает total проекта и отдельную service row.
- [x] Вариант 2: группа и эпик получают только сумму своих leaf-задач.
- [x] Вариант того же класса с другой формой входных данных: задачи без назначенного сотрудника дают 0 labor cost, сервисы не размазываются по группам.

Ожидаемые результаты:
- [x] Timeline period headers показывают project total budget.
- [x] Group/epic rows показывают compact budget badge по period column.
- [x] Service row видна только в Таймлайне и только если есть плановые сервисы.
- [x] Вкладка Гант не получает budget labels.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски: визуальная плотность header/row badges, повторный расчет periodReports для нескольких колонок, случайный UI-leak в Гант.
- Шаги отката: revert `src/lib/gantt/timelineBudget.ts`, `src/lib/gantt/timelineBudget.test.ts`, timeline budget diff в `src/app/page.tsx` и этот plan-файл.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь, запрос `PLEASE IMPLEMENT THIS PLAN`
Подтверждено в: 2026-04-22 15:11

Лог выполнения:
- [x] Начато: 2026-04-22 15:11
- [x] Завершено: 2026-04-22 15:32

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- --run src/lib/reports/periodReports.test.ts src/lib/gantt/helicopterView.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: baseline periodReports/helicopter зеленый до изменений.
  - Факт: PASS, 2 files, 14 tests.
- Команда: `npm run task:test -- --run src/lib/gantt/timelineBudget.test.ts src/lib/reports/periodReports.test.ts src/lib/gantt/helicopterView.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: новый helper и смежные regression tests зеленые.
  - Факт: PASS, 3 files, 17 tests; повторено после UI/CSS правок.
- Команда: `npm run typecheck`
  - Ожидалось: TypeScript без ошибок.
  - Факт: PASS; повторено после UI/CSS правок.
- Команда: `npm run task:qa:agent`
  - Ожидалось: lint/typecheck/tests/build PASS, conditional PR smoke PASS, preview checkpoint готов.
  - Факт: PASS; deterministic gate PASS, unit tests 497 passed / 2 skipped, `qa:smoke:pr` 9 passed / 5 skipped на isolated SQLite, preview готов `http://localhost:3329/gant`, backend health `http://localhost:4329/api/health`.

Ручные проверки:
- Проверка: Playwright CLI smoke на preview с временным QA-проектом `codex-qa-timeline-budget-1776860778868`.
  - Ожидалось: на `?tab=timeline` в Циклах/Кварталах есть header total, group/epic badges и service row.
  - Факт: PASS; Циклы/Кварталы показали `План $1.1k`, group/epic `$800.0`, service `$250.0`, service row count `1`.
- Проверка: `?tab=gantt`.
  - Ожидалось: budget headers/badges/service row отсутствуют.
  - Факт: PASS; `timeline-budget-period-header = 0`, `timeline-budget-row-badge = 0`, `timeline-budget-service-row = 0`.
- Проверка: desktop geometry.
  - Ожидалось: header budget text внутри ячейки, row badges не перекрывают timeline bars.
  - Факт: PASS после уменьшения высоты row badge; overlapsBar `false`, header insideCell `true`.
- Cleanup:
  - Ожидалось: временный QA-проект удален.
  - Факт: PASS; `DELETE /api/projects/codex-qa-timeline-budget-1776860778868` успешно выполнен.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: mandatory-правила не менялись; `.cursorrules` не использовался как источник новых правил.

Изменённые файлы:
- plans/2026-04-22-1511-timeline-budget.md
- Docs/qa-implementation-log.md
- Docs/triz-usage-log.md
- src/app/page.tsx
- src/lib/gantt/timelineBudget.ts
- src/lib/gantt/timelineBudget.test.ts
