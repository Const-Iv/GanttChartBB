Название задачи: Безопасное удаление и LIFO-откат импортов Budget
Тип задачи: feature | behavior-change
Дата создания: 2026-07-31 11:17

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Коротко

- В блоке «Последние импорты» появится стандартная кнопка удаления для **глобально последнего** импорта проекта.
- После двух последовательных подтверждений система отменит только изменения этого импорта, удалит его запись из истории и сделает предыдущий импорт новым доступным кандидатом на откат.
- Импорт выплат и импорт Time Doctor будут использовать один стек LIFO: нельзя удалить промежуточный импорт, не откатив сначала все более поздние импорты любого типа.
- До применения каждого нового импорта backend атомарно сохранит обратный пакет по фактически затронутым сущностям. Если резервную копию сохранить нельзя, сам импорт не применяется.

## Связь с charter проекта

- Фича поддерживает основной Job продукта: пользователь безопасно сохраняет состояние проекта и управляет работами без ручного сведения данных в таблицах.
- Она усиливает продуктовый инвариант «данные пользователя важнее удобства автоматизации»: импорт нельзя удалить как обычную строку истории без проверяемого rollback path.
- Решение остаётся в границах GanttBB: используется существующий project-level SQLite persistence и route parity `/api/state` / `/gant/api/state`; продукт не превращается в отдельную ERP или систему резервного копирования.
- Критерий успеха charter сохраняется: UI, API и SQLite показывают одно и то же состояние после импорта, отката и повторной загрузки.

## Цель

- Дать владельцу безопасный цикл `импорт -> проверка -> откат -> исправление файла/правил -> повторный импорт` для выплат и Time Doctor.
- Исключить частичное удаление истории, рассинхронизацию фактов и метрик, случайное удаление промежуточного импорта и незаметную потерю более поздних ручных правок.
- Сделать backend единым источником правды для порядка импортов, наличия rollback-пакета и допустимости отката.

## Контекст

### Как работает сейчас

- В текущем незакоммиченном diff уже реализована история фактически применённых импортов `ProjectImportHistoryEntry` для Time Doctor и выплат.
- Time Doctor атомарно обновляет в `workspaceStore.domain` сущности `resources`, `resourceRates`, `resourceLoads`, `resourceCalendars`, `groups`, `tasksData`, `assignments` и добавляет запись истории.
- Импорт выплат обновляет `resourcePayments` и добавляет запись истории; master-data-only поток отдельной записи импорта выплат не создаёт.
- История сохраняется через существующий incremental `PATCH /api/state`, отдельную SQLite-таблицу `project_import_history` и возвращается при reload.
- Панель «Последние импорты» отображает три колонки «Часы», «Бюджет», «Выплаты», но не имеет действий отката.
- `importHistory` сейчас входит в module undo/redo вместе с другими snapshot sections, поэтому обычный undo потенциально может обойти будущий LIFO/confirmation-контур, если не поставить transaction boundary.
- Текущий worktree находится на `codex/20260729-161955-fe79-byudzhet-import`, имеет большой незакоммиченный diff и по локальному tracking-status отстаёт от `origin/main` на 14 коммитов. Перед реализацией нужен свежий read-only reconcile; rebase/merge до сохранения текущей работы запрещён.

### Проблема

- Простое удаление `ProjectImportHistoryEntry` уберёт только строку из истории, но не вернёт задачи, назначения, фактические часы, сотрудников, ставки, календари или выплаты.
- Полный snapshot проекта в каждой записи прост в реализации, но раздувает `/api/state`, SQLite и клиентскую память, а при откате может стереть несвязанные правки пользователя.
- Клиентский rollback через обычный autosave не гарантирует атомарность: импортированные факты и резервная копия могут сохраниться раздельно либо столкнуться с revision conflict.
- Порядок «последний импорт» нельзя доверять только клиентскому времени; для LIFO нужен серверный порядок в рамках project revision/transaction.
- Старые записи истории уже существуют без доказанного снимка «до импорта»; безопасно восстановить их задним числом невозможно.

### Где и кем используется результат

- Владелец или руководитель проекта проверяет фактические часы, начисления и выплаты в Budget после импорта.
- Если CSV, сопоставление, collision policy или исходные данные оказались неверными, он откатывает последний импорт в том же блоке, исправляет источник и повторяет импорт.
- Операция работает одинаково после reload и не зависит от того, был ли последний импорт выплатами или Time Doctor.

## Job Story

Когда после импорта выплат или Time Doctor я проверяю результат и вижу ошибку в данных, настройке или логике, я хочу безопасно удалить последний импорт и вернуть именно затронутые им данные к состоянию до импорта, чтобы исправить причину и повторить импорт без ручного восстановления проекта.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Browser comment и макет блока «Последние импорты» | Желаемое место действия, LIFO-правило, два подтверждения, оба типа импорта | подтверждено |
| `.memory-bank/product-charter.md` | Безопасное сохранение проекта, SQLite persistence, route parity, browser smoke | подтверждено |
| `plans/2026-07-29-1604-budget-import-actual-history.md` | Текущий contract истории actual/preview и незавершённый scope | подтверждено |
| `src/lib/import/projectImportHistory.ts` | Фабрики записей, visible discrepancy, сортировка истории | подтверждено |
| `src/app/page.tsx` | Реальные Time Doctor/payment finalizers, workspace autosave, revision refs, module history | подтверждено |
| `src/app/_components/BudgetImportHistoryPanel.tsx` | Текущая панель с тремя колонками и одним collapse toggle | подтверждено |
| `src/lib/api.ts`, `backend/src/routes/state.js`, `backend/src/db.js` | PATCH state, optimistic revision, method override и SQLite transaction seam | подтверждено |
| `src/lib/history/moduleHistory.ts` | Undo/redo по snapshot sections, включая `importHistory` | подтверждено |
| Current git/profile data | Dirty diff: 23 tracked files; `page.tsx` 30 649 строк; `db.js` 4 597 строк; локальная SQLite 5 591 040 байт | подтверждено для текущего worktree |

## Допущения и неизвестные данные

