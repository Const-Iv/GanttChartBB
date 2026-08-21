Название фичи: Ревизионно-безопасный импорт и именованное сохранение
Тип плана: behavior-change
Дата создания: 2026-08-21 11:42 MSK

Статус продуктового плана:
- [ ] Не начато
- [ ] На согласовании
- [x] Согласовано
- [x] Выполнено и проверено

## Коротко

- После импорта Time Doctor пользователь должен создать именованное сохранение без ложного конфликта и без повторной отправки всего локального проекта.
- До открытия стандартного импорта Time Doctor приложение должно проверить, что локальная вкладка соответствует текущей серверной ревизии.
- Именованное сохранение создаётся только из уже подтверждённой серверной ревизии. Операции каталога сохранений не меняют ревизию рабочих данных проекта.
- При реальном конфликте продукт ничего не перезаписывает и ничего не сохраняет частично: пользователь получает существующие безопасные действия — скачать локальную копию и загрузить актуальную версию.

## Связь с charter проекта

- Изменение поддерживает [Product Charter](../.memory-bank/product-charter.md): GanttBB должен безопасно сохранять рабочие данные в SQLite, не терять изменения и не допускать расхождения между UI, API и фактическим состоянием проекта.
- Основной пользователь — руководитель или проектный менеджер, который после импорта факта хочет зафиксировать проверяемую точку восстановления, не разбираясь в ревизиях и технических ошибках.
- Решение остаётся в границах продукта: оно не добавляет новый тип данных или внешний сервис, а исправляет надёжность существующих импорта, автосохранения и каталога именованных состояний.
- Решение сохраняет ранее согласованный инвариант из [плана бизнес- и view-ревизий](./2026-08-05-1517-business-only-version-conflicts.md): строгий optimistic lock защищает общие бизнес-данные, а персональное view-state не должно создавать бизнес-конфликт.

## Цель

- По нажатию `Импорт Time Doctor` приложение сначала завершает pending writes и сверяет `projectRevision`; только при совпадении открывается существующий выбор CSV и стандартный импорт.
- Пользователь применяет импорт Time Doctor, дожидается подтверждённого автосохранения и создаёт именованное состояние за одно действие; снимок соответствует точной серверной `projectRevision`, появляется в каталоге и повторно открывается с теми же часами, ставками, выплатами, receipts и историей импорта.
- Параллельное создание, закрепление, открепление или удаление другого именованного состояния не переводит рабочее пространство в статус `conflict`.
- Реальная параллельная правка бизнес-данных по-прежнему блокирует устаревшее сохранение и не допускает silent overwrite.

## Контекст

### Как работает сейчас

#### Наблюдаемое production-поведение, только чтение

- В production-проекте `project-1778828177834-6p4dc` импорт Time Doctor был подтверждён сервером: `projectRevision=1860`, `importedAt=2026-08-21T08:21:04.730Z`, `71` receipt, `actualHours=46.1509`, rollback доступен.
- При попытке создать именованное состояние UI показал `Не удалось сохранить состояние проекта`, а общий статус перешёл в `workspaceSaveStatus=conflict` с сообщением о более новой серверной версии.
- Последующий read-only metadata read-back показал `projectRevision=1862`, `updatedAt=2026-08-21T08:24:46.546Z`, `viewRevision=1334`.
- Ожидаемое именованное состояние с префиксом `X19-20` в каталоге отсутствовало; каталог содержал `14/20` обычных и `3/10` закреплённых сохранения, поэтому лимит retention не был причиной.
- В сохранённых ставках было `22` natural key и `0` дублей по `employee + business date`, поэтому ранее исправленная same-day rate collision не объясняет этот инцидент.
- Production не изменялся. Прямых backend-логов для точного восстановления одного запроса не было, поэтому связь конкретного инцидента с каждой найденной веткой кода считается обоснованной, но не выдаётся за доказанный request trace.

#### Подтверждённый source-контур

- `src/app/_components/SavedStatesDialogController.tsx` при submit вызывает `captureSavedState(...)` с полным локальным snapshot, view-state и текущими base revisions. Контроллер не получает централизованный `workspaceSaveStatus` и не проходит через общий барьер pending writes.
- `src/lib/api.ts` отправляет весь snapshot в `POST /api/saves/capture`. На production-shape проекте это около `13.57 MB` JSON.
- `backend/src/routes/snapshots.js` сначала вызывает `saveProjectState(...)`, а затем отдельно `saveNamedState(...)`. Если первая операция прошла, а вторая упала, route возвращает `SAVED_STATE_CAPTURE_PARTIAL`: рабочий проект уже изменён, а именованного состояния нет.
- `backend/src/db.js::touchProjectUpdatedAt()` одновременно меняет `projects.updated_at` и увеличивает `business_revision`.
- `saveNamedState`, `setSavedStatePinned` и `deleteSavedState` вызывают `touchProjectUpdatedAt`. Следовательно, управление каталогом снимков увеличивает ту же ревизию, которая защищает задачи, факты, ставки, выплаты и импорт, хотя сами рабочие данные не меняются.
- `saveNamedState` экспортирует workspace до начала своей insert/retention transaction. Между export и commit отсутствует единая транзакционная граница, доказывающая, к какой ревизии относится payload.
- `src/app/page.tsx` уже содержит канонические `flushChanges`, `drainPendingProjectWrites`, revision refs, 30-секундный metadata poll и `StaleProjectDataBanner`, но именованное сохранение обходит этот общий контур.
- `/api/saves` и `/gant/api/saves` монтируют один router; route parity должна сохраниться.

### Почему изменение нужно сейчас

- Исправленный импорт Time Doctor уже безопасно сохраняет receipts и ставки, но следующий ожидаемый пользовательский шаг — создать rollback-ready именованное состояние — может завершиться конфликтом или partial result.
- Локальный патч текста ошибки не устраняет источник: ложную связь каталога с `business_revision`, повторную full-state запись и отсутствие единой транзакционной границы.
- Это `historical_recurrence + cross_module_conflict`: похожие проблемы ревизий и saved-state persistence ранее исправлялись отдельно, но их общий инвариант пока не закреплён одним write path и regression guard.

## Основная проблема

- **Кто:** руководитель или проектный менеджер, применяющий факт Time Doctor и фиксирующий контрольную точку проекта.
- **Ситуация:** импорт уже подтверждён сервером либо рядом работает другой пользователь/вкладка, которая управляет каталогом сохранений.
- **Что не получается:** создать именованное состояние с понятным и детерминированным результатом.
- **Последствие:** пользователь не знает, сохранён ли импорт, вынужден перезагружать проект, рискует потерять локальные изменения или получить partial state, а безопасный revision guard воспринимается как случайная поломка.

## JTBD

Когда я применил проверенный импорт факта и хочу зафиксировать контрольную точку, я хочу создать именованное состояние именно из подтверждённой серверной версии, чтобы иметь надёжный rollback без риска перезаписать чужие изменения или сохранить проект частично.

## Гипотеза

Если перед именованным сохранением использовать общий барьер pending writes, а backend будет атомарно снимать текущий server workspace при точном `expectedProjectRevision`, не увеличивая бизнес-ревизию из-за каталожной операции, то сохранение после импорта станет детерминированным, ложные конфликты исчезнут, а реальные параллельные бизнес-изменения останутся защищены.

## Job Stories уровня фичи

### JS-1. Зафиксировать подтверждённый импорт

Когда импорт Time Doctor применён или ещё заканчивает автосохранение, руководитель хочет создать именованную контрольную точку из подтверждённой серверной ревизии, чтобы безопасно вернуться к этому результату позже.

### JS-2. Безопасно пережить реальный конфликт

Когда перед импортом другой пользователь уже изменил бизнес-данные, руководитель хочет сначала увидеть безопасный выбор, чтобы сохранить локальную копию или загрузить актуальную серверную версию и не начинать импорт в устаревшей вкладке.

### JS-3. Работать параллельно с каталогом сохранений

Когда другой пользователь создаёт, закрепляет или удаляет именованное состояние, руководитель хочет продолжить редактирование проекта без ложного конфликта, потому что каталог снимков не меняет задачи, факты, ставки или другие рабочие данные.

## Пользовательские возможности

1. Создать именованное состояние сразу после подтверждённого импорта без ручной перезагрузки проекта.
2. Видеть, что именованное состояние либо создано полностью, либо не создано вовсе.
3. До выбора CSV проверить актуальность проекта; при конфликте скачать локальную копию или явно загрузить актуальную серверную версию.
4. Продолжать работу, если в другой вкладке менялся только каталог именованных состояний.
5. Безопасно повторить запрос после сетевого сбоя без второго одинакового снимка.

## Сценарии использования

### Основной сценарий

