Название задачи: Синхронизация загрузки и Ганта при переносе зависимых задач
Тип задачи: behavior-change
Дата создания: 2026-02-23 15:22

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Убрать расхождение между визуальным положением задач в Ганте и блоком загрузки сотрудников.
- Переключить оба представления на единый источник плановой аллокации часов.
- Сохранить поведение подтверждения перегруза и явное отображение перегруза (>100%).

Область:
- `src/app/page.tsx`
- `src/lib/schedule/plannedLoad.ts`
- `src/lib/schedule/plannedLoad.test.ts`
- `Docs/qa-implementation-log.md`
- `CODEX_MEMORY.md`

Вне scope:
- Изменения API-контрактов `/api/*` и `/gant/api/*`.
- Изменения формата snapshot/сохранений.
- Массовый рефакторинг расчётного контура сценариев.

Intake (bugfix):
- Источник отчёта: пользовательский ручной тест в UI Gantt.
- Окружение: локальный frontend (`localhost:3000`), проект с недельной загрузкой сотрудника 10ч/нед (2ч/день).
- Тяжесть: P1 (ошибка пользовательского расчёта загрузки и риск неверных управленческих решений).

Reproduction:
- Шаги:
  - Создать две задачи по 2ч, назначить одного сотрудника.
  - Перенести задачу 2 на тот же день, что и задача 1, подтвердить предупреждение о нехватке времени.
- Ожидалось:
  - После подтверждения в heatmap загрузка отображает пересечение в целевом дне (например, 4ч), без старого распределения по разным дням.
- Факт:
  - Визуально бар задачи переносится, но в блоке загрузки сохраняется распределение 2ч+2ч на разные даты.

Гипотеза root cause:
- В `page.tsx` используются разные режимы аллокации:
  - контур расписания задач применяет spillover-leveling с авто-ростом duration,
  - heatmap использует отдельную capacity-capped аллокацию с вычитанием уже занятой емкости.
- В результате пользователь видит перенос в Ганте, но heatmap отражает сглаженную модель, а не фактическое пересечение задач.

Выбранная стратегия фикса:
- Низкорисковый фикс: вынести единый pure-helper плановой аллокации и использовать его и в heatmap, и в проверках перегруза.
- Отключить авто-рост duration по spillover в проектном Ганте.

Нецели (explicit non-goals):
- Не изменять логику сериализации/персистенции задач.
- Не менять поведение сценарного модуля и backend routes.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить `src/lib/schedule/plannedLoad.ts` с единым расчётом `resourceId -> dateKey -> hours` без вычитания already-used capacity.
- [x] Шаг 2: Добавить `src/lib/schedule/plannedLoad.test.ts` (same-day overlap, move dependent task, availability).
- [x] Шаг 3: Убрать spillover auto-growth в `tasksForSchedule` и оставить `applyAutoDurations(tasksData)`.
- [x] Шаг 4: Перевести `plannedResourceLoad/resourceLoadMap`, `getResourceLoadForDate`, `getResourceFreeTimeOnDate` и `resourceOverloadByTaskId` на единый helper.
- [x] Шаг 5: Обновить `Docs/qa-implementation-log.md` и `CODEX_MEMORY.md`.

План QA:
Автоматические проверки:
- [x] `npm test -- --run src/lib/schedule/plannedLoad.test.ts --pool=threads --poolOptions.threads.singleThread`:
- [x] `npm run typecheck`:
- [x] `npm run qa:agent`:
- [x] `npm run qa:smoke:pr`:
- [x] `npm run qa:contracts`:
- [x] `npm run qa:security`:
- [x] `npm run qa:coverage:critical`:
- [x] `npm run qa:perf:critical`:

Ручные проверки:
- [ ] Сценарий пользователя: 2 задачи по 2ч, 10ч/нед, перенос второй в день первой с подтверждением предупреждения.
- [ ] Проверить, что heatmap показывает перегруз в целевом дне, а duration не растёт автоматически из-за spillover.

Ожидаемые результаты:
- [x] Heatmap и проверки перегруза используют один и тот же расчётный map.
- [x] После подтверждения перегруза отображается фактическое пересечение часов в целевом дне.
- [x] Длительность не увеличивается скрыто из-за spillover-leveling.

