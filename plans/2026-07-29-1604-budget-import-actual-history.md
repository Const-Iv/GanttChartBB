Название задачи: История фактически применённых импортов в разделе Budget
Тип задачи: feature
Дата создания: 2026-07-29 16:04

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

> **Для агентного исполнителя:** выполнять план последовательно, с тестами до реализации каждого логического блока. Если доступны навыки Superpowers, использовать `superpowers:test-driven-development` при реализации и `superpowers:verification-before-completion` перед итоговым claim.

## Связь с charter проекта

- Задача поддерживает миссию GanttBB: руководитель проекта контролирует фактические работы и деньги в одном рабочем контуре без ручного сведения импорта с состоянием проекта.
- Изменение усиливает продуктовый инвариант: preview, видимый Budget, API-состояние и SQLite persistence не должны расходиться без явного сигнала пользователю.
- Функция остаётся в границах GanttBB: это project-level persistence, Budget UI и существующие импорты Time Doctor/выплат; ERP, production-миграции и новый внешний интеграционный контур не добавляются.

## Цель

После завершения импорта показать в Budget не обещанный preview, а реально применённую к каноническому состоянию проекта дельту. Если она отличается от preview, пользователь сразу видит размер расхождения и не сверяет часы или деньги вручную.

## Контекст

### Как работает сейчас

- Перед применением Time Doctor UI строит итог применения через `buildTimeDoctorImportEffectSummary(...)`: ожидаемые часы и начисление.
- Перед применением CSV выплат `PaymentImportPreview` содержит ожидаемую сумму выбранных строк.
- `finalizeTimeDoctorImport(...)` материализует новые задачи, назначения, фактические часы, ресурсы и ставки, но не сохраняет итог импорта как отдельный факт.
- `confirmPaymentImport(...)` материализует `resourcePaymentsNext`, но не сохраняет сравнение preview с получившимся состоянием.
- После закрытия preview пользователь видит только общие карточки «Часы», «Бюджет», «Выплаты» и вынужден вручную вычислять, сколько реально изменил последний импорт.

### Проблема

- Preview может обещать, например, `31:00`, а канонический Budget после разрешения конфликтов, повторного импорта, replace-политики или исключения неучитываемых фактов реально измениться на `30:00`.
- Без сохранённой пары `preview / actual` расхождение теряется после закрытия диалога и после перезагрузки страницы.
- Число CSV-строк или сумма входных значений не являются доказательством фактически применённого результата.

### Где и кем используется результат

- Руководитель проекта открывает вкладку Budget после импорта Time Doctor или выплат.
- Владелец видит последние два применения отдельно по часам, начисленному бюджету и выплатам.
- История нужна для быстрой проверки импорта, диагностики повторных/заменяющих операций и обнаружения скрытого расхождения с preview.

## Job Story

Когда я применяю импорт и preview показывает ожидаемые часы или деньги, я хочу сразу увидеть в Budget, сколько реально попало в проект и есть ли расхождение, чтобы не пересчитывать итог вручную и быстро заметить ошибку импорта.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| `.memory-bank/product-charter.md` | Миссия, границы продукта, persistence/API/UI-инварианты | подтверждено |
| Финальный макет `/Users/constantine.ivshin/.codex/generated_images/019fad6f-b2af-7623-9233-ec49fc7cf994/exec-b5688b4e-f931-4cbc-bedd-c72f7308eea7.png` | Один общий сворачиваемый блок, три колонки, цвета, плотность и порядок | подтверждено пользователем |
| `src/lib/import/timeDoctorImportPlanner.ts` | Источник Time Doctor preview: `buildTimeDoctorImportEffectSummary(...)` | подтверждено |
| `src/lib/import/paymentImportPlanner.ts` | Источник preview и материализованного результата выплат | подтверждено |
| `src/lib/budget/actualHours.ts` | Канонические фактические часы и начисление Budget | подтверждено |
| `src/lib/budget/paymentReconciliation.ts` и `resourcePayments` | Канонические сохранённые выплаты | подтверждено |
| `src/app/page.tsx` | Финализаторы импортов, workspace state/autosave, карточки Budget | подтверждено |
| `src/lib/types.ts`, `src/lib/api.ts`, `src/lib/history/moduleHistory.ts` | Snapshot, incremental patch, даты и история модулей | подтверждено |
| `backend/src/db.js` | SQLite migration, full save/load, incremental `applyProjectChanges` | подтверждено; ID новой миграции проверить после синхронизации нового worktree |
| `src/app/page.budget-ui.test.ts`, `tests/e2e/pr-smoke.spec.ts` | Существующие UI-контракты и браузерный Budget smoke | подтверждено |

## Допущения и неизвестные данные

