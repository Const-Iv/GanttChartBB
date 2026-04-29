Название задачи: Оптимизация сценариев по бюджету и дедлайну
Тип задачи: feature
Дата создания: 2026-04-29 11:59

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Summary:
- Доработать расчет сценариев так, чтобы ограничения бюджета и дедлайна были жесткими правилами, а незаполненные исполнители назначались оптимизатором по роли, доступности, стоимости и влиянию на срок.

JTBD / проблема:
- Пользователь пытается: загрузить сценарий и получить лучший допустимый план под бюджет, дедлайн или оба ограничения.
- Сейчас ему мешает: сценарий раскладывается по текущим/дефолтным назначениям и может оставлять доступных сотрудников без ранней работы.
- Прогресс, который нужен пользователю: система сама использует свободную мощность команды и объясняет, почему ограничение не достижимо.
- Ожидаемый результат: бюджетный режим минимизирует срок в лимите бюджета, дедлайн-режим минимизирует стоимость в дедлайне, комбинированный режим соблюдает оба ограничения.
- Критерий успеха: незакрепленные строки не уходят автоматически первому ресурсу роли, а выбирают лучшего доступного исполнителя; при невозможности есть конкретные рекомендации.

Job Story:
- Когда пользователь задает бюджет, дедлайн или оба ограничения для сценария, он хочет получить оптимальный календарь и понятную диагностику, чтобы сразу принять решение по сроку, бюджету и команде.

User Stories:
- Как планировщик, я хочу, чтобы строки без исполнителя назначались автоматически по роли и доступности, чтобы команда не простаивала.
- Как планировщик, я хочу видеть причины невозможности уложиться в ограничения, чтобы понимать, что менять: бюджет, дедлайн, часы, исполнителя или закрепление.
- Как планировщик, я хочу сохранить и перенести оптимизированные слоты, чтобы проект получил ту же раскладку, что и сценарий.

Критерии приемки:
- [x] Незакрепленные строки выбирают доступного исполнителя роли, а не первого активного ресурса.
- [x] Явные назначения считаются закрепленными и не переназначаются в v1.
- [x] `cycle_budget` не превышает лимит цикла и выбирает более ранний финиш среди допустимых вариантов.
- [x] `deadline` не финиширует позже целевой даты, если есть допустимая раскладка, и предпочитает более дешевую.
- [x] `budget_deadline` соблюдает оба ограничения или возвращает диагностику infeasible с рекомендациями.

Метрика успеха:
- На диагностическом классе сценариев ранний простой свободного ресурса исчезает для незакрепленных строк; первые бюджетные циклы используются для готовых задач без превышения лимита.

Цель:
- Внедрить v1 TypeScript-эвристику оптимизированного сценарного планирования без тяжелого solver и без multi-assignee split.

Область:
- `core`: расчет сценариев, типы, тесты.
- `api`: сериализация/контракты сценариев.
- `ui`: выбор режима и отображение diagnostics.

Вне scope:
- OR-Tools / внешний solver.
- Дробление одной строки между несколькими исполнителями.
- Полноценный UI замков назначений; явные назначения считаются locked.

Класс дефекта / системный риск:
- Systemic scenario scheduling defect: расчет назначал незаполненные строки дефолтному ресурсу роли и не делал backfill ready-задач в свободные окна.

Инвариант:
- Сценарный slot остается источником истины для дат, исполнителя и `hoursPerDay`.
- Жесткие ограничения не нарушаются без явной диагностики infeasible.
- Существующие явные назначения не меняются автоматически.

Общий seam / точка системного исправления:
- Shared scenario planning helper рядом с `planningConstraints` и `calculateResourceBasedSchedule`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Exception (если применимо):
- Причина: не применимо.
- Риск: не применимо.
- План снятия долга: не применимо.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Зафиксировать baseline и TRIZ-контекст.
- [x] Шаг 2: Добавить типы режима `budget_deadline` и diagnostics.
- [x] Шаг 3: Реализовать optimized schedule helper с ready-queue и role-pool allocator.
- [x] Шаг 4: Подключить helper в `applyScenarioPlanningConstraints` и UI.
- [x] Шаг 5: Обновить API/contract tests и transfer invariants.
- [x] Шаг 6: Запустить targeted QA, full gate и preview smoke.

