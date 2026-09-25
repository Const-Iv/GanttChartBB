# План исправления: применение рассчитанного плана при обратимой истории импорта

Тип плана: bugfix / systemic fix
Дата создания: 2026-09-01 16:11

Статус:
- [ ] Не начато
- [ ] На согласовании
- [ ] В процессе
- [x] Завершено и проверено

Реализация и сценарии проверены указанными ниже прогонами. Финальный допуск к публикации определяется отдельным машинным checkpoint текущего снимка файлов, а не этим флажком: условия приведены в разделе «Финальный допуск».

## Связь с charter проекта

- GanttBB должен позволять руководителю безопасно применить выбранный вариант плана и сохранить проект без потери данных.
- Исправление поддерживает два продуктовых инварианта: Preview и сохранённый план не расходятся, а обратимый импорт нельзя повредить обычным сохранением проекта.
- Защита истории импорта остаётся. Меняется только способ, которым рассчитанный план собирается и сохраняется на сервере.

## Цель

- Вариант WIP применяется к проекту с обратимым импортом без технической ошибки.
- История импорта и возможность его отмены сохраняются без изменений.
- Если расчёт действительно устарел, пользователь видит конкретное русское объяснение и понятное следующее действие.

## Контекст

### Подтверждённые факты

- Расчёт WIP завершился: `15 из 15`.
- Ошибка появилась при применении выбранного варианта, а не во время расчёта.
- `applyPeriodReplan` сохраняет полный клиентский `afterProjectState` через общий `saveProjectState`.
- В проекте есть одна запись обратимого импорта выплат и соответствующий rollback-пакет.
- `saveProjectState` правильно запрещает полному сохранению менять такую историю и возвращает `IMPORT_HISTORY_PROTECTED`.
- Транзакция откатилась, поэтому рассчитанный вариант не применён и пользовательские данные не изменились.

### STAR

- **Situation:** рассчитанный план должен изменить расписание, но полный клиентский снимок пересекается с защищённой историей импорта.
- **Task:** применить только изменения планирования, не ослабляя защиту импорта и проверку актуальности проекта.
- **Action:** сервер собирает итоговый снимок из актуального сохранённого проекта и разрешённых полей рассчитанного плана.
- **Result:** план применяется атомарно, история импорта сохраняется, а настоящий stale-конфликт остаётся заблокированным с понятной инструкцией.

### Профиль риска

- `backend/src/db.js` — 8280 строк, общий высокорисковый persistence seam.
- `backend/tests/contracts/period-replans.test.mjs` — 879 строк и уже содержит проверки атомарного Apply, revision, version и rollback.
- Клиентский путь проходит через `src/lib/api.ts`, `PeriodPlanningPanel` и `PeriodPlanningPreviewDialog`.
- Worktree уже содержит крупный посторонний dirty diff по оптимизатору; исправление должно быть хирургическим и не переписывать эти изменения.

### Repo-RAG

- `plans/2026-05-18-1206-planirovanie-perioda.md` зафиксировал атомарный `period replan -> save afterProjectState`.
- `plans/2026-07-31-1117-safe-import-lifo-rollback.md` закрепил неделимость `history entry + rollback backup + imported facts`.
- `Docs/qa-implementation-log.md` подтвердил общий seam `/api/period-replans/preview-comparison` и `/api/period-replans/apply`.
- `plans/2026-08-11-1044-edinaya-metodika-stsenariev-i-periodov.md` уже требовал сохранять защищённые import/resource операции при Apply и rollback.
- Следовательно, это исторически знакомый cross-module конфликт, а не новый продуктовый выбор.

## Job Story

Когда руководитель применяет рассчитанный вариант WIP в проекте с ранее выполненным обратимым импортом, он хочет изменить только план, чтобы получить новый график и при этом сохранить возможность отменить импорт.

## Сценарий использования

### Основной сценарий

