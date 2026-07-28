Название задачи: Вернуть спокойный UI без отката SSOT
Тип задачи: behavior-change
Дата создания: 2026-07-28 13:11

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Коротко

- Убрать из обычного интерфейса технические SSOT-плашки, англоязычные внутренние термины и ошибочно переименованные пользовательские подписи, появившиеся после системной задачи `019f8f34-8708-7503-8eb9-6988ba471ba2`.
- Сохранить новые расчёты, `ActualWorkLedger`, `Canonical Budget v2`, `ForecastLedger`, provenance, revisioned save, идемпотентность импортов, split-effects и остальные контракты единого источника правды.
- Оставить видимыми только сообщения, на которые пользователь должен отреагировать: ошибка, конфликт, неполные или блокирующие данные, опасное действие и явный выбор.

## Связь с charter проекта

- GanttBB должен давать руководителю понятный рабочий план в одном интерфейсе, а UI обязан показывать те же расчёты, которые сохраняются через API и SQLite.
- Задача улучшает понятность рабочего контура и не выходит за границы GanttBB: меняется только presentation-layer, а источники данных, расчёты, API, SQLite и пользовательские факты остаются каноническими.
- Продуктовый инвариант сохраняется: UI и сохранённое состояние не расходятся; техническая доказательность переносится из постоянных плашек во внутренние metadata/snapshot/tests, а не удаляется из системы.

## Цель

- Вернуть интерфейсу вид до SSOT-диагностических вставок: без постоянных служебных блоков и внутренних названий вроде `Restated`, `PaymentFact`, `RateFact`, `ForecastLedger`, `scopeHash`, revision pairs и SHA-хешей на обычных рабочих экранах.
- Не вернуть старые ошибки данных и не сделать тексты ложными: поведение импортов, расчётов, сохранения и защитных блокировок остаётся новым и безопасным.

## Контекст

### Как работает сейчас

- Системный план находился в `Docs/ssot-owner-review.md` и был реализован коммитом `314588337f6d247beb503c13689d4d945720838f` в задаче `019f8f34-8708-7503-8eb9-6988ba471ba2`.
- Коммит изменил 108 файлов и вместе с SSOT-контрактами добавил presentation-layer диагностику в `src/app/page.tsx`, `src/app/_components/WeeklyReportPanel.tsx` и новый `src/app/_components/MetricProvenancePanel.tsx`.
- Задача `019fa514-0948-75f0-914b-4cd8a5b2e633` уже убрала `Restated / As reported / Scope` из пользовательского weekly markdown, но оставила диагностическую карточку `ActualWorkLedger` в UI.
- На приложенном скриншоте видна дополнительная синяя плашка `Режим: только часы`; тот же класс presentation-регрессии присутствует в Budget, Weekly, Analytics, импорте выплат, сценариях и общей полосе определения метрик.
- `src/app/page.tsx` — одновременно главный hotspot и bug magnet репозитория, поэтому откат всего коммита или широкая перепись компонента недопустимы.

### Проблема

- Внутренние доказательства SSOT стали постоянной частью рабочего интерфейса и конкурируют с основной задачей пользователя.
- Часть привычных бизнес-подписей была заменена технически более точными, но нежелательными для владельца формулировками.
- Полный revert `31458833` вернёт скрытые потери сохранения, разные формулы между экранами, побочные эффекты импортов и другие уже исправленные дефекты.

### Где и кем используется результат

- Руководитель проекта ежедневно работает с шапкой проекта, Gantt, Timeline, Budget, Analytics, Weekly, сценариями и импортами Time Doctor/выплат.
- Результат должен сократить визуальный шум без изменения цифр, действий и сохранённого состояния.

### Что именно откатываем по UI