- **Рекомендуемое продуктовое решение:** LIFO общий для обоих типов импортов. Если после Time Doctor был импорт выплат, сначала откатываются выплаты, затем Time Doctor.
- **Рекомендуемое UI-решение:** одна иконка `Trash2` рядом с общей стрелкой в заголовке панели. Она всегда относится к единственному допустимому target — глобально последнему импорту — и имеет точный `aria-label` с типом и датой. Это исключает две кнопки для одной Time Doctor записи, которая одновременно показана в колонках «Часы» и «Бюджет».
- Старые записи без rollback-пакета остаются видимыми, но read-only (`rollbackAvailable=false`). Их нельзя безопасно удалить. Первый новый импорт после релиза уже должен быть обратимым.
- Откат сохраняет несвязанные более поздние правки. Если пользователь изменил саму сущность, затронутую импортом, и её состояние больше не совпадает с after-guard, rollback блокируется без частичного применения. Force-rollback в этой итерации не предусматривается.
- Полный project snapshot не хранится. Backend формирует минимальный inverse manifest из фактического entity patch: прежние версии изменённых/удалённых записей и IDs созданных записей.
- Rollback-пакет хранится, пока существует соответствующая запись истории или проект. Автоматическое усечение reversible history не входит в scope, потому что нарушит возможность последовательного удаления до старого импорта.
- Точный лимит размера rollback-пакета не задаётся догадкой: implementation benchmark должен измерить payload на QA-проекте до 3 000 задач. При технической невозможности сохранить пакет импорт fail-closed и не применяется.
- Перед реализацией требуется свежий `git fetch`/reconcile и проверка текущих migration IDs. Если актуальный `origin/main` изменил state contract или тот же DB seam, план пересматривается до кода.

## Ожидаемый результат

1. Каждый новый Time Doctor/payment import применяется только через серверную import transaction, которая в одной SQLite-транзакции:
   - проверяет `baseProjectRevision`;
   - фиксирует серверный порядок импорта;
   - строит и сохраняет обратный пакет из состояния до импорта;
   - применяет entity changes;
   - сохраняет history entry;
   - сохраняет after-guards и checksum rollback-пакета;
   - повышает business revision ровно один раз.
2. Обычный GET state возвращает историю и `rollbackAvailable`, но не передаёт тяжёлый inverse payload в браузер.
3. В заголовке «Последние импорты» доступна одна стандартная кнопка удаления для последнего обратимого импорта.
4. Первое подтверждение показывает тип, дату/время и фактические дельты импорта. Второе подтверждение явно сообщает, что будут отменены изменения импорта и удалена запись истории; только его финальная CTA запускает mutation.
5. Backend повторно проверяет global latest, business revision, checksum и after-guards. При любой ошибке ничего не изменяется.
6. Успешный rollback одной транзакцией применяет inverse manifest, удаляет history entry и backup, повышает revision один раз и возвращает authoritative acknowledgment; frontend перечитывает state.
7. После rollback предыдущий импорт автоматически становится последним. Его можно откатить тем же процессом, если для него есть backup.
8. Module undo/redo не может обойти двойное подтверждение или серверное LIFO-правило: успешный import/rollback создаёт жёсткую history boundary и очищает несовместимые in-memory undo/redo stacks после authoritative reload.
9. Повторный импорт исправленного файла проходит обычный preview/finalize flow и создаёт новую независимую запись с новым rollback-пакетом.

## Критерии приёмки

- **AC-1. Backup-before-apply.** Если backend не смог провалидировать или сохранить обратный пакет, ни одна сущность импорта и history entry не меняются; UI показывает безопасную ошибку «Импорт не применён».
- **AC-2. Единый LIFO.** Последовательность `TD-A -> выплаты-B -> TD-C` разрешает откат только `TD-C`, затем `выплаты-B`, затем `TD-A`; прямой UI/API-запрос к A или B до удаления C получает conflict без mutation.
- **AC-3. Точный обратный пакет.** Time Doctor возвращает прежние/удаляет созданные `tasks`, `groups`, `resources`, `resourceRates`, `resourceLoads`, `resourceCalendars`, `assignments`; выплаты возвращают только `resourcePayments`. Master-data-only поток остаётся вне истории выплат.
- **AC-4. Сохранение несвязанных правок.** Ручное изменение сущности, которой импорт не касался, остаётся после rollback. Изменение затронутой сущности вызывает guard conflict и не приводит к частичному откату.
- **AC-5. Двойное подтверждение.** Закрытие, Escape, backdrop и «Отмена» на каждом шаге не вызывают network mutation. Только финальная CTA второго диалога вызывает rollback один раз и показывает busy/error state.
- **AC-6. Один target в UI.** Панель имеет ровно один активный delete control для глобально последнего reversible import; Time Doctor не получает дублирующие кнопки в колонках «Часы» и «Бюджет».
- **AC-7. Legacy safety.** Записи без backup остаются видимыми, но не удаляются; backend никогда не синтезирует фиктивный before-state.
- **AC-8. Persistence/read-back.** После import и rollback reload возвращает те же факты, порядок истории, `rollbackAvailable` и revision; повторный запрос с тем же `changeId` идемпотентен.
- **AC-9. Route parity.** Поведение и ошибки совпадают для `/api/state` и `/gant/api/state`, включая `POST + method override` fallback.
- **AC-10. Undo boundary.** Cmd/Ctrl+Z после committed import/rollback не удаляет историю и не меняет импортированные факты в обход серверного transaction flow.
- **AC-11. Privacy.** В UI, логах, ошибках и backup metadata нет raw CSV, Time Doctor credential, токенов или содержимого файла; допустимы технический hash, IDs, counts и уже сохраняемая provenance metadata.
- **AC-12. Производительность.** Обычный state GET не включает inverse JSON; селектор UI не загружает/сортирует backup payload. Large-project benchmark не выявляет квадратичного нового прохода сверх существующего import planner, а время rollback линейно числу затронутых сущностей.
- **AC-13. Project deletion.** Удаление проекта каскадно удаляет его import history и rollback backups; удаление другого проекта не затрагивается.

## Метрика успеха