1. В QA-проекте существует обратимый импорт выплат.
2. Пользователь запускает автоматический расчёт WIP `1–15`.
3. Система завершает расчёт и пользователь выбирает вариант.
4. Сервер проверяет revision и строит итоговое состояние из актуального проекта, заменяя только данные, которыми владеет period replanning.
5. Применение, новая версия плана и история period replan сохраняются одной транзакцией.
6. После reload новый план виден, а импорт по-прежнему доступен для штатного rollback.

### Граничные и ошибочные варианты

| Ситуация | Ожидаемое поведение | Безопасный результат |
| --- | --- | --- |
| История импорта присутствует и проект не менялся | Apply проходит без предупреждения | План применён, история и rollback-пакет сохранены |
| Проект изменился после расчёта | Revision-проверка останавливает Apply до записи | Проект не изменён; предлагается обновить страницу и пересчитать план |
| Клиент прислал пустую или устаревшую `importHistory` внутри варианта | Сервер не использует это поле как часть period replan | Берётся актуальная серверная история; план применяется |
| Обычное полное сохранение действительно пытается изменить защищённую историю | Существующий guard продолжает блокировать операцию | История и rollback не повреждены |
| Внутренний invariant всё же нарушен | UI не показывает сырой английский текст | Конкретное русское сообщение, ID расчёта и безопасное действие |

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Browser evidence текущего проекта | WIP завершён, raw English error возник при Apply | подтверждено |
| `backend/src/db.js` | Полный save и guard `IMPORT_HISTORY_PROTECTED` | подтверждено |
| SQLite QA/read-only проверка текущего проекта | Есть history entry и rollback row | подтверждено |
| `src/lib/period-planning/applyPeriodPlan.ts` | Period replan меняет задачи, назначения, календари и planning policy | подтверждено |
| Backend и UI regression tests | Текущие Apply/revision/rollback contracts | подтверждено |

## Ожидаемый результат

1. Period replan больше не использует полный клиентский снимок как источник всех разделов проекта.
2. Серверный итоговый снимок меняет только `tasksData`, `assignments`, `resourceCalendars` и `planningPolicy`; остальные разделы берутся из актуального сохранённого проекта.
3. Один и тот же серверный итоговый снимок используется для preview comparison, candidate hash, after-version, approval и фактического сохранения.
4. Защита обратимого импорта остаётся активной для всех других full-save операций.
5. Пользователь не видит `Reversible import history cannot be changed by a full project save.`

## Критерии приёмки

- **AC-1. Apply с импортом.** Проект с обратимым импортом успешно применяет рассчитанный вариант WIP.
- **AC-2. Сохранность импорта.** После Apply и reload история импорта, `rollbackAvailable` и rollback-пакет совпадают с состоянием до Apply.
- **AC-3. Точность результата.** Comparison, hash, immutable after-version и сохранённый проект построены из одного materialized snapshot.
- **AC-4. Настоящий stale.** Изменение project revision после расчёта по-прежнему блокирует Apply до записи.
- **AC-5. Защитный guard.** Прямой full save с изменённой защищённой историей по-прежнему получает `IMPORT_HISTORY_PROTECTED` и не меняет БД.
- **AC-6. Понятная ошибка.** Сырой английский текст не отображается. При настоящем конфликте пользователь видит, что не применено, что сохранено и что нужно сделать.
- **AC-7. Паритет маршрутов.** Поведение одинаково для `/api/*` и `/gant/api/*`.
- **AC-8. Регрессии.** Apply без импортов, immutable correct version, period rollback, import rollback, checkpoint/reload и partial/stale safety продолжают работать.

## Метрика успеха

- `100%` сценариев матрицы `import -> WIP preview -> Apply -> reload -> import rollback` проходят без потери истории.
- `0` raw English persistence errors в пользовательском UI.
- `0` изменений import history и rollback rows от period replan.
- `100%` relevant targeted tests, `npm run qa:agent` и browser oracle проходят.

## Границы

### В scope

- Серверная материализация итогового состояния period replan из current state + plan-owned fields.
- Использование одного materialized snapshot для сравнения, hash, version, approval и save.
- Стабильный error code на period-replan route и русское recovery-сообщение.
- Точечное исправление текста ошибки в существующем UI без изменения интерфейсного решения; отдельный design-review снят владельцем для этой bugfix-задачи.
- Contract, frontend и browser regression coverage.

