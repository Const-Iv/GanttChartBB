Название задачи: Единый ручной пересчёт и План | Факт в ключевых метриках
Тип задачи: behavior-change
Дата создания: 2026-07-29 16:27

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Коротко

- После первого расчётного изменения GanttBB сохраняет последний согласованный снимок, помечает его устаревшим и обновляет все тяжёлые производные данные одним ручным действием.
- «Анализ ключевых метрик» показывает по каждому показателю соседние столбцы **План | Факт** без изменения утверждённой плотности и визуального языка панели.

## Связь с charter проекта

- Решение поддерживает цель GanttBB: дать руководителю один понятный, согласованный и сохранённый рабочий план со сроками, загрузкой и аналитикой без ручного сведения таблиц.
- Изменение остаётся внутри продуктовой границы планирования и аналитики. API, SQLite-схема, production и immutable baseline-контракт не меняются.

## Цель

- Убрать тяжёлый eager-пересчёт из пути каждого редактирования большого проекта.
- Сделать верхнюю кнопку единым calculation gate с атомарной публикацией одной версии derived-данных.
- Добавить в ключевые метрики пять пар **План | Факт**, переиспользуя формулы periodReports.

## Контекст

### Как работает сейчас

- `src/app/page.tsx::schedulePreview` вызывает `recalculateProject` в `useMemo` при изменении расчётных inputs; кнопка управляет rollup и planned-load refresh, но не блокирует сам тяжёлый schedule calculation.
- `buildKeyMetricsPeriodRows` вызывает `buildPeriodPlanReport` отдельно для каждого периода. Каждый вызов заново собирает planned assignment points и series.
- Planned-load уже использует worker, last-good allocation и статусы `fresh/stale/computing/error`, но его lifecycle пока отдельный от schedule/key metrics.
- Текущая таблица key metrics одноуровневая и содержит только плановые значения.

### Проблема

- На большом проекте серия правок повторяет полную работу до явного решения пользователя пересчитать.
- Разные derived-блоки могут находиться в разных версиях данных.
- Руководитель не видит план и факт рядом по одним формулам.

### Где и кем используется результат

- Руководитель проекта редактирует задачи в Ганте, затем одним действием обновляет сроки, KPI, загрузку и аналитику и сравнивает план с фактом по неделям, циклам и кварталам.

## Job Story

Когда руководитель переносит задачи и корректирует большой проект, он хочет сразу видеть, что расчётные данные устарели, и одной кнопкой пересчитать все зависимые показатели, чтобы система не подвисала при каждом движении и все экраны использовали одну согласованную версию данных.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| `.memory-bank/product-charter.md` | единый согласованный рабочий план и data-safety | подтверждено |
| `.memory-bank/architecture-map.md`, `code-rules.md` | workspace SSOT, canonical schedule, last-good planned-load | подтверждено |
| `src/app/page.tsx` | eager schedule, rollup/load lifecycle, UI кнопки и таблицы | подтверждено |
| `src/lib/reports/periodReports.ts` | SSOT план-факт формул и assignment points | подтверждено |
| `src/lib/analytics/keyMetrics.ts` | текущая per-period агрегация | подтверждено |
| QA fixture profile | 2 592 задачи, 2 426 назначений, 70 периодов | подтверждено владельцем; локальная SQLite-копия содержит максимум 21 задачу, поэтому perf guard использует детерминированный synthetic fixture того же масштаба |
| High-fidelity HTML | утверждённая двухуровневая шапка и текущий visual language | reference-only, не коммитить |

## Допущения и неизвестные данные

- Calculation snapshot хранится только в runtime React-state: persistence/API/SQLite migration не нужна и не входит в scope.
- Initial project load выполняет один canonical calculation; после него invalidation ручной.
- Расчётные inputs включают domain-поля, влияющие на schedule, стоимость и факт. View-only state остаётся вне revision.
- Selected immutable baseline сохраняет текущую семантику. Для текущего плана плановая сторона берётся из calculation snapshot, а фактическая — из actual data той же captured revision.
- Реальный старый perf baseline будет измерен до изменения алгоритма на synthetic fixture 2 592 / 2 426 / 70; threshold фиксируется только после old/new measurement.