- 100% новых успешно применённых Time Doctor/payment импортов имеют ровно один валидный rollback backup и history entry в одной business revision.
- 0 частичных rollback при stale revision, non-latest target, corrupted checksum, changed affected entity или повторном `changeId`.
- 100% проверенных сценариев `import -> reload -> rollback -> reload -> re-import` восстанавливают ожидаемые project facts и историю.
- Обычный GET `/api/state` не увеличивается на размер inverse payload; reversible metadata остаётся малой и фиксированной на запись.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1, AC-8 | Backend contract: apply success/failure/replay | backup + changes + history атомарны; failure = no rows/revision drift | contract test output |
| AC-2, AC-7 | LIFO tests с двумя типами и legacy entry | только последний reversible ID проходит; старый/legacy получает typed conflict | backend/pure tests |
| AC-3, AC-4 | Before/after/inverse fixtures по всем allowed sections | импортные изменения отменены, unrelated preserved, affected drift blocked | pure + DB contracts |
| AC-5, AC-6 | Component tests и живой browser flow | один Trash2, два dialog stages, cancel paths без request | Vitest + Playwright artifacts |
| AC-9 | Route parity contract | direct и `/gant` mounts дают одинаковый ack/error | route parity test |
| AC-10 | Module history test + browser hotkey | undo boundary не пересекается | unit + browser log |
| AC-11 | Payload/log assertions | raw CSV/credential отсутствуют | tests + review |
| AC-12 | 3 000-task benchmark и response-size assertion | линейный manifest, backup отсутствует в GET | perf artifact |
| AC-13 | project isolation/cascade contract | удаляются только history/backups target project | DB contract |

## Eval spec

**Применимо:** нет

- Причина: фича не меняет AI/agent behavior, Plan mode, assistant recommendations или governance surface. Корректность доказывается domain/API/DB tests и browser oracle.

## Echo-test

**Применимо:** нет

- Причина: неизвестная корневая технология или внешний provider не добавляются; используются существующие React, state API и SQLite transaction seams.

## Ограничения

- Не удалять и не переписывать старую применённую migration; schema change только новым additive migration ID.
- Не добавлять тяжёлую библиотеку snapshot/diff/compression без benchmark, доказывающего необходимость.
- Не хранить весь project snapshot в `ProjectImportHistoryEntry` и не возвращать inverse payload через обычный state GET.
- Не реализовывать client-only rollback и не считать React state/autosave достаточной атомарностью.
- Не разрешать force-rollback при after-guard conflict в первой версии.
- Не менять правила сопоставления, collision policy, preview или расчёт canonical actual текущих импортов.
- Не делать rollback master-data-only действий, ручных правок или saved-state restore частью этой фичи.
- Не удалять legacy history entries без доказанного rollback backup.
- Не выполнять production migration/deploy/data rollback в рамках реализации без отдельной команды владельца.
- Не мутировать local `main`; работа остаётся в managed `codex/*` worktree.

## Техническая часть

### Definition of Done

- [x] Для Time Doctor и выплат новый импорт невозможен без атомарно сохранённого inverse manifest.
- [x] Backend единолично определяет global latest и выполняет apply/rollback в SQLite transaction.
- [x] Два подтверждения, busy/error/cancel/focus/close behavior реализованы и проверены в браузере.
- [x] Legacy, stale revision, non-latest, corrupted backup, drift и replay покрыты negative tests.
- [x] Reload/read-back после import/rollback/re-import совпадает с UI и SQLite.
- [x] Module undo/redo не обходит transaction boundary.
- [x] Таргетные checks после каждого logical batch, затем `npm run qa:agent`, applicable perf и browser gates прошли.
- [x] QA-сущности и изолированная DB очищены.
- [x] План обновлён фактическими результатами, рисками и изменёнными файлами.

Область:
- `ui`: Budget history action и два confirmation dialogs.
- `api`: typed import operation в существующем state PATCH contract и authoritative reload.
- `core`: inverse patch/guard helpers, LIFO selector, module history boundary.
- `persistence`: additive SQLite rollback table/metadata и атомарные apply/rollback transactions.

Вне scope:
- Force rollback и UI разрешения merge-conflicts.
- Удаление legacy imports без backup.
- Изменение import matching/preview/collision semantics.
- Production migration/deploy.

Класс дефекта / системный риск:
- Destructive history action без reversible transaction и без global ordering invariant.

Инвариант:
- `Applied import <=> history entry + validated rollback backup + imported entity changes` существуют в одной business revision; `rollback(importId)` допустим только для последнего backed import и либо применяется целиком, либо не меняет ничего.

Общий seam / точка системного исправления:
- `PATCH /api/state` -> `backend/src/db.js` project transaction; UI только инициирует операцию и перечитывает authoritative state.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя после approval.
- [x] После каждого логического change batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done или по stop condition.

## STAR + profile data + repo-RAG

### Situation

- История actual/preview уже проходит через UI, API и SQLite, но delete/rollback contract отсутствует.
- Текущий клиентский finalizer сначала вычисляет `next` и меняет `workspaceStore`; persistence приходит позднее через autosave.
- Исторически Time Doctor уже имел reload/regression-класс, где UI выглядел правильно до повторной загрузки, поэтому reasoning-only и локальный state недостаточны.

### Task

- Добавить обратимость импортов без потери данных, без промежуточного удаления и без роста обычного state payload на размер всех резервных копий.

### Action

- Перенести apply/rollback boundary в backend transaction.
- Сегментировать backup до inverse entity patch.
- Ввести server ordering, revision check, after-guards, checksum и authoritative reload.
- Сохранить один UI action, соответствующий единственному допустимому LIFO-target.

### Result

- Ожидается проверяемая операция, которая отменяет только импортные изменения, сохраняет unrelated state и fail-closed при любой неоднозначности.

### Profile data

- `src/app/page.tsx`: 30 649 строк — новый rollback controller нельзя размазывать по JSX; pure helpers/API seam и отдельный dialog component обязательны.
- `backend/src/db.js`: 4 597 строк — transaction logic нужно вынести в небольшие валидируемые helpers внутри DB слоя, не дублировать по routes.
- Current task diff: 23 tracked files, 1 843 additions / 457 deletions — нужен последовательный integration и независимый diff review до QA.
- `projectImportHistory.ts`: 82 строки; `BudgetImportHistoryPanel.tsx`: 133 строки — текущие pure/presenter seams пригодны для хирургического расширения.
- Локальная SQLite: 5 591 040 байт — это не production benchmark; storage/response claims должны подтверждаться изолированным large fixture.

### Repo-RAG

