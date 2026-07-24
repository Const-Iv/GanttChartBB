# GanttBB SSOT: решения после реализации

- Статус: этапы 1–9 реализованы локально и прошли deterministic/browser QA на актуальном owner snapshot. Canonical Budget v2 и Weekly ActualWorkLedger активны локально с `T_cutover=2026-07-22`; битые view-only ссылки очищаются автоматически. Не выполнены только merge, production migrations и deploy/read-back.
- Назначение: единое место для повторного рассмотрения владельцем всех отклонений, специальных переходов и неактивированных метрик.
- Исходный план: [план покрытия SSOT-багов](ssot-owner-review.md).
- Технический контракт: [SSOT-рекомендации](ssot-recommendations.md).
- Каталог изображений: [Docs/assets/ssot](assets/ssot/README.md).

## Правило заполнения

Документ обновляется после каждого логического batch реализации и обязательно перед завершением задачи. Устное сообщение или запись только в QA-логе не заменяют этот реестр.

В реестр попадает каждый случай, когда:

- новая метрика не активирована;
- применён `legacy carryover`, cutover или `Restated`;
- новая формула/подпись отличается от согласованной;
- защищённые totals совпали, но изменилось определение, scope или UI;
- существующая компоновка Budget была изменена: это отклонение от согласованного решения и требует отдельного owner-review;
- требуется отдельное решение владельца;
- предложено или выполнено объединение дублей;
- либо отклонений нет — тогда это фиксируется явно вместе с QA и production revision.

## Обязательные контрольные ворота

### Перед merge в main

Агент обязан запросить у владельца актуальные контрольные данные проекта и предлагаемую дату `T_cutover`. После ответа в этом документе фиксируются:

- owner-confirmed display values;
- read-only raw snapshot в seconds/cents;
- `projectRevision`, `scope`, `cutoff`, `sourceHash`;
- `scheduleRevision`, reporting timezone/calendar version и источник reporting range;
- `all/budgeted/unbudgeted/undated` actual seconds;
- раздельные `accrued/paid/balance` в raw cents;
- сравнение с предыдущим защищённым snapshot;
- список новых бизнес-фактов после предыдущего среза;
- shadow parity новой формулы;
- решение: merge выключенного кода разрешён / merge ожидает свежий эталон.

Без подтверждённого свежего эталона merge SSOT-реализации не начинается. Несовпадение shadow-формулы не блокирует общий merge выключенного кода, но блокирует активацию только этой метрики.

### Перед deploy

Агент повторяет read-only production snapshot. Если после merge появились новые часы, деньги, выплаты или изменения scope, они фиксируются отдельной дельтой к merge snapshot. Контроль обновляется до свежего среза; новая метрика не активируется до точного parity.

### Перед объединением дублей

Владелец получает отдельный manifest с точными `retainedTaskId`, `duplicateTaskId`, названиями, доказательством дубля, переносимыми фактами, конфликтами и ожидаемыми totals после операции. Разрешение даётся отдельно для каждой пары. Пары без решения не изменяются.

## Текущий статус

Реализация утверждена владельцем 2026-07-23. Решениями от 2026-07-24 владелец разблокировал Weekly, подтвердил Budget Restated, `T_cutover=2026-07-22` и удаление восьми orphan assignments. Локальная реализация и QA этих решений завершены; source JSON и production не изменялись. Production migrations, применение data repair, merge и deploy остаются отдельными release-gates.

## Проверка актуального owner snapshot — 2026-07-23 22:48

### Какой файл проверен

- Источник: [промежуточный MBA RUS от 2026-07-23 22:48](</Volumes/Mac Gvozdi/Yandex.Disk.localized/1. Загрузки/промежуточный_MBA_RUS_2026.07.23_191722_2026.07.23_22.48.json>).
- Размер: `6 604 924` байта.
- SHA-256: `06b520833de7cd85e6b81a5f7d6a1b8712d95824f04a9ad0d2a43e9ea1351b65`.
- Project/timezone: `MBA RUS`, `Indian/Antananarivo` (`UTC+03:00`).
- Состав: `2 729` задач, `27` групп, `17` ресурсов, `2 492` назначения, `70` отчётных периодов, `5` weekly-записей, `0` scenarios, `0` plan-baselines, `0` period plan versions.
- Raw workspace preflight: `HTTP 200`, `mode=preflight`, hash совпал; SHA-256 QA-БД до/после preflight не изменился.
- Это свежий release snapshot, а не замена immutable visual fixture. Серия `before/after` использует предыдущий snapshot: `2 982` задачи, `2 661` назначение, `6` scenarios и `5` plan-baselines.