## Ожидаемый результат

1. Любое релевантное domain-изменение немедленно увеличивает calculation input revision и переводит единый snapshot в stale без запуска тяжёлого расчёта.
2. Ручной запуск захватывает source revision, строит schedule, rollup, key metrics и planned-load из одного input snapshot и атомарно публикует результат только если revision не изменился.
3. Ошибка или discarded race-result сохраняет last-good snapshot; зелёная галочка не возвращается.
4. Key metrics показывает пары **План | Факт** в порядке: доля объёма, бюджет, часы, стоимость 1%, средняя ставка.
5. Future/no-actual и zero-denominator отображаются как `—`.

## Критерии приёмки

- **AC-1.** После значимого изменения кнопка сразу показывает `Обновить`, last-good данные имеют единый stale-status.
- **AC-2.** Серия правок не запускает `recalculateProject`, key-metrics full scan или planned-load calculation.
- **AC-3.** Ручной запуск показывает spinner/`Пересчитываю…`, блокирует double-submit и атомарно публикует один current snapshot.
- **AC-4.** Результат revision N не становится current после изменения inputs до N+1.
- **AC-5.** Week/cycle/quarter содержат пять соседних пар **План | Факт** с планом первым.
- **AC-6.** Будущий период без actual data показывает `—`, а не ложный ноль.
- **AC-7.** Нулевые знаменатели не дают `NaN`, `Infinity` или ложный `0`.
- **AC-8.** Сортировка, фильтр, вкладка, раскрытие и масштаб не инвалидируют calculation snapshot.
- **AC-9.** При ошибке last-good snapshot остаётся видимым, кнопка показывает `Не обновлено · Повторить`.
- **AC-10.** Панель, белые строки, серая шапка, selector периода и плотность соответствуют текущему GanttBB.

## Метрика успеха

- На fixture 2 592 задач / 2 426 назначений / 70 периодов изменение inputs не вызывает full calculation; явный run проходит новый perf guard.
- Old median = 857,3 ms; final new median = 115,5 ms на synthetic fixture 2 592 / 2 426 / 70. Guard = 400 ms (запас 3,46x к измеренному new median).

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1—AC-4, AC-8—AC-9 | focused state-machine/revision tests | корректные fresh/stale/computing/error/race transitions | Vitest output |
| AC-5—AC-7 | `keyMetrics` + `periodReports` tests | пары и формулы совпадают с periodReports | Vitest output |
| Performance | 3k-equivalent benchmark old/new | нет P-кратного rebuild points; threshold с запасом | perf test output и этот plan |
| AC-10 | browser oracle | точный порядок/стиль/статусы на живом UI | task preview URL и browser evidence |

## Eval spec

**Применимо:** нет

- Причина: меняется product calculation/UI behavior, а не Plan mode, assistant recommendation или agent behavior.

## Echo-test

**Применимо:** нет

- Причина: корневые технологии и integration seams уже существуют; задача использует React/Vitest/worker/periodReports текущего проекта.

## Ограничения

- Не менять production, API contracts, SQLite schema/data, credentials, migrations и immutable baseline semantics.
- Не коммитить reference HTML или temporary benchmark/browser fixtures.
- Не push/merge/finish без отдельной команды владельца.
- Не расширять diff до общего refactor `page.tsx`.

## Техническая часть

### Definition of Done
- [x] Цель пользователя достигнута в пользовательском сценарии.
- [x] Релевантные deterministic checks прошли.
- [x] Browser oracle выполнен на живом task-scoped preview.
- [x] Остаточные риски/долг явно записаны или отсутствуют.

Область:
- `ui`, `core`; API/persistence read-only compatibility.