1. Пользователь нажимает `Импорт Time Doctor`; frontend завершает pending writes и сверяет текущую `projectRevision` с сервером.
2. Ревизия совпадает: без второго подтверждения открывается существующий выбор CSV и стандартный import flow.
3. Пользователь применяет импорт Time Doctor; frontend получает acknowledgment и обновляет `projectRevisionRef`.
4. Пользователь открывает `Сохранить состояние`, вводит имя и нажимает `Сохранить`.
5. Клиентский барьер завершает pending business/view writes и получает последнюю подтверждённую `projectRevision`.
6. Клиент отправляет короткий capture intent: имя, стабильный `captureId`, `expectedProjectRevision`; полный snapshot не отправляется.
7. Backend в одной SQLite transaction проверяет ревизию, экспортирует canonical server workspace, добавляет capture metadata, вставляет saved state и применяет retention.
8. UI показывает созданный элемент каталога. После reload и повторного открытия снимка часы, ставки, выплаты, receipts и история импорта совпадают.

### Альтернативные и ошибочные сценарии

| Ситуация | Ожидаемое поведение | Безопасный результат |
| --- | --- | --- |
| Перед нажатием `Импорт Time Doctor` серверная ревизия новее | File picker и стандартный импорт не открываются; UI показывает `Скачать локальную копию` и `Загрузить актуальную версию` | Скачивание не снимает конфликт; после явной загрузки актуальной версии пользователь повторно запускает импорт |
| Preflight не может завершить pending writes или прочитать revision | Импорт не открывается, показывается typed error/retry | Нет чтения CSV и нет import mutation |
| Есть pending autosave/import write | Capture ждёт общий drain; кнопка находится в busy-state | Snapshot создаётся только после acknowledgment |
| Pending write завершился ошибкой | Capture request не отправляется | Локальные данные остаются в памяти; именованного состояния нет |
| Между drain и capture другой пользователь изменил business data | Backend возвращает `409 PROJECT_REVISION_CONFLICT` | Ноль изменений saved-state каталога и рабочего проекта |
| Конфликт уже известен до открытия/submit | UI блокирует создание и показывает безопасные действия | Нет сетевого capture request |
| Конфликт появился при открытом modal | Submit становится недоступен, сообщение меняется in-place | Каталог остаётся доступным для чтения/скачивания; новая запись не создаётся |
| Другой пользователь создал/закрепил/удалил snapshot | `business_revision` и `projects.updated_at` не меняются | Рабочее пространство не получает false conflict |
| Сеть оборвалась после commit | Повтор с тем же `captureId` возвращает тот же item с `replayed=true` | В каталоге ровно один snapshot |
| Один `captureId` повторно использован с другим именем/контекстом | `409 SAVED_STATE_IDEMPOTENCY_CONFLICT` | Существующий snapshot не меняется |
| Достигнут лимит `20` обычных сохранений | В той же transaction удаляется только подтверждённое самое старое обычное сохранение | Новый snapshot и retention rotation атомарны |
| Проект архивирован | Typed conflict без insert | Проект и каталог не меняются |
| Старый клиент вызывает `/saves/capture` | Route отвечает `410 SAVED_STATE_CAPTURE_DEPRECATED` без записи | Нет partial full-state capture; пользователь обновляет страницу |
| View-state изменился параллельно | View не блокирует business capture; снимается principal-scoped view, видимый в transaction | Нет ложного business conflict |

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| [Product Charter](../.memory-bank/product-charter.md) | Безопасная SQLite persistence и отсутствие UI/API/DB drift | подтверждено |
| Production `/gant/p/project-1778828177834-6p4dc` | Реальный конфликт после импорта и отсутствие ожидаемого snapshot | подтверждено read-only 21.08.2026 |
| `src/app/page.tsx` | Канонический pending-write drain, revision refs, conflict banner | подтверждено |
| `src/app/_components/SavedStatesDialogController.tsx` | Capture обходит общий write barrier и не знает conflict state | подтверждено |
| `src/lib/api.ts` | Full snapshot upload в `/api/saves/capture` | подтверждено |
| `backend/src/routes/snapshots.js` | Последовательные project write + named insert и partial response | подтверждено |
| `backend/src/db.js` | Каталог повышает `business_revision`; export находится до transaction | подтверждено |
| [План business-only conflicts](./2026-08-05-1517-business-only-version-conflicts.md) | Business strict, principal view last-write-wins, route parity | подтверждено |
| [План saved-state performance](./2026-08-10-1554-saved-state-performance-recovery.md) | Production-shape payload и действующие perf thresholds | подтверждено |
| [План Time Doctor import](./2026-08-18-1218-time-doctor-import-truthful-preview-safe-save.md) | Receipts/rates/import persistence и named-state recovery scenario | подтверждено |
| `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`, `CODEX_MEMORY.md` | История повторений и действующие guards | подтверждено |
| Backend access logs для точного failed request | Точная последовательность конкретного production-инцидента | отсутствует; не блокирует source-proven systemic fix |

## Границы первой версии

### В scope

- Один канонический capture intent из подтверждённой серверной `projectRevision`.
- Атомарные export + insert + retention rotation.
- Отделение saved-state catalog mutations от `business_revision` и `projects.updated_at`.
- Stable idempotency без DB migration: deterministic saved-state id + capture metadata в workspace v3.
- Typed conflict/error contract и route parity.
- Общий клиентский write barrier перед capture без широкого рефакторинга `page.tsx`.
- Двухэтапный revision preflight перед точкой входа `Импорт Time Doctor`, использующий существующие безопасные recovery actions.
- Явная безопасная deprecation старого full-state `/saves/capture`.
- Targeted contracts, performance guard, real-browser multi-session oracle и документация.

### Вне scope

- Изменение расчёта, разбора CSV, сопоставления, preview, применения импорта Time Doctor, ставок, выплат или receipts; меняется только preflight до входа в этот flow.
- Новый каталог ревизий saved states или отдельная таблица аудита.
- `BroadcastChannel`, WebSocket или push-синхронизация между вкладками; server revision остаётся authority.
- Автоматический merge конфликтующих бизнес-изменений.
- Автоматическая перезагрузка страницы при конфликте.
- Сохранение устаревшего локального состояния как server-side named snapshot; для этого остаётся download локальной копии.
- Изменение лимитов retention `20 ordinary + 10 pinned`.
- DB migration: выбранный контракт реализуется на текущей схеме.
- Production deploy, migration или mutation в рамках подготовки этого плана.

## Существенные риски и допущения

- **Риск:** старый загруженный frontend bundle продолжит вызывать `/saves/capture` после backend rollout.
  - **Как проверяем или снижаем:** frontend/backend публикуются одним release; legacy route fail-closed возвращает `410`; release note требует reload; перед удалением route проверяется отсутствие внешних consumers.
- **Риск:** большой workspace экспортируется под write transaction и увеличит время SQLite lock.
  - **Как проверяем или снижаем:** один export/serialization на intent, без full upload и двойного project write; production-shape perf guard; transaction mode `IMMEDIATE`; threshold p95 остаётся `<=1500 ms`.
- **Риск:** retry после неизвестного network result создаст дубль.
  - **Как проверяем или снижаем:** stable `captureId`, deterministic id, capture metadata и replay contract.
- **Риск:** отказ от `touchProjectUpdatedAt` изменит сортировку списка проектов после каталоговой операции.
  - **Как проверяем или снижаем:** это намеренный инвариант: project activity отражает рабочие данные, не управление backup-каталогом; отдельный `snapshot_activity_at` не добавляется без отдельной продуктовой потребности.
- **Риск:** view-state изменится между client drain и server export.
  - **Как проверяем или снижаем:** view revision не является business guard; backend снимает principal-scoped view в той же DB snapshot и возвращает captured `viewRevision` только как provenance.
- **Риск:** deterministic id столкнётся с существующей случайной строкой id.
  - **Как проверяем или снижаем:** SHA-256 по `projectId + normalized principal + captureId`, явная проверка capture metadata; mismatch закрывается `SAVED_STATE_IDEMPOTENCY_CONFLICT`.
- **Допущение:** `/saves/capture` не имеет внешних поддерживаемых consumers.
  - **Как проверяем или снижаем:** repo scan уже нашёл только текущий frontend/tests; перед rollout выполнить read-only access-log/API-consumer check. Найденный внешний consumer — stop condition и отдельный compatibility plan.
- **Допущение:** текущая SQLite topology допускает synchronous `better-sqlite3` transaction.
  - **Как проверяем или снижаем:** contract test выполняет concurrent/replay cases; deployment topology сверяется до implementation commit.

## Ожидаемый результат