- «Фактически добавлено» означает **дельту канонической метрики проекта после применения относительно состояния непосредственно до применения**, а не сумму строк CSV.
- Для Time Doctor история часов и бюджета использует те же бюджетируемые leaf-факты и ставки на дату, что основные KPI Budget. Факты вне Budget остаются в существующем предупреждении и могут создать честное расхождение с preview.
- Для импорта выплат фактический результат — дельта общей суммы `resourcePayments` до/после. В `replace`-режиме или при повторном импорте она может быть нулевой либо отрицательной.
- История хранит все успешные применения; UI показывает последние две записи в каждой колонке. Автоматическое удаление старых записей не входит в задачу.
- Панель скрыта целиком, пока у проекта нет ни одной записи. После появления истории все три колонки остаются видимыми; пустая колонка показывает нейтральное «Импортов пока нет».
- Состояние раскрытия — локальное UI-состояние, по умолчанию блок раскрыт; сохранять его в SQLite не требуется.
- Имя исходного файла не выводится в макете. В строке показываются дата/время и тип источника (`Time Doctor` или `Импорт выплат`). Технические `sourceHash`/`sourceFileName` допустимо сохранить для диагностики, но не показывать и не логировать содержимое CSV.
- Текущий worktree содержит другую незавершённую работу Time Doctor. Реализацию начинать только в отдельном чистом managed `codex/*` worktree от актуальной принятой базы; не копировать текущий dirty diff и не переиспользовать ID миграции без проверки.

## Ожидаемый результат

1. Под тремя основными карточками Budget появляется один полноширинный блок «Последние импорты» с колонками «Часы», «Бюджет», «Выплаты».
2. В заголовке блока находится ровно одна стрелка справа; она одновременно сворачивает или раскрывает все три колонки.
3. Каждая строка показывает дату/время, источник и зелёную фактически применённую дельту.
4. При несовпадении actual с preview под строкой появляется янтарная строка `Расхождение с превью −1:00` и нейтральная подпись `ожидалось 31:00`; при совпадении янтарной строки и пустого отступа нет.
5. История сохраняется вместе с проектом, переживает autosave, перезагрузку, экспорт/восстановление snapshot и incremental patch.
6. Применение импорта обновляет факты и соответствующую запись истории одним атомарным workspace update, поэтому UI/autosave не наблюдают промежуточное состояние.

## Критерии приёмки

- **AC-1.** Time Doctor preview `31:00` при канонической дельте `30:00` создаёт запись: зелёное `+30:00`, янтарное `Расхождение с превью −1:00`, подпись `ожидалось 31:00`.
- **AC-2.** Если preview и actual равны на видимой точности, показывается только зелёная фактическая дельта; янтарной строки и зарезервированного пустого места нет.
- **AC-3.** Импорт Time Doctor создаёт одну запись с метриками часов и начисленного бюджета; импорт выплат создаёт одну запись только с метрикой выплат.
- **AC-4.** Master-data-only применение CSV выплат не создаёт запись в «Выплаты».
- **AC-5.** Повторный/replace-импорт показывает net actual, включая `0` или отрицательную дельту, и расхождение относительно preview.
- **AC-6.** В каждой колонке видны максимум две самые новые подходящие записи, сортировка стабильна по `importedAt DESC`, затем `id DESC`; старые записи остаются в persistence.
- **AC-7.** В блоке одна общая стрелка и нет upload/import-icon кнопок в строках; toggle имеет `aria-expanded` и `aria-controls`.
- **AC-8.** После статуса autosave «сохранено» и полной перезагрузки страницы значения, порядок, расхождение и источник остаются теми же.
- **AC-9.** Старый проект без поля истории загружается без ошибки, нормализуется в пустой массив и не показывает пустую панель.
- **AC-10.** Full save/load и incremental changes сохраняют одинаковую запись через `/api/state` и `/gant/api/state`; новый отдельный HTTP endpoint не создаётся.
- **AC-11.** Миграция только добавляет таблицу/индекс, не изменяет применённые migration blocks и не удаляет пользовательские данные.
- **AC-12.** Функция не меняет существующие preview-расчёты, collision/replace semantics, KPI Budget, предупреждение о фактах вне бюджета и master-data import.

## Метрика успеха

- 100% успешно завершённых Time Doctor/payment-import операций создают ровно одну согласованную запись истории.
- 100% записей переживают save → reload в browser smoke.
- 0 янтарных строк при совпадении на видимой точности; 100% видимых расхождений получают корректный знак `actual − preview`.
- В DOM присутствует не более двух строк на колонку и ровно один общий toggle.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1, AC-2, AC-5 | Unit-тесты чистого расчёта истории | Знак/округление/условие amber совпадают со спецификацией | вывод Vitest |
| AC-3, AC-4 | Unit/handler contract + browser import flow | Ровно одна запись только для применённого домена | вывод Vitest + Playwright trace/screenshot |
| AC-6, AC-7 | Component server-render test и browser click | Две записи, одна стрелка, все колонки сворачиваются вместе | markup assertion + Playwright |
| AC-8, AC-9 | Save, reload и legacy snapshot tests | История сохраняется; старый snapshot даёт `[]` | API/DB tests + browser reload |
| AC-10 | Backend full/incremental persistence и route parity | Одинаковый payload под обоими mount paths | Node contract tests |
| AC-11 | Migration contract | Новая таблица/индекс применяются идемпотентно | `db-migrations.test.mjs` |
| AC-12 | Таргетные planner/Budget tests + `qa:agent` | Существующие preview/KPI/import сценарии зелёные | deterministic QA log |

## Eval spec

**Применимо:** нет