### Что доказано по данным

| Контур | Активное/видимое значение | Canonical/shadow | Результат |
|---|---:|---:|---|
| Actual ledger | legacy readers расходятся между собой | `4 847 586` секунд = `1346:33:06`; dated/budgeted `100%`, undated/unbudgeted `0` | Canonical ledger полный |
| Budget hours | `As reported 1346:44` | `Restated 1346:33:06` | Canonical Budget v2 активен локально; обе версии видны |
| Budget accrued | `As reported $12 905,37` | `Restated $12 905,01` | Canonical Budget v2 активен локально; display `$12 905,0` |
| Budget paid | `$8 270,00` | `$8 270,00` | PASS |
| Budget balance | `As reported $4 635,37` | `Restated $4 635,01` | Canonical Budget v2 активен локально; display `$4 635,0` |
| Analytics Key Metrics | весь project scope | `2 280 / 2 491` leaf-задач включены; `211` incomplete | `partial`: `108` без assignment, `144` без planned hours; причины пересекаются |
| Weekly total actual | `As reported 1346:38` | `Restated 1346:33:06` | ActualWorkLedger v1 активен локально; scopes и counts видны |

Разница Budget возникает из-за legacy cumulative rounding по строкам. Canonical v2 сначала хранит/суммирует raw seconds и округляет итог один раз. Владелец признал это исправлением расчёта 2026-07-24; прежняя версия сохранена рядом как `As reported`, новая активна локально как `Restated`.

### Где смотреть Weekly и что решить

- Текущий визуальный экран на immutable fixture: [`09-weekly-main-before.png`](assets/ssot/implementation-comparison/09-weekly-main-before.png).
- Общий индекс сравнений: [`00-comparison-index.md`](assets/ssot/implementation-comparison/00-comparison-index.md).
- После решения владельца браузер на актуальном snapshot показывает: прогресс `48,00%`, время до дедлайна `61,38%`, неделя `план 106:28 / факт 96:04`, всего факт `Restated 1346:33:06`; `As reported 1346:38` сохранён рядом.
- Реализованный экран: [`10-weekly-main-after.png`](assets/ssot/implementation-comparison/10-weekly-main-after.png). Это свежий owner snapshot, поэтому он не используется как pixel-parity пара к историческому fixture `09`.
- Этап 9 разблокирован владельцем 2026-07-24 и реализован: Weekly использует ActualWorkLedger с двумя явными scope — `строки отчёта` и `проект всего`, плюс included/excluded counts.
- Исторические weekly-записи не переписываются; evidence добавляется только в новые сгенерированные snapshots.

### Восемь orphan assignments

Все восемь строк ссылаются на отсутствующие задачи, но существующие ресурсы; у всех `actualHours=0`, `actualDaily` отсутствует. Они не содержат факта времени и не участвуют в canonical ledger:

1. `task-1779105440866-18` → `res-1776940392840`, units `100`;
2. `task-1779105440866-19` → `res-1776940392840`, units `100`;
3. `task-1779105440866-20` → `res-1776940683638`, units `100`;
4. `task-1779105440866-21` → `res-1776940683638`, units `100`;
5. `task-scenario-1778243843150-339-6` → `res-1776940392840`, units `1,11`;
6. `task-scenario-1778243843150-340-6` → `res-1776940683638`, units `3,57`;
7. `task-scenario-1778243843150-341-6` → `res-1776940683638`, units `4,76`;
8. `task-scenario-1778243843150-342-1` → `res-1776940683638`, units `42,86`.

Владелец разрешил удалить именно эти восемь строк 2026-07-24. Реализован fail-closed [repair manifest](assets/ssot/owner-decisions/2026-07-24-orphan-assignment-repair.json): isolated apply дал `2 492 → 2 484` assignments, `orphan=0`, actual total сохранился `4 847 586` секунд, повторный apply идемпотентен. Source JSON и production не менялись; production apply и последующий FK gate выполняются только на deploy после backup/read-back.

### Дубли

- Assignment natural-key duplicates: `0`.
- Rate natural-key duplicates: `0`.
- Load natural-key duplicates: `0`.
- Exact payment duplicates: `0`.
- Решение владельца не требуется: ничего не объединять. Прежняя фраза «дубли не объединялись» означала отсутствие операции, а не наличие неразобранных пар.