Вне scope:
- persistence calculation snapshot между reload, новая worker-библиотека, delta-столбцы, API/DB migration, общий `page.tsx` refactor.

Класс дефекта / системный риск:
- Eager derived recomputation и independent lifecycle нескольких consumers нарушают единый revision invariant.

Инвариант:
- Все scoped derived outputs публикуются одной атомарной версией captured calculation inputs; stale inputs никогда не получают current status.

Общий seam / точка системного исправления:
- Узкий calculation snapshot/controller + indexed period aggregation на SSOT periodReports.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

## STAR + profile data + repo-RAG

- **Situation:** на каждом изменении `schedulePreview useMemo` eager запускает full schedule, а key metrics повторяет assignment scan по числу периодов.
- **Task:** отделить input editing от derived publication, сохранив canonical formulas, ordering, dates/rates и last-good truth.
- **Action:** revisioned controller; calculation input snapshot; schedule/rollup/key metrics/planned-load строятся из captured revision; period index строится один раз и переиспользуется всеми периодами.
- **Result:** правки остаются отзывчивыми, один ручной gate публикует согласованную версию, old async result отбрасывается.
- **Profile:** `page.tsx` 30 398 строк; `keyMetrics.ts` 132; `periodReports.ts` 1 033; scanner не нашёл релевантного syntactic warning, ручной lifecycle-анализ подтвердил hotspot. Baseline: 4 focused files / 23 tests PASS; `qa:perf:critical` 2 tests PASS.
- **repo-RAG:** исторически planned-load уже исправлялся через snapshot+worker+last-good; повторяемость отмечена как `historical_recurrence`, а текущий scope имеет `cross_module_conflict` между UI/schedule/reports/load.

## TRIZ pass

- **Противоречие:** derived-данные должны быть точными после каждого изменения, но их немедленный полный пересчёт делает редактирование большого проекта неотзывчивым.
- **Физическое противоречие:** один derived snapshot должен одновременно оставаться доступным для чтения и не считаться актуальным после изменения inputs.
- **Разделение во времени:** inputs меняются немедленно; тяжёлый snapshot обновляется только по ручному gate.
- **Принцип 24, посредник:** shared calculation controller связывает одну revision/state machine со всеми consumers.
- **Принцип 23, обратная связь:** единый видимый status `fresh/stale/computing/error` сообщает качество версии.
- **Принцип 10, предварительное действие:** assignment/date index строится один раз на run вместо повторной подготовки для каждого периода.
- **Проверка нового вреда:** ordering/date/rate/null semantics фиксируются parity tests; stale result и error не уничтожают last-good snapshot.

## Stop conditions
- [ ] Потребуется persistence/API/SQLite migration calculation snapshot.
- [ ] Появится новая продуктовая развилка по baseline/future fact semantics.
- [ ] QA упрётся в baseline/infra blocker вне scope.

UI browser oracle:
- UI impact: yes
- Пользовательский flow: открыть крупный QA-managed проект, зафиксировать fresh metrics, перенести задачу, увидеть stale last-good, нажать `Обновить`, проверить spinner и обновлённые пары, переключить week/cycle/quarter, воспроизвести race.
- Ожидаемый видимый результат: утверждённые статусы и двухуровневая шапка, плановая аллокация меняет период, факт не переписывается.
- Данные/state: isolated QA fixture и isolated DB runner; cleanup обязателен.
- Проверить interaction: visibility, clickability, double-submit, console/runtime/network errors.
- Browser evidence source: isolated Playwright / task-scoped preview.
- URL/base URL: заполнить после `task:qa:agent`.
- Итог browser oracle: PASS на `http://localhost:3153/gant/p/codex-demo-budget-playground-20260423/`; 0 console errors, только 5 известных dev warnings.