План для агента (только если без технического контекста реализация будет неоднозначной):
- Контекст реализации: предыдущий план `2026-04-22-1313-scenario-budget-deadline.md` добавил v1 constraints, но оставил ограничение `1 строка = 1 исполнитель` и не решал auto-assignment для пустых строк.
- Порядок действий: сначала core + тесты, затем типы/API/UI, затем browser smoke.
- Технические ограничения: не использовать `any`; route paths не менять; date keys сохранять `YYYY-MM-DD`; backend runtime не импортирует repo-root `src`.

План QA:
Автоматические проверки:
- [x] Baseline scenario tests до изменений.
- [x] Targeted scenario planning tests после core batch.
- [x] Scenario contract tests после API batch.
- [x] `npm run qa:contracts`.
- [x] `npm run task:qa:agent`.

Ручные проверки:
- [x] Preview: режимы ограничения видны в UI.
- [x] Preview: комбинированный режим показывает оба поля и validation.

Смежные варианты для регрессии:
- [x] Вариант 1: пустая строка выбирает свободного ресурса роли.
- [x] Вариант 2: явное назначение не переназначается и попадает в locked diagnostics.
- [x] Вариант того же класса с другой формой входных данных: combined budget+deadline infeasible.

Ожидаемые результаты:
- [x] Сценарий сохраняет новый режим `budget_deadline`.
- [x] Перенос сценария использует оптимизированные slots.
- [x] Diagnostics показывают bottleneck, idle windows, locked blockers и recommendations.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные (пароли/токены/API-ключи/секреты) не раскрыты и при необходимости замаскированы.
- [x] Формат выдачи соблюден: `diff` по умолчанию, полный файл только по явному запросу.
- [x] Удаление пользовательских данных/функционала без явного запроса не выполнялось.

Риски / Откат:
- Риски:
  - `src/app/page.tsx` большой hotspot.
  - Изменение сценарных типов затрагивает сохранение, восстановление и контрактные тесты.
  - Оптимизатор может изменить даты/назначения для незаполненных строк, что требует понятной diagnostics.
- Шаги отката:
  - До коммита откатить измененные файлы через `git restore -- <paths>`.
  - Новые JSON-поля diagnostics backward-compatible и могут игнорироваться старым UI.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN`)
Подтверждено в: 2026-04-29 11:59

Лог выполнения:
- [x] Начато: 2026-04-29 11:59
- [x] Завершено: 2026-04-29 12:54

Результаты QA:
Автоматические проверки:
- Команда:
  - `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/transferUnits.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: PASS до изменений.
  - Факт: PASS, 25 tests / 4 files.
- Команда:
  - `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/transferUnits.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: PASS после core batch.
  - Факт: PASS, 25 tests / 4 files.
- Команда:
  - `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts src/lib/scenarios/transferUnits.test.ts src/lib/scenarios/scenarioPageSeams.test.ts --pool=threads --poolOptions.threads.singleThread`
  - Ожидалось: PASS после unit/regression batch.
  - Факт: PASS, 30 tests / 4 files.
- Команда:
  - `mkdir -p tmp && node --test backend/tests/contracts/scenario-planning-constraint.test.mjs backend/tests/contracts/db-json-safety.test.mjs backend/tests/contracts/route-parity.test.mjs`
  - Ожидалось: PASS для API/SQLite serialization.
  - Факт: PASS, 17 tests / 3 suites.
- Команда:
  - `npm run typecheck`
  - Ожидалось: PASS после UI/core changes.
  - Факт: PASS.
- Команда:
  - `npm run qa:contracts`
  - Ожидалось: PASS для всех backend route/API contract suites.
  - Факт: PASS, 30 tests / 9 suites.
- Команда:
  - `npm run task:qa:agent`
  - Ожидалось: PASS full deterministic gate и условный PR smoke из-за UI/API/core diff.
  - Факт: PASS: lint initial, typecheck, tests 521 passed / 2 skipped, build, `qa:smoke:pr` 9 passed / 5 skipped.
- Команда:
  - `npm run typecheck`
  - Ожидалось: PASS после удаления временных preview include из `tsconfig.json`.
  - Факт: PASS.

Ручные проверки:
- Проверка:
  - Preview: `http://localhost:3488/gant`, backend health `http://localhost:4488/api/health`.
  - Ожидалось: на вкладке сценариев доступен режим `Бюджет + дедлайн`, после выбора видны оба поля ограничения.
  - Факт: PASS; in-app browser показал `Бюджет + дедлайн` active, `Бюджет на цикл`, `Выбрать дату`, validation `Введите бюджет цикла для расчёта`.