1. Именованное сохранение после Time Doctor import создаётся из точной подтверждённой серверной версии.
2. Saved-state catalog mutations больше не изменяют business revision и не вызывают false conflict в других вкладках.
3. Project write и named snapshot больше не образуют partial operation.
4. Реальный stale business write возвращает typed `409`, не создаёт snapshot и не меняет проект.
5. Повтор после сетевой неопределённости возвращает тот же snapshot.
6. Полный workspace не передаётся из браузера при named capture; server export выполняется один раз.

## Критерии приёмки

- **AC-1. Подтверждённый импорт.** После apply Time Doctor и acknowledgment пользователь создаёт named state без reload; snapshot содержит те же import receipts, часы, ставки, выплаты и history.
- **AC-2. Write barrier.** Если есть pending business/view writes, capture ждёт их; при failed drain POST `/saves` не отправляется.
- **AC-3. Exact revision.** Backend создаёт snapshot только если `expectedProjectRevision === projects.business_revision` внутри той же transaction.
- **AC-4. Атомарность.** Export, saved-state insert и retention rotation либо commit вместе, либо оставляют DB неизменной; `SAVED_STATE_CAPTURE_PARTIAL` больше не существует в активном flow.
- **AC-5. Revision isolation.** Create/pin/unpin/delete saved state не меняют `business_revision`, `view_revision` и `projects.updated_at`.
- **AC-6. Реальный конфликт.** Параллельное business change по-прежнему возвращает `409 PROJECT_REVISION_CONFLICT`; серверная правка не перезаписывается, snapshot не создаётся.
- **AC-7. Import preflight UI.** По нажатию `Импорт Time Doctor` pending writes завершаются и server revision сверяется до file picker. При совпадении открывается текущий стандартный импорт; при расхождении file picker/CSV/import не запускаются, доступны `Скачать локальную копию` и `Загрузить актуальную версию`. Скачивание не снимает конфликт, auto-reload/auto-resume нет.
- **AC-8. Idempotency.** Повтор того же intent даёт один item и `replayed=true`; конфликтное переиспользование id не меняет каталог.
- **AC-9. Server authority.** Named capture request не содержит `state` или `viewState`; request body состоит только из имени и revision/idempotency metadata.
- **AC-10. View policy.** View-only drift не возвращает business conflict; snapshot содержит principal-scoped view, считанный в transaction.
- **AC-11. Retention.** Лимиты `20/10`, pin/unpin boundary и deterministic oldest rotation сохраняют текущее поведение.
- **AC-12. Route parity.** `/api/saves` и `/gant/api/saves` дают одинаковые status/body/side effects; оба legacy `/saves/capture` fail-closed без mutation.
- **AC-13. Restore compatibility.** Старые workspace v1/v2/v3 и новые v3 с optional `capture` metadata загружаются и восстанавливаются без потери данных.
- **AC-14. Performance.** Production-shape capture p95 `<=1500 ms`; browser request payload `<8 KiB`; один named-state POST на intent.
- **AC-15. Browser quality.** Desktop и `390px`: current/stale/pending-write/error состояния preflight понятны, кнопка и recovery actions доступны с клавиатуры, фокус видим, нет page overflow, console/runtime errors равны нулю.
- **AC-16. No migration.** Реализация не меняет schema и не требует production DB mutation.
- **AC-17. No regression.** Load/download/pin/unpin/delete/archive/compression и Time Doctor import regression suites проходят.

## Метрики результата

| Метрика | Baseline или способ его получить | Target | Источник данных | Окно наблюдения |
| --- | --- | --- | --- | --- |
| Успех named capture после подтверждённого TD import | Наблюдаемый production-инцидент: ожидаемый snapshot отсутствует | `100%` в deterministic/browser scenarios | E2E + post-deploy smoke | каждый release, затем 7 дней |
| False business conflicts от catalog mutation | Source baseline: create/pin/delete повышают `business_revision` | `0` | DB contract comparing before/after metadata | каждый CI run |
| Partial capture outcomes | Route поддерживает `SAVED_STATE_CAPTURE_PARTIAL` | `0`; code удалён из активного контракта | Route contracts + code search | каждый CI run |
| Capture request size | Около `13.57 MB` production-shape full snapshot | `<8 KiB` p95 | E2E request listener | каждый perf run |
| Server capture latency | Существующий production-shape guard | p95 `<=1500 ms` | `saved-state-performance.test.mjs` | каждый perf run |
| Дубли при retry | Не гарантировано текущим random id | `0` | idempotency contracts | каждый CI run |
| Реальные stale business overwrites | Strict guard уже действует | `0` | two-session contract/browser oracle | каждый release |

## Согласование продуктового плана

- **Статус:** согласовано
- **Источник решения:** сообщение владельца в текущем чате от 21.08.2026: «Хорошо, отлично, подготовь финальный план со всеми спеками, техническими данными для того чтобы его мог выполнить любой агент» после предъявления системного решения.
- **Согласовано в:** 2026-08-21 11:42 MSK
- **Зафиксированный продуктовый scope:** общий write barrier, server-current atomic capture, отделение catalog mutations от business revision, typed conflict/recovery UI, idempotency и regression guards.

Согласование фиксирует проблему, JTBD, Job Stories, пользовательские возможности, сценарии, scope, критерии и метрики. Точный layout/copy user-visible состояния всё равно проходит обязательный task-scoped interactive design review; это не второй product approval, а выбор варианта представления внутри уже согласованного результата.

### Корректировка курса · 21.08.2026

- **Триггер:** владелец отклонил оба варианта conflict-state внутри/рядом с окном именованного сохранения и предложил двухэтапный вход в импорт.
- **Было:** конфликт показывается при попытке именованного сохранения через отдельный modal/banner вариант.
- **Стало:** `Импорт Time Doctor` сначала проверяет соответствие ревизии; при расхождении импорт не открывается и предлагаются существующие safe recovery actions; после загрузки актуальной версии пользователь запускает импорт повторно.
- **Источник решения:** сообщение владельца в текущем чате от 21.08.2026: «Не подходит ни один из вариантов. Давай просто это разобьем на два этапа… И только после этого перейти к стандартному импорту».
- **Финальный UI-выбор:** владелец отдельно подтвердил отказ от дополнительного UI-review и выбрал `Вариант 1. Два этапа: проверка → обычный импорт` в response annotations текущего чата.
- **Оценка влияния:** прямое изменение существующего JS-2 и T1/T6, без нового epic, DB migration, rollback уже выполненных T2—T4 или изменения внутренней логики Time Doctor import. Core/API атомарного именованного capture остаются нужны и не конфликтуют с новым preflight.
- **Классификация BMAD Correct Course:** minor/direct adjustment; PRD/MVP, архитектурные границы и порядок T2—T4 сохраняются. UI-решение повторно проходит обязательный interactive review; application UI до opt-in не меняется.

## План выполнения для агента

Этот раздел agent-owned и не является вторым owner-approval gate.

### Goal, impact zone и safety boundaries

- **Goal:** исключить класс ложных/частичных именованных сохранений, не ослабив optimistic locking бизнес-данных.
- **Impact zone:** `ui + api + core`; документация и QA — supporting zones.
- **Разрешённые изменения:** только task worktree `codex/*`, application/tests/docs в перечисленном scope.
- **Запрещено без отдельного разрешения:** production mutation/deploy, DB migration, direct edit local `main`, удаление данных, изменение secrets, массовый refactor `src/app/page.tsx`.
- **Текущее состояние worktree:** branch `codex/20260821-095004-66f8-bagi`; до плана существовал пользовательский dirty `tsconfig.json`. Его нельзя изменять, откатывать, stash-ить или включать в task diff.
- **Данные:** все runtime/browser fixtures создаются только через isolated QA runner и удаляются после проверки.

### Definition of Done

- [x] Продуктовая цель достигнута для JS-1, JS-2 и JS-3.
- [x] Все AC-1—AC-17 имеют фактическое evidence.
- [x] API contract и DB transaction реализованы без schema migration.
- [x] `saveNamedState`, pin/unpin/delete не повышают business revision.
- [x] Старый `/saves/capture` не способен выполнить mutation.
- [x] Targeted tests проходят после каждой логической партии.
- [x] `npm run typecheck`, `npm run lint`, `npm run qa:contracts`, `npm run qa:perf:critical`, `npm run qa:agent` проходят.
- [x] `npm run task:qa:agent` подготовил task-scoped preview.
- [x] Interactive design review пройден; для финального двухэтапного варианта владелец явно отказался от дополнительного review.
- [x] Browser oracle пройден на desktop и `390px`, включая conflict cases.
- [x] Route parity, archive, retention, download/load/compression не регрессировали.
- [x] Production deploy не выполнен без отдельной owner-команды.
- [x] Применимость Codex правил сверена; обязательные правила не оставлены только в `.cursorrules`.
- [x] План обновлён фактическими результатами, командами, counts и отклонениями.