### Вне scope

- Изменение SQLite schema или существующих migrations.
- Удаление/перезапись истории импортов или rollback-пакетов.
- Изменение WIP `1–15`, scheduler/frontier, compaction/repair limits или checkpoint semantics.
- Изменение production, пользовательских данных, backend guard либо import rollback UX.
- Большой рефакторинг `backend/src/db.js`.

## TRIZ-проход

- **Триггеры:** `cross_module_conflict`, `historical_recurrence`.
- **Противоречие:** period replan должен применить целостный план атомарно, но не должен получать право перезаписывать независимую защищённую историю импорта.
- **ИКР:** сервер использует уже имеющееся актуальное состояние проекта как основу и заменяет только принадлежащие plan-сценарию части; дополнительного пользовательского действия не требуется.
- **Подходы:** разделение по структуре, посредник, локальное качество, предварительное действие.
- **Выбранное решение:** materialize на сервере `current project + allowlist plan fields`, затем применять этот единый результат во всех downstream шагах.
- **Отклонено:** перевод без исправления; отключение guard; требование удалить импорт; клиентская подмена `importHistory` перед Apply.

## План выполнения для агента

### Класс дефекта и инвариант

- **Класс дефекта:** full-snapshot ownership leak между period replanning и reversible import persistence.
- **Инвариант:** period replan может изменять только принадлежащие ему разделы проекта; reversible import history меняется только import-operation seam.
- **Общий seam:** backend materialization перед comparison/apply.
- **Формат:** systemic fix, не Exception.

### Шаги реализации

- [x] 1. Зафиксировать воспроизведение backend contract-тестом: protected import + stale/empty client `importHistory` + Apply.
- [x] 2. Добавить общий server-side helper materialization с явным allowlist полей period replan.
- [x] 3. Перевести preview comparison, candidate hash, after-version, approval и save на один materialized snapshot.
- [x] 4. Сохранить и отдельно проверить существующий `IMPORT_HISTORY_PROTECTED` для настоящего unsafe full save.
- [x] 5. Вернуть стабильный error code из period-replan route и централизованно преобразовать его в пользовательский текст.
- [x] 6. Task-scoped design-review подготовлен; 2026-09-01 владелец явно отказался от review-gate для этой точной bugfix-задачи и разрешил исправить обработку ошибки без отдельного prompt.
- [x] 7. Добавить UI/API regression tests для текста и recovery action.
- [x] 8. Выполнить полный QA и реальный browser oracle на desktop и `390px`.

### Предлагаемый пользовательский текст

> Вариант не применён. Сервер обнаружил, что история обратимого импорта оплат в проекте отличается от истории в рассчитанном варианте. Проект и возможность отменить импорт сохранены без изменений. Обновите страницу и запустите расчёт заново. Если ошибка повторится, не нажимайте «Применить» повторно и передайте администратору ID расчёта.

Для этой точной bugfix-задачи владелец явно отменил отдельный design-review checkpoint; это не меняет общее правило для самостоятельных UI-изменений.

## План проверки

### Baseline до изменения

- [x] `node --test backend/tests/contracts/period-replans.test.mjs backend/tests/contracts/db-project-import-rollback.test.mjs backend/tests/contracts/route-parity.test.mjs` — `39/39 PASS`.
- [x] `npm run task:test -- --run src/app/_components/PeriodPlanningPreviewDialog.test.ts src/lib/api.httpMethodFallback.test.ts` — `31/31 PASS`.
- [x] Перед UI error-mapping: `npm run task:test -- --run src/app/_components/PeriodPlanningPanel.test.ts src/lib/api.httpMethodFallback.test.ts` — `27/27 PASS`.

### После backend-партии

- [x] Failing fixture становится PASS: Apply с защищённым импортом.
- [x] Direct unsafe full save остаётся blocked.
- [x] Period Apply/version/rollback и import rollback contracts проходят вместе.
- [x] Route parity проходит.