Шаги реализации:
- [x] Шаг 1. Добавить red tests и old benchmark для revision lifecycle и one-pass plan/fact aggregation.
- [x] Шаг 2. Выделить shared calculation controller/state machine и snapshot contract.
- [x] Шаг 3. Вынести periodReports aggregation/index и собрать key metrics Plan | Fact без P-кратного scan.
- [x] Шаг 4. Подключить controller к `page.tsx`, убрать eager schedule/load/key-metrics recalculation и атомарно публиковать consumers.
- [x] Шаг 5. Реализовать утверждённую двухуровневую таблицу и единый stale/error status.
- [x] Шаг 6. Выполнить targeted/perf/full QA, preview, browser oracle и cleanup.

## Карта выполнения

- **Классификация:** `nontrivial`
- **Triviality Gate:** FAIL по shared contract, нескольким модулям, performance profile и live browser evidence.
- **Режим:** `sequential`
- **Обоснование:** controller, periodReports и `page.tsx` образуют один меняющийся общий контракт; один writer уменьшает риск несогласованной интеграции.
- **Root owner:** Codex `/root`
- **Максимум одновременно активных subagents:** `0`
- **Максимальная глубина:** `0`
- **Ожидаемый эффект:** целостность shared revision contract; coordination не окупается.
- **Ожидаемое влияние на total usage:** не заявляется без measurement.
- **Fallback:** остановиться при новой продуктовой/DB/API развилке; иначе продолжать sequential Goal Loop.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | calculation revision/state | root | baseline | новый core seam + tests | exact write scope | focused Vitest | перед UI wiring |
| W2 | indexed Plan/Fact metrics | root | W1 contract | periodReports/keyMetrics + tests | exact write scope | parity + perf | перед UI wiring |
| W3 | UI integration/oracle | root | W1, W2 | `page.tsx` | surgical write | typecheck, smoke, browser | final QA |

### Последовательные этапы одного владельца

- Зафиксировать shared contract и red tests.
- Интегрировать core, затем UI.
- Выполнить deterministic QA, isolated runtime oracle и cleanup.

## План для агента

- Сначала tests/benchmark; затем smallest shared seams; `page.tsx` только wiring/render.
- Не дублировать periodReports formulas в JSX.
- Не публиковать async result без проверки captured revision.
- Не инвалидировать snapshot от view-only state.

## План QA

### Автоматические проверки
- [x] Baseline targeted: 4 files / 23 tests PASS.
- [x] Baseline `npm run qa:perf:critical`: 2 tests PASS.
- [x] Focused controller/keyMetrics/periodReports/schedule tests.
- [x] `npm run qa:coverage:critical` при включении seam в manifest.
- [x] `npm run qa:perf:critical` + узкий 3k-equivalent perf guard.
- [x] `npm run qa:agent`.
- [x] `npm run build`.
- [x] `npm run task:qa:agent` / relevant isolated PR smoke.

Ручные проверки:
- [x] UI browser oracle.
- [x] QA fixture cleanup.

Смежные варианты для регрессии:
- [x] view-only изменение не инвалидирует calculation.
- [x] ошибка сохраняет last-good.
- [x] race N/N+1 не возвращает зелёную галочку.
- [x] future/no-actual и zero denominator показывают `—`.

## Риски и откат

- Риски: неполная invalidation dependency list; рассинхронизация planned-load worker; baseline/current семантика факта; большой diff в `page.tsx`.
- Откат: удалить новый controller/index, вернуть прежнее wiring `schedulePreview` и одноуровневую таблицу; API/DB rollback не нужен.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: владелец в Goal Seed
Подтверждено в: 2026-07-29

Лог выполнения:
- [x] Начато: 2026-07-29 16:27
- [x] Завершено: 2026-07-29 17:26

## Фактические результаты

### Автоматические проверки
- Baseline targeted:
  - Ожидалось: существующие contracts зелёные.
  - Факт: PASS, 4 files / 23 tests.
- Baseline perf-critical:
  - Ожидалось: существующий baseline зелёный.
  - Факт: PASS, 1 file / 2 tests.
- Focused implementation checks:
  - Факт: PASS, 6 files / 31 tests; финальный page/source batch 3 files / 28 tests; race/error/no-op guards PASS.