### Structured triage: STAR + profile data + repo-RAG

#### STAR

- **Situation:** после подтверждённого TD import пользователь получил общий conflict и не увидел ожидаемое именованное состояние.
- **Task:** восстановить надёжный save flow системно, не отключая guard реальных параллельных business edits.
- **Action:** read-only production read-back; trace `UI -> API -> route -> SQLite`; сравнение с предыдущими revision/import/saved-state планами; TRIZ pass; performance hot-path scan.
- **Result:** подтверждены четыре нарушенных инварианта и выбран один общий путь `flush/ack -> capture intent -> atomic server snapshot`, не требующий DB migration.

#### Profile data

| Сигнал | Наблюдение | Следствие для реализации |
| --- | --- | --- |
| Размер hot files | `src/app/page.tsx` и `backend/src/db.js` — крупные shared seams | Только surgical extraction/callback; без широкого рефакторинга |
| Hook/state density | Queue, refs, poll и conflict UI уже принадлежат `page.tsx` | Переиспользовать ownership, не создавать второй autosave engine |
| Большой payload | Production-shape workspace `13,569,839` bytes | Не передавать snapshot из браузера; export один раз на backend |
| Текущий perf guard | Backend full cycle и browser Save уже измеряются | Сохранить p95 `<=1500 ms`; добавить request-size guard |
| DB hot path | Workspace export выполняет bounded набор bulk reads, затем JSON serialization | Допустим O(N) один раз; запрещены повторный export и N+1 поверх него |
| Existing test density | Route, retention, performance, API client, stale banner, E2E | Расширять текущие suites; не создавать параллельный test harness |
| Dirty tree | `M tsconfig.json` до начала | Preserve; любой overlap — stop condition |

#### Complexity Optimizer conclusion

- Автоматический scanner дал преимущественно low-signal leads вне текущего capture seam; они не входят в scope.
- Релевантный доказанный hot path — full workspace materialization. Он по определению O(N) по данным проекта, но должен выполняться ровно один раз на named capture.
- Выбранное решение убирает browser serialization/upload полного state и повторный project write. Оно не вводит cache без invalidation, не меняет порядок export и не добавляет nested per-row queries.
- Performance correctness доказывается существующим production-shape fixture, request counter и новым payload-size assertion.

#### Repo-RAG и recurrence

- `plans/2026-08-05-1517-business-only-version-conflicts.md`: business и principal view revisions уже разделены; строгий stale business guard нельзя ослаблять.
- `plans/2026-08-10-1554-saved-state-performance-recovery.md`: один network request и production-shape thresholds являются действующим контрактом, но текущий request всё ещё повторно пишет full state.
- `plans/2026-08-18-1218-time-doctor-import-truthful-preview-safe-save.md`: import receipts/rates уже защищены; named state является обязательным round-trip сценарием.
- `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`, `CODEX_MEMORY.md`: repeated revision/persistence bugs требуют shared invariant и reusable guard.
- Классификация: `historical_recurrence=true`, `cross_module_conflict=true`, поэтому final fix выбран только после TRIZ pass ниже.

### TRIZ pass

#### Противоречие

- Чтобы snapshot включал самые свежие локальные изменения, текущий flow повторно пишет весь local state.
- Чтобы не перезаписать чужие изменения, stale local state нельзя повторно писать.
- Чтобы snapshot был быстрым, нельзя снова передавать `~13.57 MB`; чтобы он был полным, workspace всё равно нужно материализовать.

#### Применённые принципы

1. **Разделение во времени:** сначала все local writes получают acknowledgment, затем создаётся snapshot.
2. **Разделение ответственности:** autosave/import меняют business workspace; named-state catalog только фиксирует уже существующую server revision.
3. **Предварительное действие:** client выполняет write barrier до capture intent.
4. **Посредник:** `expectedProjectRevision` связывает подтверждённый frontend state с server transaction.
5. **Копирование вместо воздействия:** snapshot копирует canonical server workspace, не перезаписывая live state.
6. **Самообслуживание:** SQLite transaction сама проверяет revision, экспортирует, вставляет и выполняет retention.
7. **Обратная связь:** typed code и capture provenance позволяют UI отличить conflict, replay и policy boundary.

#### Идеальный конечный результат

- Пользователь отправляет только намерение сохранить подтверждённую ревизию.
- Сервер либо создаёт ровно один полный snapshot этой ревизии, либо не меняет ничего.
- Каталог не влияет на live revision; реальный business conflict остаётся строгим.

### Системный инвариант

> `business_revision` изменяется только при изменении общих рабочих данных проекта. Именованное состояние фиксирует уже подтверждённую server revision атомарно и никогда не воспроизводит потенциально устаревший local snapshot.

Дополнительные инварианты:

1. `projects.updated_at` следует активности рабочих данных, а не backup-каталога.
2. Named capture не принимает `state`/`viewState` от HTTP-клиента.
3. One intent = one deterministic saved-state row.
4. View-state остаётся principal-scoped и не участвует в strict business compare.
5. Любая ошибка до commit оставляет live workspace и saved-state catalog без изменений.

### Целевой поток

```text
UI submit
  -> prepareConfirmedProjectRevision()
      -> reject known conflict
      -> drainPendingProjectWrites()
      -> return acknowledged projectRevision
  -> POST /api/saves { name, captureId, expectedProjectRevision }
      -> BEGIN IMMEDIATE
      -> idempotency replay check
      -> exact business revision check
      -> export canonical server workspace once
      -> attach capture provenance
      -> insert saved_state + retention rotation
      -> COMMIT
  -> update/refetch catalog
  -> visible success
```

### Архитектурная ответственность

| Слой | Владелец ответственности | Не должен делать |
| --- | --- | --- |
| `src/app/page.tsx` | Pending write queue, confirmed revisions, conflict status, recovery actions | Не создавать второй queue/controller для snapshots |
| `SavedStatesDialogController` | Capture intent, busy/error/retry UI, catalog refresh | Не собирать/отправлять полный ProjectSnapshot |
| `src/lib/api.ts` | Typed compact request/response/error validation | Не интерпретировать generic 409 без code |
| `backend/src/routes/snapshots.js` | Validation, HTTP status, alias parity | Не вызывать `saveProjectState` для named capture |
| `backend/src/db.js` | Revision check, transaction, export, idempotency, retention | Не повышать business revision из-за catalog lifecycle |
| SQLite `saved_states` | Immutable workspace payload and catalog flags | Не быть источником live project revision |

### Backend DB contract

Новая каноническая функция:

```js
captureNamedStateAtRevision({
  name,
  projectId,
  principal,
  captureId,
  expectedProjectRevision,
})
```

Возвращаемое значение:

```js
{
  item,
  replacedItem,
  policy,
  capture: {
    id: captureId,
    projectRevision,
    viewRevision,
    capturedAt,
    replayed,
  },
}
```

#### Transaction algorithm

1. Валидировать имя, UUID `captureId`, integer `expectedProjectRevision >= 0`, project id и principal.
2. Нормализовать principal тем же helper, что использует `project_user_views`.
3. Получить deterministic row id:

   ```text
   save- + first32hex(SHA-256(resolvedProjectId + NUL + principalKey + NUL + captureId))
   ```

4. Начать `db.transaction(...).immediate()`.
5. Сначала найти row по deterministic id:
   - если `name`, `capture.id` и `capture.projectRevision` совпадают с intent — вернуть existing item, current policy и `replayed=true`;
   - иначе бросить `SAVED_STATE_IDEMPOTENCY_CONFLICT`.
6. Прочитать `projects.archived_at`, `business_revision`, `saved_state_retention_enabled_at`.
7. Если проекта нет/он архивирован — typed error до export/insert.
8. Если revision не равна expected — `PROJECT_REVISION_CONFLICT` с `{expectedProjectRevision,currentProjectRevision}`.
9. Внутри той же transaction получить metadata для principal и вызвать `exportProjectWorkspace(projectId, {}, principal)` ровно один раз.
10. Добавить к workspace v3 optional top-level provenance:

    ```json
    {
      "capture": {
        "id": "<captureId>",
        "projectRevision": 1860,
        "viewRevision": 1334,
        "capturedAt": "2026-08-21T08:24:00.000Z"
      }
    }
    ```

11. Сериализовать payload один раз.
12. Выполнить текущий retention preflight, insert и при необходимости удалить подтверждённое oldest ordinary состояние.
13. Проверить invariant `ordinary<=20`, `pinned<=10`, `total<=30`.
14. Не вызывать `touchProjectUpdatedAt` и не изменять live/project/view revisions.
15. Commit; при любом исключении rollback всех catalog changes.

#### Internal fixture compatibility

