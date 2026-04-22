Название задачи: Единый отчетный календарь и масштаб таймлайна
Тип задачи: feature
Дата создания: 2026-04-22 13:10

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

User Story:
- Как руководитель проекта, я хочу переключать календарную сетку Ганта/Таймлайна между днями, отчетными неделями, циклами и кварталами, чтобы быстро смотреть план на нужной детализации.

Job Story:
- Когда проект длинный или пересекает несколько отчетных лет, я хочу видеть задачи, отчеты и планы в единой нумерации отчетного календаря, чтобы не путать календарные даты с отчетными периодами.

JTBD:
- Ситуация: проект может начаться в прошлом, текущем или будущем году, но отчетные периоды должны идти по единому бизнес-календарю.
- Прогресс, который нужен пользователю: быстро укрупнять календарную сетку без потери смысла отчетных недель, циклов и кварталов.
- Ожидаемый результат: Гант, Таймлайн и отчетные панели используют один отчетный календарь.
- Критерий успеха: дата 2026-04-01 отображается как `ОГ 26/27 · 1.1.1`, пятая отчетная неделя как `1.2.1`, а переключатель масштаба не ломает бары, heatmap и отчеты.

Цель:
- Ввести canonical reporting-calendar seam и подключить его к визуальной шкале `Гант + Таймлайн`, отчетным options, team/period plans и backend generation без DB migration.

Область:
- UI: общий переключатель масштаба `Дни / Недели / Циклы / Кварталы`, календарная сетка, task/group/epic bars, heatmap.
- Core: расчет отчетного года, недели, цикла, квартала и compatible `ReportingPeriod` ranges.
- API/backend: генерация period plan versions через тот же canonical calendar.

Вне scope:
- Миграция старых сохраненных period plan versions и historical saved ranges.
- Изменение структуры `ReportingPeriod` в persisted snapshot.
- Изменение schedule-модели задач или рабочих календарей ресурсов.

Класс дефекта / системный риск:
- Cross-module calendar drift: разные UI/backend/report paths могут по-разному трактовать отчетные недели и циклы.

Инвариант:
- Любая новая визуальная или отчетная нарезка периода должна строиться из одного canonical reporting calendar, а не из project start date и не из устаревших saved `reportingPeriods`.

Общий seam / точка системного исправления:
- Canonical helper в `backend/src/lib/reportingCalendar.js` и frontend facade в `src/lib/reportingCalendar.ts`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина: -
- Риск: -
- План снятия долга: -

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Снять targeted baseline по текущим period/report/view тестам.
- [x] Шаг 2: Добавить reporting calendar helper, frontend facade и unit tests.
- [x] Шаг 3: Перевести period options и report range resolution на canonical periods.
- [x] Шаг 4: Перевести backend period plan generation на canonical periods и добавить quarter support.
- [x] Шаг 5: Добавить persisted `ganttTimelineScale` и общий UI switch.
- [x] Шаг 6: Перестроить timeline columns, bars, milestones и heatmap aggregation для `week/cycle/quarter`.
- [x] Шаг 7: Выполнить targeted checks, полный task QA и browser smoke.

План для агента (только если без технического контекста реализация будет неоднозначной):
- Контекст реализации: отчетный год `2026/27` начинается `2026-04-01`; каждый следующий/предыдущий год начинается через `364` дня; неделя всегда среда-вторник; Q1 = 4 цикла, Q2-Q4 = по 3 цикла; цикл = 4 отчетные недели.
- Порядок действий: сначала shared calendar seam и тесты, затем consumers, затем визуальный scale.
- Технические ограничения: backend runtime не должен импортировать repo-root `src`; old saved versions/ranges остаются историческими; в non-day scale date-changing drag/resize/split отключить.

План QA:
Автоматические проверки:
- [x] `npm run task:test -- --run src/lib/reportingCalendar.test.ts src/lib/projectViewState.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] `npm run task:test -- --run src/lib/reports/periodReports.test.ts src/lib/reports/weeklyReports.test.ts src/lib/periodPlans.test.ts src/lib/analytics/bottleneck.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] `node --test backend/tests/contracts/period-plans.test.mjs backend/tests/contracts/backend-runtime-import-boundary.test.mjs`
- [x] `npm run task:qa:agent`
- [x] `npm run qa:smoke:pr` через auto-run внутри `task:qa:agent`