Риски / Откат:
- Риски:
  - Рост вычислительной нагрузки на больших наборах задач.
  - Потенциальное изменение визуальной «плотности» heatmap по сравнению с прежним сглаживанием.
- Шаги отката:
  - `git checkout -- src/app/page.tsx src/lib/schedule/plannedLoad.ts src/lib/schedule/plannedLoad.test.ts Docs/qa-implementation-log.md CODEX_MEMORY.md plans/2026-02-23-1522-gantt-load-sync.md`

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: user
Подтверждено в: 2026-02-23 15:18 (чат: "PLEASE IMPLEMENT THIS PLAN")

Лог выполнения:
- [x] Начато: 2026-02-23 15:22
- [x] Завершено: 2026-02-23 16:05

Результаты QA:
Автоматические проверки:
- Команда: `npm test -- --run src/lib/schedule/plannedLoad.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: PASS новых unit-тестов helper.
  - Факт: PASS (3/3).
- Команда: `npm run typecheck`
  - Ожидалось: PASS.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: PASS deterministic gate.
  - Факт: FAIL на `tests` (отсутствует `Docs/qa-perf-baseline.json`, ENOENT в `src/lib/perf/perf-critical.test.ts`).
- Команда: `npm run qa:smoke:pr` (2 запуска)
  - Ожидалось: PASS Playwright smoke.
  - Факт: FAIL (timeout + `Expected 7.5, Received NaN` в `tests/e2e/pr-smoke.spec.ts:48`).
- Команда: `npm run qa:contracts`
  - Ожидалось: PASS parity `/api/*` и `/gant/api/*`.
  - Факт: PASS (5/5).
- Команда: `npm run qa:security`
  - Ожидалось: PASS secret scan + audit.
  - Факт: PASS (high=0, critical=0).
- Команда: `npm run qa:coverage:critical`
  - Ожидалось: PASS coverage gate.
  - Факт: FAIL (включён perf test, отсутствует `Docs/qa-perf-baseline.json`).
- Команда: `npm run qa:perf:critical`
  - Ожидалось: PASS perf gate.
  - Факт: FAIL (отсутствует `Docs/qa-perf-baseline.json`).
- Повторная перепроверка по запросу пользователя:
  - `npm test -- --run src/lib/schedule/plannedLoad.test.ts --pool=threads --poolOptions.threads.singleThread` -> PASS (3/3).
  - `npm run typecheck` -> PASS.
  - `npm run qa:agent` -> FAIL с той же baseline-причиной (`Docs/qa-perf-baseline.json` отсутствует, ENOENT).
- Дополнительные действия по запросу пользователя («сделай оба пункта»):
  - Добавлен и зафиксирован в git `Docs/qa-perf-baseline.json`; в `.gitignore` добавлено исключение `!Docs/qa-perf-baseline.json`.
  - `npm run qa:perf:critical` -> PASS.
  - Стабилизирован `qa:smoke:pr`: обновлены `tests/e2e/helpers.ts` и `tests/e2e/pr-smoke.spec.ts` (поиск целевой строки задачи от фактически кликнутого бара, без хрупкой привязки к «первому» инпуту).
  - `npm run qa:smoke:pr` -> PASS.
  - `npm run qa:agent` -> PASS.
  - `npm run qa:coverage:critical` -> PASS.
  - `npm run qa:contracts` -> PASS.
  - `npm run qa:security` -> PASS.

Ручные проверки:
- Проверка: Интерактивный сценарий пользователя в браузере.
  - Ожидалось: Подтверждение перегруза + отображение фактической перегрузки в heatmap.
  - Факт: SKIP (в сессии выполнены только автоматические/headless проверки).

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: N/A — в задаче не изменялись mandatory governance/process/git/QA rules; проверка применимости выполнена и зафиксирована.

Изменённые файлы:
- plans/2026-02-23-1522-gantt-load-sync.md
- src/lib/schedule/plannedLoad.ts
- src/lib/schedule/plannedLoad.test.ts
- src/app/page.tsx
- tests/e2e/helpers.ts
- tests/e2e/pr-smoke.spec.ts
- Docs/qa-perf-baseline.json
- .gitignore
- Docs/qa-implementation-log.md
- CODEX_MEMORY.md