- Текущий `saveNamedState(name, state?, projectId, principal?)` используется множеством DB tests как fixture helper.
- Не делать массовый test-only rewrite без необходимости. Выделить общий transaction-local `insertSavedStateWithRetention(...)`, использовать его в strict capture и существующем internal helper.
- HTTP route больше не может передать `state`/`viewState` в internal helper.
- Internal helper также перестаёт вызывать `touchProjectUpdatedAt`; это покрывается отдельным metadata regression test.

#### Revision policy

| Операция | `business_revision` | `view_revision` | `projects.updated_at` |
| --- | ---: | ---: | ---: |
| Business/import write | `+1` при фактическом изменении | по текущей политике | обновляется |
| Principal view-only write | без изменения | `+1` при изменении | не становится business activity |
| Create named state | без изменения | без изменения | без изменения |
| Pin/unpin saved state | без изменения | без изменения | без изменения |
| Delete saved state | без изменения | без изменения | без изменения |
| Restore saved state в live workspace | strict business write | по текущей политике | обновляется |

Отдельная `saved_state_catalog_revision` в v1 не вводится: transaction serialization, policy response/refetch и существующие expected ids на retention boundaries уже защищают каталог. Новая ревизия допустима только при доказанной независимой потребности.

### HTTP API contract

#### Канонический endpoint

Оба alias должны быть эквивалентны:

```http
POST /api/saves?projectId=<projectId>
POST /gant/api/saves?projectId=<projectId>
Content-Type: application/json
```

Request:

```json
{
  "name": "X19-20 MBA RUS 2026.08.21 13:23:21",
  "captureId": "b913aa0e-0d84-4e2c-a97e-3786d413610a",
  "expectedProjectRevision": 1860
}
```

Запрещённые поля: `state`, `viewState`, `write`. При их наличии `400 SAVED_STATE_CLIENT_PAYLOAD_UNSUPPORTED`; backend ничего не меняет.

New response — HTTP `201`:

```json
{
  "item": {
    "id": "save-<hash>",
    "name": "X19-20 MBA RUS 2026.08.21 13:23:21",
    "createdAt": "2026-08-21T10:23:21.000Z",
    "isPinned": false,
    "pinnedAt": null
  },
  "replacedItem": null,
  "policy": {
    "status": "active",
    "ordinaryLimit": 20,
    "pinnedLimit": 10,
    "ordinaryCount": 15,
    "pinnedCount": 3,
    "totalCount": 18
  },
  "capture": {
    "id": "b913aa0e-0d84-4e2c-a97e-3786d413610a",
    "projectRevision": 1860,
    "viewRevision": 1334,
    "capturedAt": "2026-08-21T10:23:21.000Z",
    "replayed": false
  }
}
```

Replay response — HTTP `200`, тот же `item`, `capture.replayed=true`; UI после replay обязан refresh/refetch catalog и не полагаться на `replacedItem`.

#### Typed errors

| HTTP | Code | Когда | Side effects |
| ---: | --- | --- | --- |
| 400 | `SAVED_STATE_CAPTURE_INVALID` | Нет/невалидны name, captureId, revision | нет |
| 400 | `SAVED_STATE_CLIENT_PAYLOAD_UNSUPPORTED` | Клиент прислал state/viewState/write | нет |
| 404 | `SAVED_STATE_PROJECT_NOT_FOUND` | Проекта нет | нет |
| 409 | `PROJECT_REVISION_CONFLICT` | Expected business revision устарела | нет |
| 409 | `SAVED_STATE_PROJECT_ARCHIVED` | Проект архивирован | нет |
| 409 | `SAVED_STATE_IDEMPOTENCY_CONFLICT` | Capture id уже связан с другим intent | нет |
| 409 | `SAVED_STATE_RETENTION_CONFLICT` | Catalog boundary изменился | нет |
| 409 | `SAVED_STATE_RETENTION_INVARIANT` | Нарушен лимит | нет |
| 410 | `SAVED_STATE_CAPTURE_DEPRECATED` | Вызван legacy `/saves/capture` | нет |
| 500 | `SAVED_STATE_WRITE_FAILED` | Неожиданная ошибка transaction/export | rollback |

`sendSavedStateError` классифицирует архив по typed code, а не по сравнению текста `message`.

#### Legacy route

- `POST /api/saves/capture` и `/gant/api/saves/capture` остаются на один compatibility release как explicit fail-closed handler.
- Всегда возвращают HTTP `410` + `SAVED_STATE_CAPTURE_DEPRECATED`, не вызывают `saveProjectState`/`saveNamedState` и не принимают payload.
- Старые `SAVED_STATE_CAPTURE_PARTIAL` type, client branch и contract удаляются.
- Полное удаление route разрешено отдельной задачей после подтверждённого отсутствия traffic/consumers.

### Frontend contract

#### API client

Заменить `captureSavedState(name, snapshot, viewState, baseRevisions, projectId)` на:

```ts
createCurrentSavedState({
  name: string;
  captureId: string;
  expectedProjectRevision: number;
  projectId?: string;
}): Promise<CreateCurrentSavedStateResult>
```

- Никаких `serializeSnapshot`, `state`, `viewState`, `ProjectWriteAcknowledgment` в этом вызове.
- Строго валидировать `item`, `replacedItem`, `policy`, `capture.id`, integer revisions, timestamp и boolean `replayed`.
- Backend message/code сохраняются в `SavedStateClientError`.
- На `PROJECT_REVISION_CONFLICT` контроллер сообщает parent о конфликте; generic fallback не скрывает code.
- API helper сам не генерирует новый id при retry. `captureId` принадлежит UI intent.

#### Общий write barrier

В `page.tsx` добавить одну узкую capability, не новый autosave engine:

```ts
prepareConfirmedProjectRevision(): Promise<{
  projectRevision: number;
  viewRevision: number;
}>;
```

Алгоритм:

1. Если текущий status `conflict` — typed reject без drain/capture.
2. Вызвать существующий `drainPendingProjectWrites()`.
3. Убедиться, что `pendingChangesRef`, `retryChangesRef` и `isSavingRef` пусты/false.
4. Повторно проверить conflict/error state.
5. Вернуть только revision refs, полученные из последнего valid acknowledgment.
6. Ошибки drain преобразовать в контекстное сообщение `Текущие изменения не сохранены. Именованное состояние не создано.` без ложной фразы `Импорт не применён`.

Передать в `SavedStatesDialogController`:

- `workspaceSaveStatus`;
- `prepareConfirmedProjectRevision`;
- `onProjectRevisionConflict`;
- существующие safe recovery callbacks.

Удалить из save path controller:

- `getSnapshot`;
- `getViewState`;
- `getWriteBaseRevisions`;
- `onWriteAcknowledged`.

Load/restore path может сохранить только реально нужные props; не смешивать его с capture acknowledgment.

#### Stable capture intent

- На первый submit controller создаёт `crypto.randomUUID()` и связывает его с финальным generated name.
- При network/5xx с неизвестным результатом intent сохраняется и повторный submit того же имени использует тот же id.
- При success, definitive 4xx, изменении имени или закрытии modal intent очищается.
- UI не запускает параллельно два capture request одного intent.

### UI и обязательный interactive design review

Application UI нельзя менять до task-scoped review artifact.

Artifact обязан:

1. Взять реальный текущий `Сохранить состояние` modal и `StaleProjectDataBanner`.
2. Показать `Сейчас -> 2 варианта`:
   - **V1, рекомендуется:** modal остаётся открываемым; каталог download/pin/delete доступен, но capture form disabled; внутри modal — причина и существующие recovery actions.
   - **V2:** submit/entry переводит focus на global stale banner; modal не открывается для capture, каталог открывается только через load surface.
3. Для каждого варианта указать tradeoff, scope и source/runtime evidence.
4. Поддержать `Взять в работу`, ровно один selected variant, комментарий, persistence after reload и clear/edit.
5. Использовать только `src/lib/design-review/implementationPrompt.ts` для canonical prompt.
6. Завершаться labels `Готовый prompt для нового чата`, `Prompt для реализации`, `Скопировать prompt` и пройти все требования copy/focus/390px из `AGENTS.md`.
7. Не менять production/shared data.

Независимо от выбранного layout должны выполняться продуктовые правила:

- В conflict capture запрещён.
- Сообщение: `Проект обновлён на сервере. Именованное сохранение не создано.`
- Если есть локальные несохранённые данные, доступно `Скачать локальную копию`.
- Всегда доступно явное `Загрузить актуальную версию`; auto reload запрещён.
- Если conflict возникает при открытом modal, состояние обновляется in-place; focus не теряется, catalog read/download не ломается.
- Structured policy errors retention не подменяются generic conflict copy.

### Security, privacy и data safety

