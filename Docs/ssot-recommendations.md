# GanttBB: единый контракт данных и метрик

- Статус: рекомендации по итогам read-only аудита.
- Дата: 2026-07-22.
- Дополнение 2026-07-23: часы и бюджет подтверждены владельцем как сверенные; owner-facing порядок исправления вынесен в [план покрытия SSOT-багов](ssot-owner-review.md).
- Область: Gantt, Timeline, Budget, Analytics, Weekly Report, Time Doctor, сценарии и persistence.
- Основание: SSOT-аудит текущего кода и production UI, результаты Codex task `019f8a05-428b-7081-a712-d6cc035ba8f8`, текстовая сверка коллеги и repo-RAG.

## Связь с charter

Документ сохраняет главный инвариант GanttBB: пользователь должен видеть одни и те же сроки, нагрузки и сохранённое состояние независимо от вкладки, фильтра и порядка загрузки. Данные пользователя не должны теряться, а UI, API и SQLite не должны расходиться.

Источник: [Product Charter](../.memory-bank/product-charter.md).

## Цель

Зафиксировать один продуктовый контракт для первичных фактов и производных метрик, чтобы:

- одинаково названная цифра имела одну формулу и один scope;
- план, факт, прогноз, готовность, календарное время, стоимость труда и выплаты не подменяли друг друга;
- фильтры меняли представление, а не управленческую истину;
- baseline и сохранённые отчёты имели версию и provenance;
- ошибка записи не могла выглядеть как успешное сохранение.

## Контекст

### STAR

- **Situation:** разные части GanttBB развивались как локальные расчётные контуры. Общий `ProjectSnapshot` есть, но Gantt, Timeline, Budget, Analytics, Weekly и сценарии используют разные проекции, fallback и порядок округления.
- **Task:** определить канонические факты, одного ответственного писателя и одну формулу для каждой управленческой метрики.
- **Action:** сопоставлены кодовые чтения и записи, persistence, cache, saved copies, фильтры и load order; выполнен read-only production read-back одного проекта; добавлены результаты отдельного аудита прогресса, Time Doctor и сценариев.
- **Result:** подтверждена одна P0-проблема сохранения, группа P1-противоречий бизнес-цифр и P2-проблемы provenance/представления. Ниже определён единый целевой контракт и последовательность миграции.

### Профиль риска

- `src/app/page.tsx` содержит около 29,8 тыс. строк и более 500 React hooks; в одном компоненте сосредоточены селекторы, вычисления, фильтры и команды записи.
- Один и тот же показатель может зависеть от полного snapshot, отфильтрованного набора задач, worker-result или сохранённого baseline.
- Существуют несколько видов копий: plan baseline, period plan version, saved state, weekly history, scenario calculated schedule, React state и backend response cache.
- Исторические планы показывают, что Timeline, Plan/Fact и Weekly добавлялись отдельными seams. Проблема системная, а не одна локальная ошибка.

### Нормализация приоритетов

В предыдущем task часть пунктов называлась P0 как очерёдность исправления. В этом документе приоритет нормализован по риску:

- **P0:** возможна потеря или необнаруженная порча пользовательских данных.
- **P1:** пользователь получает противоречивую или неверно названную управленческую цифру.
- **P2:** provenance, no-data, навигация, представление или preventive guard недостаточны, но первичные данные не теряются.
- **Guard:** исторический дефект уже исправлялся; повторная реализация не нужна, требуется сохранить регрессионное доказательство.

## Job Story

Когда руководитель открывает один проект в разных вкладках или сравнивает текущую неделю с baseline, он хочет видеть цифры с одинаковым определением, охватом и датой состояния, чтобы принимать решение по срокам, объёму и деньгам без ручного выяснения, откуда взялось расхождение.

## Входные данные

1. Текущий код GanttBB и SQLite-контракты.
2. Production read-back между Gantt, Timeline, Budget, Analytics и Weekly Report.
3. Результаты task `019f8a05-428b-7081-a712-d6cc035ba8f8`:
   - расхождение группового прогресса Gantt и Timeline;
   - изменение процента при изменении объёма без версии baseline;
   - неполный scope weekly report;
   - provenance и режимы импорта Time Doctor;
   - multi-resource, ставки, выплаты, capacity, сценарии и крупные saved states.
4. Исторические regression guards Budget first-open и Time Doctor import.

### Ключевые доказательства