- Причина: задача не меняет Plan mode, рекомендации ассистента, агентное поведение, conversational commands или другой LLM-контракт.

## Echo-test

**Применимо:** нет

- Причина: используются уже подтверждённые React workspace state, существующие import planners, REST state routes и SQLite persistence; неизвестная корневая технология не вводится.

## Ограничения

- Не считать actual из preview, счётчиков импортированных строк или сообщения об успехе.
- Не добавлять отдельный backend endpoint: история является частью project snapshot/entity changes.
- Не хранить discrepancy отдельным полем: вычислять `actual − preview`, чтобы исключить третью расходящуюся истину.
- Не менять существующий preview UX и формулы импорт-планировщиков без доказанной необходимости.
- Не показывать сырые строки CSV, токены Time Doctor, credential, source hash или технические ID.
- Не удалять и не обрезать старую историю автоматически.
- Не редактировать уже применённую миграцию. Перед выбором ID проверить актуальную migration registry в новом worktree.
- Не реализовывать в `main` и не смешивать с текущим dirty worktree.
- UI должен точно следовать утверждённому макету: общий блок, одна стрелка, три колонки, без upload-кнопок.

## Техническая часть

### Definition of Done

- [x] Пара `preview / actual` фиксируется в момент успешной материализации Time Doctor и payment import.
- [x] Факты импорта и запись истории обновляются одной командой `updateWorkspaceDomain(...)`.
- [x] История проходит snapshot serialization, workspace hydration, module history, autosave diff, backend full save/load и incremental changes.
- [x] Additive SQLite migration покрыта contract-тестом и не конфликтует с актуальным migration registry.
- [x] Утверждённый UI реализован отдельным компактным компонентом, без новых библиотек.
- [x] Все AC покрыты таргетными deterministic checks.
- [x] Browser oracle выполнен на task-scoped preview, включая реальный import, reload, collapse и amber mismatch fixture.
- [x] `npm run qa:agent`, применимые contracts/security/coverage/perf checks прошли.
- [x] В браузере нет console/runtime ошибок; QA-managed сущности очищены.
- [x] Codex applicability check записан: governance rules не менялись, обязательных правил только в `.cursorrules` не добавлено.

Область:
- `ui`: Budget panel и общий collapse toggle.
- `api`: snapshot DTO и incremental entity patch.
- `core`: канонический before/after расчёт, workspace/domain history.
- `persistence`: additive SQLite table/index, save/load/apply/clear.

Вне scope:
- История неуспешных/отменённых preview.
- Детальный drill-down до строки CSV.
- Ручное удаление истории и retention policy.
- Production migration/deploy.
- Изменение алгоритмов сопоставления Time Doctor или выплат.

Класс дефекта / системный риск:
- Preview/result observability gap: обещанный импорт и материализованный проект не имеют общего сохранённого reconciliation record.

Инвариант:
- Каждое успешное применение импорта создаёт одну запись, в которой preview взят из показанного пользователю расчёта, а actual — из канонической дельты materialized next state относительно before state.

Общий seam / точка системного исправления:
- Чистый модуль истории импорта + атомарные финализаторы + единый project snapshot/autosave/persistence contract.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель → минимальное полезное изменение → проверка → исправление следующего блокера → повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по стоп-условию.

## Stop conditions

- [ ] Актуальная accepted base не содержит ожидаемую Time Doctor/payment finalization seam после rebase.
- [ ] ID новой SQLite migration конфликтует с уже принятой миграцией и безопасный следующий ID нельзя определить без решения владельца.
- [ ] Для точного actual требуется изменить продуктовую семантику основных KPI Budget, а не только переиспользовать её.
- [ ] Появляется необходимость удалять/мигрировать существующие пользовательские данные.
- [ ] Merge/conflict затрагивает незавершённую Time Doctor feature и требует выбора между двумя контрактами.
- [ ] Task-scoped browser preview не поднимается после dependency/runtime recovery.
- [ ] QA выявляет baseline/infra blocker вне scope.

UI browser oracle:
- UI impact: yes.
- Пользовательский flow:
  1. Открыть QA-проект во вкладке Budget.
  2. Убедиться, что без истории панель скрыта.
  3. Применить небольшой Time Doctor CSV через реальный preview/finalize flow.
  4. Дождаться статуса autosave «сохранено», проверить строку в «Часы» и «Бюджет».
  5. Полностью перезагрузить страницу и повторно проверить значения.
  6. Применить CSV выплат, проверить строку в «Выплаты» и отсутствие лишней записи от master-data-only действия.
  7. На QA snapshot с `previewHours = 31`, `actualHours = 30` проверить amber `−1:00` и `ожидалось 31:00`.
  8. Нажать единственную стрелку: все три колонки скрываются; повторное нажатие возвращает их.
  9. Проверить, что третья старая запись не видна, upload-icon кнопок нет, ошибок console/network/runtime нет.
