# GanttBB: Metric Coverage Matrix

- Статус: входной gate реализации SSOT.
- Revision источника: `3c36cd127608661998748897041e9d15f231d9e1`.
- Exact fixture: `42 308 563` байта, SHA-256 `44e2be405c58d996d387600e2a420afc89356dc65922b612a8e034f916805d06`.
- Business-state hash после изолированного restore: `c1c41e0554fbf1bd9a8d745181641bee95b47610bac63341964126671a321e62`; совпадает с fixture после исключения только QA-имени проекта.
- Машинный registry: [`src/lib/metrics/registry.json`](../src/lib/metrics/registry.json).
- Automated gate: `npm run qa:metric-registry`.

## Связь с charter

Matrix сохраняет один управленческий смысл для одной metric ID во всех экранах и не позволяет фильтру, cache, localStorage, timezone или порядку вкладок создавать вторую цифру. Сверенные часы и деньги остаются защищёнными control totals.

## Scope инвентаризации

Registry покрывает все семантические семейства отображаемых метрик в текущем GanttBB:

- header, Gantt, Timeline и critical path;
- task/group/project readiness, plan/actual hours и duration;
- Budget, начисления, выплаты, сальдо, services и Plan/Fact;
- Analytics Key Metrics, bottleneck/load heatmap и reporting calendar;
- Weekly project/configured-report/course readers и versioned history;
- period planning, scenarios preview/comparison/optimizer/cash flow;
- Time Doctor/payment import effects, rates, saved-state restore и persistence acknowledgement.
- административная нагрузка: dated-нормы и факты, capacity, бюджет и Analytics без задач Ганта.

Повторяющиеся строки таблиц не получают новый metric ID: они являются экземплярами одного контракта с другим `taskId`, `resourceId`, `periodId`, scope или range. Отличающийся business meaning получает отдельную metric ID.

## Зарегистрированные контракты