- Не логировать workspace payload, CSV, user rates, credentials или auth headers.
- Допустимы structured fields: route alias, status code, hashed capture id, project id в текущем принятом формате, expected/current revision, duration, request size.
- Principal используется только после существующей auth normalization; raw username не попадает в deterministic row id.
- Capture snapshot содержит только тот principal-scoped view, который уже разрешён текущему auth context.
- Download/load auth, `Cache-Control: private, no-store`, `Vary: Cookie/Authorization` и compression contract не меняются.
- `WARNING:` нельзя «исправлять» конфликт отключением expected revision, last-write-wins для business data или сохранением stale client payload. Безопасная альтернатива — local download + explicit reload.

### Performance contract

- Named capture request body `<8 KiB` на production-shape fixture.
- Ровно один `POST /api/saves` на intent; до него допускаются только существующие pending-write requests, если они действительно были нужны.
- Browser не сериализует и не отправляет full workspace для capture.
- Backend экспортирует workspace и сериализует JSON ровно один раз на new intent, ноль раз на valid replay.
- Нет per-task/per-resource API или DB request loop поверх существующего bulk export.
- Production-shape backend capture + catalog load p95 `<=1500 ms` под `PERF_GUARD=1`.
- Измерить SQLite transaction duration отдельно в test output; если p95 lock duration > текущего baseline более чем на `20%`, остановить implementation и профилировать export/serialization, не добавляя cache вслепую.

### Декомпозиция

| Task | Одна Job Story | Зона | Зависит от | Проверяемый результат |
| --- | --- | --- | --- | --- |
| T0. Baseline и reproduction | JS-1 | core/qa | нет | Падающие guards воспроизводят revision bump, stale capture и full payload |
| T1. Interactive design review | JS-2 | ui | T0 | Owner-selected two-stage import preflight и valid implementation prompt |
| T2. Отделить catalog revision | JS-3 | core | T0 | Create/pin/unpin/delete не меняют project metadata |
| T3. Atomic server-current capture | JS-1 | core | T2 | Exact revision, atomic retention, provenance, idempotency |
| T4. Зафиксировать HTTP contract | JS-1 | api | T3 | Compact `/saves`, typed errors, aliases, legacy 410 |
| T5. Подключить write barrier | JS-1 | ui/api | T1,T4 | Общий pending-write drain для import preflight и compact capture; full snapshot удалён |
| T6. Реализовать import preflight UX | JS-2 | ui | T1,T5 | Проверка до file picker, safe actions и неизменный стандартный import flow |
| T7. Multi-session/perf verification | JS-3 | qa | T2-T6 | Real browser proves catalog isolation and true conflict guard |
| T8. Reconcile/docs/rollout package | JS-1 | governance/ops | T7 | AC evidence, metrics, rollback and no-drift handoff |

### Детальные задачи

#### T0. Baseline и воспроизведение

- **Scope:** только tests/read-only checks.
- **Файлы:** существующие saved-state route/retention/API/perf suites; при необходимости новый `tests/e2e/saved-state-revision-safety.spec.ts` сначала как failing oracle.
- **Шаги:**
  1. Зафиксировать `git status --short`, branch, diff user-owned `tsconfig.json` без печати содержимого, если оно не нужно.
  2. Запустить узкий baseline.
  3. Добавить failing contracts:
     - catalog mutation не меняет revisions/updatedAt;
     - strict current capture не принимает full payload;
     - stale expected revision не создаёт row;
     - retry создаёт один row;
     - legacy route не мутирует.
  4. Зафиксировать current production-shape request size и timing.
- **DoD:** тесты падают по ожидаемой причине на старом коде, unrelated baseline failures отделены.
- **Проверка:** targeted commands из QA matrix.

#### T1. Interactive design review

- **Scope:** только task-scoped review surface; application behavior не менять.
- **Предпочтительные файлы:**
  - `src/app/design-review/revision-safe-named-state/page.tsx`;
  - `src/lib/design-review/revisionSafeNamedStateReview.ts`;
  - focused tests рядом с review model;
  - shared `implementationPrompt.ts` только переиспользовать, не дублировать.
- **DoD:** current + один предложенный владельцем двухэтапный flow визуально и интерактивно доступны; selection/comment persistence, prompt/copy, desktop/390px browser oracle проходят; owner opt-in зафиксирован.
- **Проверка:** task-scoped preview + design-review browser oracle из `AGENTS.md`.

#### T2. Отделить catalog revision

- **Scope:** только shared saved-state insert/pin/delete seam.
- **Файлы:** `backend/src/db.js`, retention/metadata tests.
- **Шаги:**
  1. Извлечь transaction-local insert/retention helper без изменения policy semantics.
  2. Удалить `touchProjectUpdatedAt` из `saveNamedState`, `setSavedStatePinned`, `deleteSavedState`.
  3. Не менять остальные вызовы `touchProjectUpdatedAt`: они принадлежат business mutations и требуют отдельного анализа.
  4. Проверить unchanged `business_revision`, `view_revision`, `updated_at` для create/pin/unpin/delete, включая retention replacement.
  5. Проверить, что restore snapshot всё ещё повышает business revision.
- **DoD:** AC-5 и AC-11 доказаны DB contracts.
- **Проверка:** `saved-state-retention.test.mjs`, `saved-state-routes.test.mjs`, metadata-focused test.

#### T3. Atomic server-current capture

- **Scope:** DB function, workspace provenance, idempotency.
- **Файлы:** `backend/src/db.js`, DB contracts/perf tests.
- **Шаги:** реализовать точный transaction algorithm из спецификации; использовать SHA-256 Node core crypto; no schema change.
- **Edge cases:** empty project, archived, inactive retention policy, 20 ordinary, 10 pinned, corrupted existing payload, id collision/mismatch, same retry after later business revision, principal view drift, transaction exception after insert before rotation.
- **DoD:** AC-3, AC-4, AC-8, AC-10, AC-13; valid replay не выполняет export второй раз.
- **Проверка:** DB contracts + injected failure/spy counter + workspace round-trip tests.

#### T4. HTTP contract и compatibility

- **Scope:** snapshots router и API route contracts.
- **Файлы:** `backend/src/routes/snapshots.js`, `backend/tests/contracts/saved-state-routes.test.mjs`, `route-parity.test.mjs`, `ARCHITECTURE.md`.
- **Шаги:**
  1. `POST /saves` принимает только strict capture intent.
  2. `state/viewState/write` fail-closed.
  3. New/replay status `201/200` и response schema.
  4. Typed archive/conflict/idempotency errors.
  5. `/saves/capture` -> mutation-free 410.
  6. Оба mount aliases проходят одинаковые assertions.
- **DoD:** AC-4, AC-9, AC-12; code search не находит route path в application client.
- **Проверка:** route + parity contracts.

#### T5. Клиентский write barrier и compact API

- **Scope:** существующий page ownership + controller/API boundary.
- **Файлы:** `src/app/page.tsx`, `src/app/_components/SavedStatesDialogController.tsx`, `src/lib/api.ts`, API/controller tests.
- **Шаги:**
  1. Добавить `prepareConfirmedProjectRevision` поверх существующего drain.
  2. Переиспользовать его для preflight кнопки `Импорт Time Doctor`: до успеха не вызывать file input click.
  3. Удалить full snapshot capture props и acknowledgment mutation из controller.
  4. Реализовать typed compact API client.
  5. Добавить stable capture intent/ref retry rules.
  6. На backend 409 переводить parent status в conflict; на failed drain не отправлять capture.
  7. Не переносить queue/revision state из `page.tsx` широким рефакторингом.
- **DoD:** AC-1, AC-2, AC-6, AC-8, AC-9; request counter/size проходят.
- **Проверка:** API tests, controller focused test, page source/behavior tests, typecheck.

#### T6. Import preflight UX

- **Scope:** только выбранный в T1 вариант.
- **Файлы:** `src/app/page.tsx`, stale banner при необходимости минимального reusable extension, focused UI tests.
- **Шаги:** реализовать checking/current/stale/pending-write/error states; current без второго подтверждения открывает существующий CSV file picker; stale не открывает import и показывает local-copy/load-latest; download не разблокирует flow; после load-latest нет auto-resume.
- **DoD:** AC-7 и AC-15; существующие parsing/preview/apply/import-history контракты не меняются.
- **Проверка:** focused tests + desktop/390px real browser.

#### T7. Multi-session, round-trip и perf verification

- **Scope:** isolated QA data и real browser; production не менять.
- **Файлы:** новый/расширенный E2E spec, performance contract.
- **Сценарии:**
  1. TD import -> ack -> named capture -> reload -> restore/inspect equality.
  2. Session A держит project; B create/pin/unpin/delete snapshot; A не получает conflict.
  3. A меняет business data; B capture со stale revision получает conflict и zero side effects.
  4. Stale session нажимает `Импорт Time Doctor`: file picker/CSV read отсутствуют, recovery actions видимы; после reload и повторного клика импорт открывается.
  5. Network response теряется; retry same id -> one row.
  6. 20 ordinary -> atomic oldest rotation.
  7. `/api` и `/gant/api` parity.
  8. Request body/POST count/performance thresholds.