- Проверка:
  - Preview: `http://localhost:3488/gant/p/codex-demo-budget-lab-20260423/?tab=scenarios`.
  - Ожидалось: строку сценария можно оставить без конкретного сотрудника, выбрав только должность.
  - Факт: PASS; после открытия сценария select `Исполнитель` содержит группы `Должность без сотрудника` и `Конкретный сотрудник`; выбор `role:role-analyst` устанавливается без выбора `resource:*`.

Дополнение 2026-04-29 12:49:
- Проблема: UI позволял оставить строку пустой только как скрытый auto-default, но не давал явно закрепить строку за должностью без конкретного сотрудника.
- Решение: добавлено поле `ScenarioLine.roleId`; селектор исполнителя теперь поддерживает три состояния: авто по типу работ, должность без сотрудника, конкретный сотрудник.
- Инвариант: `assignments[0].resourceId` остается locked-назначением; `roleId` используется только когда конкретный ресурс не выбран.
- QA:
  - `npm run task:test -- --run src/lib/scenarios/planningConstraints.test.ts src/lib/scenarios/scenarioPageSeams.test.ts src/lib/scenarios/calculateScenarioMetrics.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts --pool=threads --poolOptions.threads.singleThread` — PASS, 32 tests / 4 files.
  - `npm run typecheck` — PASS.
  - `npm run qa:contracts` — PASS, 30 tests / 9 suites.
  - `npm run task:qa:agent` — PASS на финальном diff: lint initial, typecheck, tests 523 passed / 2 skipped, build, `qa:smoke:pr` 9 passed / 5 skipped.
  - `git diff --check && npm run typecheck` после финальной документации/форматирования — PASS.

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: mandatory-правила в задаче не добавлялись и не менялись; `.cursorrules` не трогался.

TRIZ:
- Триггер: `cross_module_conflict` (`ui + api + core`) и `historical_recurrence` по плану `2026-04-22-1313-scenario-budget-deadline.md`.
- Статус: применено.
- Противоречие: нужно строго соблюдать бюджет/дедлайн и одновременно не тормозить планирование тяжелым solver в v1.
- Подходы: сегментация режимов hard/soft приоритета; предварительная диагностика infeasible; посредник в виде shared ready-queue helper между UI/API/core.
- Что устранено: default-first-resource fallback для пустых строк, line-order простой готовых задач, отсутствие общей diagnostics для locked/budget/deadline причин.
- Fallback/долг: multi-assignee split и полноценный solver остаются вне scope v1.

Изменённые файлы:
- Docs/triz-usage-log.md
- Docs/qa-implementation-log.md
- plans/2026-04-29-1159-scenario-budget-deadline-optimization.md
- backend/tests/contracts/db-json-safety.test.mjs
- backend/tests/contracts/scenario-planning-constraint.test.mjs
- src/app/page.tsx
- src/lib/scenarios/calculateResourceBasedSchedule.ts
- src/lib/scenarios/calculateScenarioMetrics.ts
- src/lib/scenarios/comparisonAnalysis.ts
- src/lib/scenarios/lineMath.ts
- src/lib/scenarios/optimizer.ts
- src/lib/scenarios/planningConstraints.test.ts
- src/lib/scenarios/planningConstraints.ts
- src/lib/scenarios/scenarioPageSeams.test.ts
- src/lib/scenarios/scenarioPageSeams.ts
- src/lib/types.ts