### Битые view-only ссылки

- `selectedPlanBaselineId=plan-1783601082801-s7tnjm`, но plan-baselines в snapshot: `0`.
- `selectedScenarioIds=scenario-1778223824659-twf5s4, scenario-1778224830477-j8cq9l`, но scenarios в snapshot: `0`.
- До исправления browser oracle воспроизводил `404 /gant/api/plans/plan-1783601082801-s7tnjm` на Analytics и Budget.
- TRIZ: разделить business collections и view selection. На restore/hydration валидировать ссылки по фактически загруженным IDs; отсутствующие IDs очищать только из view state. Tasks, facts, history и business revision не менять.
- Статус: системный guard реализован на backend restore и frontend hydration. Он атомарно очищает только отсутствующие baseline/scenario IDs, сохраняет business facts и revision. Regression tests PASS; на актуальном snapshot read-back даёт `selectedBaselineId=null`, `selectedScenarioIds=[]`, все runtime API-запросы `200`, console errors `0`.

### Production migrations

| Migration ID | Что меняет | Рекомендация |
|---|---|---|
| `20260723_project_write_revisions` | `business_revision`, `view_revision`, `view_updated_at`, таблица idempotent write receipts | Применять после backup и `db:prod:status`; DDL не меняет business facts |
| `20260723_assignments_actual_provenance` | JSON provenance для dated actual facts и защита source-row identity | Применять после backup; legacy facts остаются без переписывания |
| `20260723_fact_natural_key_guards` | UNIQUE для rate/load natural keys и nonnegative triggers для rates/loads/assignments | Текущий snapshot проходит collision/nonnegative preflight; применять после prod preflight |

Фактический список pending migrations на production в этой проверке не читался. По решению владельца `db:prod:status`, backup, manual migrations, orphan repair/FK preflight и authoritative read-back выполняются на этапе deploy. До этого production DB integrity gate остаётся открытым и production не меняется.

### Конкретный owner decision pack

1. **Weekly:** принято 2026-07-24; этап 9 разблокирован, `As reported 1346:38 → Restated 1346:33:06` реализовано локально.
2. **Budget:** принято 2026-07-24; canonical v2 признан исправлением cumulative rounding, `As reported` сохранён рядом с активным локальным `Restated`.
3. **T_cutover:** подтверждён `2026-07-22` в `Indian/Antananarivo`; дата реализована в общем activation contract.
4. **Orphan assignments:** удаление восьми перечисленных строк разрешено; fail-closed repair и manifest готовы, production apply отложен до deploy.
5. **View-only ссылки:** автоматический guard реализован; business facts/revision не меняются.
6. **Дубли:** закрыть gate без операций — найдено `0` пар.
7. **Production migrations:** владелец решил проверять и выполнять их при deploy: `db:prod:status → triage → backup → manual migrate/repair → read-back`; сейчас production не менялся.

Локальная реализация owner decisions завершена. До полного release остаются свежий merge snapshot, merge, production migration/repair gate, deploy и authoritative production read-back.

## DEC-001 — Версионный write acknowledgment и разделение business/view revision

