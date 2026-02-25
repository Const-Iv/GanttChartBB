Название задачи: Side-by-side сравнение сценариев + оптимизатор команды
Тип задачи: feature
Дата создания: 2026-02-25 13:28

Статус задачи (отметить один пункт):
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

Цель:
- Расширить сравнение сценариев табличными/визуальными метриками (включая команду, baseline-дельты, cash flow, стоимость 1%).
- Добавить оптимизатор сценария с 3 режимами (срок/бюджет/баланс) и применением рекомендаций в сценарий + каталог проекта.
- Учитывать recurring сервисные расходы ежемесячно от старта сценария до forecast finish.

Область:
- `src/app/page.tsx`
- `src/app/_components/ScenarioComparisonCharts.tsx`
- `src/lib/scenarios/comparisonAnalysis.ts`
- `src/lib/scenarios/optimizer.ts`
- `src/lib/scenarios/comparisonAnalysis.test.ts`
- `src/lib/scenarios/optimizer.test.ts`
- `plans/2026-02-25-1328-side-by-side-optimizer.md`
- `Docs/qa-implementation-log.md`
- `CODEX_MEMORY.md`

Вне scope:
- Изменение backend API и миграции БД.
- Рефактор ядра планирования в multi-assignee модель.
- Подключение внешних chart-библиотек.

Шаги реализации (чекбоксы выполнения):
- [x] Шаг 1: Создать модуль `comparisonAnalysis` с типами и расчетом расширенных метрик сравнения.
- [x] Шаг 2: Создать модуль `optimizer` с bounded hill-climbing, режимами оптимизации и apply-patch.
- [x] Шаг 3: Добавить unit-тесты для `comparisonAnalysis` и `optimizer`.
- [x] Шаг 4: Добавить компонент `ScenarioComparisonCharts` (pie overlay + cash flow top-2).
- [x] Шаг 5: Интегрировать новый анализ/оптимизацию и UI в `src/app/page.tsx`.
- [x] Шаг 6: Реализовать применение рекомендаций (ресурсы/ставки/загрузки/календари + assignments + сохранение сценария).
- [x] Шаг 7: Провести QA (targeted tests + `npm run qa:agent`) и зафиксировать результаты.
- [x] Шаг 8: Обновить `Docs/qa-implementation-log.md` и `CODEX_MEMORY.md` по итогам задачи.

План QA:
Автоматические проверки:
- [x] `npm test -- --run src/lib/scenarios/comparisonAnalysis.test.ts src/lib/scenarios/optimizer.test.ts`
- [x] `npm test -- --run src/lib/scenarios/calculateScenarioMetrics.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts`
- [x] `npm run qa:agent`

Ручные проверки:
- [ ] Вкладка сценариев: выбрать >=3 сценариев, назначить baseline, проверить корректность дельт.
- [ ] Переключение top-метрики (`баланс/срок/бюджет/стоимость 1%`) меняет top-2 графики.
- [ ] Запуск 3 режимов оптимизатора и проверка popup (`до/после`, список рекомендаций, ограничения v1).
- [ ] Кнопка `Применить` меняет каталог/сценарий и обновляет таблицу сравнения.

Ожидаемые результаты:
- [x] Расширенные метрики сравнения сценариев считаются детерминированно и отображаются в таблице.
- [x] Оптимизатор выдает согласованные рекомендации в 3 режимах и формирует корректный apply-patch.
- [x] Recurring сервисные расходы учитываются ежемесячно от старта до финиша сценария.
- [x] QA gate проходит без task-introduced regressions.

Риски / Откат:
- Риски:
  - Изменения в `src/app/page.tsx` могут затронуть существующий сценарный UI.
  - Неверная интерпретация capacity-cost может исказить бюджетные сравнения.
  - Оптимизатор может давать слабые улучшения на зависимых сценариях из-за ограничения `1 line = 1 assignee`.
- Шаги отката:
  - Откатить новые файлы и изменения по scope через `git checkout -- <files>`.
  - Удалить новые модули/тесты/компоненты при полной отмене фичи.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: пользователь в чате (`PLEASE IMPLEMENT THIS PLAN` + `реализуй план с учетом этих измененией`)
Подтверждено в: 2026-02-25 13:28

Лог выполнения:
- [x] Начато: 2026-02-25 13:28
- [x] Завершено: 2026-02-25 13:49

Результаты QA:
Автоматические проверки:
- Команда: `npm test -- --run src/lib/scenarios/comparisonAnalysis.test.ts src/lib/scenarios/optimizer.test.ts`
  - Ожидалось: PASS новых unit-тестов по сравнениям и оптимизатору.
  - Факт: PASS (`5/5` тестов).
- Команда: `npm test -- --run src/lib/scenarios/calculateScenarioMetrics.test.ts src/lib/scenarios/calculateResourceBasedSchedule.test.ts`
  - Ожидалось: PASS регрессий существующей математики.
  - Факт: PASS (`17/17` тестов).
- Команда: `npm run typecheck`
  - Ожидалось: PASS типизации после интеграции UI и новых модулей.
  - Факт: PASS.
- Команда: `npm run qa:agent`
  - Ожидалось: PASS deterministic gate.
  - Факт: PASS (`lint/typecheck/tests/build` green; только baseline warnings, `0 errors`).
- Команда: `npm run dev:all` + `curl`
  - Ожидалось: локальный preview поднимается с фронтендом и бэкендом.
  - Факт: PASS (`frontend http://localhost:3000/gant/`, `backend http://localhost:4000`, health `200`).

Ручные проверки:
- Проверка: UI-сценарии сравнения/оптимизатора в интерактивном браузере.
  - Ожидалось: пройти 4 ручных сценария из плана.
  - Факт: SKIP в этой сессии (интерактивная ручная проверка не запускалась, компенсировано unit + deterministic gate).

Codex applicability check:
- [x] Новые/обновленные mandatory-правила внесены в `AGENTS.md` и/или `.memory-bank/*`.
- [x] Не осталось mandatory-правил только в `.cursorrules`.
- Итог: в этой задаче mandatory-правила не изменялись; проверка выполнена, рассинхронизации с `.cursorrules` не обнаружено.

Изменённые файлы:
- plans/2026-02-25-1328-side-by-side-optimizer.md
- src/lib/scenarios/comparisonAnalysis.ts
- src/lib/scenarios/comparisonAnalysis.test.ts
- src/lib/scenarios/optimizer.ts
- src/lib/scenarios/optimizer.test.ts
- src/app/_components/ScenarioComparisonCharts.tsx
- src/app/page.tsx
- Docs/qa-implementation-log.md
- Docs/triz-usage-log.md
- CODEX_MEMORY.md