### После UI/API-партии

- [x] Код ошибки не теряется между backend route и frontend client.
- [x] Пользователь видит русский текст с причиной, сохранённым состоянием и следующим действием.
- [x] Raw English error отсутствует в отрендеренном UI.

### Полный gate

- [x] `VITEST_MAX_WORKERS=4 npm run qa:agent` — PASS: lint, typecheck, `1725 passed / 7 skipped`, production build; ограничение workers устранило конкуренцию CPU без изменения тестов или порогов.
- [x] `npm run build` — PASS после последней backend test-партии.
- [x] Внутри `VITEST_MAX_WORKERS=4 npm run task:qa:agent -- --preview-mode restart`: lint, typecheck, `1728 passed / 7 skipped`, build, PR smoke `33 passed / 3 skipped` и обе performance-группы — PASS.
- [x] В продолженном цикле `20260901-181909-c43d` записан checkpoint от `2026-09-01 18:32:44`: lint/typecheck/build PASS, `1918 passed / 7 skipped`, browser smoke `34 passed / 3 skipped`, performance-группы `1/1` и `2/2` PASS.
- [x] После удаления review полный checkpoint от `2026-09-02 15:17:23` — PASS: `1911 passed / 7 skipped`, lint/typecheck/build, browser smoke `34 passed / 3 skipped`, performance `1/1` и `2/2`.
- [x] После уточнения fallback: панель/API `32/32`, typecheck, diff-check, browser oracle `1/1` и performance `1/1 + 2/2` — PASS. Финальный допуск использует новый checkpoint после этой партии и обновления плана, см. ниже.

### Browser oracle

- **Flow:** создать изолированный QA-проект -> выполнить обратимый импорт выплат -> запустить WIP `1–15` -> применить вариант -> reload -> проверить историю импорта -> выполнить штатный import rollback.
- **Expected:** Apply успешен; новый план сохранён; история и rollback доступны; после import rollback состояние соответствует ожидаемому; raw English error отсутствует.
- **Error flow:** контролируемый `IMPORT_HISTORY_PROTECTED` -> Apply заблокирован до записи -> показано конкретное русское действие `обновить и пересчитать`; контролируемый HTTP 502 -> исход сохранения явно не подтверждён, предлагается сначала проверить текущий план. Настоящий revision/stale конфликт отдельно покрыт backend contracts и frontend mapping.
- **Viewport:** desktop и `390px`; сообщение помещается без page-level overflow, доступно с клавиатуры.
- **Runtime:** console errors `0`, failed unexpected network requests `0`.
- **Cleanup:** удалить только QA-managed fixture штатным isolated runner; пользовательский проект не менять.

Фактический isolated browser oracle прошёл: первая попытка Apply получила контролируемый `IMPORT_HISTORY_PROTECTED` и показала русское recovery-сообщение без raw English; повторный настоящий Apply прошёл; import history и payment сохранились; штатный import rollback удалил только импортированные данные и не откатил применённый план. Проверены desktop и `390px`.

## Риски и откат

- **Риск:** comparison считает одно состояние, а save применяет другое.
  - **Снижение:** materialize один раз на общем seam и использовать тот же snapshot/hash во всех шагах.
- **Риск:** allowlist пропустит законное поле period replan.
  - **Снижение:** закрепить allowlist от фактического `applyPeriodPlanScheduleToSnapshot` и тестировать каждое поле.
- **Риск:** ослабление защиты импорта.
  - **Снижение:** guard не менять; отдельный negative contract обязателен.
- **Риск:** посторонний dirty diff будет перезаписан.
  - **Снижение:** только хирургические patch-изменения и diff inspection после каждой партии.
- **Откат:** revert только helper/route/client/tests этой задачи; schema и пользовательские данные не меняются.

## Definition of Done