- Статус: принято; новая формула не активировалась, бизнес-метрики не пересчитывались
- Batch / commit / production revision: P0 write safety; рабочее дерево до commit; production не изменён
- Metric ID: `persistence.write_status`, `saved_state.business_revision`, `saved_state.view_revision`, `route.project_tab`
- Экран и scope: весь project workspace; autosave PATCH; прямой deep link Analytics
- Input project/schedule revisions: QA business revision `0`; schedule revision не менялась
- Reporting range source / timezone / calendar version: не применимо; project timezone `Indian/Antananarivo`
- Контрольный snapshot: exact MBA RUS fixture, SHA-256 `44e2be405c58d996d387600e2a420afc89356dc65922b612a8e034f916805d06`; immutable DB SHA-256 `34d9ba7ecbba22c4eb17cdca4799a36f325b65ff76852185c11d4a16cb3ed03b`
- Owner-confirmed values и дата подтверждения: Budget hours/cost и payments защищены планом; свежий production эталон требуется перед merge
- Merge snapshot / projectRevision / sourceHash: не выполнялся; QA business revision `0`
- Deploy snapshot и дельта после merge: не выполнялся
- Старая формула и версия: fire-and-forget PATCH, HTTP-ошибка логировалась и скрывалась; один `updated_at` для business и view
- Новая формула и версия: `changeId + baseProjectRevision + baseViewRevision → applied/projectRevision/viewRevision`; retry сохраняет тот же `changeId`
- Старое raw/display value: статус записи отсутствовал; direct `?tab=analytics` мог оставить Scenario; view PATCH менял business `updated_at`
- Новое raw/display value: `Сохранено / Сохранение / Не сохранено / Конфликт версии`; direct URL открывает Analytics; view-only write дал `business 0→0`, `view 0→1`, retry `view 1→2`
- Дельта: business facts/totals `0`; business revision `0`; только view revision меняется при переключении вкладки
- Причина расхождения или изменения: отсутствовали versioned ack, идемпотентность, conflict handling и разделение business/view состояния
- Автоматически выполненное безопасное действие: SQLite migration добавляет revision columns и receipt journal без пересчёта существующих данных; production migration не применялась
- Что продолжает работать до решения: текущие формулы, Budget, Time Doctor, payments и Weekly не менялись
- Рекомендованный вариант и почему: оставить контракт активным — он закрывает скрытую потерю записи и P2-6 без изменения бизнес-цифр
- Альтернативы: возврат к fire-and-forget отклонён как небезопасный
- Риск каждого варианта: новая schema migration требует штатного manual production migration gate; старый вариант может молча терять facts
- Рисунок «до»: `Docs/assets/ssot/implementation-comparison/17-analytics-deeplink-before.png`
- Рисунок «после»: `Docs/assets/ssot/implementation-comparison/18-analytics-deeplink-after.png`
- Duplicate manifest / разрешённые пары (если применимо): не применимо
- Import effect manifest: не применимо
- Forecast ledger/source: не применимо
- Actual buckets: не изменялись
- Budget parity: исходная task-scoped DB и immutable snapshot разделены; business writes отсутствуют
- Raw parity до/после duplicate migration: не применимо
- Решение владельца: общий план утверждён; отдельное production migration/merge решение ещё не запрашивалось
- Дата решения: 2026-07-23
- QA: `qa:contracts` 46/46; API contract 9/9; DB write contract 4/4; typecheck PASS; browser direct-open/PATCH/forced-500/retry PASS; console errors без mock 0

## DEC-002 — Единая готовность проекта и полный scope Analytics

- Статус: локально активировано; production не изменён
- Batch / commit / production revision: этапы 2 и 5; рабочее дерево до commit; production revision не снималась
- Metric ID: `readiness.work.project`, `readiness.work.group`, `readiness.work.task`, `calendar.elapsed.project`, `schedule.delta.project`, `plan.throughput.period`, `plan.hours.period`, `plan.labor_cost.period`, `plan.cost_per_percent.period`, `plan.average_rate.period`
- Экран и scope: Header, Gantt, Timeline, Analytics Key Metrics; полный scope выбранного baseline, фильтры меняют строки, но не KPI
- Input project/schedule revisions: QA `project r0`, `schedule s0`; stale envelope скрывается до совпадения revision pair
- Reporting range source / timezone / calendar version: границы проекта `23.04.2026 — 16.09.2026`; `Indian/Antananarivo`; общий reporting calendar остаётся compatibility v1
- Контрольный snapshot: exact MBA RUS fixture; business-state hash `c1c41e0554fbf1bd9a8d745181641bee95b47610bac63341964126671a321e62`
- Старая формула и версия: Timeline мог показывать loaded/filtered progress, Analytics называл плановую долю «прогрессом» и мог зависеть от соседних controls
- Новая формула и версия: readiness полного состава leaf-задач; Key Metrics использует все leaf-задачи и назначения выбранного baseline, а period control меняет только календарную группировку
- Старое raw/display value: курс 1.3 — Gantt `78%`, Timeline `10%`; Analytics без явного scope/completeness
- Новое raw/display value: курс 1.3 — Gantt `78%`, Timeline `78%`; Analytics badge `Охват: весь проект`, baseline и `partial 2346/2504`
- Дельта: конфликт reader-ов устранён; protected Budget/payment totals `0`
- Причина расхождения или изменения: разные selectors и скрытая зависимость от загруженного/отфильтрованного состава
- Автоматически выполненное безопасное действие: общий readiness selector, общий formatter, coverage diagnostics и regression guards
- Что продолжает работать до решения: Weekly сохраняет старый reader и историю
- Рекомендованный вариант и почему: оставить Gantt/Timeline/Analytics на общих selectors; это соответствует видимому scope и не меняет факты
- Риск каждого варианта: возврат filtered KPI снова создаст две управленческие цифры; раннее переключение Weekly изменит исторический смысл без owner-review
- Рисунок «до»: `01-gantt-main-before.png`, `03-timeline-main-before.png`, `07-analytics-key-metrics-before.png`
- Рисунок «после»: `02-gantt-main-after.png`, `04-timeline-main-after.png`, `08-analytics-key-metrics-after.png`
- Решение владельца: общий план утверждён; отдельное Weekly-решение ожидается
- Дата решения: 2026-07-23
- QA: readiness regressions `10/10`; Key Metrics tests `13/13`; browser Gantt → Timeline → Analytics → reload PASS; console/page errors `0`

