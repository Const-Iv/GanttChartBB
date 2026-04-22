Название задачи: Доработка сценариев: бюджет цикла и целевой дедлайн
Тип задачи: feature
Дата создания: 2026-04-22 13:13

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

User Story:
- Как планировщик проекта, я хочу задать сценарий с ограничением бюджета на цикл или с целевой датой, чтобы сразу видеть реалистичный срок, бюджет и перенос в проект без ручной перекладки.

Job Story:
- Когда я собираю сценарий из команды, типов задач и нормативов, я хочу выбрать практическое ограничение расчёта, чтобы сценарий сам разложил работы по дням и показал, чего не хватает для выполнения плана.

JTBD:
- Ситуация: сценарий уже содержит команду, типы задач, нормативы и старт, но без ограничений он показывает только прогноз по текущей загрузке.
- Прогресс, который нужен пользователю: сразу понять, как проект уложится в одинаковый бюджет проектного цикла или в целевой дедлайн.
- Ожидаемый результат: кнопка расчёта строит расписание, бюджетную диагностику, дедлайн-рекомендации и переносит сценарий в проект по той же раскладке.
- Критерий успеха: пользователь видит корректные дни, финиш, бюджет по циклам и конкретные рекомендации по ролям без ручной перекладки задач.

Цель:
- Добавить в сценарии два практических режима расчёта: ограничение бюджета проектного цикла и ограничение целевого дедлайна.
- Сохранить новый режим в сценарии и использовать его при переносе сценария в проект.

Область:
- UI редактора сценариев и popup оптимизации в `src/app/page.tsx`.
- Типы, API serialization и backend persistence сценариев.
- Core helpers в `src/lib/scenarios/*`.
- Unit/contract/browser QA для расчёта, сохранения и переноса.

Вне scope:
- Новый multi-assignee scheduler и дробление одной строки сценария между несколькими исполнителями.
- Изменение route paths `/api/scenarios*` и `/gant/api/scenarios*`.
- Автоматическое применение дедлайн-рекомендаций без отдельной кнопки.

Класс дефекта / системный риск:
- Feature touches `ui + api + core`, есть высокий риск рассинхрона между сохранённым сценарием, comparison metrics и transfer-to-project.

Инвариант:
- Рассчитанный сценарный slot является источником истины для дат, исполнителя и `hoursPerDay`; перенос в проект обязан использовать тот же slot profile.
- Бюджетный режим ограничивает одинаковый бюджет каждого проектного цикла и включает команду + плановые сервисы.
- Дедлайн preview не меняет каталог проекта до явного применения рекомендаций.

Общий seam / точка системного исправления:
- Shared scenario planning helper рядом с `calculateResourceBasedSchedule` и `scenarioPageSeams`.
- Scenario persistence seam: `types -> api.ts -> backend routes/db -> workspace restore/local fallback`.
- Scenario transfer seam в `convertScenarioToProject`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина: не применимо.
- Риск: не применимо.
- План снятия долга: не применимо.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Добавить типы `planningConstraint` и schedule diagnostics.
- [x] Шаг 2: Обновить frontend/backend persistence и local fallback для сценариев.
- [x] Шаг 3: Реализовать helper расчёта ограничений бюджета цикла и deadline preview.
- [x] Шаг 4: Подключить helper к editor расчёту и переносу сценария в проект.
- [x] Шаг 5: Добавить UI управления режимами, бюджетом, дедлайном, diagnostics и apply-рекомендациями.
- [x] Шаг 6: Добавить unit/contract/browser coverage.
- [x] Шаг 7: Провести TRIZ, QA gate и зафиксировать результаты.

План для агента:
- Контекст реализации: существующий `calculateResourceBasedSchedule` уже строит resource-based slots; новый helper должен дообрабатывать или строить constrained slots без дублирования нормативной математики.
- Порядок действий: core/types/API сначала, затем UI и transfer, затем QA.
- Технические ограничения: не использовать `any`; не менять route paths; backend runtime не должен импортировать repo-root `src`; все date keys должны оставаться deterministic `YYYY-MM-DD`.