- [x] Все AC имеют фактическое evidence.
- [x] Ошибка воспроизведена до фикса и закрыта systemic guard-тестом.
- [x] История импорта и rollback доказанно не меняются при period Apply.
- [x] Настоящие stale и unsafe full-save операции остаются заблокированными.
- [x] Для точного текста ошибки зафиксирован явный owner opt-out от отдельного UI design-review.
- [x] Targeted checks, полный QA после удаления review и browser oracle окончательной обработки ошибок прошли; применим отдельный финальный допуск по exact snapshot ниже.
- [x] Исходный пользовательский проект, production и SQLite schema не менялись.
- [x] Все посторонние изменения текущего worktree сохранены.

## Согласование

- **Источник продуктового решения:** сообщения владельца в текущем чате от 2026-09-01: сообщение не должно возникать в штатном Apply; защита истории остаётся; при настоящем конфликте требуется конкретная причина и действие.
- **Статус:** утверждён владельцем через явный вызов `$solve-loop` для этого плана 2026-09-01.
- **Exact-task UI opt-out:** сообщение владельца 2026-09-01: «UI должен предоставляться на изменение UI, а тут мы просто решаем баг»; отдельный review prompt для этого bugfix не требуется.
- **Удаление ошибочного review:** прямой ответ владельца «да» от 2026-09-02 на предложение удалить ровно четыре untracked-файла `period-replan-import-history` и повторить финальный QA-checkpoint. Резервная копия — stash `7bc2c44942d4f099c732da0e147c31c13892e374`, дерево `^3`; перед удалением совпадение всех четырёх blob hash подтверждено.
- **Разрешение на реализацию:** подтверждено для scope этого плана; публикация, merge, deploy, activation и cleanup не разрешены.

## Фактические результаты