## DEC-003 — Baseline v2 и Plan/Fact без подмены плана фактом

- Статус: контракт и renderer реализованы локально; новый baseline на контрольном проекте не создавался
- Batch / commit / production revision: этапы 3 и 4; до commit; production не изменён
- Metric ID: `baseline.scope_snapshot`, `report.plan_fact.hours`, `plan.hours.task`, `actual.hours.period`, `service.plan.period`, `service.actual.period`
- Экран и scope: baseline history, Analytics Plan/Fact, period reports; выбранный immutable scope
- Reporting range source / timezone / calendar version: явные reporting periods; undated actual не получает выдуманную дату
- Старая формула и версия: `plan-fact/v1-legacy-actual-as-plan`; baseline `actualDaily` мог трактоваться как план, total-only actual — попадать в дату старта задачи
- Новая формула и версия: `metric-baseline/v2`; `plan-fact/v2-allocation-vs-dated-actual`; план только из `plannedDailyHours`/allocation, факт только из dated actual facts
- Старое raw/display value: потенциально зависело от baseline actual facts и fallback-date
- Новое raw/display value: изменение baseline `actualDaily` не меняет plan; `actualHours` без даты не входит ни в один период и остаётся completeness debt
- Дельта: protected totals не пересчитаны; меняется только семантически ошибочная детализация Plan/Fact
- Автоматически выполненное безопасное действие: immutable v2 wrapper, обязательный source для `Restated`, отдельные `As reported`/`Restated`, reusable collectors plan/actual
- Что продолжает работать до решения: 5 legacy baselines остаются read-only; новый B2 и `T_cutover` не создавались
- Рекомендованный вариант и почему: создавать B2 только после fresh owner snapshot и подтверждённой даты перехода
- Альтернативы: переписать B1 отклонено; датировать total-only actual автоматически отклонено
- Риск каждого варианта: прежние fallback-и делают историю невоспроизводимой; ранний B2 меняет denominator без согласования
- Рисунок «до»: `07-analytics-key-metrics-before.png`, `13-planning-main-before.png`
- Рисунок «после»: `08-analytics-key-metrics-after.png`, `14-planning-main-after.png`
- Решение владельца: схема разрешена общим планом; B2/`T_cutover` ожидают отдельного fresh gate
- Дата решения: 2026-07-23
- QA: baseline DB contracts PASS; Plan/Fact + period report `15/15`; специальные guards «baseline actual не меняет plan» и «undated не попадает в period» PASS

## DEC-004 — Actual ledger и Budget canonical shadow при неизменных control totals