- `plans/2026-07-29-1604-budget-import-actual-history.md`: canonical actual только `after - before`, один history entry на успешный import, no new history endpoint.
- `CODEX_MEMORY.md`: assignment identity `taskId + resourceId`, reload/browser evidence и no-op/revision safety обязательны.
- `.memory-bank/code-rules.md`: applied migrations immutable, route method fallback, destructive actions only with rollback path.
- `Docs/triz-usage-log.md`: текущая task уже имеет `cross_module_conflict` / `historical_recurrence`; symptom-only client patch недостаточен.

## TRIZ-проход

Триггеры: `cross_module_conflict` (`ui + api + core`) и `historical_recurrence` (Budget/Time Doctor reload/state regressions).

Противоречие:
- Пользователю нужна простая кнопка «удалить», но фактически операция меняет несколько связанных таблиц и не может быть простой записью `history.delete`.
- Полный snapshot повышает надёжность восстановления, но ухудшает размер state payload и рискует затереть unrelated edits.
- Клиент знает рассчитанный after-state, но только backend знает подтверждённый persisted before-state и project revision.

Применённые принципы:
- **1. Сегментация:** backup хранит только inverse patch затронутых сущностей, а не весь проект.
- **2. Вынесение:** тяжёлый inverse payload остаётся в backend SQLite и не передаётся обычному UI.
- **10. Предварительное действие:** before-image и guards формируются до применения patch внутри той же transaction.
- **23. Обратная связь:** apply и rollback завершаются authoritative reload/read-back, checksum/revision/LIFO проверки дают typed failure.
- **24. Посредник:** существующий state transaction seam становится единственной точкой записи вместо параллельных client setters.

Отклонённые пути:
- Полный snapshot в каждой history entry — лишний storage/network и риск перезаписать несвязанные правки.
- Удаление строки + обратный пересчёт по current state — невозможно надёжно восстановить replace/collision/new entity semantics.
- Client-only inverse setter + autosave — нет атомарности, server ordering и authoritative conflict guard.

## Stop conditions

- [ ] Fresh origin/main изменил current state/import DB contracts и требует выбора интеграционной базы. Решено владельцем: общей implementation base является текущее состояние shared worktree из task `019fae08-782f-7f81-8d7a-6d5d82b0aaad`; upstream merge не выполнять до штатного finish.
- [ ] Текущий dirty diff содержит незавершённый конфликт или потерянный baseline существующей history feature.
- [ ] Реальный inverse manifest требует отката сущностей вне подтверждённого allowed-section списка.
- [ ] Для after-guard conflict владелец просит force overwrite — это отдельный продуктовый выбор и scope expansion.
- [ ] Migration ID/schema пересекается с принятым параллельным изменением.
- [ ] QA выявляет baseline/infra blocker вне scope после dependency recovery.
- [ ] Production migration/deploy/data action требует отдельного разрешения.

### Reconcile checkpoint — 2026-07-31 11:29 MSK

- Task baseline: `7e0f4654f8d1746dfa1f1ee88a645c24248dee0a`.
- Fresh `origin/main`: `1bf4c027c66ceef230ef745318921f6af835c064`.
- Drift: `0 ahead / 14 behind` до учёта незакоммиченного task diff.
- Same-seam upstream changes: saved-state retention, personal Time Doctor API/connection, Time Doctor naming/finalizer UI, migrations, `backend/src/db.js`, `src/lib/api.ts`, `src/app/page.tsx`, contract и browser tests.
- Текущий history baseline остаётся зелёным: frontend 16/16, backend 16/16.
- Source/migration implementation не начиналась после approval; изменялся только этот plan-файл.

**Решение владельца после live task read-back:**

1. Task `019fae08-782f-7f81-8d7a-6d5d82b0aaad` имеет тот же exact `cwd`, находится в `idle` и завершил запись в общий worktree.
2. Его принятый результат — полная history feature плюс последующие компактные Time Doctor UI-изменения; commit/push не выполнялись.
3. Последний authoritative checkpoint другого task: `task:qa:agent` PASS — lint, typecheck, 944 tests, build; browser smoke 25 PASS / 3 SKIP; preview `3478/4478`.
4. Новый rollback diff накладывается **поверх текущего shared worktree**. Stash/rebase/merge запрещены до окончания реализации, чтобы не отделить или потерять работу другого task.
5. `origin/main` drift учитывается как будущий finish/merge risk, но не подменяет общую task-base без команды владельца.

Отклонённый путь: stash/merge/reapply текущего общего diff — после точного thread read-back это создало бы ненужный conflict risk и нарушило требование синхронизации с другим чатом.

UI browser oracle:
- UI impact: yes
- Пользовательский flow:
  1. Открыть QA-managed проект в Budget.
  2. Применить `TD-A`, затем `выплаты-B`, затем `TD-C`; перезагрузить страницу.
  3. Проверить один delete control для C и отсутствие второго control в зеркальной Budget-колонке TD.
  4. Открыть первый dialog, проверить type/date/deltas; закрыть Escape, backdrop и «Отмена» — state/network неизменны.
  5. Снова пройти первый dialog, открыть второй, отменить — state неизменён.
  6. В третий раз подтвердить оба шага; проверить busy, success, удаление C, восстановление его задач/назначений и появление B как нового target.
  7. Reload: состояние и порядок истории совпадают.
  8. Откатить B, reload, затем A; повторно импортировать исправленный TD файл.
  9. Отдельно изменить сущность, затронутую последним импортом, и доказать conflict без partial rollback.
  10. Проверить legacy row без backup, mobile layout/no horizontal overflow и console/network errors.
- Ожидаемый видимый результат: только последний backed import доступен; два dialogs работают последовательно; после success метрики, факты и история обновлены; failure не меняет UI/state кроме безопасного сообщения.
- Данные/state для проверки: isolated SQLite, QA project, маленькие TD/payment CSV без реальных credential/PII, fixture с legacy entry, 3 000-task synthetic benchmark отдельно.
- Проверить слои/interaction: visibility, clickability, initial focus, focus trap, Escape/backdrop/close, restoration focus, busy disabled state, error copy, console/runtime/network errors, reload/read-back.
- Browser evidence source: task-scoped Playwright через `task:qa:agent` / `qa:smoke:pr`.
- URL/base URL: frontend `http://localhost:3478/gant`, backend health `http://localhost:4478/api/health`; isolated smoke `http://127.0.0.1:56380` / `http://127.0.0.1:56381`.
- Итог browser oracle: PASS — 25 исполняемых сценариев, 3 штатно skipped; выплаты и Time Doctor прошли apply/reload/cancel/focus/rollback/reload/re-import без console/runtime ошибок.