- RED воспроизведён новым contract-тестом: до исправления Apply возвращал `Reversible import history cannot be changed by a full project save.` и HTTP `400`.
- Backend materializes candidate из актуального server state и allowlist `tasksData`, `assignments`, `resourceCalendars`, `planningPolicy`; один materialized snapshot используется для comparison/hash/after-version/approval/save.
- Новый contract проверяет неизменность import history и точных `manifest_json`, `checksum`, `size_bytes` rollback-пакета, точный materialized after-snapshot, неизменность revision после заблокированного unsafe full save и фактический import rollback после period Apply. Связанная backend-матрица — `41/41 PASS`.
- Period-replan routes возвращают стабильный `code`; `PeriodReplanClientError` сохраняет `code` и HTTP status. Frontend API regression — `20/20 PASS`.
- `PeriodPlanningPanel` централизованно показывает русские recovery-сообщения для `IMPORT_HISTORY_PROTECTED`, stale/revision conflict и invalid candidate; актуальный ID расчёта подставляется без выдуманного placeholder. Панель + API regression — `30/30 PASS`.
- Task-scoped review подготовлен на `/gant/design-review/period-replan-import-history/` через общий `implementationPrompt.ts`; review contracts — `7/7 PASS`.
- Browser oracle review-артефакта: desktop `1280×720` и narrow `390×844`, page-level overflow `0`, console errors/warnings `0`, current/variant видимы, keyboard controls доступны, выбор и комментарий сохраняются после reload, copy совпадает с prompt и оставляет выделение `0..3800`, textarea имеет `rgb(0,0,0)` на `rgb(255,255,255)`, `14px/24px`.
- Созданный ранее review-артефакт удалён 2026-09-02 с прямого разрешения владельца. Удалены только `src/app/design-review/period-replan-import-history/page.tsx`, соседний `page.test.ts`, `src/lib/design-review/periodReplanImportHistoryReview.ts` и соседний `.test.ts`. Общий генератор prompt и другие review сохранены; внешних ссылок на удалённые модули в `src`, `tests`, `scripts` нет. Восстановление возможно из сохранённого stash.
- `npm run qa:agent`: два промежуточных прогона с worker count по умолчанию дали только timing-сбои вне изменённого seam: Time Doctor `1306/3651 мс > 1200 мс`, массовый TD render `152 мс > 120 мс`, large-slice preview timeout `5000 мс`. Изолированные повторы прошли: Time Doctor `2/2`, large-slice `1/1`. Итоговый `VITEST_MAX_WORKERS=4 npm run qa:agent` — PASS: lint, typecheck, `1725 passed / 7 skipped`, build; пороги и чужой performance-код не менялись.
- Complexity scan не выявил релевантной алгоритмической проблемы в изменённом period-replan seam; дополнительный perf-refactor не выполнялся.
- Отдельный review checkpoint снят владельцем для этой точной bugfix-задачи. UI mapping, regressions и основной browser flow завершены.
- `task:qa:agent` выполнил все детерминированные и browser-проверки успешно, но затем завершился non-zero до записи нового checkpoint/preview: task `20260821-111528-63a7` уже имеет закрытый опубликованный цикл. Канонический `task:continue` требует clean published checkout и намеренно запрещает автоматический stash/reset/delete при существующих правках. Служебные JSON/history вручную не изменялись, публикация и cleanup не выполнялись.
- После owner-approved rollback-ready recovery все `58` tracked/untracked path были сохранены в stash `ef3cc2ab73a4a7e6e5d089e9ff18f6bcbebe6e68`; clean preflight `task:continue` остановился на `operationalSyncStatus=captured`. Исходные правки были восстановлены: SHA-256 tracked diff совпал, все untracked blob hashes совпали.
- После отдельного разрешения штатный operational recovery выполнил полный QA на canonical `main` (`1849 passed / 7 skipped`), опубликовал только четыре allowlisted operational-файла коммитом `7dde83f5c583ba9050df72dd83877f70a503d159` и перевёл артефакты в `operationalSyncStatus=synced`; `main == origin/main` подтверждено.
- `task:continue` сначала воспроизвёл `ENOBUFS` на 28 244 ignored root `node_modules` paths. Каталог был временно атомарно вынесен и возвращён без изменения содержимого; после уменьшения ignored manifest до 605 747 bytes preflight прошёл. Создан цикл `20260901-181909-c43d`, branch `codex/20260901-181909-c43d-avtoplan`, workspaceId `20260821-111528-63a7`, base `7dde83f5c583ba9050df72dd83877f70a503d159`.
- Stash `7bc2c44942d4f099c732da0e147c31c13892e374` применён к новой базе. Разрешены три текстовых конфликта с сохранением обеих независимых проверок и актуального reporting-calendar API. Четыре старых tracked screenshot не возвращены: upstream `f40d3e36` намеренно перенёс browser artifacts в изолированное хранилище; бинарники остаются в rollback stash. После переноса: typecheck PASS, frontend/optimizer `58/58 PASS`, backend/route/rollback `41/41 PASS`, `git diff --check` PASS.
- Перед удалением review: четыре targeted-файла, `37/37 PASS`; после удаления: панель + API `30/30 PASS`. Старые `.next/types/validator.ts` и `.next/dev/types/validator.ts` ещё ссылались на удалённый route; штатный `next typegen` для обоих каталогов обновил generated types, повторный `npm run typecheck` — PASS. Новые зависимости и исключения проверок не добавлялись.
- Итоговый аудит выявил неточность нового generic fallback: network/local error не доказывает, что Apply не состоялся. Три RED-теста (обрыв связи, неизвестный server response, ошибка после Apply) воспроизвели ложное обещание. Fallback заменён на явное «Не удалось подтвердить, применён ли вариант» с проверкой текущего плана до повторной попытки; известные import/stale/invalid конфликты не менялись. Панель/API `32/32`, typecheck и diff-check — PASS.
- Окончательный browser oracle через `npm run qa:smoke:pr -- --grep 'unified period optimizer restores and applies the checked preview|Saved states:|large project opens responsively|background sections'` — PASS: основной сценарий `1/1` (`http://127.0.0.1:52381`, backend `52391`), saved-state performance `1/1` (`52574`/`52584`), project-open performance `2/2` (`53031`/`53041`). Проверены оба recovery-сообщения, реальный Apply, история/платёж, import rollback и desktop/390px. Исключены только два заранее ожидаемых console-сообщения от контролируемых HTTP 409/502; неожиданных ошибок нет. QA fixtures очищены штатным runner, generated tsconfig paths восстановлены.