| Поверхность | Ошибочное текущее представление | Планируемое представление | Что обязательно сохраняется |
| --- | --- | --- | --- |
| Все вкладки проекта | Полоса `Источник и определения метрик · … · r…/s…` и раскрываемый реестр | Полностью убрать из рабочего UI | `src/lib/metrics/registry.json`, registry/guards, revisions, formula versions и metadata остаются внутренним SSOT |
| Шапка проекта | Постоянная зелёная плашка `Сохранено · r…` | В нормальном сохранённом состоянии плашку не показывать; показывать только `Сохранение…`, несохранённые изменения, ошибку и конфликт | versioned ack, retry queue, `Повторить`, `Перезагрузить`, business/view revision и отсутствие silent failure |
| Шапка проекта | `Готовность работ` и технический tooltip с revision pairs | Вернуть пользовательскую подпись `Прогресс` и понятное прежнее описание расчёта | readiness selector, freshness gate и значения метрик |
| Weekly | Жёлтая карточка `ActualWorkLedger v1 / Restated / As reported / Полнота` | Убрать карточку целиком | `actualLedger` в snapshot, расчёт часов и уже восстановленный legacy markdown |
| Budget | Жёлтая карточка `Canonical Budget v2 / Restated / As reported` | Убрать карточку целиком | canonical totals, cutover, reconciliation, undated/unbudgeted diagnostics и красное actionable-предупреждение о фактах вне бюджета |
| Time Doctor | Синяя плашка `Режим: только часы`, имя файла и SHA-256 | Убрать только эту плашку | существующая сводка применения, выбор `Завершить задачу`, hours-only invariant, source hash/provenance и идемпотентность |
| Импорт выплат | Синяя hash/effect-manifest плашка и тексты `Payment-only`, `PaymentFact`, `RateFact`, `master-data effect`, `capacity` | Убрать техническую плашку; вернуть короткие русские подписи, соответствующие текущим раздельным действиям | payment-only и master-data/rate применяются раздельно; blockers, before/after effect model, source hash и idempotency остаются в коде |
| Analytics / Key Metrics | Плашки `Охват`, `Baseline`, `Данные: complete/partial`; текущие заголовки `Плановая доля объёма`, `Плановый бюджет`, `Плановые часы`, `Плановая стоимость 1%`, `Средняя плановая ставка` | Убрать только постоянные плашки; текущие заголовки оставить без изменений по корректировке владельца | full-baseline selectors, плановые формулы, completeness и выбранный baseline остаются в расчётах; реальная блокирующая неполнота не замалчивается |
| Выбор plan baseline | Суффиксы `Restated / As reported / Legacy read-only` в каждой option | Показывать обычное имя плана; неизменяемость объяснять только при релевантном действии | metadata `reportingMode`, immutable guard и запрет удаления исторической версии |
| Сценарии | Постоянная строка `ForecastLedger v1 · scope …`; предупреждение с `scopeHash`, `delta`, `score` | Убрать постоянную техническую строку; conditional-блокировку описать простым языком: отличается состав работ | `ForecastLedger`, scope fingerprint и запрет некорректного сравнения |
| Загрузка workspace | Подтверждение с числом задач, размером и SHA-256 | Оставить без изменений как safety-critical подтверждение перед заменой данных | preflight/hash/apply contract |
| Ошибки и блокировки | Красные/жёлтые сообщения о несопоставленных сотрудниках, пропущенных строках, фактах вне бюджета, save conflict | Оставить, при необходимости упростить только технический жаргон | пользователь всегда видит причину, действие и безопасный следующий шаг |

### TRIZ-проход

- Триггер: `historical_recurrence` — weekly уже потребовал отдельного возврата presentation-формата после того же SSOT-коммита.
- Противоречие: интерфейс должен быть спокойным и бизнес-понятным, но SSOT должен оставаться проверяемым и не терять provenance.
- Принципы: сегментация и вынесение. Рабочая поверхность показывает бизнес-результат; доказательства источника, версии формулы, scope и hash остаются в metadata, snapshot, registry, logs и тестах. Принцип обратной связи сохраняет только actionable-состояния ошибок/конфликтов.
- Предыдущее решение «оставить provenance в диагностической UI-карточке» больше не является owner-approved границей: новый запрос явно убирает дополнительные плашки и расширяет presentation-откат за пределы weekly markdown.

## Job Story