## Архитектурный контракт

### Модель history metadata

Расширить UI-facing entry только лёгкими полями:

| Поле | Назначение |
| --- | --- |
| `appliedRevision` | Серверный монотонный порядок для новых imports |
| `rollbackAvailable` | Есть валидный backend backup для этого entry |

Версия schema, inverse payload и after-guards остаются backend-only и в `ProjectSnapshot`/DTO не выдаются.

### SQLite

Добавить новой migration таблицу вида `project_import_rollbacks`:

- composite primary key `(project_id, import_id)`;
- foreign key на `project_import_history(project_id, id)` с cascade;
- `applied_revision`, `schema_version`, canonical `manifest_json`, `checksum`, `size_bytes`, `created_at`;
- индекс `(project_id, applied_revision DESC)` для latest lookup;
- project delete/clear/full restore semantics покрыть contracts.

Точный DDL определяется после fresh migration reconcile; уже применённые migrations не редактируются.

### Apply transaction

1. Frontend дожидается чистой save queue; conflict/error блокирует import до recovery.
2. Finalizer строит `afterDomain`, actual history summary и exact entity patch через общий helper без локальной mutation.
3. `PATCH /api/state` получает обычные `changes` и `importOperation: { type: "apply", entry }` с `changeId` и `baseProjectRevision`.
4. Backend разрешает для `time-doctor` только подтверждённые sections, для `payment-csv` — `resourcePayments`.
5. До применения changes backend читает before-images по patch keys, определяет new/updated/deleted rows и строит inverse manifest.
6. В одной transaction применяются changes, insert history, insert rollback backup, checksum и revision bump.
7. Frontend получает ack, перечитывает state, заменяет domain authoritative snapshot и сбрасывает undo/redo boundary.

### Rollback transaction

1. Второй confirmation вызывает `importOperation: { type: "rollback", importId }` с новым `changeId`/base revision.
2. Backend проверяет, что `importId` — global latest backed import и history/backup/checksum валидны.
3. Backend сравнивает текущее persisted состояние затронутых rows с after-guards.
4. При совпадении inverse manifest применяется в обратном порядке, затем history/backup удаляются и revision повышается один раз.
5. При stale/non-latest/drift/corruption backend возвращает typed 409/422 без mutation.
6. Frontend перечитывает authoritative state; повтор одного `changeId` возвращает idempotent receipt.

## Шаги реализации

### Шаг 0. Reconcile и baseline

- [x] Сохранить точный current diff/status; выполнить fresh fetch и сравнить HEAD/origin without mutation to source files.
- [x] Проверить task state, текущие migration IDs, state route/API/db changes в 14 новых main commits.
- [x] Если same-seam drift есть, обновить план и получить повторное approval до rebase/merge/source edit.
- [x] Запустить baseline targeted tests текущей history feature и записать результат.

Проверка:

```bash
git status --short --branch
git fetch origin main
git rev-list --left-right --count HEAD...origin/main
npm run task:test -- --run src/lib/import/projectImportHistory.test.ts src/app/_components/BudgetImportHistoryPanel.test.ts src/lib/history/moduleHistory.test.ts src/lib/api.snapshotSerialization.test.ts
node --test backend/tests/contracts/db-project-import-history.test.mjs backend/tests/contracts/db-migrations.test.mjs backend/tests/contracts/route-parity.test.mjs
```

### Шаг 1. Pure inverse/LIFO model — TDD

- [x] Добавить failing tests для stable server order, allowed sections, inverse manifest и after-guards.
- [x] Покрыть create/update/delete, composite assignment key, absent row marker, deterministic canonical checksum, payment replace и Time Doctor multi-section patch.
- [x] Покрыть unrelated changes preserved и affected drift conflict.
- [x] Реализовать минимальные pure helpers отдельно от `page.tsx`/JSX.

Проверка после batch:

```bash
npm run task:test -- --run src/lib/import/projectImportHistory.test.ts src/lib/import/projectImportRollback.test.ts
npm run typecheck
```

### Шаг 2. API/SQLite apply transaction — TDD

- [x] Добавить новую additive migration и contracts для таблицы/index/FK/checksum fields.
- [x] Расширить typed state PATCH contract `importOperation: apply` без нового route.
- [x] Backend строит before/inverse/after guards из persisted rows и применяет import в одной transaction.
- [x] Generic import flow не может создать новую reversible history entry без backup; full restore/legacy payload нормализуются как read-only history.
- [x] Покрыть revision conflict, invalid section, invalid kind, oversized/corrupted manifest, replay/no-op и project isolation.

Проверка после batch:

```bash
npm run task:test -- --run src/lib/api.snapshotSerialization.test.ts src/lib/api.httpMethodFallback.test.ts
node --test backend/tests/contracts/db-import-rollback.test.mjs backend/tests/contracts/db-project-import-history.test.mjs backend/tests/contracts/db-migrations.test.mjs backend/tests/contracts/route-parity.test.mjs
npm run typecheck
```

### Шаг 3. API/SQLite rollback transaction — TDD

- [x] Добавить `importOperation: rollback` на том же route.
- [x] Проверить global latest по server revision, backup checksum и after-guards до mutation.
- [x] Применять inverse patch + delete history/backup + revision bump одной transaction.
- [x] Возвращать стабильные typed error codes: `IMPORT_NOT_LATEST`, `IMPORT_ROLLBACK_UNAVAILABLE`, `IMPORT_ROLLBACK_CONFLICT`, `IMPORT_ROLLBACK_CORRUPT`, `PROJECT_REVISION_CONFLICT`.
- [x] Покрыть idempotent replay и cascade/clear/restore semantics.

Проверка после batch:

```bash
node --test backend/tests/contracts/db-import-rollback.test.mjs backend/tests/contracts/db-project-changes-noop.test.mjs backend/tests/contracts/route-parity.test.mjs
npm run typecheck
```

### Шаг 4. Подключить оба import finalizer к transaction seam