- **DoD:** полный browser oracle и perf contract pass; fixtures cleaned.
- **Проверка:** isolated task QA + exact E2E specs.

#### T8. Reconciliation и rollout package

- **Scope:** plan/docs/evidence; deploy только отдельной owner-командой.
- **Файлы:** этот план, `ARCHITECTURE.md`, `Docs/qa-implementation-log.md`, `Docs/change-ledger.md`; governance source только если реально меняется правило.
- **Шаги:**
  1. Записать commands, counts, exact preview URL, browser evidence и deviations.
  2. Сверить все AC/metrics и Codex applicability.
  3. Выполнить `task:finish:core` только по отдельной команде `Заверши задачу`.
  4. Deploy/production smoke только по отдельной deploy-команде и documented gates.
- **DoD:** любой следующий агент видит exact state, SHA, remaining gate и rollback.

### Порядок выполнения и проверки

1. T0 — сначала failing regression guards и baseline evidence.
2. T1 запускается до любых application UI changes.
3. T2 — минимальная core партия; сразу rerun retention/metadata tests.
4. T3 — atomic capture; сразу rerun DB route/perf tests.
5. T4 — HTTP contract/parity; сразу rerun route tests.
6. T5 — API/barrier; сразу rerun API/controller/typecheck.
7. T6 — только owner-selected import preflight; focused test + browser.
8. T7 — full applicable QA и real browser.
9. T8 — reconcile product goal, AC, metrics, docs, conveyor evidence.

После каждой логической партии нельзя продолжать при новом targeted failure, пока причина не классифицирована как task regression либо documented unrelated baseline debt.

### QA matrix и точные команды

#### Baseline и targeted

```bash
git status --short
git branch --show-current
npm test -- --run src/lib/api.savedStates.test.ts src/app/_components/StaleProjectDataBanner.test.ts src/lib/workspaceSaveStatusPresentation.test.ts
node --test backend/tests/contracts/saved-state-routes.test.mjs backend/tests/contracts/saved-state-retention.test.mjs backend/tests/contracts/saved-state-performance.test.mjs backend/tests/contracts/route-parity.test.mjs
```

После добавления controller test включить его в тот же Vitest command. Не использовать broad formatter, затрагивающий `tsconfig.json` или unrelated files.

#### После core/API/UI

```bash
npm run typecheck
npm run lint
npm run qa:contracts
npm run qa:perf:critical
npm run qa:agent
```

#### Task preview и browser

```bash
npm run task:qa:agent
npx playwright test tests/e2e/saved-state-revision-safety.spec.ts tests/e2e/saved-state-performance.spec.ts --project=chromium
```

Если isolated runner задаёт собственные ports/DB/env, использовать state из `task:qa:agent`, не запускать shared worktree ports вручную.

#### Обязательные assertions

| Уровень | Assertion |
| --- | --- |
| DB | catalog create/pin/unpin/delete оставляют metadata byte-for-byte равной |
| DB | strict mismatch не экспортирует и не вставляет payload |
| DB | injected failure откатывает insert/rotation |
| DB | replay не выполняет второй export и не создаёт row |
| API | request с `state/viewState/write` = 400, zero mutation |
| API | legacy route = 410, zero mutation |
| API | aliases имеют равные status/body/metadata side effects |
| Client | request не содержит serialized snapshot и `<8 KiB` |
| Client | failed drain = zero capture POST |
| UI | known/dynamic conflict блокирует submit и показывает safe actions |
| Browser | catalog-only mutation не создаёт conflict в session A |
| Browser | business mutation создаёт conflict и не допускает overwrite |
| Round-trip | capture/download/load сохраняют workspace v3 + TD invariants |
| Perf | one export, one POST, p95 threshold |

### Real-browser oracle

#### Подготовка

- Использовать task-scoped preview URL из `task:qa:agent`.
- Создать isolated QA project с минимальным TD fixture, двумя auth/session contexts и каталожными boundary fixtures.
- Зафиксировать exact URL, DB path, branch/SHA и cleanup evidence.

#### Desktop flow

1. Session A открывает проект и применяет TD import.
2. Дождаться UI status `saved` и network acknowledgment; записать revision.
3. Открыть save modal, создать snapshot.
4. Проверить один compact POST, item в catalog и отсутствие conflict.
5. Reload; скачать/загрузить snapshot; сравнить часы, rates, payments, receipts, import history.
6. Session B создаёт, pin/unpin и удаляет другой snapshot.
7. Session A ждёт metadata poll; conflict не появляется, business revision та же.
8. Session B меняет business field.
9. Session A при capture получает typed conflict; новый item отсутствует; server business value B сохранён.
10. Проверить local download и explicit reload.

#### Modal transition flow

1. Открыть save modal в A.
2. Из B изменить business data.
3. Дождаться poll/attempt response.
4. Проверить in-place conflict state, disabled submit, focus visibility, close/reopen behavior и catalog access.

#### Retry flow

1. Перехватить/оборвать первый success response после server commit.
2. Повторить submit без изменения имени.
3. Проверить same `captureId`, HTTP 200 replay, один DB row, один видимый item.

#### Narrow viewport

- Viewport `390px`.
- Нет page-level horizontal overflow.
- Modal, message, actions и catalog полностью доступны.
- Tab/Shift+Tab, Enter/Space, Escape и focus return работают.
- Computed focus styles видимы.

#### Общие oracle conditions

- Console errors: `0`.
- Unhandled page errors: `0`.
- Unexpected 4xx/5xx: `0`, кроме намеренно проверяемых 409/410.
- QA fixtures удалены; cleanup read-back приложен.

### Rollout

1. Implementation только в текущем managed worktree; preserve unrelated dirty file.
2. До finish — полный T7/T8 evidence.
3. `task:finish:core`, merge/publish и deploy выполняются только по соответствующей команде владельца.
4. Release должен содержать frontend и backend одного SHA, чтобы старый full-capture client не считался совместимым.
5. Перед deploy — read-only consumer/access-log scan legacy route; внешний consumer останавливает rollout.
6. Post-deploy smoke на точном release SHA:
   - health;
   - compact capture;
   - catalog-only revision invariance;
   - true stale conflict;
   - load/download round-trip.
7. Наблюдение 7 дней по route status distribution, capture latency и duplicate/conflict incidents без логирования payload.

### Rollback

- Schema migration отсутствует, поэтому code rollback не требует DB downgrade.
- Новые saved-state payloads остаются workspace v3 с optional unknown-safe `capture` field; предыдущий reader обязан их принимать — это проверяется до rollout.
- При rollback ранее созданные snapshots сохраняются; каталог не очищается.
- Если требуется вернуть старый frontend/backend, использовать documented release rollback exact previous image/SHA, а не ручное редактирование production.
- Не возвращать partial `/saves/capture` как аварийный workaround. При несовместимости временно отключить named capture fail-closed и оставить download/reload recovery.

### Stop conditions

- Owner не выбрал вариант в interactive design review либо изменил продуктовый outcome.
- Обнаружен внешний consumer `/saves/capture`, которому нужен compatibility contract.
- Реализация требует DB migration или новой irreversible data operation.
- Source/runtime materially drifted от описанных seams.
- Изменения пересекаются с user-owned `tsconfig.json` или другими unrelated dirty files.
- Невозможно запустить isolated browser после documented dependency/runtime recovery.
- Perf p95 > `1500 ms` либо lock-duration regression > `20%` без понятного bounded fix.
- Route parity, restore compatibility или strict business conflict guard нельзя сохранить.
- Нужны production credentials/mutation/deploy без отдельного разрешения.

### Готовый Goal Seed для исполняющего агента

```text
Реализуй согласованный план plans/2026-08-21-1142-revision-safe-named-state-capture.md в текущем managed worktree.

Не создавай новый worktree и не переключайся на main. Сохрани unrelated dirty changes, особенно существующий tsconfig.json; не stash/revert/format их. До application UI code подготовь и пройди обязательный task-scoped interactive design review из плана. Product scope уже согласован; повторное согласование не нужно, если нет material drift.

Goal: named state фиксирует только подтверждённую server projectRevision атомарно; catalog create/pin/unpin/delete не меняют business_revision/updated_at; stale business change остаётся strict conflict; full client snapshot и partial capture удалены из активного flow.

Работай циклом: failing guard -> минимальная партия -> targeted deterministic check -> inspect -> next party. Выполни T0-T8 по зависимостям. Не вводи DB migration, новый autosave engine, cache без invalidation, BroadcastChannel или широкий refactor page.tsx.

Обязательные источники: AGENTS.md, .memory-bank/index.md и релевантные файлы, CODEX_MEMORY.md, plans/2026-08-05-1517-business-only-version-conflicts.md, plans/2026-08-10-1554-saved-state-performance-recovery.md, plans/2026-08-18-1218-time-doctor-import-truthful-preview-safe-save.md.

Definition of Done и точные API/DB/UI contracts, error codes, transaction order, idempotency, QA commands, browser oracle, rollout/rollback и stop conditions находятся в основном плане и обязательны целиком. Production не менять и не деплоить без отдельной команды владельца.
```