Когда руководитель открывает проект, проверяет цифры или импортирует фактические данные, он хочет видеть привычный рабочий интерфейс без внутренних SSOT-терминов и диагностических плашек, чтобы быстро принять решение и при этом не потерять надёжность расчётов, сохранения и импортов.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Задача `019f8f34-8708-7503-8eb9-6988ba471ba2` | Исходный SSOT-план, реализация и границы системного изменения | подтверждено |
| `Docs/ssot-owner-review.md` | 35 рекомендаций, Metric Coverage Matrix и решения по SSOT | подтверждено |
| Коммит `31458833` | Точный diff, добавивший UI-диагностику и изменивший подписи | подтверждено |
| Задача `019fa514-0948-75f0-914b-4cd8a5b2e633` | Прецедент presentation-only отката Weekly без отката `ActualWorkLedger` | подтверждено |
| Скриншот пользователя `codex-clipboard-9ee59166-08bc-4dc7-bda9-48db6c96f478.jpg` | Визуальное подтверждение лишней плашки `Режим: только часы` | подтверждено |
| `Docs/assets/ssot/implementation-comparison/*` | Зафиксированные before/after UI-поверхности Gantt, Timeline, Budget, Analytics, Weekly, Planning, Scenarios | подтверждено |
| Текущие `src/app/page.tsx`, `WeeklyReportPanel.tsx`, `MetricProvenancePanel.tsx` | Реальные точки presentation-layer | подтверждено |
| `tests/e2e/pr-smoke.spec.ts`, `src/app/page.budget-ui.test.ts` | Существующие regression guards, которые сейчас закрепляют часть ошибочного UI | подтверждено |

## Допущения и неизвестные данные

- Под «дополнительными плашками» понимаются пассивные SSOT/provenance/manifest блоки, созданные `31458833`, а не сообщения об ошибках, конфликте, неполных входных данных или опасной операции.
- Возврат описаний означает возврат привычных бизнес-названий там, где менялась только presentation-семантика. Нельзя возвращать старый текст, если он обещает старое небезопасное поведение: для split-import действий используется короткий русский, но фактически верный текст.
- Числовая точность, значения, порядок расчёта и фильтрация не входят в UI-откат, даже если на исторических before/after снимках цифры визуально отличаются.
- Корректировка владельца при утверждении плана: пять текущих заголовков Key Metrics остаются как сейчас; эта часть исходного предложения исключена из UI-отката.
- Если во время browser baseline обнаружится ещё одна постоянная техническая плашка из `31458833`, она добавляется в этот же presentation-класс только после проверки через `git blame`/`git log -S`; новый функциональный контур не добавляется автоматически.

## Ожидаемый результат

1. В нормальном состоянии проекта нет постоянных SSOT/provenance/manifest плашек, появившихся в `31458833`.
2. Шапка использует подпись `Прогресс`, текущие заголовки Analytics не меняются; import/scenario тексты не содержат внутренних англоязычных типов и hash/scope деталей.
3. Все расчётные и persistence контракты SSOT продолжают работать: значения до/после presentation-патча совпадают на одном fixture, кроме отсутствующих UI-блоков и текста.
4. Ошибка сохранения, конфликт версии, блокирующие строки импорта, неполные данные и опасные действия остаются явно видимыми и кликабельными.
5. Weekly markdown остаётся в уже восстановленном виде: после `Время всего` сразу идёт `Проджект`.

## Критерии приёмки

- **AC-1.** На Gantt, Timeline, Planning, Analytics, Budget и Scenarios отсутствует `Источник и определения метрик` и его раскрываемое содержимое.
- **AC-2.** В Weekly нет карточки `ActualWorkLedger`; в Budget нет карточки `Canonical Budget v2`; в Time Doctor нет синей карточки `Режим: только часы`; в payment import нет hash/effect manifest.
- **AC-3.** В обычном сохранённом состоянии нет зелёной плашки `Сохранено · r…`, но при save error/conflict видны причина и рабочие действия `Повторить`/`Перезагрузить`.
- **AC-4.** В шапке снова `Прогресс`; в Key Metrics без изменений остаются `Плановая доля объёма / Плановый бюджет / Плановые часы / Плановая стоимость 1% / Средняя плановая ставка`.
- **AC-5.** В рабочих текстах нет `PaymentFact`, `RateFact`, `master-data effect`, `ForecastLedger v1`, `scopeHash`, revision pairs и постоянных `Restated / As reported` пояснений.
- **AC-6.** Time Doctor без выбранного `Завершить задачу` меняет только фактические часы; payment-only не меняет ставки/справочники; отдельное применение справочников/ставок не записывает выплаты.
- **AC-7.** Значения readiness, Timeline, Budget, Key Metrics, Weekly и Scenarios на одном QA fixture совпадают с baseline текущего `main`; payload/API/SQLite shape не меняется.
- **AC-8.** Красные и жёлтые actionable предупреждения остаются, модальные шаги импорта закрываются/отменяются штатно, console/runtime errors равны нулю.