- [x] Вынести построение `afterDomain + exact patch + history entry` из UI event handlers.
- [x] Перед apply автоматически drain/flush pending workspace writes; conflict/error прекращает import без local mutation.
- [x] Time Doctor передаёт только семь allowed entity sections; payment — только `resourcePayments`.
- [x] После ack authoritative reload заменяет domain и синхронизирует revision/diff caches.
- [x] Cancel/parse/blocking preview/master-data-only не создают backup/history.
- [x] Повторный import после rollback создаёт новый entry/revision/backup.

Проверка после batch:

```bash
npm run task:test -- --run src/lib/import/timeDoctorImportPlanner.test.ts src/lib/import/paymentImportPlanner.test.ts src/lib/import/projectImportRollback.test.ts src/lib/budget/actualHours.test.ts
npm run typecheck
```

### Шаг 5. Undo/redo transaction boundary

- [x] Добавить guard, запрещающий module undo/redo пересекать committed import/rollback boundary.
- [x] После authoritative reload очистить несовместимые past/future stacks во всех scopes, затронутых import data.
- [x] Не позволять generic `importHistory.delete` из обычного undo/autosave path удалять backed entry.
- [x] Зафиксировать regression tests для Cmd/Ctrl+Z и stale section history.

Проверка после batch:

```bash
npm run task:test -- --run src/lib/history/moduleHistory.test.ts src/lib/import/projectImportRollback.test.ts
npm run typecheck
```

### Шаг 6. UI с двойным подтверждением — TDD

- [x] Расширить `BudgetImportHistoryPanel` одним header action, не добавляя duplicate TD actions.
- [x] Вынести два dialog stages в небольшой компонент/state machine; использовать существующий `Trash2` и стили destructive action.
- [x] Первый dialog: source/date/actual metrics + «Продолжить»; второй: irreversible history removal + rollback effect + финальная CTA `Удалить импорт и откатить`.
- [x] Реализовать focus trap/initial focus/focus restore, Escape/backdrop/cancel, busy/error и retry без double-submit.
- [x] Legacy/non-latest unavailable state доступно объяснить через title/tooltip/copy, не показывая технические IDs.
- [x] Сохранить три колонки, collapse behavior, mobile no-overflow и current discrepancy UI.

Проверка после batch:

```bash
npm run task:test -- --run src/app/_components/BudgetImportHistoryPanel.test.ts src/app/_components/ImportRollbackDialog.test.ts src/app/page.budget-ui.test.ts src/lib/import/projectImportHistory.test.ts
npm run typecheck
npx eslint src/app/_components/BudgetImportHistoryPanel.tsx src/app/_components/ImportRollbackDialog.tsx
```

### Шаг 7. Browser oracle и perf evidence

- [x] Добавить/расширить isolated Playwright flow по oracle выше.
- [x] Проверить apply/reload/rollback/reload/re-import для обоих типов.
- [x] Проверить stale tab/API non-latest, legacy, affected drift, cancel/focus/console/network и cleanup.
- [x] Измерить inverse manifest/GET response на synthetic 3 000-task project; scanner leads не считать доказательством.

Проверка:

```bash
npm run task:qa:agent
npm run qa:smoke:pr
npm run qa:perf:critical
```

### Шаг 8. Финальный review и delivery

- [x] Выполнить adversarial diff review по data loss, transaction order, idempotency, migration, route parity и secrets.
- [x] Запустить полный `npm run qa:agent` на финальном diff.
- [x] Выполнить Codex applicability check; новых mandatory governance rules в задаче не ожидается.
- [x] Заполнить фактические результаты и список файлов в этом плане.
- [x] Из-за migration + multi-module contract показать owner exact diff; PR review рекомендован перед merge, но не создаётся без отдельной команды.

## Карта выполнения

- **Классификация:** `nontrivial`
- **Triviality Gate:** FAIL 1, 2, 3, 4, 6, 7; меняются destructive behavior, shared API/DB contract, migration, UI и browser/runtime evidence.
- **Режим:** `sequential`
- **Обоснование:** apply/rollback используют один общий state/DB transaction seam и текущий worktree имеет большой пересекающийся diff; параллельные writers увеличат риск несовместимых контрактов.
- **Root owner:** Codex root отвечает за product decisions, schema/API contract, интеграцию и итоговые claims.
- **Максимум одновременно активных subagents:** `0`
- **Максимальная глубина:** `0`
- **Ожидаемый эффект:** качество за счёт одной непрерывной цепочки `model -> persistence -> integration -> UI -> browser`.
- **Ожидаемое влияние на total usage:** не заявляется; parallel coordination не окупается на shared seams.
- **Fallback:** если после фиксации API contract появятся полностью независимые test/review workstreams и пользователь отдельно разрешит делегирование, можно обновить карту; по текущей задаче остаётся single/sequential.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Зафиксировать inverse/LIFO contract | root | baseline | `src/lib/import/projectImportRollback*`, types/tests | exact write scope | pure tests | после Шага 1 |
| W2 | Реализовать atomic apply/rollback | root | W1 | `src/lib/api*`, state route, `backend/src/db.js`, migration/contracts | exact write scope | API/DB tests | после Шагов 2–3 |
| W3 | Подключить finalizers и undo boundary | root | W2 | `src/app/page.tsx`, module history/tests | exact write scope | targeted tests | после Шагов 4–5 |
| W4 | Реализовать delete UI/dialogs | root | W2, W3 | history panel/dialog/page UI tests | exact write scope | component tests | после Шага 6 |
| W5 | Browser/perf/final review | root | W1–W4 | tests/runtime artifacts only | read/write QA scope | browser + perf + full QA | перед delivery |

### Последовательные этапы одного владельца

- Shared contract и migration определяются до UI integration.
- Backend apply/rollback доказаны до включения destructive button.
- Finalizers и undo boundary интегрируются до browser flow.
- Live preview, browser oracle, commit/publication/cleanup выполняются только после deterministic QA и отдельного подтверждения conveyor actions.

## План для агента