План QA:
Автоматические проверки:
- [x] Baseline: `npm run task:test -- --run src/lib/scenarios/scenarioPageSeams.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/optimizer.test.ts src/lib/scenarios/transferUnits.test.ts --pool=threads --poolOptions.threads.singleThread`
- [x] Baseline: `mkdir -p tmp && node --test backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/route-parity.test.mjs`
- [x] Targeted: scenario planning helper tests.
- [x] Targeted: scenario transfer tests.
- [x] Contract: scenario persistence and route parity.
- [x] `npm run qa:contracts`
- [x] `npm run task:qa:agent`

Ручные проверки:
- [x] Создать сценарий с бюджетом цикла, выполнить расчёт, убедиться в переносе работ за лимитом на следующий цикл.
- [x] Перенос бюджетного сценария в проект покрыт unit invariant `slot.resourceId` + `hoursPerDay`; full browser transfer не выполнялся как отдельный сценарий.
- [x] Создать дедлайн-сценарий, получить preview и рекомендации по ролям без мутации каталога.
- [x] Применить дедлайн-рекомендации и убедиться, что каталог/сценарий обновились только после кнопки.

Смежные варианты для регрессии:
- [x] Вариант 1: сценарий без ограничений сохраняет текущую семантику.
- [x] Вариант 2: бюджет цикла меньше сервисных расходов выводит понятное предупреждение.
- [x] Вариант того же класса с другой формой входных данных: сценарий выходит за последний проектный цикл и использует synthetic cycles по 28 дней.

Ожидаемые результаты:
- [x] Сценарий сохраняет режим ограничения и корректно восстанавливает его при редактировании.
- [x] Бюджетный расчёт показывает breakdown по циклам и не превышает лимит на планируемые работы цикла.
- [x] Дедлайн preview показывает практические рекомендации вида `Добавить роль X на Y ч/нед`.
- [x] Перенос сценария в проект использует constrained schedule.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось; удалены только QA-managed preview проекты с префиксом `qa-scenario-planning-*`.

Риски / Откат:
- Риски:
  - `src/app/page.tsx` очень большой и является hotspot для сценариев.
  - API/core изменения могут затронуть workspace restore и route parity.
  - Дедлайн-режим может быть ограничен v1-моделью `1 строка = 1 исполнитель`.
- Шаги отката:
  - Откатить изменённые файлы текущего diff через `git restore -- <paths>` до коммита.
  - Если затронута SQLite-колонка, откат кода не удаляет данные; новый JSON payload останется неиспользуемым.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-04-22 13:13

Лог выполнения:
- [x] Начато: 2026-04-22 13:13
- [x] Завершено: 2026-04-22 13:45

Результаты QA:
Автоматические проверки:
- Команда: `npm run task:test -- --run src/lib/scenarios/scenarioPageSeams.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/optimizer.test.ts src/lib/scenarios/transferUnits.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: baseline PASS до изменений.
  - Факт: PASS (`19/19`).
- Команда: `npm run task:test -- --run backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/route-parity.test.mjs --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: baseline contract PASS.
  - Факт: FAIL infra — wrapper не включает `backend/tests/**`.
- Команда: `node --test backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/route-parity.test.mjs`
  - Ожидалось: baseline contract PASS.
  - Факт: FAIL infra — отсутствовал каталог `tmp/` для `DB_PATH`.
- Команда: `mkdir -p tmp && node --test backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/route-parity.test.mjs`
  - Ожидалось: baseline contract PASS.
  - Факт: PASS (`15/15`).
- Команда: `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/transferUnits.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: бюджетный helper, deadline preview и transfer resource invariant PASS.
  - Факт: PASS (`12/12`).
- Команда: `npm run task:test -- --run src/lib/scenarios/scenarioPageSeams.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/optimizer.test.ts src/lib/scenarios/transferUnits.test.ts src/lib/scenarios/planningConstraints.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: сценарные regression tests PASS.
  - Факт: PASS (`25/25`).