## Метрика успеха

- `0` постоянных технических плашек и `0` внутренних SSOT-терминов из списка AC-5 в нормальных рабочих состояниях.
- `0` изменений защищённых числовых snapshot-значений и `0` изменений API/SQLite контрактов.
- `100%` обязательных browser oracle flow проходят; `npm run qa:agent` и релевантный isolated smoke — PASS.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1, AC-4 | Открыть все основные вкладки task-scoped preview | Нет общей provenance-полосы; подписи восстановлены | browser screenshots + Playwright assertions |
| AC-2 | Открыть Weekly, Budget, Time Doctor и импорт выплат | Указанные пассивные карточки отсутствуют | browser screenshots + `not.toBeVisible()` |
| AC-3 | Проверить saved, saving, error и conflict состояния | Нормальное saved-состояние не занимает место; проблемы видимы и управляемы | isolated save failure/conflict oracle |
| AC-6 | Выполнить два импорта на свежем QA-проекте | Побочные эффекты соответствуют новым split-contracts | API state read-back до/после |
| AC-7 | Сравнить baseline и after snapshots на одном fixture | Числа и persisted state совпадают | deterministic snapshots + API/SQLite read-back |
| AC-8 | Проверить modal layer, buttons, close/cancel и console | Всё кликабельно, ошибки отсутствуют | Playwright trace/screenshots/console log |

## Eval spec

**Применимо:** нет

- Хороший ответ: не применимо.
- Провал: не применимо.
- Критичные случаи: не применимо.
- Golden prompts: не применимо.
- Сравнение old vs new: выполняется как UI/browser oracle, а не agent-eval.
- Minimum pass threshold: не применимо.
- Eval owner: не применимо.
- Если Eval не применим, причина: задача не меняет AI/agent behavior, Plan mode, рекомендации ассистента или governance-команды.

## Echo-test

**Применимо:** нет

- Minimal scenario: не применимо.
- Expected observable result: не применимо.
- Evidence path / actual result: не применимо.
- Decision: proceed.
- Если не применим, причина: стек и root technology известны; обязательный UI browser oracle даёт более прямое доказательство.

## Ограничения

- Не откатывать `31458833` целиком и не делать revert merge-коммита.
- Не менять `src/lib/metrics/*`, `actualWorkLedger`, canonical budget/payment formulas, readiness selectors, key-metric collectors, `ForecastLedger`, source hashes, provenance schema, revisioned save, API routes, backend migrations или SQLite.
- Не менять пользовательские данные, production, runtime credentials и local-only DB.
- Не убирать ошибки, blockers и destructive confirmations ради визуальной чистоты.
- Не возвращать текст, который ложно описывает старое combined-import поведение.
- Не добавлять новую дизайн-систему, feature flag, settings toggle или диагностическую страницу без отдельного запроса.
- Делать только surgical diff; любые cleanup-изменения должны быть необходимы из-за удалённого presentation-кода.

## Техническая часть

### Definition of Done
- [x] Цель пользователя достигнута в пользовательском сценарии.
- [x] Релевантные deterministic checks прошли.
- [x] Browser oracle выполнен на живом task-scoped preview и совпал с ожиданием.
- [x] SSOT/API/SQLite/formula contracts не изменены и подтверждены focused guards.
- [x] Остаточные риски/долг явно записаны или отсутствуют.

Область:
- `ui` — project header, Analytics/Weekly/Budget/Scenarios и import modal presentation.

Вне scope:
- `api`, `core`, `ops`, DB migrations, production, изменение формул и повторный дизайн импортов.

Класс дефекта / системный риск:
- Техническая provenance/diagnostic информация протекла из audit-layer в постоянный owner-facing UI; точечное удаление одной плашки оставляет тот же дефект на соседних поверхностях.

Инвариант:
- Обычный UI показывает бизнес-результат и пользовательское действие; внутренний SSOT provenance остаётся в данных и проверках; исключение — actionable ошибка, конфликт, блокировка или опасное подтверждение.