- Статус: actual ledger активен; canonical payment reconciliation оставлен в shadow до merge snapshot
- Batch / commit / production revision: этапы 4 и 7; до commit; production не изменён
- Metric ID: `actual.hours.task`, `actual.hours.project`, `actual.labor_cost.project`, `payment.paid.project`, `payment.balance.project`, `rate.hourly.resource`
- Экран и scope: Budget и reconciliation; все факты проекта с buckets `dated/undated/budgeted/unbudgeted`
- Контрольный snapshot: immutable QA DB SHA-256 `34d9ba7ecbba22c4eb17cdca4799a36f325b65ff76852185c11d4a16cb3ed03b`
- Старая формула и версия: eligibility/rounding и compatibility totals в нескольких readers
- Новая формула и версия: `actual-hours-project/v2-ledger-buckets`; `actual-labor/v2-canonical-shadow-ledger`; raw hours × dated rate, одно финальное округление
- Старое raw/display value: hours `2349:48 / 1468:48 / 1328:16 / −140:32`; cost `$21,415.2 / $13,414.1 / $12,707.6 / −$706.5`; payments `$12,707.9 / $8,270.0 / $4,437.9`
- Новое raw/display value: те же значения до последнего отображаемого разряда; canonical accrued `$12,707.63`, `undated=0.00 ч`, `unbudgeted=0.00 ч`
- Дельта: display control totals `0`; business revision после browser oracle `0`
- Причина расхождения или изменения: новая модель делает источники и completeness явными, но не должна менять сверенные итоги без fresh parity
- Автоматически выполненное безопасное действие: compatibility formula оставлена активной; canonical v2 показан в provenance как shadow
- Что продолжает работать до решения: текущая компоновка Budget и все payment totals
- Рекомендованный вариант и почему: активировать canonical reconciliation только после точного raw-cents сравнения на fresh owner snapshot
- Альтернативы: немедленное переключение отклонено; ручная правка фактов ради parity запрещена
- Риск каждого варианта: раннее переключение может изменить закрытые деньги; вечный compatibility carryover сохраняет технический долг
- Рисунок «до»: `05-budget-main-before.png`
- Рисунок «после»: `06-budget-main-after.png`
- Actual buckets: `dated` покрывает контрольный срез; `undated=0.00 ч`, `unbudgeted=0.00 ч`; all/budgeted parity подтверждён для fixture
- Budget parity: accrued display `$12,707.6`, canonical raw `$12,707.63`; paid `$8,270.0`; balance display `$4,437.9`
- Решение владельца: implementation разрешён; активация canonical v2 ожидает fresh merge snapshot
- Дата решения: 2026-07-23
- QA: actual ledger + payment reconciliation `14/14`; Budget UI `9/9`; browser totals PASS

## DEC-005 — Раздельные и идемпотентные импорты с provenance

- Статус: локально реализовано; реальные import batches на fixture не применялись
- Batch / commit / production revision: этапы 6 и 7; до commit; production не изменён
- Metric ID: `import.actual_work.effect`, `import.payment.effect`
- Экран и scope: Time Doctor и импорт выплат; только явно выбранные строки/effect classes
- Старая формула и версия: TD batch без устойчивого source-row identity; payment import мог объединять payments, rates и master data одним действием
- Новая формула и версия: `td-import/v2-provenance-idempotent`; `payment-import/v2-split-effect-manifest`; SHA-256 источника, source row ID, before/after effect hashes
- Дельта: hours-only TD не меняет progress/status/schedule; повторный source row игнорируется; payment-only не меняет rates/master data
- Автоматически выполненное безопасное действие: schema provenance для assignment actual facts, uniqueness `(task, resource, date, sourceRowId)`, отдельные payment-only и master/rate confirmations
- Что продолжает работать до решения: ручные/legacy факты читаются как неизвестное provenance без их переписывания
- Рекомендованный вариант и почему: использовать split confirmations; это исключает скрытые побочные эффекты
- Риск каждого варианта: combined apply может менять справочники без согласия; legacy facts остаются менее трассируемыми
- Import effect manifest: actual-work / progress / payment / rate / master data разделены; source hash обязателен для нового batch
- Рисунок «до»: `05-budget-main-before.png`
- Рисунок «после»: `06-budget-main-after.png`
- Решение владельца: общий контракт утверждён; фактический import требует обычного preview/confirmation
- Дата решения: 2026-07-23
- QA: Time Doctor и payment planner в объединённом targeted gate `106/106`; полный suite PASS

## DEC-006 — Единая capacity, явные load modes и ForecastLedger