- Контекст реализации: продолжение текущей незавершённой history feature; не принимать старый memory snapshot или локальный `origin/main` tracking как актуальную базу без fresh reconcile.
- Порядок действий: baseline -> pure manifest -> DB apply -> DB rollback -> finalizers -> undo boundary -> UI -> browser/perf -> full QA -> diff review.
- Технические ограничения:
  - backend server time/revision определяет порядок;
  - inverse manifest строится из persisted before-state;
  - no import mutation before backend ack;
  - no partial rollback;
  - no backup payload in ordinary GET;
  - no raw CSV/credential in payload/logs;
  - no applied migration edits;
  - no source changes beyond approved scope.

## План QA

### Автоматические проверки

- [x] Pure model: inverse create/update/delete/composite keys/guards/LIFO.
- [x] Frontend API: serialize operation, typed ack/errors, method fallback.
- [x] Backend contracts: migration, atomic apply, atomic rollback, replay, revision, conflict, corruption, isolation, cascade.
- [x] Import planners/finalizers: TD/payment/master-data-only/cancel/failure/re-import.
- [x] Module history: transaction boundary and hotkeys.
- [x] Components: one action, two dialogs, accessibility и no duplicate TD action.
- [x] `npm run qa:agent`.
- [x] `npm run qa:perf:critical`.
- [x] `npm run task:qa:agent` / `npm run qa:smoke:pr` with isolated DB.

Ручные проверки:

- [x] Diff review: no full snapshots/backup payload in GET.
- [x] SQLite read-back: history + rollback row counts/checksum/revision after each operation.
- [x] Browser oracle полностью выполнен.
- [x] QA project/DB/artifacts cleanup подтверждён.

Смежные варианты для регрессии:

- [x] Time Doctor append, replace/sum collision, new resource/task/group и existing target update.
- [x] Payment append, repeated no-net-delta, replace с удалением/восстановлением выплат.
- [x] Master-data-only import не становится rollback entry.
- [x] Два импорта с близкими timestamps используют server revision, а не client clock.
- [x] Legacy entry, project with no history, archived project, second project isolation.
- [x] Stale tab, duplicate click, network retry/replay, route fallback.
- [x] Manual unrelated change survives; affected entity drift blocks.
- [x] Mobile/collapsed panel, no horizontal overflow.

Ожидаемые результаты:

- [x] Нет состояния «факты применены, backup/history отсутствуют» или обратного.
- [x] Нет состояния «history удалена, факты остались».
- [x] Non-latest/conflict/corrupt/replay сценарии детерминированы и не дают partial mutation.
- [x] UI после reload совпадает с backend/SQLite.

Проверка UX/Safety правил (soft):

- [x] Краткое объяснение перед созданием плана зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные не раскрывались.
- [x] Формат выдачи плана — Markdown/diff-first.
- [x] Исходные данные и существующая функциональность не удалялись.

## Риски и откат

- **Риск: потеря ручных правок.** Снижается inverse entity patch + after-guard; affected drift блокирует операцию.
- **Риск: частичное сохранение.** Снижается одной backend SQLite transaction и no local mutation before ack.
- **Риск: обход через undo/autosave/API.** Снижается transaction boundary, server LIFO и запретом generic delete backed entry.
- **Риск: рост DB.** Снижается хранением только inverse manifest и отсутствием backup в GET; измеряется на large fixture.
- **Риск: migration conflict с 14 новыми main commits.** Блокирует implementation до fresh reconcile.
- **Риск: legacy entry без backup.** Не маскируется; entry остаётся read-only.
- **Риск: большой `page.tsx` и `db.js`.** Логика выносится в pure helpers/dialog component, изменения в shared files остаются thin integration.
- **Риск: источник backup повреждён.** Checksum/schema validation fail-closed; никаких попыток «догадаться» о state.

Шаги отката реализации:

1. До production: обычный git revert task commit; additive migration остаётся совместимой и не удаляет данные.
2. После migration: отключить UI action и import operation feature path, сохранив таблицу/backup rows read-only; не drop/truncate без отдельного data plan.
3. Если apply transaction regression: импорт fail-closed, существующие проекты/history продолжают читаться.
4. Если rollback regression: скрыть/disable action, backups сохранить для исправленной версии; не выполнять client-side fallback.

Подтверждение:
- [ ] Ожидает повторного подтверждения после source drift reconcile
- [x] Подтверждено для reconciled shared-worktree baseline
Первичное подтверждение: пользователь, «Утверждаю, реализуй»
Первичное подтверждение получено в: 2026-07-31 11:28 MSK
Повторное подтверждение: пользователь указал exact task `019fae08-782f-7f81-8d7a-6d5d82b0aaad` и разрешил изменить план/реализовать поверх его общего worktree-state.

Лог выполнения:
- [x] Начато: 2026-07-31 11:28 MSK
- [x] Завершено: 2026-07-31 12:37 MSK

## Фактические результаты

### Автоматические проверки

- Команда: `npm run task:test -- --run src/lib/import/projectImportHistory.test.ts src/app/_components/BudgetImportHistoryPanel.test.ts src/lib/history/moduleHistory.test.ts src/lib/api.snapshotSerialization.test.ts`
  - Ожидалось: текущая history feature сохраняет зелёный frontend baseline до rollback-изменений.
  - Факт: PASS — 4 test files, 16 tests.
- Команда: `node --test backend/tests/contracts/db-project-import-history.test.mjs backend/tests/contracts/db-migrations.test.mjs backend/tests/contracts/route-parity.test.mjs`
  - Ожидалось: текущая persistence/migration/route-parity база зелёная.
  - Факт: PASS — 16 tests, 0 failures.
- Команда: targeted frontend/import/component checks после logical batches.
  - Факт: PASS — финальный targeted набор 5 files / 36 tests; `typecheck` и scoped ESLint PASS.
- Команда: targeted backend rollback/history/helper/route contracts.
  - Факт: PASS — 21/21; full-save retention, immutable history, dependency drift и metadata smuggling включены.
- Команда: `npm run qa:agent`.
  - Факт: PASS — lint, typecheck, 156 test files PASS + 1 skipped; 958 tests PASS + 2 skipped; production build PASS.
- Команда: `npm run qa:contracts`.
  - Факт: PASS — 93/93.
- Команда: `npm run qa:security`.
  - Факт: PASS — secret scan; dependency audit high=0, critical=0.
- Команда: `npm run qa:coverage:critical`.
  - Факт: PASS — 58/58; thresholds 82,16–92,24%.
- Команда: `npm run qa:perf:critical`.
  - Факт: PASS — 2/2.