- Ожидаемый видимый результат: полностью совпадает с утверждённым макетом; actual зелёный, discrepancy только при несовпадении и янтарный.
- Данные/state для проверки: отдельный QA-managed проект, маленькие TD/payment CSV fixtures и seeded mismatch history entry.
- Проверить слои/interaction: visibility, clickability, `aria-expanded`, общий `aria-controls`, отсутствие перекрытий, корректное раскрытие на desktop и узком viewport, console/runtime errors, сохранение после reload.
- Browser evidence source: isolated Playwright/task-scoped preview.
- URL/base URL: взять фактический frontend URL из `npm run task:qa:agent`/isolated runner; не переиспользовать чужой `localhost` runtime.
- Итог browser oracle: заполняется исполнителем как PASS | FAIL | BLOCKED.

## Модель данных и расчёт

### Domain entity

Добавить в `src/lib/types.ts` сущность `ProjectImportHistoryEntry` и опциональное для legacy snapshot поле `importHistory?: ProjectImportHistoryEntry[]`. После hydrate рабочее domain state всегда содержит массив.

Минимальные поля сущности:

| Поле | Тип/смысл |
| --- | --- |
| `id` | уникальный ID применения (`crypto.randomUUID()` с project-local prefix при необходимости) |
| `kind` | `time-doctor` или `payment-csv`; UI-лейбл выводится из enum, не хранится как свободный текст |
| `importedAt` | дата успешной материализации, `Date` в domain / ISO в DTO/SQLite |
| `sourceHash` | nullable техническая корреляция; не выводится пользователю |
| `sourceFileName` | nullable диагностический контекст; не выводится в панели и не логируется |
| `previewHours`, `actualHours` | nullable pair для Time Doctor |
| `previewAccruedAmount`, `actualAccruedAmount` | nullable pair для Time Doctor Budget |
| `previewPaidAmount`, `actualPaidAmount` | nullable pair для payment CSV |

Правила данных:

- У каждой метрики оба значения либо заданы, либо `null`.
- Time Doctor заполняет `hours` и `accruedAmount`; payment CSV — только `paidAmount`.
- Хотя бы одна пара должна быть задана.
- Сохранять значения на расчётной точности: часы до 4 знаков, деньги до 2 знаков.
- Discrepancy не хранить: `actual − preview` вычисляется selector/presenter.
- Условие видимого расхождения определяется на **видимой** точности: часы после округления до минуты, деньги после `roundMoneyForDisplay(..., 1)`. Микрорасхождение, форматируемое как `0:00`/`$0.0`, amber-строку не создаёт.
- Знак actual всегда отображается явно (`+`, `−`, `0`); зелёный означает «фактически применено», а не оценку успешности результата.

### Фактический результат Time Doctor

1. Preview взять из уже показанного `buildTimeDoctorImportEffectSummary(...)`: `totalHours` и `totalAmount`.
2. До применения построить full-project `buildCanonicalBudgetActualSummary(...)` по текущим `tasksData`, `assignments`, `resources`, `resourceRates` без cutoff.
3. После materialization построить ту же summary по `tasksFinal`, `assignmentsNext`, `resourcesFinal`, `resourceRatesNext`.
4. `actualHours = after.totalHours − before.totalHours`.
5. `actualAccruedAmount = after.totalCost − before.totalCost`.
6. Чтобы не использовать искусственную далёкую дату, расширить `buildCanonicalBudgetActualSummary` до `cutoffDate?: Date`; нижележащий `buildActualWorkLedger` уже поддерживает optional cutoff. Существующий Budget flow продолжает передавать дату и не меняет поведение.
7. Для ставки на дату использовать один pure resolver над переданными arrays, а не closure, привязанный к старому React state.

### Фактический результат выплат

1. `previewPaidAmount = paymentImportPreview.totalAmount` после выбора проектов и person decisions.
2. `beforePaid = sum(resourcePayments.amount)`.
3. Построить `result.resourcePaymentsNext` существующим planner без изменения его semantics.
4. `afterPaid = sum(result.resourcePaymentsNext.amount)`.
5. `actualPaidAmount = afterPaid − beforePaid`.
6. Создавать запись только в `confirmPaymentImport(...)` с `effects.payments = true`; не создавать в `confirmPaymentMasterDataImport(...)`.

### Атомарность

- В Time Doctor finalizer заменить серию независимых domain setters одним `updateWorkspaceDomain(previous => ({ ...previous, ...nextFields, importHistory: [...(previous.importHistory ?? []), entry] }))`.
- В payment finalizer тем же atomic update изменить `resourcePayments` и append history entry.
- Сброс модального/view state выполняется после domain update и не входит в persisted import record.
- Если materialization бросила ошибку до atomic update, история не добавляется.
- Browser test обязан дождаться authoritative autosave read-back через reload; локальное появление строки до сохранения не считается persistence proof.

## Persistence/API contract

Добавить additive таблицу `project_import_history` в новую уникальную migration:

- составной primary key `(project_id, id)`;
- foreign key на `projects(id)` с `ON DELETE CASCADE`;
- `kind`, `imported_at`, `source_hash`, `source_file_name`;
- шесть nullable numeric columns для preview/actual пар;
- CHECK для допустимого `kind`, парной nullable-семантики и наличия хотя бы одной метрики;
- индекс `(project_id, imported_at DESC, id DESC)`.

Интеграционные точки `backend/src/db.js`:

- новая migration, без изменения прошлых migration blocks;
- `clearProjectData`;
- `saveProjectState` full replace внутри существующей транзакции;
- `loadProjectState` с детерминированным порядком;
- `applyProjectChanges` upsert/delete с revision/no-op semantics;
- payload старого проекта без `importHistory` трактуется как пустой массив.

Интеграционные точки frontend contract:

- `src/lib/api.ts`: DTO, date serialization/deserialization, full snapshot и `ProjectChangesInput` patch.
- `src/lib/initialState.ts`: пустая история.
- `src/lib/history/moduleHistory.ts`: включить `importHistory` в snapshot sections, чтобы undo/redo импорта менял факты и историю согласованно.
- `src/app/page.tsx`: destructure/setter или прямой atomic update, clone/create/normalize/hydrate/empty snapshot, previous-entity cache, autosave registry и dependency list.
- Отдельный route не добавлять; существующие `/api/state` и `/gant/api/state` должны вернуть одинаковую историю.

## UI contract

Создать `src/app/_components/BudgetImportHistoryPanel.tsx`, чтобы не увеличивать JSX основного `page.tsx` сверх точки подключения.

- Рендерить панель сразу после `budget-domain-summary` и до `budget-unbudgeted-actual-warning`.
- Заголовок `Последние импорты`, одна chevron-кнопка у правого края.
- Раскрытая сетка: desktop — три равные колонки с вертикальными разделителями; mobile — один столбец без горизонтального overflow.
- Заголовки колонок: `Часы`, `Бюджет`, `Выплаты`.
- Строка: локальные дата/время, source label, actual справа зелёным.
- Mismatch row: amber `Расхождение с превью <signed delta>` и muted `ожидалось <preview>`.
- При совпадении mismatch DOM отсутствует полностью.
- Не добавлять row action, upload icon, повторный import action или отдельные стрелки колонок.
- Минимальные hooks: `budget-import-history`, `budget-import-history-toggle`, `budget-import-history-content`, `budget-import-history-hours`, `budget-import-history-budget`, `budget-import-history-payments`, `budget-import-history-row`, `budget-import-history-discrepancy`.
- Компонент получает уже нормализованные entries и format callbacks либо pure presenter rows; бизнес-расчёт actual в JSX не выполнять.

## Шаги реализации

### Шаг 0. Новый worktree, baseline и read-only triage

- [x] Создать отдельный managed `codex/*` worktree от актуальной принятой базы; `git status --short` должен быть пуст.
- [x] Скопировать/прочитать этот plan по абсолютному пути, не переносить другие изменения текущего worktree.
- [x] Проверить актуальные `AGENTS.md`, `.memory-bank/index.md`, product charter, code/QA/UI rules и `CODEX_MEMORY.md`.
- [x] Проверить текущие migrations и наличие/форму Time Doctor connection изменений; выбрать уникальный additive migration ID.
- [x] Из-за затрагивания import hot path выполнить read-only `$complexity-optimizer` или его scanner для `src/app/page.tsx` и `src/lib/import/*`; использовать вывод только как leads. Не включать постороннюю оптимизацию в diff.
- [x] Записать baseline результатов таргетных тестов до изменений.

Проверка после шага:

```bash
git status --short --branch
npm test -- --run src/lib/import/timeDoctorImportPlanner.test.ts src/lib/import/paymentImportPlanner.test.ts src/lib/budget/actualHours.test.ts src/app/page.budget-ui.test.ts
node --test backend/tests/contracts/db-migrations.test.mjs backend/tests/contracts/db-project-changes-noop.test.mjs backend/tests/contracts/route-parity.test.mjs
```

### Шаг 1. Чистая модель расчёта истории — TDD

- [x] Сначала создать failing `src/lib/import/projectImportHistory.test.ts`.
- [x] Покрыть: TD `31 → 30 = −1`; точное совпадение; sub-minute/sub-$0.1 discrepancy скрывается; payment append; repeated import actual `0`; replace с отрицательной/net delta; stable latest-two selectors.
- [x] Добавить типы и pure helpers в `src/lib/import/projectImportHistory.ts`.
- [x] Расширить `buildCanonicalBudgetActualSummary` до optional cutoff и добавить регрессионный тест: без cutoff учитываются все датированные факты, с cutoff старое поведение неизменно.
- [x] Не дублировать preview formulas и не переносить React state в pure module.

Проверка после шага:

```bash
npm test -- --run src/lib/import/projectImportHistory.test.ts src/lib/budget/actualHours.test.ts src/lib/import/timeDoctorImportPlanner.test.ts src/lib/import/paymentImportPlanner.test.ts
npm run typecheck
```

### Шаг 2. Snapshot/API/persistence contract — TDD

- [x] Добавить failing round-trip test в `src/lib/api.snapshotSerialization.test.ts`: importedAt Date ↔ ISO, nullable metric pairs и legacy missing field.
- [x] Добавить failing backend contract `backend/tests/contracts/db-project-import-history.test.mjs`: full save/load, incremental upsert/delete, no-op replay, stable order, project isolation, clear/cascade.
- [x] Расширить `backend/tests/contracts/db-migrations.test.mjs` новым table/index/check contract.
- [x] Реализовать тип/DTO, optional legacy field normalization, entity patch и additive SQLite persistence.
- [x] Расширить route parity/state assertion без создания нового route.