- Статус: capacity и ForecastLedger активны локально; Gantt `load.hybrid/v2` оставлен shadow
- Batch / commit / production revision: этап 8; до commit; production не изменён
- Metric ID: `capacity.resource.period`, `load.plan.resource_period`, `load.actual.resource_period`, `load.hybrid.resource_period`, `load.percent.resource_period`, `forecast.*`, `schedule.period_planning`, `reporting.calendar`
- Экран и scope: Gantt heatmap, Analytics bottleneck, cross-project workload, Planning, Scenarios
- Старая формула и версия: несколько capacity resolvers и hybrid-by-presence; scenario readers могли расходиться по scope/cache
- Новая формула и версия: общий dated capacity resolver frontend/backend; `load.actual/v2` без plan fallback; `load.hybrid/v2` с явной boundary; единый `ForecastLedger v1` для preview/comparison/optimizer
- Автоматически выполненное безопасное действие: backend adapter исправляет интервальные exceptions; общий fixture проверяет parity; scenario scope/input revision/formula/completeness показываются до сравнения
- Что продолжает работать до решения: Gantt compatibility heatmap; reporting calendar `v1-legacy-process-tz`
- Рекомендованный вариант и почему: активировать Gantt boundary mode только после свежей визуальной и raw parity; versioned reporting calendar вынести в отдельный cutover
- Альтернативы: переключение по наличию строки оставлено только как carryover; смешивание forecast с actual отклонено
- Риск каждого варианта: ранний cutover heatmap меняет управленческие цвета; сохранение legacy calendar оставляет долг, хотя текущая TZ-матрица стабильна
- Forecast ledger/source: preview/comparison/optimizer используют один scope hash; incompatible scope блокируется
- Рисунок «до»: `11-resource-load-before.png`, `13-planning-main-before.png`, `15-scenarios-main-before.png`
- Рисунок «после»: `12-resource-load-after.png`, `14-planning-main-after.png`, `16-scenarios-main-after.png`
- Решение владельца: локальная реализация утверждена; активация Gantt hybrid и calendar cutover ожидают отдельного parity
- Дата решения: 2026-07-23
- QA: capacity frontend/backend fixtures PASS; scenario tests `18/18`; perf-critical `2/2`; TZ matrix `37/37` в трёх системных зонах

## DEC-007 — SQLite guards и безопасный большой workspace import

- Статус: локальные migrations и endpoint реализованы; production migration не применялась
- Batch / commit / production revision: этапы 1 и 8; до commit; production не изменён
- Metric ID: `saved_state.import`, `persistence.write_status`
- Экран и scope: один target project; raw document до `96 MB`; preflight → exact SHA-256 apply
- Старая формула и версия: JSON restore проходил через общий body parser; natural keys и отрицательные facts были защищены неполно
- Новая формула и версия: `workspace-import/v2-raw-preflight-hash-apply`; отдельный raw endpoint на `/api/workspace-import` и `/gant/api/workspace-import`; транзакционная валидация перед записью
- Collision preflight: assignment duplicates `0`, rate duplicates `0`, load duplicates `0`, payment duplicates `0`; orphan assignments `8`; остальные orphan/invalid `0`
- Автоматически выполненное безопасное действие: UNIQUE для rate/load natural keys, nonnegative triggers, JSON provenance uniqueness; FK для assignments не включён из-за 8 legacy orphan rows
- Что продолжает работать до решения: legacy restore endpoint как compatibility path; существующие orphan assignments не удалялись и не переписывались
- Рекомендованный вариант и почему: сначала owner-approved repair manifest для 8 orphan assignments, затем отдельная FK migration
- Альтернативы: каскадное удаление/авторемонт отклонены как риск потери фактов
- Риск каждого варианта: без FK возможны новые связи только там, где нет route validation; автоматическое удаление может потерять историю
- Duplicate manifest / разрешённые пары: предложено `0`, разрешено `0`, объединено `0`; кнопка repair отключена до manifest/owner approval
- Raw parity до/после duplicate migration: duplicate migration не выполнялась
- Решение владельца: безопасные guards входят в реализацию; orphan repair и production migration требуют отдельного решения
- Дата решения: 2026-07-23
- QA: DB migrations `4/4`; write guards `5/5`; workspace import large/hash/no-write `3/3`; backend contracts `52/52`

## DEC-008 — Итог активации и незакрытые ручные ворота