Ручные проверки:
- [x] На preview переключить `Дни / Недели / Циклы / Кварталы` в Ганте.
- [x] На preview переключить `Дни / Недели / Циклы / Кварталы` в Таймлайне.
- [x] Проверить, что header, bars, milestones и heatmap не перекрываются и не показывают пустую сетку.

Смежные варианты для регрессии:
- [x] Дата `2025-04-02` попадает в `ОГ 25/26 · 1.1.1`.
- [x] Дата `2026-04-29` попадает в `ОГ 26/27 · 1.2.1`.
- [x] Дата `2027-03-31` попадает в следующий отчетный год.
- [x] Задача на границе двух отчетных периодов занимает обе колонки в укрупненном масштабе.

Ожидаемые результаты:
- [x] UI scale persisted и нормализуется к `day` при неизвестном значении.
- [x] Новые period/report ranges строятся canonical helper-ом.
- [x] Backend generation поддерживает quarter и week-by-date по отчетной неделе.
- [x] Старые saved payloads не мигрируются и не теряются.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски: broad `src/app/page.tsx` visual math, backend/frontend calendar parity, existing report tests with old fixture periods.
- Шаги отката: revert изменений в reporting-calendar helper/facade, report consumers, backend period plans, `page.tsx`, view state tests and this plan file.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь, запрос `PLEASE IMPLEMENT THIS PLAN`
Подтверждено в: 2026-04-22 13:10

Лог выполнения:
- [x] Начато: 2026-04-22 13:10
- [x] Завершено: 2026-04-22 13:59

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- --run src/lib/projectViewState.test.ts src/lib/reports/periodReports.test.ts src/lib/reports/weeklyReports.test.ts src/lib/periodPlans.test.ts src/lib/analytics/bottleneck.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: текущие targeted frontend/core тесты проходят до кодовых изменений.
  - Факт: `PASS`, 5 файлов, 26 тестов.
- Команда: `node --test backend/tests/contracts/period-plans.test.mjs backend/tests/contracts/backend-runtime-import-boundary.test.mjs`
  - Ожидалось: backend period-plans contract и import-boundary проходят до кодовых изменений.
  - Факт: первый запуск `FAIL` из-за отсутствующего runtime-каталога `tmp/`; после `mkdir -p tmp` повторный запуск `PASS`, 2 suites, 2 tests.
- Команда: `npm run task:test -- --run src/lib/reportingCalendar.test.ts src/lib/projectViewState.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: canonical reporting calendar и persisted timeline scale state проходят unit-проверки после первого batch изменений.
  - Факт: `PASS`, 2 файла, 11 тестов.
- Команда: `npm run task:test -- --run src/lib/reports/periodReports.test.ts src/lib/reports/weeklyReports.test.ts src/lib/periodPlans.test.ts src/lib/analytics/bottleneck.test.ts src/lib/pastPeriod/comparePastPeriod.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: frontend report/plan/bottleneck/past-period consumers проходят с canonical week/quarter behavior.
  - Факт: `PASS`, 5 файлов, 25 тестов.
- Команда: `node --test backend/tests/contracts/period-plans.test.mjs backend/tests/contracts/backend-runtime-import-boundary.test.mjs`
  - Ожидалось: backend period plan generation поддерживает canonical week-by-date и quarter id без нарушения runtime import boundary.
  - Факт: `PASS`, 2 suites, 2 tests.
- Команда: `npm run typecheck`
  - Ожидалось: большой UI batch в `src/app/page.tsx` типизируется после добавления period columns и persisted scale.
  - Факт: `PASS`.
- Команда: `npm run task:test -- --run src/lib/reportingCalendar.test.ts src/lib/projectViewState.test.ts src/lib/reports/periodReports.test.ts src/lib/reports/weeklyReports.test.ts src/lib/periodPlans.test.ts src/lib/analytics/bottleneck.test.ts src/lib/pastPeriod/comparePastPeriod.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: canonical calendar, persisted scale и report consumers проходят после подключения UI к canonical periods.
  - Факт: `PASS`, 7 файлов, 36 тестов.
- Команда: `node --test backend/tests/contracts/period-plans.test.mjs backend/tests/contracts/backend-runtime-import-boundary.test.mjs`
  - Ожидалось: backend contract остается зеленым после UI batch.
  - Факт: `PASS`, 2 suites, 2 tests.
- Команда: `npm run task:qa:agent`
  - Ожидалось: полный deterministic gate и обязательный PR smoke проходят, preview checkpoint создается.
  - Факт: `PASS`; `lint PASS` (warning-only baseline), `typecheck PASS`, `tests PASS` (89 files passed, 1 skipped; 488 tests passed, 2 skipped), `build PASS`; `qa:smoke:pr` auto-run `PASS` (9 passed, 5 skipped); preview `http://localhost:3191/gant`, backend health `http://localhost:4191/api/health`.