- Performance:
  - Факт: old median 857,3 ms; final new median 115,5 ms; улучшение 7,42x на fixture 2 592 задач / 2 426 назначений / 70 периодов; guard 400 ms PASS.
- Critical coverage:
  - Факт: PASS; project calculation state 100%, key metrics 89,47%, остальные tracked seams выше порогов.
- Full deterministic QA:
  - Факт: `npm run qa:agent` PASS — lint, typecheck, 154 passed + 1 skipped test files, 930 passed + 2 skipped tests, production build.
  - Примечание: один промежуточный прогон дал два timing-flake в неизменённых Time Doctor/worktree-finish тестах; изолированный повтор 67/67 и полный повтор 930/930 PASS без изменения порогов.
- Isolated PR smoke:
  - Факт: PASS, 21 passed / 5 skipped; временная SQLite и QA-проекты очищены runner-ом.
- Browser oracle:
  - Факт: PASS на task preview. Подтверждены `fresh → stale → fresh`, last-good status/table, week/cycle/quarter, пять пар План | Факт, `—` для отсутствующего факта, обновление недельной плановой аллокации после одного run, 0 console errors.
  - Owner review follow-up: горизонтальная прокрутка key metrics удалена; все 12 столбцов помещаются в ширину панели за счёт локальной fixed-layout сетки, компактных отступов и browser-guard `scrollWidth <= clientWidth`.

### Изменённые файлы

- `src/lib/calculation/projectCalculationState.ts` и тест — revisioned state machine.
- `src/lib/reports/periodReports.ts` и тест — единая plan/fact aggregation и parity guard.
- `src/lib/analytics/keyMetrics.ts`, tests и perf guard — пары План | Факт и one-pass/indexed calculation.
- `src/app/page.tsx`, source-contract tests и `tests/e2e/pr-smoke.spec.ts` — manual gate, snapshot wiring, UI/table/browser guard.
- `package.json`, `scripts/coverage-critical.mjs`, `src/lib/metrics/registry.json` — deterministic perf/coverage/SSOT wiring.

### Остаточные риски

- Сам calculation run остаётся синхронным внутри явно запущенного действия; перед запуском и перед публикацией есть browser paint yield, но перенос schedule/planned-load в worker оставлен вне scope, так как измеренный explicit run укладывается в guard и новая тяжёлая библиотека не требуется.
- Race N/N+1 проверен скриптом в браузере: изменение во время запуска оставило кнопку в состоянии `Обновить`; discard и double-submit дополнительно закрыты детерминированным state-machine тестом. Spinner на малом preview завершается слишком быстро для устойчивого скриншота, его состояние и недоступность кнопки подтверждены source/browser smoke.

Codex applicability check:
- [x] Новое reusable mandatory-правило не требуется: изменение относится к product calculation/UI behavior.
- [x] Mandatory-правила не добавлялись; `.cursorrules` не менялся и не стал единственным источником нового инварианта.
- Итог: проверка завершена; изменение относится только к product calculation/UI behavior, governance update не требуется.

Изменённые файлы:
- `plans/2026-07-29-1627-key-metrics-manual-refresh-plan-fact.md`
- `src/lib/calculation/projectCalculationState.ts`
- `src/lib/calculation/projectCalculationState.test.ts`
- `src/lib/reports/periodReports.ts`
- `src/lib/reports/periodReports.test.ts`
- `src/lib/analytics/keyMetrics.ts`
- `src/lib/analytics/keyMetrics.test.ts`
- `src/lib/analytics/keyMetrics.performance.test.ts`
- `src/app/page.tsx`
- `src/app/page.budget-ui.test.ts`
- `src/app/page.performance.test.ts`
- `src/app/page.ssot-presentation.test.ts`
- `tests/e2e/pr-smoke.spec.ts`
- `package.json`
- `scripts/coverage-critical.mjs`
- `src/lib/metrics/registry.json`