Общий seam / точка системного исправления:
- Только presentation composition в `src/app/page.tsx` и `src/app/_components/WeeklyReportPanel.tsx`; расчётные helpers и persisted metadata не меняются.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

## Stop conditions
- [ ] Обнаружено, что удаляемая поверхность является единственным способом увидеть опасную ошибку или принять обязательное решение.
- [ ] Для правдивой подписи требуется изменить продуктовый контракт или формулу.
- [ ] Возникает destructive/data/prod/secret/main-worktree действие.
- [ ] Merge/conflict требует человеческого выбора.
- [ ] QA упирается в baseline/infra blocker вне scope.
- [ ] Current main содержит более позднее owner-approved UI-решение, которое нельзя совместить с этим планом без выбора владельца.

UI browser oracle:
- UI impact: yes.
- Пользовательский flow: открыть свежий QA-проект -> проверить Header/Gantt/Timeline/Planning/Analytics/Weekly/Budget/Scenarios -> импортировать `tests/fixtures/td-import-scenarios.csv` -> пройти payment import на QA-generated CSV -> симулировать save error/conflict -> повторно прочитать state.
- Ожидаемый видимый результат: пассивные SSOT-плашки отсутствуют, привычные подписи восстановлены, actionable feedback сохранён.
- Данные/state для проверки: свежий isolated QA project и temporary SQLite от project-owned runner; рабочая `backend/data/gantt-bb.sqlite` не используется.
- Проверить слои/interaction: modal visibility, clickability, focus/close/cancel behavior, scroll, enabled/disabled buttons, console/runtime errors и фактический state diff.
- Browser evidence source: isolated Playwright + task-scoped preview.
- URL/base URL: фактический URL из `npm run task:qa:agent`, записать после запуска.
- Итог browser oracle: PASS на `http://localhost:3350/gant`; backend read-back `http://localhost:4350/api/health` вернул `{"ok":true}`.

Exception:
- Причина: не применимо.
- Риск: не применимо.
- План снятия долга: не применимо.

Шаги реализации:
- [x] Шаг 1. До правок снять baseline: targeted tests, текущие значения ключевых метрик и screenshots всех затронутых поверхностей на одном QA-проекте.
- [x] Шаг 2. Добавить/обновить regression guards на presentation-контракт: отсутствие пассивных плашек и внутренних терминов при сохранении core-вызовов и actionable feedback.
- [x] Шаг 3. Удалить общий `MetricProvenancePanel` из композиции страницы и связанные только с его рендером derived props/imports. Сам файл сохранён как внутренний presentation-helper: его удаление не требуется для пользовательского результата и расширило бы diff.
- [x] Шаг 4. Убрать Weekly/Budget/Time Doctor/payment passive cards; не трогать их models, hashes, ledgers, summaries и apply handlers.
- [x] Шаг 5. Восстановить подпись Header, сохранить текущие заголовки Key Metrics и упростить технические import/scenario/baseline тексты без изменения поведения.
- [x] Шаг 6. Сделать save feedback условным: normal saved-state не рендерит постоянную плашку, pending/error/conflict остаются доступны визуально и для screen reader.
- [x] Шаг 7. После каждого batch выполнить ближайший focused check; затем полный QA, isolated PR smoke и browser oracle.
- [x] Шаг 8. Проверить diff на отсутствие изменений core/API/DB и зафиксировать final evidence в этом плане.

## Карта выполнения

- **Классификация:** `nontrivial`.
- **Triviality Gate:** FAIL по условиям 2, 3, 4, 5 и 7: несколько UI-поверхностей, owner-facing behavior, multi-source discovery, историческая повторяемость и несколько независимых проверок.
- **Режим:** `sequential`.
- **Обоснование:** все presentation-изменения сходятся в shared hotspot `src/app/page.tsx`; несколько writers увеличат риск конфликтов и неполного системного инварианта.
- **Root owner:** основной агент отвечает за scope, решения, shared seam, интеграцию и claims.
- **Максимум одновременно активных subagents:** `0`.
- **Максимальная глубина:** `0`.
- **Ожидаемый эффект:** единый контекст и один writer для тесно связанного UI-seam; coordination не окупается.
- **Ожидаемое влияние на total usage:** без дополнительного multi-agent usage; экономия не заявляется.
- **Fallback:** при неожиданном расширении за пределы presentation-layer остановиться и вернуть задачу на owner choice, а не делегировать изменение контракта.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Зафиксировать baseline и presentation contract | root | — | tests + screenshots | read-only, затем exact test updates | before values/screenshots и красные/зелёные guards | до source diff |
| W2 | Выполнить surgical UI cleanup | root | W1 | `page.tsx`, `WeeklyReportPanel.tsx`, optional dead `MetricProvenancePanel.tsx` | один writer, presentation-only | минимальный diff | после каждого batch targeted check |
| W3 | Доказать отсутствие regression | root | W2 | QA-managed runtime/tests | read-only runtime | deterministic QA + browser/API read-back | перед завершением |