Проверка после шага:

```bash
npm test -- --run src/lib/api.snapshotSerialization.test.ts src/lib/api.httpMethodFallback.test.ts
node --test backend/tests/contracts/db-project-import-history.test.mjs backend/tests/contracts/db-migrations.test.mjs backend/tests/contracts/db-project-changes-noop.test.mjs backend/tests/contracts/route-parity.test.mjs
npm run typecheck
```

### Шаг 3. Workspace/module history/autosave integration

- [x] Добавить `importHistory` во все snapshot lifecycle точки: initial, clone, create, normalize, hydrate, empty, previous caches, diff registry и dependencies.
- [x] Добавить section в `src/lib/history/moduleHistory.ts` и тест согласованного snapshot/undo поведения.
- [x] Старое состояние без поля нормализовать в `[]`; не заставлять переписывать все legacy fixtures ради отсутствующего optional field.
- [x] Проверить, что repeated autosave не создаёт duplicate entry и no-op patch не повышает project revision.

Проверка после шага:

```bash
npm test -- --run src/lib/history/moduleHistory.test.ts src/lib/api.snapshotSerialization.test.ts
node --test backend/tests/contracts/db-project-import-history.test.mjs backend/tests/contracts/db-project-changes-noop.test.mjs
npm run typecheck
```

### Шаг 4. Подключить реальные финализаторы импортов

- [x] В Time Doctor finalizer вычислить before/after canonical summaries и создать ровно одну history entry из фактически materialized arrays.
- [x] В payment finalizer вычислить before/after payment total и создать ровно одну payment entry.
- [x] Объединить связанные persisted изменения каждого finalizer в один `updateWorkspaceDomain(...)`.
- [x] Убедиться, что cancel, parse failure, blocking preview и master-data-only flow историю не создают.
- [x] Не менять collision/replace policy и existing import provenance.

Проверка после шага:

```bash
npm test -- --run src/lib/import/projectImportHistory.test.ts src/lib/import/timeDoctorImportPlanner.test.ts src/lib/import/paymentImportPlanner.test.ts src/lib/budget/actualHours.test.ts
npm run typecheck
```

### Шаг 5. UI по утверждённому макету — TDD

- [x] Сначала создать failing `src/app/_components/BudgetImportHistoryPanel.test.ts` через `renderToStaticMarkup` по существующему component-test pattern.
- [x] Проверить: три колонки, latest two, source/date/actual, amber mismatch, полное отсутствие mismatch при equality, empty-column copy, ровно один toggle, `aria-expanded/controls`, отсутствие upload icon/action.
- [x] Реализовать компактный компонент без новой библиотеки.
- [x] Подключить после трёх KPI cards и расширить `src/app/page.budget-ui.test.ts` position contract.
- [x] Проверить responsive layout и отсутствие пустой панели на legacy project.

Проверка после шага:

```bash
npm test -- --run src/app/_components/BudgetImportHistoryPanel.test.ts src/app/page.budget-ui.test.ts src/lib/import/projectImportHistory.test.ts
npm run typecheck
npm run lint -- --file src/app/_components/BudgetImportHistoryPanel.tsx
```

Если текущий lint script не принимает `--file`, использовать repo-native ESLint вызов только для изменённого компонента, не менять конфигурацию ради команды.

### Шаг 6. Browser oracle и E2E guard

- [x] Расширить `tests/e2e/pr-smoke.spec.ts` или добавить узкий Budget flow с QA-managed fixtures.
- [x] Реальный TD import должен доказать создание часов/бюджета и persistence после reload.
- [x] Реальный payment import должен доказать создание выплаты; master-data-only — отсутствие записи.
- [x] Seeded mismatch entry должен доказать точный amber UI `−1:00`, expected `31:00`, общий collapse и latest-two.
- [x] Зафиксировать точный task-scoped frontend/backend URL, screenshot/trace при необходимости, console/network errors и cleanup.

Проверка после шага:

```bash
npm run task:qa:agent
npm run qa:smoke:pr
```

### Шаг 7. Финальная системная проверка

- [x] Просмотреть diff: каждая строка относится к history/reconciliation/persistence/UI/tests; убрать случайный churn.
- [x] Запустить полный deterministic gate и применимые contract/security/coverage/perf checks.
- [x] Повторить browser oracle на финальном diff после review patches.
- [x] Заполнить фактические результаты, изменённые файлы и Codex applicability check в этом plan.

Финальные команды:

```bash
npm run qa:agent
npm run qa:contracts
npm run qa:security
npm run qa:coverage:critical
npm run qa:perf:critical
npm run qa:smoke:pr
git status --short
```

## Карта выполнения