## Соответствие исходной задаче

| Критерий | Фактическая проверка |
| --- | --- |
| AC-1: Apply после импорта | Backend contract с пустой и устаревшей клиентской историей; реальный browser Apply после импорта. |
| AC-2: история и откат | Сравнение history, `manifest_json`, `checksum`, `size_bytes`; реальный import rollback после Apply. |
| AC-3: единый итоговый снимок | Contract сравнивает материализованный after-snapshot; один helper используется в comparison/hash/version/save. |
| AC-4: устаревший расчёт | Существующие revision/stale contracts блокируют запись; frontend проверяет русскую инструкцию. |
| AC-5: защита full save | Негативный contract получает `IMPORT_HISTORY_PROTECTED`, revision не меняется. |
| AC-6: понятная ошибка | Unit mapping и browser HTTP 409/502: русский текст и настоящий ID расчёта; подтверждённый отказ отделён от неизвестного исхода сохранения. |
| AC-7: оба API-маршрута | Contract route-parity в backend-матрице `41/41`. |
| AC-8: соседние сценарии | Period version/rollback, checkpoint/reload, настоящий Apply и последующий import rollback. |

- Метрики наблюдаются в assertions: ноль изменений защищённых import/rollback данных, ноль raw English сообщений и неожиданных runtime errors, успешная матрица desktop/390px. Это локальные QA-метрики, не измерения production.
- Продуктовый результат и Job Story сохранены: меняется план, но не право отменить импорт. Отклонение от первоначального процесса — снятый владельцем review-gate; новое интерфейсное решение не вводилось.
- Codex applicability: новых обязательных правил нет; действующие источники — `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`; `.cursorrules` не менялся. Eval agent behavior не применим.
- Standing Orders: объяснение перед изменениями, хирургический diff, отсутствие placeholders/секретов, только разрешённое удаление с проверенной резервной копией — PASS.

## Файлы исправления

- `backend/src/db.js`, `backend/src/routes/periodReplans.js`, `backend/tests/contracts/period-replans.test.mjs`.
- `src/lib/api.ts`, `src/lib/api.httpMethodFallback.test.ts`.
- `src/app/_components/PeriodPlanningPanel.tsx`, соседний `PeriodPlanningPanel.test.ts`, `tests/e2e/pr-smoke.spec.ts`.
- Этот план и изолированные operational-записи. Остальной существующий dirty diff не относится к этому bugfix и сохранён.

## Финальный допуск

- После последнего изменения исходников и этого плана выполняется `VITEST_MAX_WORKERS=4 npm run task:qa:agent -- --preview-mode restart` без изменений входного снимка во время проверки.
- Источник окончательного результата — штатное состояние задачи `20260901-181909-c43d`: `qaFinalStatus=pass`, последняя попытка `PASS`/`uiSmokeStatus=PASS`, `qaLastPassSha == HEAD`, `qaLastPassSnapshotDigest` совпадает с заново вычисленным `computeWorktreeSnapshotDigest`, `previewStatus=prepared` и `previewPreparedSha == HEAD`.
- Время финального checkpoint должно быть позже описанного промежуточного прогона `2026-09-02 15:17:23`; старый зелёный checkpoint не заменяет проверку окончательного fallback и этого плана. При несовпадении любого условия статус `READY_FOR_PUBLICATION` запрещён.
- Локальный task preview: frontend `http://127.0.0.1:3288/gant`, backend `http://127.0.0.1:4288/api/health`. Готовность runtime и browser oracle не являются доказательством, что вкладка показана владельцу: предыдущий in-app delivery имел `queued`/`visible:false`.
- Endpoint — только `READY_FOR_PUBLICATION`. Код багфикса не коммитится и не публикуется; deploy, activation, удаление worktree и резервных stash не выполняются. Ранее отдельно разрешённая публикация operational recovery `7dde83f5` не является публикацией этого исправления.