| Metric ID | Смысл | Основные readers | Target invariant |
|---|---|---|---|
| `persistence.write_status` | server-ack записи | autosave/UI/API | baseline сдвигается только после ack |
| `readiness.work.project` | готовность всего проекта | header, Weekly, Analytics | один baseline/full scope |
| `readiness.work.group` | готовность полного курса | Gantt, Timeline, Weekly | фильтры скрывают строки, не KPI |
| `readiness.work.task` | явный progress-факт задачи | Gantt, Timeline, Weekly | hours-only import не пишет progress |
| `calendar.elapsed.project` | календарное время | header, Weekly | project timezone + explicit asOf |
| `schedule.delta.project` | readiness − elapsed | header | одна project/schedule revision pair |
| `critical_path.tasks` | количество/доля CP-задач | Gantt | один denominator/revision |
| `critical_path.duration` | длительность CP | Gantt | timezone-stable |
| `plan.hours.task` | dated + unassigned + overflow | все plan readers | conservation до raw units |
| `actual.hours.task` | dated/undated actual seconds | все actual readers | факт не исчезает |
| `plan.hours.project` | plan всего baseline | Budget, Analytics, reports | period conservation |
| `actual.hours.project` | all actual facts | Budget, Weekly, reports | all = budgeted + unbudgeted |
| `plan.labor_cost.project` | плановая стоимость труда | Budget, Timeline, Analytics | dated rates |
| `actual.labor_cost.project` | начислено | Budget, reconciliation | raw seconds × dated rate |
| `payment.paid.project` | реальные выплаты | Budget, reconciliation | отдельный PaymentFact ledger |
| `payment.balance.project` | accrued − paid | Budget, reconciliation | raw-cents parity |
| `service.plan.period` | плановые services | Analytics, Timeline, planning | один range |
| `service.actual.period` | фактические services | Plan/Fact | один range |
| `plan.throughput.period` | плановая доля baseline | Analytics | не readiness и не elapsed |
| `plan.hours.period` | plan hours периода | Analytics, Timeline, reports | одинаковый scope/range |
| `actual.hours.period` | dated actual периода | Weekly, Plan/Fact | undated не получает выдуманную дату |
| `plan.labor_cost.period` | budget периода | Analytics, Timeline | dated allocation × dated rate |
| `plan.cost_per_percent.period` | бюджет / plan share | Analytics, scenarios | baseline обязателен |
| `plan.average_rate.period` | labor / hours | Analytics | services/payments исключены |
| `capacity.resource.period` | доступные часы | Gantt, Team, Cross-project, Analytics | один calendar resolver |
| `load.plan.resource_period` | плановая загрузка | workload readers | один allocation map |
| `load.actual.resource_period` | фактическая загрузка | actual load readers | no plan fallback |
| `load.hybrid.resource_period` | факт до boundary, план после | bottleneck/load | boundary явный |
| `load.percent.resource_period` | load / capacity | heatmaps | одинаковые thresholds |
| `forecast.finish.scenario` | forecast-финиш | preview/comparison/optimizer | один ForecastLedger |
| `forecast.hours.scenario` | forecast-часы | scenario readers | scopeHash parity |
| `forecast.labor_cost.scenario` | forecast labor | scenario readers | dated rates |
| `forecast.service_cost.scenario` | forecast services | scenario readers | отдельный ledger |
| `forecast.total_cost.scenario` | labor + services | scenario readers | не plan/actual/payment |
| `forecast.cost_per_percent.scenario` | forecast cost / baseline | comparison/optimizer | compatible scopeHash |
| `forecast.team.scenario` | team capacity/shortage | comparison/optimizer | один capacity resolver |
| `import.actual_work.effect` | Time Doctor effect | preview/apply/ledger | idempotent + provenance |
| `import.payment.effect` | payment/rate/master effects | payment import | раздельные подтверждения |
| `rate.hourly.resource` | ставка effectiveFrom | cost ledgers, Catalog | zero ≠ missing |
| `baseline.scope_snapshot` | immutable B1/B2 | history/PlanFact/cost% | scope change не переписывает историю |
| `reporting.calendar` | timezone/calendar version | periods/cutoff/rates | TZ matrix stable |
| `report.plan_fact.hours` | baseline plan vs actual | UI/markdown report | один renderer contract |
| `schedule.period_planning` | preview deadline/budget/delta | Planning | no apply before confirmation |
| `saved_state.import` | size/schema/hash restore | Load/API/SQLite | preflight before write |
| `analytics.route_state` | Analytics deep-link | URL/tab/view-state | initial open без PATCH |
| `pm.tasks.plan_fact.period` | задачи PM план / факт | Analytics KPI | correct version + completion ledger |
| `pm.tasks.completion.period` | выполнение плана задач | Analytics KPI | факт / план; zero denominator = missing |
| `pm.cost_per_progress_percent.project` | стоимость 1% прогресса проекта | Analytics KPI | project-wide труд + сервисы / weighted progress |
| `pm.cost_per_progress_percent.period` | стоимость 1% прогресса периода | Analytics KPI + расшифровка | затраты периода / earned progress периода; actual hours не знаменатель |
| `administrative.hours.period` | план/факт часов админки | Catalog, Analytics, Budget, reports, capacity | dated ledger без Task/Assignment/progress |
| `administrative.cost.period` | план/факт бюджета админки | Analytics, Budget, reports | те же dated-часы × effective rate |
| `metric.registry.coverage` | coverage самого registry | QA/owner review | неизвестный путь ломает gate |

## Writers, readers, fallback и saved copies

Полные списки для каждой строки находятся в machine registry. Automated guard требует для каждой metric ID непустые:

- business definition, nature и unit;
- writers, readers и canonical facts;
- formulaVersion, baseline, scope и range;
- fallbacks, persistence/saved copies и view dependencies;
- completeness/no-data behavior, regression guard и evidence;
- source references и связь с рекомендациями.

## Gate результата

- Зарегистрировано metric families: `52`.
- Покрыто рекомендаций: `35/35`.
- Неизвестных recommendation ID: `0`.
- Незарегистрированных обязательных полей: `0`.
- Отсутствующих source markers: `0` после успешного `npm run qa:metric-registry`.
- Проверенных source references: `97`.
- Серия `before`: `01, 03, 05, 07, 09, 11, 13, 15, 17` в [`implementation-comparison`](assets/ssot/implementation-comparison/).
- Серия `after`: `02, 04, 06, 08, 10, 12, 14, 16, 18`; Weekly `10` снят на актуальном owner snapshot после решения от 2026-07-24.
- Локальный итог: `task:qa:agent PASS`, `833` рабочих теста (`2` skipped), backend contracts `55/55`, metric registry `46/35/85`, perf-critical `2/2`, browser smoke `17` PASS (`5` skipped), console/page errors `0`.

Weekly зарегистрирован и локально переключён на ActualWorkLedger v1 после visual owner-review; historical entries сохраняют старую formula/evidence, production activation/read-back выполняется при deploy.