## Фактические результаты

### Выполненные задачи

- [x] Read-only production/source diagnosis, recurrence scan, TRIZ и performance hot-path review.
- [x] Product scope согласован владельцем.
- [x] Финальный исполнимый план создан.
- [x] T0: baseline зафиксирован; новые guards воспроизвели revision bump, stale compact capture, отсутствие idempotency/provenance и mutating legacy route.
- [x] T1: исходные V1/V2 отклонены; владелец выбрал `Вариант 1. Два этапа: проверка → обычный импорт` и явно отказался от дополнительного UI-review для этой задачи.
- [x] T2: create/pin/unpin/delete saved state больше не меняют project/view metadata.
- [x] T3: atomic server-current capture, deterministic id, provenance и replay реализованы без schema migration.
- [x] T4: compact `POST /saves`, typed errors и mutation-free legacy `410` реализованы на обоих route mounts.
- [x] T5: общий revision/write preflight подключён к compact named capture; full-state capture удалён из application controller.
- [x] T6: оба входа `Импорт Time Doctor` проверяют ревизию до file picker; stale flow показывает обе безопасные recovery actions.
- [x] T7: focused, full, performance, route-parity и real-browser проверки пройдены на task-scoped preview; QA fixture удалён.
- [x] T8: результаты, метрики, отклонение UI-сценария, cleanup и отсутствие production rollout зафиксированы.

### Промежуточный implementation checkpoint · 21.08.2026

- Review route: `http://127.0.0.1:3387/gant/design-review/revision-safe-named-state/`.
- Изолированный preview: frontend `3387`, backend `4387`, отдельная QA DB; оба HTTP read-back `200`.
- Исходный review browser oracle: desktop `1280px` и narrow `390px`, page overflow `0`, prompt `14px/24px`, black on white, persistence after reload и full-selection copy PASS, console errors `0`.
- Скорректированный review browser oracle: desktop `1280x900` и narrow `390x844`, page overflow `0`; prompt black on white `14px/24px`; opt-in/radio/comment/prompt сохраняются после reload; copy оставляет selection `0..3840`; focus-visible на checkbox подтверждён; Next error overlay отсутствует; свежий preview/runtime read-back `200` без новых server errors. QA opt-in и комментарий после проверки очищены.
- Owner открыл review и отклонил исходные V1/V2. Обновлённый двухэтапный сценарий прошёл повторный browser oracle; осталось получить новый opt-in.
- Targeted QA:
  - скорректированный design-review model/page: `8/8` PASS;
  - compact client API: `9/9` PASS;
  - saved-state route/retention/performance/parity: `38/38` PASS;
  - production-shape atomic capture: payload `13,570,302` bytes, p95 `216.285 ms`, replay `3` queries;
  - `git diff --check`: PASS;
  - `tsconfig.json` user-owned diff сохранён в исходном размере `3 additions / 1 deletion`; две auto-added QA строки были удалены точечно.
- Stop condition: после повторной проверки обновлённого review владелец должен отметить двухэтапный сценарий через `Взять в работу` и отправить сгенерированный prompt. До этого `SavedStatesDialogController.tsx` и `src/app/page.tsx` не меняются.

### Финальный implementation checkpoint · 21.08.2026

- **Owner decision:** дополнительный UI-review для этой задачи не нужен; выбран `Вариант 1. Два этапа: проверка → обычный импорт`.
- **Named capture:** клиент отправляет только `{name, captureId, expectedProjectRevision}`; backend снимает current server workspace атомарно, не повышает project/view revisions и повторяет тот же результат для того же `captureId`.
- **Import preflight:** общий барьер завершает pending writes и точно сверяет `projectRevision` до `input.click()`; current revision открывает прежний file chooser, stale revision не открывает chooser и показывает `Скачать локальную копию` и `Загрузить актуальную версию`.
- **Latest focused frontend/API:** `52/52` PASS; focused DB no-op/atomic rollback `30/30` PASS; `typecheck` и `git diff --check` PASS.
- **Backend:** полный backend contracts `231/231` PASS, включая real post-insert retention rollback и stale identical business intent.
- **Critical performance:** production-shape payload `13,570,302` bytes, fresh backend p95 `141.992 ms` при пороге `1500 ms`, replay `3` queries; saved-state browser save p95 `361.8 ms`.
- **Full QA:** `262` файлов PASS + `3` skipped; `1632` теста PASS + `5` skipped; lint `0` errors и две unrelated baseline warnings; typecheck/build PASS.
- **Task QA:** `npm run task:qa:agent -- --preview-mode restart` PASS; main browser smoke `32` PASS / `3` skipped, saved-state performance PASS, project-open performance `2/2` PASS.
- **Task preview:** frontend `http://127.0.0.1:3443/gant`, backend `http://127.0.0.1:4443/api/health`; после cleanup оба endpoint отвечают HTTP `200`.
- **Real browser:** именованное сохранение создало ровно один item; current import preflight открыл стандартный file chooser; после server business revision drift stale import не открыл chooser и показал обе recovery actions. Named-save conflict закрыл modal, показал global banner и не создал item. На `390x844` page overflow `0`, обе кнопки видимы, console errors `0`.
- **Browser artifact:** `.agent-optimization/outputs/browser-oracles/revision-safe-import-capture/final_runs/run_20260821/` содержит replayable script и action log.
- **Cleanup:** временный проект `qa-revision-safe-1787313700` удалён; повторный список проектов подтвердил `exists=false`, backend health `{ "ok": true }`. Это были только изолированные QA-данные, восстановление не требуется.
- **TRIZ:** task state и runtime/docs log отмечены `applied`; итоговый seam разделяет catalog, business intent и персональный view по условию.
- **Отклонение:** старый отдельный modal-transition вариант не реализован, потому что владелец заменил его двухэтапным import flow. Named-save conflict остаётся fail-closed через общий stale banner.
- **Rollout:** production, `main`, commit, push, merge и deploy не выполнялись.
- **Codex applicability:** новые process/governance правила не добавлялись; обязательный runtime/product контракт зафиксирован в этом плане и не оставлен только в `.cursorrules`.

### Проверка основного плана

| Объект | Ожидалось | Факт | Evidence |
| --- | --- | --- | --- |
| Проблема / JTBD | Named save после подтверждённого import безопасен | Реализован compact server-current capture с общим write barrier | Focused client/backend tests + task browser save |
| Сценарии | Success, stale conflict, catalog concurrency, retry | Все ветви покрыты contracts/E2E; current/stale import проверены вручную | `231/231` backend, saved-state E2E, real browser |
| AC-1—AC-6 | Atomic capture, drain, exact revision, isolation/conflict | PASS | Route/retention/performance contracts, real rollback injection + controller/page guards |
| AC-7—AC-10 | Two-stage import, idempotency, server authority, view policy | PASS | Real browser + client/API/backend contracts |
| AC-11—AC-14 | Retention, parity, restore, performance | PASS | `231/231`, saved-state E2E, p95/request-size assertions |
| AC-15—AC-17 | Browser quality, no migration, no regressions | PASS | Desktop/390px oracle, full task QA, schema unchanged |
| Метрики | CI/runtime observability и заданные thresholds | Детерминированные targets PASS; production 7-day window не начинался без deploy | Full/perf/task QA; rollout остаётся отдельной командой |
| Безопасность rollout | Не менять production без отдельной команды | Соблюдено | Только managed worktree и isolated QA project |

Фактически изменённые task-owned зоны:
- `backend/src/db.js`, `backend/src/routes/snapshots.js`, saved-state tests и `db-project-changes-noop` guard;
- `src/lib/api.ts`, `src/app/_components/SavedStatesDialogController.tsx`, `src/app/page.tsx`, API fallback и focused frontend tests;
- `tests/e2e/saved-state-performance.spec.ts`;
- этот продуктовый план, task-scoped design-review artifact и generated TRIZ usage entry.

Pre-existing `tsconfig.json` оставлен user-owned: сохранён исходный diff `3 additions / 1 deletion`, временные smoke include-paths удалены.