### Последовательные этапы одного владельца

- Baseline -> presentation guards -> shared UI diff -> focused checks -> full QA -> task-scoped browser oracle -> diff audit.
- Commit, публикация и cleanup не входят в этот план без отдельной команды conveyor.

## План для агента

- Контекст реализации: `31458833` является только provenance для выбора presentation-lines; не использовать его как patch/revert источник целиком.
- Порядок действий: сначала доказать текущие значения и SSOT side effects, затем удалять один presentation-класс за batch, сразу повторяя ближайшие тесты.
- Технические ограничения: один writer в `page.tsx`; no new abstractions; удалить только derived state/imports, ставшие неиспользуемыми из-за UI cleanup; не удалять metric registry и audit metadata.
- Перед удалением целого `MetricProvenancePanel.tsx` подтвердить `rg`-ом отсутствие других consumers и считать одобрение этого плана явным подтверждением exact file deletion; Git commit остаётся rollback-ready backup path.

## План QA

### Автоматические проверки
- [x] Baseline и post-change focused: прямой `npm test -- ...` — baseline 43/43, итоговый расширенный набор 126/126.
- [x] Статический diff gate после каждого batch: scoped `git diff --check` — PASS; targeted `rg` не нашёл удаляемых owner-facing строк. Общий gate отдельно видит только параллельную пустую строку в `Docs/triz-usage-log.md`, не относящуюся к этой задаче.
- [x] Полный deterministic gate: в составе `npm run task:qa:agent` — lint PASS, typecheck PASS, 908/908 исполняемых тестов PASS, build PASS.
- [x] Isolated UI/API gate и preview checkpoint: `npm run task:qa:agent` — PASS.
- [x] Project-owned browser smoke: повторный запуск после освобождения временного диска — 20/20 исполняемых сценариев PASS, 5 штатно skipped.

Ручные проверки:
- [x] Header: `Прогресс`, normal saved-state без плашки; перехваченная save-ошибка показала `Не сохранено` + `Повторить`, синтетический 409 показал `Конфликт версии` + `Перезагрузить`; после reload исходное имя подтверждено.
- [x] Analytics/Weekly/Budget: технические карточки и плашки отсутствуют; утверждённые Analytics-заголовки и расчётные таблицы сохранены.
- [x] Time Doctor/payment import: passive manifests отсутствуют, modal и cancel работают, split actions и короткие русские пояснения видимы; данные не применялись.
- [x] Scenarios: нет `ForecastLedger v1/scopeHash`; core scope guard подтверждён тестами.
- [x] UI browser oracle на реальном task-scoped preview; чистая сессия завершилась с 0 console errors и 0 warnings.

Смежные варианты для регрессии:
- [ ] Saved -> dirty -> saving -> saved; forced error -> retry; stale revision -> conflict -> reload.
- [ ] Time Doctor с `completionAction=none` и `mark-done`.
- [ ] Payment import с уже сопоставленным сотрудником и с обязательным отдельным master-data шагом.
- [ ] Analytics с complete и partial coverage; неполнота не должна менять расчёт молча.
- [ ] Scenario с одинаковым и различным составом работ.
- [ ] Weekly с `actualLedger` и без него; внешний markdown одинаково не содержит technical SSOT text.

Ожидаемые результаты:
- [x] Presentation-only diff; core snapshots/API payloads/SQLite schema без изменений.
- [x] Все actionable состояния остаются видимыми и доступны с клавиатуры.
- [x] В чистом browser-oracle console errors/warnings равны нулю; синтетические save error/409 ожидаемо дали только перехваченные failed responses, после reload backend health снова PASS.