- Команда: synthetic manifest benchmark, 3 000 tasks / 300 touched.
  - Факт: 208 086 bytes; manifest 3,83 ms; inverse 1,10 ms; существенно ниже fail-closed лимита 32 MiB.
- Команда: `npm run task:qa:agent`.
  - Факт: финальный PASS — browser 25 passed / 3 skipped, preview checkpoint сохранён.
- QA-примечание: первый финальный smoke дал единичный несвязанный timeout optimizer; isolated retry 1/1 PASS, следующий полный smoke 25/25 PASS. Класс: `retryable_flake`, task regression не подтверждён.

Ручные проверки:

- Проверка: live code/repo-RAG/complexity/TRIZ recon.
  - Ожидалось: определить текущие finalizers, state transaction, persistence и UI seams.
  - Факт: подтверждены; scanner findings использованы только как leads, unrelated optimization не включена.
- Проверка: fresh upstream reconcile.
  - Ожидалось: подтвердить или исключить source drift до mutation.
  - Факт: `HEAD=7e0f4654`, `origin/main=1bf4c027`, divergence `0 ahead / 14 behind`; upstream изменил `src/app/page.tsx`, `src/lib/api.ts`, `backend/src/db.js`, migration/route contracts и browser smoke. Stop condition сработал до source edit.
- Проверка: live task synchronization через `read_thread`.
  - Ожидалось: определить владельца общего dirty diff и исключить активного параллельного writer.
  - Факт: task `019fae08-782f-7f81-8d7a-6d5d82b0aaad`, host `local`, exact shared cwd, status `idle`; history feature и компактный TD UI завершены без commit/push, последний полный gate PASS. Владелец разрешил продолжить поверх этого состояния.
- Проверка: три независимых adversarial review.
  - Факт: обнаружены и исправлены full-save loss of backup, direct history bypass, unstable retry identity, metadata/dependent-record drift и divergent list order; intent/spec gaps отсутствуют.
- UI browser oracle:
  - Flow: описан выше.
  - URL/base URL: preview `http://localhost:3478/gant`; backend health `http://localhost:4478/api/health`; финальный isolated run `56380/56381`.
  - Ожидалось: import/reload/rollback/reload/re-import и negative paths.
  - Факт: PASS — payment и Time Doctor import/rollback flows, два confirmations, Escape/cancel/focus restore, persistence, reload и re-import.
  - Console/runtime errors: отсутствуют в проверенных story flows.
  - Cleanup QA-сущностей: isolated runner завершил очистку; временная SQLite не осталась.

Codex applicability check:
- [x] Новые mandatory-правила не требуются; продуктовый contract закреплён кодом, plan/spec и tests.
- [x] Mandatory-изменений только в `.cursorrules` не добавлено.
- Итог: PASS; Codex-primary governance не менялась.

Изменённые файлы этой фичи:
- `backend/src/importRollback.js`
- `backend/src/db.js`
- `backend/src/routes/state.js`
- `backend/tests/contracts/import-rollback-helper.test.mjs`
- `backend/tests/contracts/db-project-import-history.test.mjs`
- `backend/tests/contracts/db-project-import-rollback.test.mjs`
- `backend/tests/contracts/db-migrations.test.mjs`
- `backend/tests/contracts/route-parity.test.mjs`
- `src/lib/import/projectImportRollback.ts`
- `src/lib/import/projectImportRollback.test.ts`
- `src/lib/import/projectImportHistory.ts`
- `src/lib/import/projectImportHistory.test.ts`
- `src/lib/types.ts`
- `src/lib/api.ts`
- `src/lib/api.httpMethodFallback.test.ts`
- `src/lib/api.snapshotSerialization.test.ts`
- `src/lib/initialState.ts`
- `src/lib/history/moduleHistory.ts`
- `src/lib/history/moduleHistory.test.ts`
- `src/app/_components/BudgetImportHistoryPanel.tsx`
- `src/app/_components/BudgetImportHistoryPanel.test.ts`
- `src/app/_components/ImportRollbackDialog.tsx`
- `src/app/_components/ImportRollbackDialog.test.ts`
- `src/app/page.tsx`
- `src/app/page.budget-ui.test.ts`
- `tests/e2e/pr-smoke.spec.ts`
- `plans/2026-07-31-1117-safe-import-lifo-rollback.md`

Shared-base файлы из task `019fae08-782f-7f81-8d7a-6d5d82b0aaad` сохранены поверх реализации; их изменения не откатывались и не отделялись искусственным stash/rebase.

Commit/push/merge/deploy не выполнялись. По migration + multi-module contract перед штатным `Заверши задачу` рекомендуется owner diff review/PR route.

## Интеграция поверх актуального main — 2026-07-31

- [x] Создан successor task `20260731-125136-ae01` от актуального `main` (`bf16ebe4`).
- [x] Фича перенесена из commit `49b5874e` с ручным объединением четырёх конфликтных seams: DB migrations, migration contracts, task plan и Budget/Time Doctor UI.
- [x] Сохранены новые изменения `main`: Time Doctor connections, saved-state retention и постоянно видимый column mapping.
- [x] Сохранён продуктовый инвариант: подтверждение блокируется для нерешённой строки, но доступно для явного решения «создать новую задачу» с непустым нормализованным названием.

Проверки successor-интеграции:

- `npm run qa:agent`: PASS — lint, typecheck, build; 161 files PASS + 1 skipped, 982 tests PASS + 2 skipped.
- `npm run qa:contracts`: PASS — 121/121.
- `npm run qa:security`: PASS — secret scan, high=0, critical=0.
- `npm run qa:coverage:critical`: PASS — 65/65, все thresholds выполнены.
- `npm run qa:perf:critical`: PASS — 3/3.
- `npm run qa:smoke:pr`: PASS — 25 passed, 3 skipped; payment import/rollback, Time Doctor blockers и валидный create-new preview проверены в реальном Chromium.
- QA temporary SQLite cleanup: PASS — `tmp/qa-db-runs` не содержит файлов.
- Codex applicability check: PASS — новые governance-правила не требуются, обязательные правила не остались только в `.cursorrules`.

TRIZ-решение и доказательство сохранены в `Docs/triz-usage-log.md`; preview-generated drift `tsconfig.json` исключён из продуктового diff.