- Команда: `mkdir -p tmp && node --test backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/route-parity.test.mjs backend/tests/contracts/scenario-planning-constraint.test.mjs`
  - Ожидалось: scenario contract create/get/update/clone/route parity PASS.
  - Факт: PASS (`17/17`).
- Команда: `mkdir -p tmp && node --test backend/tests/contracts/scenario-planning-constraint-migration.test.mjs backend/tests/contracts/scenario-planning-constraint.test.mjs backend/tests/contracts/db-json-safety.test.mjs`
  - Ожидалось: legacy SQLite с applied migration marker, но без физической `scenarios.planning_constraint`, чинится новой repair-миграцией.
  - Факт: PASS (`12/12`).
- Команда: `npm run typecheck`
  - Ожидалось: TypeScript PASS.
  - Факт: PASS.
- Команда: `npm run lint`
  - Ожидалось: 0 errors, warnings допускаются как baseline.
  - Факт: PASS, `0 errors`, baseline warnings.
- Команда: `npm run qa:contracts`
  - Ожидалось: backend contracts PASS.
  - Факт: PASS (`29/29`).
- Команда: `npm run task:qa:agent`
  - Ожидалось: lint/typecheck/tests/build PASS и условный `qa:smoke:pr` PASS.
  - Факт: PASS после финального rerun; deterministic gate PASS (`485 passed`, `2 skipped` unit tests), `qa:smoke:pr` PASS (`9 passed`, `5 skipped`), preview prepared.
- Команда: `npm run task:qa:agent -- --preview-mode restart`
  - Ожидалось: preview перезапущен с новой миграцией и полный gate остаётся зелёным.
  - Факт: PASS; deterministic gate PASS, `qa:smoke:pr` PASS (`9 passed`, `5 skipped`), preview prepared на `http://localhost:3399/gant` + `http://localhost:4399/api/health`.

Ручные проверки:
- Проверка: Playwright headless feature smoke на preview `http://localhost:3399/gant`.
  - Ожидалось: бюджетный режим показывает перенос в следующий цикл; дедлайн-режим показывает рекомендацию; apply выполняется только по кнопке.
  - Факт: PASS (`budget-ok`, `deadline-apply-ok`).
- Cleanup:
  - Ожидалось: удалить только QA-managed preview проекты текущего smoke.
  - Факт: PASS, удалено 12 проектов с префиксом `qa-scenario-planning-*`.
- Проверка: загрузка приложенного пользовательского JSON через preview API в отдельный временный проект `qa-restore-check-*`.
  - Ожидалось: restore не падает на `scenarios.planning_constraint`; временный проект удаляется после проверки.
  - Факт: PASS, restore `200 OK`, cleanup `200`.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила не добавлялись; `AGENTS.md`/`.memory-bank/*` менять не требовалось.
- [x] Не осталось новых mandatory-правил только в `.cursorrules`.
- Итог: PASS.

TRIZ:
- Триггер: `cross_module_conflict` (`ui + api + core`) и `historical_recurrence` по scenario transfer/metrics.
- Статус: применено; запись добавлена в `Docs/triz-usage-log.md`.

Изменённые файлы:
- plans/2026-04-22-1313-scenario-budget-deadline.md
- CODEX_MEMORY.md
- Docs/qa-implementation-log.md
- Docs/triz-usage-log.md
- backend/src/db.js
- backend/src/routes/scenarios.js
- backend/tests/contracts/db-json-safety.test.mjs
- backend/tests/contracts/scenario-planning-constraint-migration.test.mjs
- backend/tests/contracts/scenario-planning-constraint.test.mjs
- src/app/page.tsx
- src/lib/api.ts
- src/lib/scenarios/calculateResourceBasedSchedule.ts
- src/lib/scenarios/planningConstraints.ts
- src/lib/scenarios/planningConstraints.test.ts
- src/lib/scenarios/scenarioPageSeams.ts
- src/lib/scenarios/transferUnits.ts
- src/lib/scenarios/transferUnits.test.ts
- src/lib/types.ts
- src/lib/workspace-store/model.ts