- Статус: этапы 1–8 реализованы и проверены локально; общий план не завершён из-за этапа 9 и release gates
- Полностью зарегистрировано метрик: `46`; рекомендаций `35/35`; source refs `85`
- Активировано локально новых/исправленных contracts: versioned write ack, readiness selectors, Key Metrics full-baseline scope, actual ledger, Plan/Fact v2, baseline v2 support, TD/payment manifests, capacity resolver, ForecastLedger, raw workspace import, shared formatters и provenance UI
- Оставлено на старой активной формуле: Budget compatibility reconciliation, Gantt hybrid-by-presence, общий reporting calendar v1, Weekly readers/config/history
- Carryover/cutover/restatement: Budget и Gantt — shadow carryover; reporting calendar — отдельный будущий cutover; legacy baselines — `As reported`, `Restated` только с source; `T_cutover` не выбран
- Fresh owner totals / merge snapshot: не запрашивались, потому что merge не выполняется в этом handoff
- Deploy snapshot / production read-back: не выполнялись
- Duplicate pairs: предложено `0`, разрешено `0`, отклонено `0`, объединено `0`
- Решения, ожидающие владельца: visual Weekly; fresh control totals и `T_cutover` перед merge; activation Budget/Gantt/calendar; repair 8 orphan assignments; production migrations; merge/deploy
- Visual evidence: `Docs/assets/ssot/implementation-comparison/00-comparison-index.md`; восемь after-файлов для разблокированных контуров; Weekly after отсутствует по правилу этапа 9
- QA revision: `qa:agent` PASS — lint, typecheck, `828/828` рабочих тестов, build; backend contracts `52/52`; perf `2/2`; registry `46 / 35 / 85`. Browser errors: `0` на immutable implementation fixture; `1` на актуальном owner snapshot из-за stale `selectedPlanBaselineId`.
- Codex applicability: новые process/git/QA/governance rules не добавлялись; `AGENTS.md`, `.memory-bank/*` и `.cursorrules` не изменялись, обязательное правило не осталось только в compatibility mirror
- Production read-back: не применимо — production не изменён
- Решение владельца: локальная реализация выполнена; следующие действия требуют отдельных подтверждений
- Дата решения: 2026-07-23

## Формат записи

```markdown
## DEC-001 — Короткое название

- Статус: требует решения | принято | отклонено | метрика активирована | оставлена старая формула
- Batch / commit / production revision:
- Metric ID:
- Экран и scope:
- Input project/schedule revisions:
- Reporting range source / timezone / calendar version:
- Контрольный snapshot:
- Owner-confirmed values и дата подтверждения:
- Merge snapshot / projectRevision / sourceHash:
- Deploy snapshot и дельта после merge:
- Старая формула и версия:
- Новая формула и версия:
- Старое raw/display value:
- Новое raw/display value:
- Дельта:
- Причина расхождения или изменения:
- Автоматически выполненное безопасное действие:
- Что продолжает работать до решения:
- Рекомендованный вариант и почему:
- Альтернативы:
- Риск каждого варианта:
- Рисунок «до»:
- Рисунок «после»:
- Duplicate manifest / разрешённые пары (если применимо):
- Import effect manifest: actual-work / progress / payment / rate / master data (если применимо):
- Forecast ledger/source: preview / comparison / optimizer / cache revision (если применимо):
- Actual buckets: all / dated / undated / budgeted / unbudgeted:
- Budget parity: accrued / paid / balance:
- Raw parity до/после duplicate migration (если применимо):
- Решение владельца:
- Дата решения:
```

## Итоговый блок перед завершением реализации

Перед финальным handoff агент заполняет:

- количество полностью совпавших метрик;
- количество активированных новых метрик;
- количество метрик, оставленных на старой формуле;
- список carryover/cutover/restatement;
- подтверждённый `T_cutover`, merge snapshot и deploy snapshot;
- список предложенных, разрешённых, отклонённых и фактически объединённых пар дублей;
- список решений, ожидающих владельца;
- ссылки на нумерованный каталог изображений;
- QA revision и production read-back.

### Состояние на 2026-07-23

- Полностью зарегистрировано: `46` metric contracts, `35/35` рекомендаций, `85` source refs.
- Локальный QA: `qa:agent PASS`, `828/828` рабочих тестов, backend contracts `52/52`, perf-critical `2/2`, TZ matrix `37/37 × 3`. Browser console/page errors: `0` на immutable implementation fixture; `1` на актуальном owner snapshot из-за отсутствующего выбранного baseline.
- Control totals на immutable fixture: hours, budget и payments совпали; `business_revision=0`, `view_revision=8` после browser oracle. На актуальном owner snapshot exact Budget parity не пройдена: `−0,19 ч / −$0,36`.
- Compatibility active: Budget reconciliation, Gantt hybrid heatmap, reporting calendar v1, Weekly.
- Shadow/carryover: canonical Budget v2, Gantt boundary hybrid v2; historical baselines сохраняются как `As reported`.
- `T_cutover`, fresh merge snapshot, deploy snapshot и production read-back: не выполнялись.
- Дубли на актуальном owner snapshot: `0` natural-key/exact пар; объединение не требуется.
- Ожидают владельца: Weekly stage 9; подтверждение `As reported/Restated` для Budget; `T_cutover`; repair восьми orphan assignments; production migration; merge и deploy. Stale view references требуют исправления до merge без отдельного бизнес-решения.