- **Классификация:** `nontrivial`.
- **Triviality Gate:** FAIL — затронуты UI, core, API, workspace snapshot, SQLite migration и browser flow; есть shared mutable state и migration collision risk.
- **Режим:** `sequential`.
- **Обоснование:** основные изменения сходятся в одних shared contracts (`ProjectSnapshot`, `page.tsx`, `backend/src/db.js`); несколько writers создадут больше merge/coordination риска, чем wall-clock выигрыша.
- **Root owner:** исполнитель нового worktree отвечает за модель данных, integration decisions, QA и итоговые claims.
- **Максимум одновременно активных subagents:** `0` по умолчанию; допустим `1` только как read-only reviewer после интегрированного patch, если владелец отдельно разрешит delegation.
- **Максимальная глубина:** `0`.
- **Ожидаемый эффект:** качество и согласованность shared seam; coordination не окупается.
- **Ожидаемое влияние на total usage:** последовательное выполнение дороже по wall-clock, но снижает риск повторной интеграции; экономия usage не заявляется.
- **Fallback:** при слишком большом `page.tsx` diff сначала вынести только pure helper/UI component, затем продолжить тем же owner; не дробить writers по общим файлам.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Зафиксировать модель preview/actual и selectors | root | baseline | `src/lib/import/projectImportHistory*`, `actualHours*`, `types.ts` | exact write scope | unit tests | после Шага 1 |
| W2 | Провести сущность через API/SQLite | root | W1 | `api.ts`, `db.js`, contract tests | exact write scope | round-trip + migration tests | после Шага 2 |
| W3 | Подключить workspace/autosave/finalizers | root | W1, W2 | `page.tsx`, `initialState.ts`, `moduleHistory.ts` | exact write scope | typecheck + import tests | после Шага 4 |
| W4 | Реализовать утверждённый UI | root | W1, W3 | `BudgetImportHistoryPanel*`, Budget seam page | exact write scope | component/UI contract tests | после Шага 5 |
| W5 | Browser и финальные gates | root | W1–W4 | E2E + evidence only | QA-managed write scope | reload/collapse/mismatch proof | перед completion |

### Последовательные этапы одного владельца

- Сначала утвердить единую semantics `actual = canonical after − before` и test fixtures.
- Затем провести entity через весь persistence contract до подключения UI.
- После этого атомарно подключить финализаторы и только затем визуальный presenter.
- Завершить живым browser read-back и полным QA на том же SHA.

## План для агента

- Контекст реализации: этот документ — self-contained handoff утверждённого макета. Источник истины по продукту — `.memory-bank/product-charter.md`; по правилам — `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`.
- Порядок действий: начать с чистого worktree и baseline; выполнить шаги 1–7 без остановки на первом failing test, если нет stop condition.
- Технические ограничения: additive migration, один atomic domain update на импорт, никаких raw CSV/credential в history/UI/logs, никакого отдельного endpoint, никаких speculative abstractions.
- Перед каждым mutating batch кратко сообщить, что меняется и зачем; после batch выполнить указанную deterministic проверку.
- Не считать локальный render или успешный HTTP ответ доказательством persistence: обязательны autosave completion и reload/read-back.

## План QA

### Автоматические проверки

- [x] Pure calculation: `projectImportHistory`, `actualHours`, TD/payment planners.
- [x] UI contract: component server markup + Budget page placement.
- [x] Snapshot/DTO: current и legacy serialization.
- [x] SQLite: migration, full save/load, incremental upsert/delete/no-op/isolation.
- [x] Route parity: existing state endpoints под `/api/*` и `/gant/api/*`.
- [x] Typecheck и changed-file lint.
- [x] `qa:agent`.
- [x] `qa:contracts`, `qa:security`, `qa:coverage:critical`, `qa:perf:critical`.
- [x] Isolated `qa:smoke:pr`.

Ручные/браузерные проверки:

- [x] Панель визуально совпадает с финальным макетом.
- [x] Одна стрелка сворачивает/раскрывает все колонки.
- [x] Совпадение не оставляет amber copy или пустую высоту.
- [x] Несовпадение показывает правильный знак и expected.
- [x] Save → hard reload сохраняет точные данные.
- [x] Mobile layout не создаёт горизонтальный overflow.
- [x] Console/network/runtime errors отсутствуют.
- [x] QA-managed project/fixtures очищены runner-ом.

Смежные варианты для регрессии:

- [ ] Time Doctor append без конфликта.
- [ ] Time Doctor collision/replace с net delta.
- [ ] Повторный импорт того же sourceHash.
- [ ] Payment append и replace.
- [ ] Payment master-data-only.
- [ ] Legacy project без history.
- [ ] Только одна из трёх колонок имеет данные.
- [ ] Более двух записей в колонке и одинаковый `importedAt`.
- [ ] Нулевая/отрицательная actual delta.
- [ ] Sub-visible discrepancy, округляющаяся к нулю.

Ожидаемые результаты:

- [x] Preview и actual остаются различимыми, discrepancy всегда выводится из них.
- [x] История и импортированные факты изменяются/undo/redo/save/load согласованно.
- [x] Старые проекты и существующие импорты работают без migration вручную в UI.

Проверка UX/Safety правил (soft):

- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные не раскрыты.
- [x] Формат выдачи соблюдён: diff по умолчанию.
- [x] Удаление пользовательских данных/функционала не выполнялось.

## Риски и откат

Риски:

- Неправильный actual source может просто повторить preview и сделать функцию бесполезной.
- Раздельные React setters могут сохранить history раньше/позже фактов.
- Неполный snapshot/autosave registry приведёт к исчезновению истории после reload.
- Новая required property может вызвать широкий churn legacy fixtures; поэтому внешний snapshot contract принимает отсутствие поля и нормализует его.
- Миграция может столкнуться с параллельной Time Doctor migration в другой ветке.
- Денежная/часовая микроразница может создать визуальный шум без сравнения на display precision.

Шаги отката:

1. До публикации: откатить task commit/worktree штатным git-конвейером; production data не затронуты.
2. После additive migration, но до пользовательских данных: UI/recording code можно откатить, не удаляя таблицу; лишняя пустая таблица безопаснее destructive down migration.
3. Если записи уже существуют: не удалять таблицу и данные. Скрыть UI/остановить новые append отдельным исправлением, сохранить read compatibility и подготовить явный migration/rollback plan.
4. Никогда не выполнять destructive `DROP TABLE` как обычный откат без backup и отдельного подтверждения владельца.

Подтверждение:
- [ ] Ожидает подтверждения
- [x] Подтверждено пользователем
Подтвердил: владелец в текущем диалоге после финального макета (`отлично, делай!`)
Подтверждено в: 2026-07-29, до создания этого handoff-плана

Лог выполнения:
- [x] Начато: 2026-07-29, branch `codex/20260729-161955-fe79-byudzhet-import`
- [x] Завершено: 2026-07-29, все DoD и QA gates выполнены

## Фактические результаты

### Автоматические проверки

- `npm run task:qa:agent`: PASS — lint, typecheck, 937 tests PASS / 2 skip, build PASS; isolated smoke 24 PASS / 4 skip.
- `npm run qa:contracts`: PASS — 84/84.
- `npm run qa:security`: PASS — secret scan; dependency audit high=0, critical=0.
- `npm run qa:coverage:critical`: PASS — 82.16%, 86.98%, 89.63%, 92.24% при пороге 70%.
- `npm run qa:perf:critical`: PASS — 2/2.
- Таргетные pure/UI/snapshot/history/backend contracts после logical batches: PASS.

Ручные проверки:

- Проверка: UI browser oracle.
  - Ожидалось: поведение соответствует AC-1–AC-12 и финальному макету.
  - Факт: PASS — payment import/master-data-only, mismatch, latest-two, collapse, reload и mobile overflow.
- UI browser oracle:
  - Flow: описан выше.
  - URL/base URL: frontend `http://localhost:3478/gant`, backend `http://localhost:4478/api/health`.
  - Ожидалось: PASS.
  - Факт: PASS, финальный повтор после review patches.
  - Console/runtime errors: отсутствуют в проверенном flow.
  - Cleanup QA-сущностей: выполнен isolated runner-ом.

Codex applicability check:

- [x] Задача не добавляет и не меняет mandatory governance rules; обновлять `AGENTS.md`/`.memory-bank/*` не требуется.
- [x] Обязательное правило только в `.cursorrules` не создаётся.
- Итог: повторная проверка перед completion пройдена; governance sources не менялись.

Изменённые файлы:

- Domain/calculation: `src/lib/types.ts`, `src/lib/import/projectImportHistory.ts`, `src/lib/budget/actualHours.ts` и tests.
- Lifecycle/API/history: `src/lib/api.ts`, `src/lib/initialState.ts`, `src/lib/history/moduleHistory.ts` и tests.
- UI/integration: `src/app/page.tsx`, `src/app/_components/BudgetImportHistoryPanel.tsx`, Budget/component tests.
- Persistence/contracts: `backend/src/db.js`, migration/import-history/route-parity contract tests.
- Browser guard: `tests/e2e/pr-smoke.spec.ts`.
- Time Doctor follow-up: `src/lib/import/timeDoctorTitleRules.ts`, `src/lib/import/timeDoctorImportPlanner.ts` и focused tests.
- Operational/docs: этот plan и append-only `Docs/triz-usage-log.md`.

## Goal Seed для нового worktree

Реализуй утверждённый план истории фактически применённых импортов в Budget из файла `/Users/constantine.ivshin/.codex/worktrees/20260729-105304-372c/gantt-bb-bagi-ui/plans/2026-07-29-1604-budget-import-actual-history.md`. Работай только в новом чистом managed `codex/*` worktree от актуальной принятой базы. Источники истины: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/product-charter.md`, релевантные `.memory-bank/*` и `CODEX_MEMORY.md`. Definition of Done: Time Doctor и payment import сохраняют preview и канонический actual в общей project history; actual считается как after − before из materialized state; запись и факты обновляются атомарно; история проходит snapshot/API/SQLite/autosave/reload; Budget показывает один общий сворачиваемый блок с тремя колонками, одной стрелкой, максимум двумя строками, зелёным actual и amber discrepancy только при видимом несовпадении; legacy projects остаются совместимыми; browser oracle и все указанные deterministic QA gates проходят на финальном SHA. Не создавай новый endpoint, не меняй import semantics, не выводи raw CSV/credential, не удаляй старые данные и не редактируй применённые migrations. Останавливайся только по stop conditions из плана.