Проверка UX/Safety правил:
- [x] Краткое объяснение перед изменением plan-файла зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные не раскрыты.
- [x] Формат выдачи: план как новый файл; исходники не переписаны.
- [x] Удаление пользовательских данных/функционала не выполнялось.

## Результаты выполнения

- Из owner-facing композиции удалены общая provenance-полоса, saved-ack, Analytics chips, Budget/Weekly ledger cards, Time Doctor/payment manifests и технические Scenarios/baseline подписи.
- SSOT сохранён в core: metric registry, `actualLedger`, canonical payment reconciliation, `ForecastLedger`, `scopeHash`, source hashes, revisioned save и split-effects не изменялись.
- Добавлен единый presentation-contract `src/app/page.ssot-presentation.test.ts`; существующие Budget и PR smoke guards обновлены под утверждённый интерфейс.
- Browser screenshots находятся в `output/playwright/ui-cleanup-after/.playwright-cli/`; ключевые состояния: header/Gantt, Analytics, Time Doctor, payment import, Scenarios, save error и save conflict.
- Первый isolated smoke был прерван инфраструктурным исчерпанием диска после `No space left on device`; после штатной очистки runner освободилось 7.8 GiB, полный повтор прошёл без этих ошибок.
- В worktree остаются параллельные изменения Time Doctor naming, `Docs/triz-usage-log.md`, `tsconfig.json` и другие артефакты; они сохранены и не считаются результатом этой задачи.

Изменённые файлы этой задачи:
- `src/app/page.tsx`
- `src/app/_components/WeeklyReportPanel.tsx`
- `src/app/page.ssot-presentation.test.ts`
- `src/app/page.budget-ui.test.ts`
- `tests/e2e/pr-smoke.spec.ts` — только три presentation-ожидания; соседние Time Doctor изменения принадлежат параллельной работе.
- `plans/2026-07-28-1311-restore-ui-without-ssot-badges.md`

Codex applicability check:
- [x] Задача не меняет process/git/QA/agent правила; обновления `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md` и Eval spec не требуются.
- [x] Новое обязательное правило не осталось только в `.cursorrules`.

## Риски и откат

- Риски:
  - убрать единственный видимый feedback save/import failure вместе с пассивной плашкой;
  - вернуть старую подпись, которая станет ложной для новой split-action логики;
  - случайно удалить расчётный derived state вместе с props provenance-компонента;
  - обновить source-string test так, что он подтвердит текст, но не реальное UI-поведение;
  - пропустить более позднее изменение в `page.tsx` из-за размера и высокой churn-плотности файла.
- Шаги отката:
  - откатывать только task commit целиком или точные presentation hunks;
  - восстановить удалённый `MetricProvenancePanel.tsx` из parent commit;
  - не трогать DB и migrations, поэтому data rollback не требуется;
  - после rollback повторить focused tests, `qa:agent` и тот же browser oracle.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: владелец проекта
Подтверждено в: текущем чате 2026-07-28 с корректировкой «текущие заголовки Analytics оставить»

Лог выполнения:
- [ ] Начато: 2026-07-28 13:11
- [ ] Завершено: -

## Фактические результаты

### Автоматические проверки
- Команда: не запускалась, планирование и read-only recon.
  - Ожидалось: не применимо до утверждения.
  - Факт: исходники, тесты, SQLite и runtime не изменены.

Ручные проверки:
- Проверка: read-only сопоставление `31458833`, текущего UI и historical before/after screenshots.
  - Ожидалось: найти presentation-only additions.
  - Факт: найден полный класс поверхностей, перечисленный в таблице «Что именно откатываем по UI».
- UI browser oracle:
  - Flow: не запускался до реализации.
  - URL/base URL: -
  - Ожидалось: -
  - Факт: -
  - Console/runtime errors: -
  - Cleanup QA-сущностей: QA-сущности не создавались.

Codex applicability check:
- [x] Новые/обновлённые mandatory-правила не вводятся; изменения `AGENTS.md`/`.memory-bank/*` не требуются.
- [x] Mandatory-правила только в `.cursorrules` не добавлялись.
- Итог: применимость подтверждена; задача product UI, не governance.

Изменённые файлы:
- `plans/2026-07-28-1311-restore-ui-without-ssot-badges.md`