- Команда: `npm run typecheck`
  - Ожидалось: generic preview glob в `tsconfig.json` не ломает TypeScript.
  - Факт: `PASS`.
- Команда: `rg -n "ОГ 20[0-9]{2}/[0-9]{2}" src backend --glob '!node_modules' --glob '!tmp'`
  - Ожидалось: длинный формат отчетного года больше не используется в canonical source и тестовых ожиданиях.
  - Факт: `PASS`, совпадений нет.
- Команда: `npm run task:test -- --run src/lib/reportingCalendar.test.ts src/lib/periodPlans.test.ts src/lib/reports/periodReports.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: календарь, планы периодов и отчеты используют короткий label `ОГ YY/YY`.
  - Факт: `PASS`, 3 файла, 22 теста.
- Команда: `node --test backend/tests/contracts/period-plans.test.mjs backend/tests/contracts/backend-runtime-import-boundary.test.mjs`
  - Ожидалось: backend generation отдает короткие labels для week/quarter планов.
  - Факт: `PASS`, 2 suites, 2 tests.
- Команда: `npm run task:qa:agent`
  - Ожидалось: полный deterministic gate и обязательный PR smoke проходят после сокращения reporting-year label.
  - Факт: `PASS`; `lint PASS` (warning-only baseline), `typecheck PASS`, `tests PASS` (89 files passed, 1 skipped; 488 tests passed, 2 skipped), `build PASS`; `qa:smoke:pr` auto-run `PASS` (9 passed, 5 skipped); preview `http://localhost:3191/gant`, backend health `http://localhost:4191/api/health`.

Ручные проверки:
- Проверка: Playwright CLI live browser smoke на preview `http://localhost:3191/gant/p/project-1771832570089-doqac/`
  - Ожидалось: в `Гант` и `Таймлайн` переключение `Дни -> Недели -> Циклы -> Кварталы` показывает корректные headers, строки/бары остаются, toolbar controls не перекрываются.
  - Факт: `PASS`; Gantt показал day dates, `ОГ 25/26 · 4.2.3`, cycle labels и quarter `Q` labels; Timeline показал те же scale headers, helicopter rows остались на экране.
- Проверка: Playwright CLI live browser smoke на выбранном пользователем квартальном header.
  - Ожидалось: квартальный header сокращается до `ОГ 26/27 · Q3`, длинный формат отчетного года не остается на странице.
  - Факт: `PASS`; `document.body.innerText` содержит `ОГ 26/27 · Q3` и не содержит длинный формат отчетного года; `.playwright-cli` удален.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: mandatory rules не менялись; дополнительных governance edits не требуется.

Изменённые файлы:
- plans/2026-04-22-1310-reporting-calendar-timeline-scale.md
- backend/src/lib/reportingCalendar.js
- src/lib/reportingCalendar.ts
- src/lib/reportingCalendarModel.js
- src/lib/reportingCalendar.test.ts
- src/lib/initialState.ts
- src/lib/pastPeriod/comparePastPeriod.ts
- src/lib/periodPlans.ts
- src/lib/periodPlans.test.ts
- src/lib/planFactControls.ts
- src/lib/projectViewState.ts
- src/lib/projectViewState.test.ts
- src/lib/reports/periodReports.ts
- src/lib/reports/periodReports.test.ts
- src/lib/types.ts
- src/lib/workspace-store/model.ts
- src/app/_components/TeamPlansPanel.tsx
- src/app/page.tsx
- backend/src/periodPlans.js
- backend/tests/contracts/period-plans.test.mjs
- Docs/qa-implementation-log.md
- Docs/triz-usage-log.md
- tsconfig.json