| Наблюдение | Production / source evidence |
|---|---|
| Групповой прогресс между Gantt и Timeline расходился на десятки процентных пунктов | Timeline строится из отфильтрованной проекции [`taskViewFilteredTasks`](../src/app/page.tsx#L8560-L8567) и считает rollup внутри [`buildHelicopterRows`](../src/lib/gantt/helicopterView.ts#L103-L115); Gantt получает отдельный [`groupProgressById`](../src/app/page.tsx#L15417-L15423) по полному snapshot |
| Ошибка autosave может выглядеть успехом | API подавляет исключение в [`saveProjectChanges`](../src/lib/api.ts#L820-L848), а UI заранее обновляет diff-baseline и очищает pending в [`flushChanges`](../src/app/page.tsx#L2721-L2759) |
| Plan/Fact baseline подменяет план прошлым фактом | [`buildDailyHoursForAssignment`](../src/lib/reconciliation.ts#L72-L95) читает `actualDaily` для baseline и current |
| Timeline/Analytics и Budget исторически давали разные plan totals | Period engine строит дневные assignment points и dated cost в [`collectPlannedAssignmentPoints`](../src/lib/reports/periodReports.ts#L305-L359), а Budget total делит task total и использует базовую ставку в [`budgetRows`](../src/app/page.tsx#L16350-L16391). Read-back 2026-07-22 дал дельту 3:31 плановых часов и 276,2 денежных единицы; 2026-07-23 владелец подтвердил текущие часы и бюджет как сверенные. Поэтому старую дельту нужно использовать как regression-кейс, а актуальные raw totals запрашивать у владельца и фиксировать заново перед merge с повторной проверкой перед deploy |
| Analytics «Анализ ключевых метрик» не гарантирует полноту всего проекта | UI передаёт полный [`currentSnapshotForAnalytics`](../src/app/page.tsx#L15389-L15398) и позволяет выбрать только тип периода, но расчёт является plan-only [`buildKeyMetricsPeriodRows`](../src/lib/analytics/keyMetrics.ts#L38-L65), а leaf-задача без resource assignment молча исключается в [`collectPlannedAssignmentPoints`](../src/lib/reports/periodReports.ts#L317-L326). Верхняя подпись Analytics при этом обещает гибрид «факт, далее план» [`page.tsx`](../src/app/page.tsx#L24701-L24705). Значения production-таблицы не приняты владельцем как корректные |
| Строки Key Metrics зависят от скрытых controls и текущего дня | [`canonicalReportingRange`](../src/app/page.tsx#L14101-L14142) расширяется интервалом Bottleneck, датой автоотчёта и `new Date()`, после чего generated periods подменяют сохранённые periods в [`currentSnapshotForAnalytics`](../src/app/page.tsx#L15345-L15398). Поэтому таблица с единственным видимым переключателем «Недели/Циклы/Кварталы» может измениться без действия внутри самой таблицы |
| KPI шапки могут смешать разные ревизии | Готовность считается из текущего [`currentSnapshotForAnalytics`](../src/app/page.tsx#L15345-L15387), а deadline/time берутся из отдельного `projectRollup`; итоговые readiness/time/delta собираются рядом в [`page.tsx`](../src/app/page.tsx#L15401-L15415) без общего revision gate |
| Один legacy `actualHours` получает разные даты | Period Reports относит недатированный total к старту задачи или текущему дню [`periodReports.ts`](../src/lib/reports/periodReports.ts#L287-L303), Budget использует отдельный cutoff fallback [`actualHours.ts`](../src/lib/budget/actualHours.ts#L30-L48), а resource load распределяет total по рабочим дням [`page.tsx`](../src/app/page.tsx#L14193-L14247) |
| Сохранённый факт может исчезнуть из Budget | Диагностика находит часы на missing task/resource и parent task как `unbudgeted` [`actualHours.ts`](../src/lib/budget/actualHours.ts#L156-L210), но Budget rows пропускают такие записи [`page.tsx`](../src/app/page.tsx#L16361-L16396), а payment reconciliation пропускает parent task [`paymentReconciliation.ts`](../src/lib/budget/paymentReconciliation.ts#L144-L157) |
| «Импорт выплат» способен менять не только выплаты | Один apply возвращает и изменённые payments, и roles/resources/rates/loads/calendars [`paymentImportPlanner.ts`](../src/lib/import/paymentImportPlanner.ts#L926-L1087), поэтому изменение ставки или capacity может выглядеть побочным эффектом платёжной операции |
| Reporting timezone сохранена, но не является входом расчётов | Calendar normalizes через локальные `Date/getFullYear/getMonth/getDate` [`reportingCalendar.js`](../backend/src/lib/reportingCalendar.js#L12-L57), а period/cutoff calculators не получают project reporting timezone. Один date-only факт может попасть в соседний период на браузере или сервере с другой timezone |
| Сценарный прогноз имеет несколько источников часов и стоимости | Быстрый [`calculateScenarioMetrics`](../src/lib/scenarios/calculateScenarioMetrics.ts#L317-L352) берёт current `resource.hourlyRate`, а comparison использует dated rate и выбирает labor cost по цепочке `cycle budget → calculated schedule → estimate` [`comparisonAnalysis.ts`](../src/lib/scenarios/comparisonAnalysis.ts#L640-L671). Одинаковый сценарий может показать разные forecast cost в разных карточках/состояниях cache |
| Weekly и Analytics дали разные часы одной недели | Weekly ограничивает расчёт configured sources в [`getReportTasks`](../src/lib/reports/weeklyReports.ts#L659-L678). Production-дельта: 16:18 |
| Числа зависят от сохранённого UI state | Active tab, Gantt filters, Analytics filters, interval и selected baseline сохраняются в [`PersistedProjectViewState`](../src/lib/projectViewState.ts#L22-L65) |

## Ожидаемый результат

### 1. Принцип целевого SSOT

> Один бизнес-показатель = одно название, одна формула, одна версия входных данных, один scope, один ответственный писатель и явное поведение при отсутствии данных.

SSOT не означает «одна колонка БД для каждой цифры». Производная метрика может использовать несколько канонических ledgers, но каждый вход и сама формула должны быть однозначными и версионированными.

### 2. Нельзя смешивать

| Понятие | Канонический смысл | Не является |
|---|---|---|
| `readiness.work.weighted` | Готовность leaf-задач, взвешенная по утверждённому объёму плановых часов | Календарным временем или освоением часов |
| `calendar.elapsed` | Прошедшая доля календарного интервала `start → deadline` на дату `asOf` | Готовностью |
| `plan.hours` | Утверждённое плановое распределение часов по датам, задачам и ресурсам | Фактом или прогнозом |
| `actual.hours` | Подтверждённые дневные факты работы | `task.progress` или выплатой |
| `forecast.hours/finish` | Результат сценарного расчёта при заданных ограничениях | Рабочим планом до явного переноса |
| `plan.labor_cost` | Плановые часы × ставка, действующая на дату плановой работы | Выплатой |
| `actual.labor_cost` | Фактические часы × ставка, действующая на дату факта | Выплатой |
| `payment.paid` | Реальная платёжная транзакция | Стоимостью выполненной работы |
| `plan.throughput` | Доля baseline-hours, приходящаяся на период | Готовностью задачи |
| `service.plan/actual` | Внешние расходы по виду и дате | Стоимостью труда сотрудника |

### 3. Канонические первичные факты

```text
PlannedAllocationFact
  taskId, resourceId|null, date, hours, source, baselineId, overflowHours

ActualWorkFact
  taskId, resourceId, date|null, seconds, sourceType, importBatchId|null

RateFact
  resourceId, effectiveFrom, hourlyRate, source

ServiceExpenseFact
  kind(plan|actual), date, amount, source

PaymentFact
  resourceId, date, amount, source

ReadinessFact
  taskId, percent, updatedAt, writer

ForecastSnapshot
  scenarioId, scopeHash, inputRevision, formulaVersion, calculatedAt, result

ReportingCalendarConfig
  timezone, anchorDate, calendarVersion, effectiveFrom
```

Обязательные инварианты:

1. `plannedTaskHours = assignedHours + unassignedHours + overflowHours`.
2. `actualHours = sum(actual seconds) / 3600`; округление выполняется только для отображения.
3. Ставка выбирается по дате часа, а не по дате открытия экрана.
4. `payment.paid` не выводится из `actual.labor_cost` и не перезаписывает его.
5. Неизвестная дата legacy-факта остаётся `date=null/undated`; запрещено молча подставлять текущую дату.
6. Фильтр UI не меняет project-level KPI, если пользователь явно не выбрал filtered scope.
7. Read-only открытие проекта не меняет business revision и `updatedAt`.
8. `budgetedActualSeconds + unbudgetedActualSeconds = allActualSeconds`; сохранённый факт не исчезает из общего ledger.
9. KPI, построенный из schedule и business facts, публикуется только при совпадающих `projectRevision + scheduleRevision`.
10. Date-only факты, period IDs, rate boundaries и cutoff вычисляются в `ReportingCalendarConfig.timezone`, а не в timezone процесса.

### 4. Единый контракт производной метрики

```ts
type MetricEnvelope<T> = {
  metricId: string;
  value: T | null;
  unit: "seconds" | "hours" | "currency" | "percent" | "days" | "count";
  nature:
    | "plan"
    | "actual"
    | "forecast"
    | "readiness"
    | "calendar"
    | "capacity"
    | "labor_cost"
    | "service_cost"
    | "payment";
  scope: {
    projectId: string;
    mode: "project" | "configured_report" | "filtered" | "scenario";
    taskIds?: string[];
    resourceIds?: string[];
    excludedCount?: number;
  };
  range: {
    start: string | null;
    end: string | null;
    asOf: string;
    timezone: string;
    calendarVersion: string;
  };
  baseline: null | {
    id: string;
    schemaVersion: "metric-baseline/v2";
    formulaVersion: string;
    createdAt: string;
    asOf: string;
    projectRevision: string;
    scopeHash: string;
  };
  projectRevision: string;
  scheduleRevision: string | null;
  formulaVersion: string;
  sourceFacts: string[];
  completeness: {
    state: "complete" | "partial" | "missing";
    missing: string[];
  };
  rounding: {
    aggregation: "raw_then_round";
    displayDecimals: number;
  };
};
```

### 5. Обновлённые рекомендации

#### P0 — сначала устранить риск потери данных

| ID | Расхождение | Рекомендация | Почему | Миграция и риск | Детерминированная проверка |
|---|---|---|---|---|---|
| P0-1 | Autosave ловит ошибку, но frontend уже очищает pending и сдвигает diff-baseline | `PATCH/PUT` должны возвращать `projectRevision + appliedChangeId` или бросать ошибку. Локальный baseline менять только после ack. Добавить idempotent retry и optimistic concurrency `If-Match` | Сейчас неуспешная запись может выглядеть сохранённой и исчезнуть после reload | Сначала изменить write protocol без миграции фактов. Риск — повтор PATCH и конфликт старой ревизии | Инъекция 500: UI остаётся dirty; тот же changeId повторяется; после восстановления и reload изменение присутствует ровно один раз |

#### P1 — выровнять управленческие цифры

| ID | Расхождение | Рекомендация | Почему | Миграция и риск | Детерминированная проверка |
|---|---|---|---|---|---|
| P1-1 | Gantt и Timeline показывают разный прогресс группы | Один selector `selectGroupReadiness(snapshot, groupId, baselineId)`. Все вкладки читают его. Фильтры только скрывают строки: filtered readiness не рассчитывается и не отображается | Timeline строит rollup по `taskViewFilteredTasks`, Gantt — по полному snapshot | Сначала shadow-compare старый и новый selector. Риск — пользователи привыкли к filtered KPI | Для одного snapshot курс имеет один процент в Gantt, Timeline, Tasks и Weekly при любых фильтрах |
| P1-2 | Ручной и автоматический прогресс уже имеют несколько путей записи | `task.progress` оставить единственным утверждённым фактом готовности. Автоматический расчёт хранить только как suggestion с отдельным metricId; импорт Time Doctor по умолчанию записывает часы, но не готовность/status/schedule | Time Doctor apply вычисляет процент из `actualHours / planHours`, округляет его и записывает `task.progress/status`, а затем запускает общий auto-progress [`page.tsx`](../src/app/page.tsx#L7254-L7269). Один импорт факта способен молча изменить другую бизнес-метрику | Зафиксировать writer provenance; существующие значения не переписывать. Для будущих импортов отделить effect `actual-work` от явно подтверждённого `mark-done/apply-progress`. Риск — пользователь перестанет получать неявное обновление статуса | Импорт в режиме «только часы» меняет только ActualWorkFact; `task.progress/status/schedule` hashes неизменны. Явный completion action меняет их и фиксирует writer |
| P1-3 | Изменение состава проекта ретроспективно меняет процент | Бизнес-изменение scope создаёт новый immutable baseline с `effectiveFrom=T_cutover`, причиной и `scopeHash`; старый отчёт продолжает использовать прежний baseline. Только доказанная ошибка данных создаёт явно помеченный `Restated`, сохраняя исходный `As reported`. Доказанный дубль переносится в подтверждённую владельцем сохраняемую задачу только по явной паре `retainedTaskId + duplicateTaskId` | Нужно отличать реальное изменение объёма от исправления прошлого: отменённая работа меняет текущий scope, но не должна переписывать то, что руководитель видел раньше. Факты дубля не должны оставаться бесхозными или считаться дважды | `T_cutover` не задавать заранее: перед merge запросить свежий эталон владельца, перед deploy повторить read-back. До duplicate migration показать точные пары, переносимые факты и конфликты; без разрешения ничего не менять. После разрешения сохранить `mergedFromTaskId/replacedBy`, даты и исполнителей, не переносить task-independent payments. Риск — ошибочное объединение похожих, но разных задач | Исторический отчёт воспроизводится по baseline своей даты; B2 действует только с `effectiveFrom`; correction показывает `As reported/Restated`; duplicate dry-run и apply имеют одинаковый manifest; до/после hours/cost/payments totals совпадают до raw units; повтор apply идемпотентен |
| P1-4 | Plan/Fact использует `actualDaily` baseline как «план» | Plan брать только из `PlannedAllocationFact` выбранного baseline; actual — только из `ActualWorkFact` | Иначе факт сравнивается с прошлой копией факта | Создавать только v2 baseline; v1 показывать как legacy actual snapshot. Риск — изменятся исторические totals | Fixture с разными plan/actual даёт одинаковый plan в Timeline, Budget и Plan/Fact |
| P1-5 | Timeline/Analytics и Budget имеют разные plan hours/cost; total и dated profile одной задачи тоже могут расходиться | Все plan totals строить из одного `TaskLoadModel`/allocation ledger и датированной ставки. Источник (`norm`, `task.work`, `segments.loadHours`, `plannedDailyHours`) явный; обязателен инвариант `task total = dated + unassigned + overflow`. Закрытые сверенные часы и деньги защищаются свежим owner-confirmed snapshot | Resolver может вернуть `totalHours` из norm/`task.work`, а `dailyHoursByDate` — из другого explicit profile [`taskLoadModel.js`](../backend/src/lib/taskLoadModel.js#L252-L318). Разные экраны затем читают total или dated map | Перед merge агент запрашивает актуальные totals и `T_cutover`, затем сохраняет raw snapshot; перед deploy повторяет read-back. В shadow mode сначала классифицировать конфликт источников, не подгоняя факты. При нехватке детализации — явный `legacy carryover/unassigned`, при доказанной ошибке — только `Restated`. Риск — часть профилей станет incomplete/overflow | Для каждой задачи и проекта conservation сходится до raw units; Timeline, Budget и Analytics читают один ledger. Owner values совпадают на merge/deploy gates; несовпавшая новая метрика остаётся выключенной |
| P1-6 | «Прогресс» означает готовность, throughput и календарное время | Использовать отдельные metricId и явные подписи: «Готовность работ», «Плановая доля периода», «Освоение часов», «Календарное время» | Одинаковое слово скрывает разные формулы | Сначала labels + provenance, затем selectors. Риск минимален | UI/source guard запрещает generic `Прогресс` без определения |
| P1-7 | Analytics Key Metrics выглядит как весь проект, но считает plan-only и молча исключает leaf-задачи без назначений | Зафиксировать `scope=project_all_leaf`; селектор периода меняет только календарную группировку. Переименовать «Прогресс» в «Плановая доля объёма». Считать: долю периода из baseline planned hours, плановые часы из `PlannedAllocationFact`, бюджет как labor+services, стоимость 1% как budget/delta, среднюю ставку как labor/hours. Unassigned/undated leaf-задачи остаются в scope и делают `completeness=partial` с included/total/uncovered counts, а не исчезают | В UI нет task/group filter, поэтому пользователь вправе ожидать все задачи. Верхняя подпись обещает hybrid, а функция считает только план. Скрытое исключение unassigned задач делает даже project snapshot неполным | Сначала закрепить plan-only contract, labels и completeness; hybrid допускается только отдельным mode с явным data boundary. Текущие production-значения не использовать как эталон. Риск — часть строк станет `partial` до исправления назначений/дат | Любые Gantt/Timeline filters и порядок вкладок не меняют rows; неделя/цикл/квартал меняют группировку, но не общий итог; при полном непересекающемся period calendar сумма rows равна project plan, иначе виден uncovered range; факт/выплата не меняют plan-only таблицу |
| P1-8 | Weekly и Analytics используют разный scope без явного указания | Weekly всегда показывает «по строкам отчёта» и «проект всего», плюс included/excluded counts. Каждый KPI содержит scope badge | Оба значения могут быть правильными, но отвечают на разные вопросы | Техническая рекомендация сохранена, но реализация отложена до отдельного owner-review со скриншотами Weekly «до/после». До согласования config и history не менять | При одинаковом taskIds weekly и analytics hours идентичны; excluded count воспроизводим |
| P1-9 | Service plan/fact в reconciliation игнорирует выбранный interval | Применять один range ко всем компонентам отчёта, включая services | Иначе total не равен видимому периоду | Исправить selector, исторические totals могут уменьшиться | Expense вне range отсутствует в plan, fact и delta |
| P1-10 | Разные rounding и fallback для `actualDaily/actualHours` дают расхождение минут, копеек и периодов | `ActualWorkFact`/`actualDaily` — канон. Хранить секунды и raw money; суммировать raw, округлять один раз. Total-only legacy хранить как `date=null/undated`, не относить к старту задачи, текущему дню и не распределять по календарю | Period Reports, Budget/reconciliation и resource load используют разные fallback даты/раскладку одного `actualHours`, поэтому общий факт попадает в разные недели и ставки | Legacy оставить с provenance и отдельным undated bucket. Не генерировать фиктивную дату; разрешённый перенос выполняется отдельной manifest-операцией. Риск — period rows станут incomplete до разнесения факта | Один ledger даёт одинаковый raw total во всех вкладках; undated не входит ни в один dated period и остаётся видимым в completeness; TZ/порядок строк не меняют итог |
| P1-11 | Time Doctor факт не объясняет происхождение и режим операции | Для каждой строки хранить file hash, batch, row, importedAt, match key и operation. Перед apply показывать `было + дельта = станет`; `replace` — только явным действием | Старый ручной факт и новый CSV иначе выглядят одинаково; `sum`/`replace` легко неверно понять | Добавить import batch metadata; legacy пометить `manual/legacy`. Риск — рост объёма metadata | Повтор batch идемпотентен; каждая итоговая секунда трассируется до source row |
| P1-12 | Несколько исполнителей и matching TD могут схлопываться | Естественный ключ факта/назначения — `(taskId, resourceId, date, sourceRowId)`. Matching нормализует проект, сотрудника, задачу и дату, но не объединяет строки молча | Ключ только по `taskId` теряет исполнителя | Добавить uniqueness/validation после проверки дублей. Риск — legacy collisions | Два ресурса на одной задаче переживают save/reload; все строки CSV применяются ровно один раз |
| P1-13 | Budget и payment reconciliation могут по-разному агрегировать часы, ставки и округление | Существующую компоновку Budget сохранить. Под ней: `accrued = Σ(ActualWorkFact.seconds × RateFact на дату работы)` с одним финальным округлением; `paid = Σ PaymentFact`; `balance = accrued − paid` при одинаковых scope/cutoff/revision. `RateFact=0` и missing rate различаются | Выплата не является стоимостью труда; payment не должна менять часы или начисление. Промежуточное округление и разные eligibility rules нарушают parity | Ввести общий labor ledger в shadow mode и compatibility layer для закрытой истории. Ставки/факты/платежи не править ради совпадения; owner-confirmed totals сохранить автоматически. Риск — новая детализация выявит missing rate/unbudgeted facts | Budget accrued = reconciliation accrued до raw units; balance сходится до копейки; payment-only меняет только paid/balance; час на границе ставок получает ставку своей даты; текущие контрольные totals сохранены |
| P1-14 | Стоимость 1% не определена без версии объёма | Считать только относительно выбранного baseline v2 и показывать baseline рядом | Без знаменателя показатель не воспроизводим | Для legacy показывать `нет совместимого baseline`, не вычислять догадку | Смена baseline меняет показатель предсказуемо; без baseline value=null/missing |
| P1-15 | Capacity имеет потенциально несколько ответов | Календарь ресурса — каноническая доступность; `maxUnits` и dated loads являются входными настройками одного resolver | Параллельные источники дают разный overload | Добавить resolver contract и миграционную диагностику конфликтов. Риск — изменятся overload days | Gantt heatmap, Team и Cross-project workload дают одинаковые hours/capacity/percent |
| P1-16 | Перенос дат может оставить старые `plannedDailyHours` | Один scheduler/mutation одновременно обновляет task window и invalidates/remaps allocation; Gantt bars, heatmap и reports читают один load map | Иначе работа визуально переехала, а часы остались на старых датах | Сохранить общий task-load resolver и добавить conservation guard. Риск — overflow при сокращении окна | Move task → old dates=0 → new dates содержат те же total hours → reload стабилен |
| P1-17 | Сценарии с разным scope сравниваются как варианты одного плана | Сравнивать только одинаковый `scopeHash`; `calculatedSchedule` считать cache с input revision и formula version; правила замен ролей хранить в матрице | «Быстрее/дешевле» недостоверно при разном составе задач | Legacy cache пересчитывать; несовместимый scope блокировать. Риск — часть старых сравнений станет недоступна | Изменение входа инвалидирует cache; разные scopeHash не попадают в comparison |
| P1-18 | Диапазон Analytics Key Metrics зависит от невидимых для таблицы controls и wall clock; generated periods подменяют сохранённые | Ввести явный `keyMetricsRange` из project reporting baseline/range. Переключатель недели/циклы/кварталы меняет только группировку. Period IDs строятся одним versioned reporting calendar; `asOf` является provenance и не расширяет range | Сейчас interval Bottleneck, дата автоотчёта и `new Date()` входят в `canonicalReportingRange`; таблица может добавить строки без действия пользователя | Сначала зафиксировать текущие period IDs и классифицировать legacy calendar. Переключить в shadow mode; исторические report snapshots не пересчитывать. Риск — число строк и границы периода изменятся | При неизменном snapshot изменение Bottleneck interval, auto-report day, active tab, timezone процесса и системной даты не меняет Key Metrics rows/values; изменение period kind меняет только grouping |
| P1-19 | KPI шапки «Прогресс / Время / Дельта» могут смешивать readiness текущего snapshot и deadline устаревшего schedule rollup | Публиковать три KPI одним envelope только для совпадающих `projectRevision + scheduleRevision + asOf`; при stale/pending schedule показывать `updating/—`, а не смешанную дельту | Дельта выглядит точной, хотя её числитель и знаменатель могли быть рассчитаны в разные моменты | Добавить revision tags к rollup и short-lived cache validation. Значения фактов не менять. Риск — кратковременно появится `—` во время пересчёта | Искусственно задержанный worker никогда не показывает новую готовность со старым deadline; после завершения все три KPI имеют одну пару revisions |
| P1-20 | Resource load использует неявный hybrid: на дате берёт actual при наличии, иначе plan | Разделить `load.plan`, `load.actual` и `load.hybrid`. Hybrid разрешён только с явной `dataBoundary`; отсутствие actual не превращается в plan в режиме actual. Capacity берётся из одного resolver | Presence-based fallback подменяет «нет факта» планом и делает процент зависимым от полноты импорта | Сохранить текущий hybrid как legacy formula version, добавить явный mode/boundary и shadow parity. Риск — historical heatmap может получить новую подпись или completeness | В actual mode missing day = missing/0 согласно completeness, но не plan; plan mode не меняется от импорта; hybrid переключается строго на boundary и одинаков в Gantt/Team/Cross-project |
| P1-21 | Фактические часы на parent/missing task/resource сохранены, но исключаются из Budget и начисления | Общий actual ledger всегда делится на `budgeted` и `unbudgeted`; `all = budgeted + unbudgeted`. Unbudgeted виден в totals/completeness и не получает выдуманную ставку. Перенос — только по точному manifest и разрешению владельца | Сейчас диагностика видит такие факты, а расчётные rows их пропускают, поэтому сохранённые часы не объясняют Budget total | До миграции зафиксировать raw bucket по reason/task/resource. Предложить точные пары переноса, но не применять без разрешения. Риск — начисление останется partial до назначения task/resource/rate | Raw total до/после одинаков; ни одна секунда не исчезает; Budget показывает budgeted + unbudgeted; разрешённый transfer идемпотентен и сохраняет общий total |
| P1-22 | Импорт выплат является multi-writer для payments, rates и resource master data | Разделить effect manifest: `PaymentFact`, `RateFact`, role/resource/calendar/load. Payment-only command изменяет только PaymentFact; rate update — отдельный явно подтверждённый effect с `effectiveFrom`; master-data effects подтверждаются отдельно | Один файл может одновременно поменять выплаченное, начисление и capacity, хотя пользователь запускает импорт выплат | Сначала добавить read-only preview/hash каждого effect; сохранить текущие данные. Затем разделить apply-команды. Риск — импорт потребует нескольких подтверждений при новых сотрудниках/ставках | Payment-only apply меняет только hash payments; rate effect не меняет payments/actual hours и влияет на accrued только с effectiveFrom; повтор batch идемпотентен |
| P1-23 | Project reporting timezone хранится, но period/cutoff/rate calculations используют timezone браузера или сервера | Один date-key/calendar service принимает `ReportingCalendarConfig(timezone, anchor, version)`; все period IDs, cutoff, rate boundaries и date-only facts вычисляются в project timezone | Локальный `Date` может сдвинуть факт на соседний день и изменить неделю, ставку или включение в cutoff | Зафиксировать текущие boundary totals и date keys; перевести calculators в shadow mode без изменения stored dates. Legacy ambiguous timestamps пометить. Риск — пограничные строки сменят период, если старый расчёт был environment-dependent | Один snapshot под `TZ=UTC`, `Europe/Kirov` и `America/New_York` даёт одинаковые date keys, period IDs, hours, accrued и paid; граница ставки/cutoff детерминирована |
| P1-24 | Scenario forecast hours/cost имеют несколько движков и fallback-источников | Один `ForecastLedger` на `scenarioId + scopeHash + inputRevision + formulaVersion`: planned hours из scenario line/work norm, dated labor cost по каждой scheduled date, services отдельным ledger. Preview, comparison, optimizer и cache читают один результат; fallback меняет completeness, а не формулу | Сейчас quick metrics использует current base rate, comparison — dated rate и цепочку cycle budget/schedule/estimate. Это прогноз, поэтому его нельзя приравнивать к plan baseline, actual accrued или payment | Версионировать текущие caches и пересчитать только forecast snapshots; рабочий plan/actual не менять до Transfer. Legacy comparison пометить формулой-источником. Риск — forecast cost и ranking сценариев изменятся | Один сценарий без изменения inputs даёт одинаковые hours/labor/service/total/cost-per-1% в preview, comparison и optimizer; изменение rate на будущей дате влияет только на scheduled hours после effectiveFrom; cache invalidates по input revision |

#### P2 — сделать provenance и ограничения явными

| ID | Расхождение | Рекомендация | Детерминированная проверка |
|---|---|---|---|
| P2-1 | `0` смешивается с «данных нет» | Везде использовать `completeness=complete/partial/missing`; `value=0` допустим только при полном пустом ledger | No-data fixture показывает `—`; реальный ноль показывает `0` |
| P2-2 | Weekly history не содержит версию формулы и project revision | Добавить `schemaVersion`, `formulaVersion`, `projectRevision`, `asOf`, `source`; legacy и generated не сравнивать молча | Legacy/v2 получают разные labels; incompatible previous entry не используется |
| P2-3 | Analytics deep-link молча открывает Gantt | Добавить Analytics в routable tabs или показать явный invalid-tab state; до user action не сохранять active tab | Browser matrix прямых URL открывает заявленные вкладки без PATCH |
| P2-4 | LocalStorage может стать альтернативной базой сценариев | Разрешить только development или явно помеченный unsaved draft; production persistence — сервер | Два браузера после reload видят один server state; draft маркирован |
| P2-5 | Большой saved state ограничен общим JSON body limit | Отдельный import endpoint/stream с size/schema/hash preflight | Валидный крупный fixture импортируется; превышение лимита даёт явную ошибку до записи |
| P2-6 | Read-only открытие может менять `updatedAt` через view state | Разделить business revision и user/view revision; загрузка не пишет состояние | GET/open не меняет business revision и DB business timestamps |
| P2-7 | Reporting flows дублируют календарные и агрегирующие seams | Один period/calendar service и metric registry, разные renderers | Один fixture даёт одинаковые totals в markdown и UI renderers |
| P2-8 | DB не запрещает часть дублей и некорректных связей | После диагностики legacy добавить FK, CHECK и UNIQUE для естественных ключей | Migration preflight сообщает collisions; после миграции invalid insert отклоняется |
| P2-9 | Форматирование скрывает точность | Единые formatters: `2,55%`, точная цифра главная, progress bar только декоративный | Locale snapshots для нуля, дробей, отрицательных значений и missing |
| P2-10 | `page.tsx` концентрирует вычисления и writers | Выносить только канонические selectors, metric registry и write commands; не делать общий косметический rewrite | Размер/complexity уменьшаются, contract tests не зависят от React component |

#### Guard — не реализовывать повторно

| Guard | Текущий смысл | Что сохранить |
|---|---|---|
| Budget first-open | Исторически worker не запускался при первом открытии Budget; исправление опубликовано | Regression oracle: `Budget planned load is exact on first open and stable across tabs`; pending/refreshing/error без approximate fallback |
| Time Doctor valid rows | Пустой CSV tail не менял корректный факт; формат и totals были подтверждены | Сначала сверять валидные строки и totals, отдельно сообщать export hygiene |
| Multi-resource reload / all CSV rows | Исторические дефекты могли терять последующие строки или назначения | Считать закрытыми только при текущих regression tests на all rows + `(taskId, resourceId)` round-trip |
| PlannedDailyHours remap | Общий task-load resolver уже ремапит последовательность на текущее рабочее окно | Не создавать локальные формулы; сохранить conservation и move-task guards |

### 6. Ответственные писатели и читатели

| Данные | Единственный писатель | Читатели |
|---|---|---|
| Task readiness | Явная task command; auto-calculation только suggestion | Gantt, Timeline, Weekly, Analytics |
| Planned allocations | Plan/schedule command через общий resolver | Gantt, heatmap, Budget, Analytics, reports |
| Actual work facts | Manual fact command или provenance-aware import batch | Budget, Weekly, Analytics, reconciliation |
| Rate history | Resource rate command | Plan/actual labor cost calculators |
| Payments | Payment command; payment import не имеет права молча писать rates/master data | Payment reconciliation only |
| Baseline v2 | Explicit approve/create-baseline command | Readiness history, Plan/Fact, cost per 1% |
| Forecast cache | Scenario calculator с input revision | Scenario UI only до явного transfer |
| Reporting calendar config | Явная project settings command с version/effectiveFrom | Period IDs, cutoff, rate resolver, reports |

### 7. План миграции

#### Этап 0. Защитить запись

1. Версионный write acknowledgment.
2. Idempotent change ID и retry queue.
3. Dirty/error UI и conflict handling.

Stop condition: нельзя переходить к массовому пересчёту, пока ошибка сохранения может быть скрыта.

#### Этап 1. Ввести registry без изменения цифр

1. Определить metric IDs, formula versions, scope и completeness.
2. Обернуть текущие результаты в `MetricEnvelope`, включая reporting timezone/calendar version и input revisions.
3. Перед merge запросить у владельца актуальные totals и предлагаемую дату `T_cutover`.
4. Снять read-only production snapshot в raw seconds/cents с cutoff, scope, project revision и source hash; merge не начинать до подтверждения эталона владельцем.
5. Новый расчёт слить выключенным и запускать параллельно в shadow mode.
6. Логировать shadow-diff между вкладками и контрольным snapshot.
7. Перед deploy повторить read-only snapshot; новые facts после merge отделить от migration delta.
8. Несовпадение блокирует только активацию соответствующей новой метрики; текущий production-расчёт продолжает работать.

#### Этап 2. Выровнять готовность и scope

1. Канонический selector группы/эпика/проекта.
2. Готовность курса считать только по полному course scope; filtered readiness не создавать.
3. Analytics Key Metrics считать с `scope=project_all_leaf`; period control меняет только grouping/range, а incomplete tasks показываются явно.
4. Отвязать `keyMetricsRange` от Bottleneck interval, auto-report date, wall clock и сохранённого view state.
5. KPI шапки публиковать только при совпадающих project/schedule revisions.
6. Weekly owner-review со скриншотами провести отдельно до изменения его scope.
7. Явные названия readiness/calendar/throughput.

#### Этап 3. Ввести baseline v2

1. Immutable scope и planned allocation snapshot.
2. Legacy baseline остаётся read-only и явно помечается.
3. Переключить Plan/Fact и cost per 1%.

#### Этап 4. Унифицировать часы и деньги

1. Один `TaskLoadModel`: явный источник plan и conservation `total = dated + unassigned + overflow`.
2. Один actual seconds ledger с отдельными `dated`, `undated`, `budgeted` и `unbudgeted` buckets.
3. Dated rates и raw-then-round; существующую компоновку Budget не менять.
4. Services, labor cost и payments остаются раздельными; `balance = accrued − paid`.
5. Разделить load metrics на plan, actual и hybrid с явной data boundary.
6. Все date-only/range/cutoff/rate calculations перевести на versioned project reporting timezone.
7. Закрытую историю воспроизводить через compatibility layer; недостающую детализацию отражать автоматическим `legacy carryover`, не изменяя подтверждённые raw totals.
8. Для доказанных дублей сначала сформировать read-only merge manifest с точными task IDs; применять его только после отдельного решения владельца и raw parity preflight.

#### Этап 5. Усилить import и provenance

1. Import batch/row provenance.
2. Preview `было + дельта = станет`.
3. Composite keys и idempotency.
4. Legacy undated facts и compatibility labels.
5. Time Doctor hours import отделить от explicit progress/status completion effect.
6. Payment import разделить на payment, rate и master-data manifests/commands.

#### Этап 6. Сценарии, constraints и cleanup

1. Scope hash и cache invalidation.
2. Один ForecastLedger для preview/comparison/optimizer с dated rates и раздельными labor/services.
3. Role substitution matrix.
4. DB constraints после collision preflight.
5. Разделение business/view revision.
6. Удаление старых формул только после parity gates.
7. После каждого batch обновлять `Docs/ssot-post-implementation-decisions.md`: фиксировать неактивированные метрики, carryover/cutover/restatement, отличия от макета, варианты и ожидающее решение владельца.
8. Завершение реализации запрещено без итогового реестра; при отсутствии отклонений в нём должна быть явная запись «отклонений и ожидающих решений нет» с QA/production revision.

### 8. TRIZ-решение

Основное противоречие: пользователю нужны гибкие фильтры, сохранённые представления и сценарии, но управленческая цифра должна оставаться стабильной.

Применение:

- **Сегментация:** разделить plan, actual, forecast, readiness, calendar, labor cost и payment.
- **Посредник:** `MetricEnvelope` связывает значение с formula, scope, baseline и provenance.
- **Предварительное действие:** immutable baseline фиксируется до сравнения периодов.
- **Разделение во времени:** сценарий остаётся forecast до явного transfer; новый scope создаёт новую baseline version.

## Критерии приемки

1. Одна и та же metric ID при одинаковых `projectRevision + baseline + scope + range` возвращает одинаковое raw value во всех вкладках.
2. Gantt, Timeline, Tasks и Weekly показывают единственную готовность полного курса; фильтры меняют строки, но не KPI.
3. Budget, Timeline и Analytics сходятся по плановым часам и стоимости при одинаковом range/scope.
4. Analytics Key Metrics всегда имеет `scope=project_all_leaf`; период меняет только grouping/range, а unassigned/undated задачи отражаются в completeness.
5. Weekly не изменяется до отдельного визуального owner-review; после согласования отдельно показывает configured-report и full-project значения.
6. Plan/Fact не читает `actualDaily` как план.
7. Фактические часы сходятся до секунды; округление меняет только presentation.
8. Стоимость труда и выплаты имеют разные metric IDs и не взаимозаменяются.
9. Любая цифра показывает baseline/asOf/scope/completeness либо явно сообщает, что данных нет.
10. Ошибка записи не меняет локальный saved baseline и переживает безопасный retry.
11. Read-only open не меняет business revision.
12. Legacy baseline/history/cache не пересчитываются молча новой формулой.
13. Merge gate использует свежий owner-confirmed snapshot, deploy gate отделяет новые facts от migration delta.
14. Ни одна пара дублей не объединяется без точного manifest и отдельного решения владельца; разрешённая миграция сохраняет raw totals и идемпотентна.
15. Исторические guards Budget/TD/multi-resource остаются зелёными.
16. Существующий интерфейс Budget не меняется; accrued, paid и balance сходятся из раздельных ledgers при одном cutoff/scope/revision.
17. Key Metrics не зависит от controls других Analytics-блоков, wall clock, active tab или сохранённой копии periods.
18. Header readiness/time/delta никогда не смешивает project и schedule revisions.
19. `all actual = budgeted + unbudgeted`; ни одна сохранённая секунда не исчезает из totals/completeness.
20. Payment-only import не меняет rates, hours, readiness, calendar или capacity.
21. Одинаковый snapshot даёт одинаковые period/rate/cutoff totals при разных timezone процесса.
22. Preview, comparison и optimizer одного сценария показывают один ForecastLedger; forecast не изменяет рабочий plan/actual до явного Transfer.

## Проверка

### Contract и unit

- Golden fixtures для plan, actual, readiness, calendar, rates, services и payments.
- Property tests:
  - conservation плановых часов;
  - conservation фактических часов: `all = budgeted + unbudgeted`;
  - raw aggregation независимо от порядка входных строк;
  - одинаковый результат при перестановке вкладок;
  - идемпотентность import batch и write retry;
  - invariance расчёта при `TZ=UTC/Europe/Kirov/America/New_York`.
- Compatibility tests для legacy baseline/history/undated facts.
- Analytics project-scope fixture с unassigned и undated leaf-задачами: они не исчезают, а меняют completeness.
- Key Metrics fixture: Bottleneck range, auto-report day, wall clock и stored `reportingPeriods` не меняют rows.
- Header revision fixture: stale schedule rollup даёт pending/`—`, а не смешанную delta.
- Import effect fixtures: TD hours-only не меняет progress; payment-only не меняет rate/master data.
- Scenario fixture: preview/comparison/optimizer имеют одинаковые forecast hours/labor/services/total и инвалидируют cache при смене dated rate или input revision.
- Duplicate manifest fixture: dry-run/apply используют одни task IDs, повтор apply не меняет totals.

### API и persistence

- PATCH 500/timeout/conflict/retry/reload.
- Revision/ETag race двух клиентов.
- Save/load двух ресурсов на одной задаче.
- Large-state import preflight и rollback.
- GET/open не меняет business timestamps.

### Browser oracle

На одном детерминированном QA-проекте проверить:

1. Gantt → Timeline → Budget → Analytics → Weekly → reload.
2. Значения и provenance до и после смены вкладки.
3. Групповые/resource filters: готовность курса и Analytics project KPI не меняются; filtered readiness отсутствует.
4. Budget cutoff и Analytics interval используют один range contract.
5. Analytics недели/циклы/кварталы меняют только группировку; общий итог и task coverage сохраняются. Изменение Bottleneck range и даты автоотчёта не меняет Key Metrics.
6. Header при задержанном schedule rollup показывает pending/`—`, затем публикует согласованные readiness/time/delta.
7. Budget визуально сохраняет текущую компоновку; payment-only fixture меняет paid/balance, но не hours/accrued.
8. Plan/actual/hybrid load имеют разные подписи и явную boundary; отсутствие actual не подменяется plan в actual mode.
9. Прямые URL каждой вкладки открывают правильный экран без autosave.
10. Console/runtime/network без ошибок; pending/missing/conflict видимы.

### QA и rollout

- После каждого логического batch: focused unit/contract test.
- Перед завершением реализации: `npm run qa:agent`.
- Для UI/API/state изменений: task-scoped preview и browser smoke.
- Для tracked scheduling/performance seams: релевантный perf guard.
- Изменение scenario optimizer/recommendations требует отдельного Eval spec до реализации.
- Миграции production DB — только отдельным manual gate с backup/rollback и read-back.
- Перед merge — явный запрос владельцу свежих totals и `T_cutover`; перед deploy — повторный read-only snapshot и объяснение дельты.

### Codex applicability

Этот документ не меняет governance. При будущей реализации нужно проверить, что новые обязательные правила находятся в `AGENTS.md` и/или `.memory-bank/*`, а не только в `.cursorrules`, и записать результат в QA активного task-плана.
