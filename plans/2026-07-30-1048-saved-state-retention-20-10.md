Название задачи: Безопасный лимит сохранений проекта 20+10
Тип задачи: feature
Дата создания: 2026-07-30 10:48

Статус задачи:
- [ ] Не начато
- [x] В процессе
- [ ] Завершено

## Коротко

- Для каждого проекта хранится не более 20 обычных и 10 закреплённых снимков.
- Обычное закрепление и снятие закрепления выполняется одной небольшой кнопкой-pin прямо в списке сохранений.
- Если уже закреплено 10 снимков, пользователь может одним подтверждением закрепить выбранный снимок вместо самого старого закреплённого либо отказаться и самостоятельно выбрать снимок для открепления.
- Существующие production-снимки не удаляются при миграции, деплое или включении интерфейса. Первая очистка выполняется только после отдельного точного preview и явного подтверждения владельца.

## Связь с charter проекта

- Задача поддерживает project-level JTBD GanttBB: пользователь должен безопасно сохранить состояние проекта и вернуться к нему позже без потери данных.
- Изменение остаётся в границах project-level persistence, REST API, SQLite и рабочего интерфейса сохранений.
- Продуктовый инвариант «данные пользователя важнее удобства автоматизации» сохраняется: скрытое удаление существующих снимков запрещено, а для destructive production-действия обязателен rollback-ready backup и отдельное подтверждение.

## Цель

- Остановить бесконтрольный рост полноразмерных снимков, сохранив простой пользовательский сценарий Save/Load/Download и возможность бессрочно защищать до 10 важных состояний каждого проекта.
- Ввести единое правило для активных и архивных проектов без удаления текущей production-истории при rollout.

## Контекст

### Как работает сейчас

- Save сначала сохраняет текущее рабочее состояние проекта, затем создаёт именованный полноразмерный workspace snapshot.
- Снимок содержит проектное состояние, view state, сценарии, plan baselines и period plan versions; снимки независимы друг от друга и не образуют цепочку дельт.
- `saved_states` хранит `id`, `project_id`, `name`, `created_at`, `payload`; признака закрепления и retention policy нет.
- API умеет перечислять, создавать и загружать снимки; отдельного pin/unpin и удаления снимка нет.
- Список читает только summary, payload загружается при Load/Download конкретного снимка.
- Архивирование блокирует создание нового снимка, но сохраняет существующие. Окончательное удаление проекта транзакционно удаляет все его снимки.

### Подтверждённый production-инвентарь на 2026-07-30

- Frontend возвращал HTTP 200, backend container был `healthy`, `/api/health` возвращал `{"ok":true}`.
- Production SQLite: около 1,85 ГБ; свободное место на volume/root filesystem: около 27,6 ГБ.
- Всего: 9 проектов и 140 снимков.
- `MBA RUS`: 103 снимка; без закреплений превышение лимита 20 составляет 83 снимка.
- При выборе 10 закреплённых снимков у `MBA RUS` одноразовая очистка удалит 73 обычных снимка и оставит 30.
- `Разработка ББ 6.0`: 17 снимков, проект архивирован; очистка по лимиту не требуется.
- `BB6 К20`: 12 снимков, проект архивирован; очистка по лимиту не требуется.
- `mini MBA Uzbekistan`: 6; `ДРП проекты`: 2; остальные проекты: 0.
- В production-схеме `saved_states` есть только primary-key index; индекса по проекту/дате/закреплению нет.
- Production server SHA отставал от `origin/main` на 8 коммитов, task worktree — на 3; перед реализацией и rollout требуется актуализировать кодовую базу и повторить инвентарь.
- В production не была применена существующая миграция `20260729_time_doctor_connections`; перед любым новым DB rollout требуется отдельный migration triage.

### Старт выполнения после утверждения

- Владелец утвердил план 2026-07-30 и отдельно указал для `MBA RUS`: сохранить 20 самых новых снимков, экспортировать 83 старых в `/Volumes/Mac Gvozdi/Yandex.Disk.localized/1. Загрузки`, проверить экспорт и только затем удалить exact confirmed set из production-БД.
- Task branch синхронизирована fast-forward с актуальным `origin/main`: `aa5d5466f07c7960dd51c9cc33c9468325f53805`.
- Повторный read-only production-инвентарь подтвердил 103 снимка `MBA RUS`, то есть 83 кандидата при сохранении 20 самых новых; production-данные не изменялись.
- Baseline `npm run qa:contracts`: PASS, 97 тестов, 0 ошибок.
- Общее утверждение плана разрешает реализацию и безопасный экспорт, но не заменяет точное подтверждение destructive apply по свежему preview hash.

### Проблема

- Прямое добавление `is_pinned = 0` и немедленное включение лимита способно удалить десятки текущих снимков при первом Save без отдельного согласия владельца.
- При 20 обычных снимках новый Save должен заменить ровно один самый старый обычный снимок, но операция должна быть атомарной: ошибка создания нового снимка не может удалить старый.
- При 10 закреплённых снимках одиннадцатый pin нельзя просто отклонять: пользователь хочет либо заменить самое старое закрепление, либо отказаться и выбрать открепление самостоятельно.
- Простая однокликовая кнопка pin не должна скрывать destructive side effect на граничных состояниях.

### Где и кем используется результат

- Руководитель проекта использует Save/Load в шапке проекта для ручных контрольных точек перед изменениями, импортами и пересчётами.
- Закрепление используется для состояний, которые нельзя вытеснять автоматической ротацией.
- Владелец production отдельно управляет первым переходом существующих и архивных проектов на новое правило.

## Job Story

Когда руководитель сохраняет очередное состояние проекта и история уже заполнена, он хочет одним понятным действием создать новый снимок или закрепить важный, чтобы нужные контрольные точки оставались доступны, а старые обычные снимки управлялись предсказуемо и без скрытой потери существующей production-истории.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| Product Charter | Безопасное сохранение состояния, data-first инвариант, API/SQLite contract | подтверждено |
| Решение владельца | 20 обычных снимков на проект | подтверждено |
| Решение владельца | До 10 закреплённых сверх 20; всего не более 30 | подтверждено |
| Решение владельца | Новый Save при заполненных 20 автоматически заменяет самый старый незакреплённый | подтверждено |
| Решение владельца | При 11-м pin предложить заменить самое старое закрепление либо отказаться | подтверждено |
| Решение владельца | Pin/unpin — маленькая кнопка и один простой клик | подтверждено |
| Решение владельца | Архивные проекты один раз переводятся на общее правило | подтверждено |
| Решение владельца | Текущие production-снимки нельзя удалять при вводе правила без отдельного подтверждения | подтверждено |
| `backend/src/db.js` | Текущая schema, Save/List/Load, archive/delete и migrations | подтверждено |
| `backend/src/routes/snapshots.js`, `src/lib/api.ts`, `src/app/page.tsx` | API transport и текущий пользовательский Save/Load/Download flow | подтверждено |
| Live production read-only audit | 9 проектов, 140 снимков, распределение и schema/index inventory | требует повторной проверки перед rollout |

## Допущения и неизвестные данные

- Обычный pin и unpin выполняются одним кликом без подтверждения, пока действие не нарушает лимит.
- При попытке закрепить одиннадцатый снимок показывается компактный диалог с названием и датой самого старого закреплённого:
  1. `Закрепить вместо самого старого` — в одной транзакции снять pin с самого старого закреплённого и поставить pin выбранному; снимки не удаляются.
  2. `Отказаться` — ничего не менять; пользователь самостоятельно одним кликом снимает pin с нужного снимка.
- Если уже есть 20 обычных снимков, снятие pin создало бы 21-й обычный снимок. Safety-default: вместо скрытого удаления показывать компактный диалог с точным старейшим обычным снимком и вариантами `Снять закрепление и удалить указанный обычный снимок` / `Отказаться`. Этот редкий capacity-case является исключением из чистого one-click, потому что затрагивает удаление пользовательских данных.
- Закреплённые снимки входят в общую историю и доступны для Load/Download наравне с обычными.
- Закреплённые снимки никогда не удаляются автоматической ротацией.
- Точный объём `saved_states` внутри production SQLite пока не измерен: тяжёлый скан payload не выполняется на живом runtime. Объём кандидатов первой очистки рассчитывается на проверенном backup/offline copy.
- Список кандидатов первой очистки зависит от выбранных pin и новых Save; поэтому confirmation привязывается к свежему hash preview, а не к числу из этого плана.

## Ожидаемый результат

1. В списках Save и Load у каждого снимка есть маленькая кнопка-pin: outline для обычного и заполненное визуальное состояние для закреплённого.
2. Счётчики показывают `Обычные X/20` и `Закреплённые Y/10`.
3. При 20 обычных снимках новый Save создаётся, а один самый старый обычный снимок удаляется в одной транзакции; UI сообщает название и дату заменённого снимка.
4. При 10 закреплённых снимках попытка закрепить ещё один предлагает атомарно заменить самое старое закрепление либо отказаться.
5. Существующие проекты после DDL migration остаются в `retention_pending`; Save не удаляет legacy-снимки, пока policy не активирована отдельным подтверждаемым production-flow.
6. Новые проекты сразу создаются с активным правилом 20+10.
7. Активные и архивные существующие проекты один раз проходят общий preview/activation; удаление выполняется только для exact confirmed candidates.

## Критерии приёмки

- **AC-1.** На проекте с 0–19 обычными снимками Save добавляет новый снимок и ничего не удаляет.
- **AC-2.** На проекте с 20 обычными снимками Save атомарно оставляет 20 обычных снимков и возвращает summary ровно одного заменённого старейшего снимка.
- **AC-3.** Ошибка сериализации, insert или transaction приводит к rollback; старый снимок не удалён.
- **AC-4.** Автоматическая ротация никогда не выбирает закреплённый снимок.
- **AC-5.** Pin и unpin в обычном состоянии выполняются одной небольшой кнопкой без открытия диалога; состояние визуально и через `aria-label` однозначно читается.
- **AC-6.** При 10 закреплённых снимках 11-й pin показывает два решения: заменить самое старое закрепление или отказаться. Замена меняет только pin-флаги двух снимков и не удаляет payload.
- **AC-7.** Отказ от замены не меняет ни одного снимка; после ручного unpin выбранный снимок можно закрепить одним кликом.
- **AC-8.** При 20 обычных снимках снятие pin не выполняет скрытое удаление: UI показывает exact destructive choice либо отмену.
- **AC-9.** Одновременные Save/pin из двух вкладок сохраняют инварианты `ordinary <= 20`, `pinned <= 10`, `total <= 30` для активной policy.
- **AC-10.** При одинаковом `created_at` старейший кандидат выбирается детерминированно по `created_at ASC, id ASC`.
- **AC-11.** Migration, deploy, backend restart и открытие UI не удаляют и не изменяют payload существующих снимков.
- **AC-12.** Все существующие проекты после migration имеют policy `retention_pending`; автоматическая ротация для них выключена до apply подтверждённого preview.
- **AC-13.** Preview перечисляет project/id/name/date/pin, candidate count, offline payload bytes и hash; apply прекращается без изменений при любом drift.
- **AC-14.** Первая production-очистка требует проверенный backup receipt и точную фразу `Подтверждаю очистку сохранений <hash>`; текущий план и общее согласие на функцию не считаются таким подтверждением.
- **AC-15.** Архивные проекты входят в общий одноразовый preview; проекты в пределах 20+10 активируются без удаления.
- **AC-16.** Load и Download всех оставшихся обычных и закреплённых снимков сохраняют прежний workspace contract.
- **AC-17.** API и UI показывают понятную ошибку вместо молчаливого `null` при конфликте, превышении лимита, stale preview или backend failure.
- **AC-18.** `GET /api/saves` и выбор кандидата ротации используют проектные индексы и не читают payload каждого снимка.
- **AC-19.** `/api/*` и `/gant/api/*` сохраняют route parity для list/create/load/pin/unpin/delete.
- **AC-20.** Окончательное удаление проекта по-прежнему удаляет его снимки только в существующем явно подтверждаемом project-delete flow.

## Метрика успеха

- После активации policy у каждого проекта: `ordinary <= 20`, `pinned <= 10`, `total <= 30`.
- До exact confirmation первой production-очистки: количество и checksum существующих payload не меняются.
- На локальном regression fixture: 100% проход сценариев create/rotate/pin/swap/unpin/load/download/concurrency/drift.
- Browser oracle: все критические точки PASS, console/runtime errors — 0.
- Production apply: число удалённых строк точно равно confirmed candidate count; post-apply integrity/health/read-back PASS.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1–AC-4 | Backend contract tests на isolated SQLite | 0–19 добавляются; на 20 удаляется ровно один обычный; rollback и pinned guard работают | test output |
| AC-5–AC-8 | Component/API tests + browser oracle | Pin меняется одним кликом; limit-dialog показывает точные два варианта; скрытого delete нет | assertions + screenshots/action log |
| AC-9–AC-10 | Два конкурентных request + одинаковые timestamps | Лимиты и deterministic order сохранены | contract test |
| AC-11–AC-15 | Legacy migration fixture + sealed preview/apply tests | Migration не меняет rows; drift блокирует apply; archive parity сохранён | before/after count+hash |
| AC-16–AC-20 | Existing restore contracts, route parity, browser Load/Download | Workspace восстанавливается; оба route mounts эквивалентны | contracts + browser evidence |
| Production safety | status -> backup -> DDL migrate -> deploy -> read-back -> preview -> explicit stop | До отдельного confirmation ничего не удалено | backup receipt + live inventory |
| Production apply | Exact hash confirmation -> transaction -> integrity/health/sample Load/Download | Удалены только sealed candidates; rollback path готов | apply receipt + independent read-back |

## Eval spec

**Применимо:** нет

- Причина: задача меняет пользовательский UI, API и SQLite persistence, но не Plan mode, assistant recommendations или другое AI/agent behavior. Поведение проверяется deterministic contract/UI tests и browser oracle.

## Echo-test

**Применимо:** нет

- Причина: используются существующие Next.js, Express и better-sqlite3 seams; неизвестной root technology или внешней интеграции нет.

## Ограничения

- Не удалять существующие production-снимки в schema migration, deploy, startup, preview или UI initialization.
- Не считать этот план или одобрение реализации подтверждением первой production-очистки.
- Не читать и не переносить production payload в tracked artifacts или ответы; candidate detail и backup receipts остаются в защищённом ignored/runtime storage.
- Не запускать production migration автоматически через deploy/task conveyor.
- Не применять retention на устаревшем task HEAD; сначала синхронизироваться с актуальным `origin/main` и повторить production inventory/status.
- Не смешивать pending migration triage с молчаливым применением новой migration.
- Не менять workspace snapshot schema и restore semantics без отдельной необходимости.
- Не вводить background cron/таймер: ротация происходит только в транзакции успешного Save, одноразовая legacy cleanup — только через confirmed operator flow.
- Не добавлять тяжёлую библиотеку; использовать SQLite transaction, существующий API client и компактный UI.

## Техническая часть

### Definition of Done
- [ ] Цель пользователя достигнута в Save/Load интерфейсе.
- [ ] Для existing production data доказан zero-delete до exact confirmation.
- [ ] Релевантные deterministic checks прошли.
- [ ] Browser oracle выполнен на task-scoped preview и результат совпал с ожиданием.
- [ ] Production rollout выполнен только после отдельного owner approval, с backup и authoritative read-back, либо явно оставлен на preview/confirmation boundary.
- [ ] Остаточные риски/долг явно записаны или отсутствуют.

Область:
- `backend/src/db.js`: DDL migration, policy metadata, transactions, indexes, preview/apply primitives.
- `backend/src/routes/snapshots.js`: list/create/load/pin/unpin/delete contracts.
- `src/lib/api.ts`: typed results/errors, pin/unpin/delete transport, replaced summary.
- `src/app/page.tsx`: compact pin UI, counters, boundary dialogs, feedback.
- Backend contracts, API tests, isolated browser smoke и production operator command/receipt.

Вне scope:
- Изменение содержимого workspace snapshot.
- Автоматическая очистка по возрасту или cron.
- Сжатие SQLite/payload, VACUUM и отдельная оптимизация 1,85-ГБ production DB.
- Изменение project archive/delete semantics вне необходимого route parity.

Класс дефекта / системный риск:
- Unbounded full-workspace snapshot retention и destructive legacy rollout без approval boundary.

Инвариант:
- Для active policy: `ordinary <= 20`, `pinned <= 10`, `total <= 30`; pinned не ротируются; legacy data не удаляется до sealed confirmation.

Общий seam / точка системного исправления:
- Единая backend transaction/policy seam вокруг `saveNamedState`, pin swap и legacy activation; UI и API являются её адаптерами.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- Цикл: цель -> минимальное полезное изменение -> проверка -> исправление следующего блокера -> повторная проверка.
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого завершённого логического change batch выполнена релевантная проверка; итоговый gate повторяется после последних UI/API-правок.
- [ ] Цикл остановлен только по Definition of Done или по стоп-условию.

TRIZ-pass:
- Техническое противоречие: автоматическая ротация должна ограничить рост новых сохранений, но её немедленное включение для существующих проектов может без согласия удалить ценную историю.
- Разделение по условию и во времени: существующие проекты остаются в `retention_pending`, новые проекты сразу работают по правилу 20+10, а legacy-очистка вынесена в отдельную операторскую фазу.
- Предварительное действие и обратная связь: до удаления создаются проверенные backup и offline-export; exact candidate set связывается с hash, а любой drift останавливает apply.
- Локальное качество: автоматическая ротация затрагивает только обычные снимки; закреплённые защищены отдельным лимитом и никогда не выбираются как delete-candidate.
- Проверка нового вреда: migration/deploy/startup не содержат legacy `DELETE`; граничные pin/unpin действия требуют явного выбора; transaction и drift tests доказывают rollback/no-op.
- Итог: выбранный systemic seam снимает конфликт без компромисса по сохранности данных; дополнительная архитектура или фоновый cron не нужны.

Complexity/performance audit:
- Scope: новый saved-state seam в `backend/src/db.js`, operator, routes, API client и UI-списки.
- Scanner: новые retention-функции не дали подтверждённых algorithmic hotspots; сигналы в начале большого `db.js` относятся к старым несвязанным преобразованиям и не являются доказательством проблемы этой задачи.
- Обычный list читает только metadata и имеет сложность `O(k)`, где для active policy `k <= 30`; payload загружается только для конкретного Load/Download.
- Count и oldest-candidate используют covering/project-scoped индексы. `EXPLAIN QUERY PLAN` подтвердил `idx_saved_states_project_created` и `idx_saved_states_project_pinned_created`; guard добавлен в migration contract test.
- Одноразовый operator намеренно читает и хэширует все payload проекта `O(n + total payload bytes)` только перед export/apply; это не UI/runtime hot path и не влияет на анимации.
- Итог: дополнительная оптимизация не требуется; broad refactor/caching/virtualization не добавлялись.

## Stop conditions
- [x] Destructive/data/prod действие: первая production-очистка останавливается на exact preview до отдельного подтверждения.
- [ ] Высокорисковая продуктовая неоднозначность.
- [ ] Нет разрешения, доступа или credential.
- [ ] Merge/conflict требует человеческого выбора.
- [ ] QA уперся в baseline/infra blocker вне scope.
- [ ] Есть несколько валидных продуктовых исходов.

UI browser oracle:
- UI impact: yes
- Пользовательский flow:
  1. Открыть Save и Load dialogs на QA-проекте с 19 обычными снимками.
  2. Создать 20-й, затем 21-й снимок; проверить замену ровно одного старейшего обычного.
  3. Нажать маленький pin у обычного снимка и повторным кликом снять pin.
  4. Подготовить 10 закреплённых; нажать pin у ещё одного; выбрать `Отказаться`, затем повторить и выбрать `Закрепить вместо самого старого`.
  5. Проверить capacity-case unpin при 20 обычных и destructive warning без скрытого действия.
  6. Load и Download обычного и закреплённого снимков; перезагрузить страницу и проверить сохранение pin.
- Ожидаемый видимый результат:
  - Pin — маленькая ненавязчивая кнопка; outline = обычный, заполненный/brand-yellow = закреплённый; hover/focus не сдвигают строки.
  - У кнопки есть `aria-label` с действием и названием снимка; состояние доступно без опоры только на цвет.
  - При 11-м pin диалог показывает выбранный и самое старое закрепление, две утверждённые кнопки и закрывается без изменений по Cancel/Escape.
  - После успешной ротации UI сообщает, какой снимок заменён, и список/счётчики обновлены.
- Данные/state для проверки: isolated SQLite; отдельный QA-проект; 21 обычный fixture, 10 pinned fixture, одинаковые timestamp edge case.
- Проверить слои/interaction: visibility, clickability, keyboard focus, Escape/close behavior, отсутствие перекрытий, loading/busy state, console/runtime errors, reload persistence.
- Browser evidence source: isolated Playwright + task-scoped preview browser
- URL/base URL: task-scoped preview URL из `npm run task:qa:agent`
- Итог browser oracle: PASS на task-scoped preview; normal-flow console errors — 0, два известных fixture-warning `canonical-schedule`; отдельный injected HTTP 500 показал actionable `alert`.

Exception:
- Причина: не применимо.
- Риск: не применимо.
- План снятия долга: не применимо.

Шаги реализации:
- [x] Шаг 1. Синхронизировать task branch с актуальным `origin/main`; повторить repo-RAG, production SHA/status/inventory и baseline contract tests.
- [x] Шаг 2. Добавить DDL-only migration: pin metadata, nullable retention activation metadata для existing projects и два индекса — list-order и retention candidate order. Проверить byte/count preservation на legacy fixture.
- [x] Шаг 3. Добавить pure policy helpers и backend transactions для create+rotate, pin, 11th-pin swap, guarded unpin/delete и deterministic ordering. Выполнить backend contract checks.
- [x] Шаг 4. Расширить route/API contracts typed results/errors; вернуть `replacedItem`, policy counts/status и conflict codes. Проверить `/api/*` и `/gant/api/*` parity.
- [x] Шаг 5. Добавить компактную one-click pin UI, counters, 11th-pin dialog, capacity-unpin safety dialog и actionable feedback. Выполнить targeted frontend tests.
- [x] Шаг 6. Добавить operator preview/apply flow: ignored sealed manifest, candidate hash, drift check, backup receipt gate, transaction, idempotent receipt и post-read-back.
- [x] Шаг 7. Пройти `qa:contracts`, targeted tests, `qa:perf:critical`, полный `qa:agent`, `task:qa:agent` и browser oracle; исправлять до PASS.
- [ ] Шаг 8. Завершить task conveyor и опубликовать код без выполнения legacy cleanup.
- [ ] Шаг 9. Отдельно выполнить migration triage, production backup, DDL migration, deploy и zero-delete read-back. Дать владельцу выбрать до 10 pin на существующих проектах.
- [ ] Шаг 10. Сформировать exact production preview и остановиться. Apply допускается только после отдельной фразы `Подтверждаю очистку сохранений <hash>`.
- [ ] Шаг 11. После подтверждения выполнить apply одним оператором, проверить integrity/health/counts/sample Load/Download и зафиксировать rollback-ready receipt.

## Карта выполнения

- **Классификация:** `nontrivial`
- **Triviality Gate:** FAIL — меняются UI/API/SQLite contracts, approval boundary, migration и production data flow; требуется browser oracle и live read-back.
- **Режим:** `sequential`
- **Обоснование:** shared persistence contract и destructive production boundary требуют одного непрерывного владельца; параллельные writers/live actions повышают риск.
- **Root owner:** основной Codex-агент; product decisions и confirmation остаются у владельца проекта.
- **Максимум одновременно активных subagents:** `0`
- **Максимальная глубина:** `0`
- **Ожидаемый эффект:** единый контекст data-safety и отсутствие coordination risk.
- **Ожидаемое влияние на total usage:** не заявляется; приоритет — корректность.
- **Fallback:** при scope growth остановиться, обновить план и получить подтверждение; production actions всегда sequential.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Реализовать единый saved-state contract и rollout safety | root | approved plan | db/routes/api/page/tests/operator scripts | один последовательный writer | deterministic checks + browser + receipts | после каждого batch |

### Последовательные этапы одного владельца

- Актуализация baseline -> DDL-only migration -> backend policy transactions -> API/UI -> tests/browser.
- Publish без cleanup -> production backup/migration/deploy -> zero-delete read-back -> pin selection -> sealed preview.
- Отдельное owner confirmation -> apply -> integrity/health/functional read-back.

## План для агента

- Контекст реализации: существующие snapshots — user data; этот план утверждает feature contract, но не разрешает их удаление на production.
- Порядок действий: сначала schema compatibility и zero-delete guards, затем transaction contract, затем UI, затем operator activation flow.
- Технические ограничения:
  - Предварительно сериализовать новый workspace payload вне короткой SQLite write transaction.
  - Внутри transaction выполнить insert и, только после успешного insert, удалить один exact oldest unpinned candidate.
  - Для 11th-pin swap обновить два pin-флага в одной transaction, без payload delete.
  - Использовать `created_at ASC, id ASC` как stable oldest order.
  - Добавить отдельные индексы `(project_id, created_at, id)` и `(project_id, is_pinned, created_at, id)`; scanner output считать lead, подтверждать query-plan tests.
  - Existing projects получают `retention_pending`; новые projects создаются с active policy.
  - Preview manifest должен быть exact, TTL-bound или drift-bound, содержать hash кандидатов и не хранить payload в tracked файлах.
  - API client не должен сворачивать destructive/conflict errors в безымянный `null`.

## План QA

### Автоматические проверки
- [x] Baseline до изменений: `npm run qa:contracts` — 97/97 PASS.
- [x] Backend retention/migration tests: `npm run qa:contracts` — 107/107 PASS.
- [x] Targeted frontend/API tests: `npm test -- --run src/lib/api.savedStates.test.ts` — 3/3 PASS.
- [x] Route parity и request safety: contract tests для `/api/saves` и `/gant/api/saves` — PASS.
- [x] Performance: `npm run qa:perf:critical` — 2 files, 3 tests PASS; query-plan guard — PASS.
- [x] Полный gate: `npm run qa:agent` внутри финального task-gate — 157 files PASS + 1 skipped; 944 tests PASS + 2 skipped; lint/typecheck/build PASS.
- [x] Preview checkpoint/smoke: `npm run task:qa:agent -- --preview-mode restart` — 21 PASS, 5 skipped, 0 failed; checkpoint сохранён.

Ручные проверки:
- [x] Pin/unpin один клик и лёгкий визуал на desktop и viewport 390x844.
- [x] 11th-pin dialog: Cancel/Escape — no-op; replace — pin swap без удаления; безопасный Close autofocus.
- [x] Capacity-unpin dialog: Cancel — no-op; confirm удалил exact oldest ordinary только в isolated fixture.
- [x] Save rotation feedback, Load/Download, reload persistence — PASS.
- [x] UI browser oracle на task-scoped preview — PASS.
- [ ] Production zero-delete read-back после schema/deploy и до activation apply.

Смежные варианты для регрессии:
- [x] 0, 19, 20 и legacy >20 ordinary snapshots.
- [x] 0, 9 и 10 pinned snapshots; pin oldest/newest; unpin при 19/20 ordinary.
- [x] Одинаковые timestamps, deterministic boundary semantics и project isolation.
- [x] Active/pending и archived project inventory; archived parity сохраняется в operator preview.
- [x] Transaction/stale expected-id conflict и drift response.
- [x] Payload не читается во время list/pin/rotation metadata operations; malformed explicit Load даёт actionable error.

Ожидаемые результаты:
- [x] Migration/startup/deploy не содержит автоматического legacy `DELETE`.
- [x] Все limit/pin/swap операции атомарны и project-scoped.
- [x] UI показывает результат или actionable error, включая injected Load failure.
- [x] Temporary QA projects создавались только в task preview DB и полностью очищены; `remaining: 0`.

Проверка UX/Safety правил (soft):
- [x] Краткое объяснение перед изменениями зафиксировано.
- [x] Заглушки/placeholder-фрагменты в реализации отсутствуют.
- [x] Чувствительные данные не раскрыты; production payload не читался и не переносился.
- [x] Реализация выполнена surgical diff; полный файл вместо diff не выдавался.
- [x] Удаление пользовательских данных/функционала не выполнялось.

## Риски и откат

- Риск: rollout с active default для existing projects удалит legacy snapshots при первом Save.
  - Guard: nullable/pending policy и zero-delete migration test.
- Риск: delete выполнится раньше insert или вне одной transaction.
  - Guard: insert-first atomic transaction и forced-failure rollback tests.
- Риск: 11th-pin replacement случайно удалит снимок.
  - Guard: swap меняет только pin metadata; before/after payload checksum одинаков.
- Риск: one-click unpin при 20 ordinary скроет удаление.
  - Guard: boundary dialog с exact candidate; Cancel — no-op.
- Риск: stale preview после нового Save/pin удалит другой набор.
  - Guard: exact candidate hash + drift abort + new preview.
- Риск: production code/schema drift и накопленная pending migration изменят rollout sequence.
  - Guard: повторный `origin/main`/server SHA/status, обязательный migration triage и ручные DB commands.
- Риск: backup 1,85-ГБ DB создаст I/O pressure.
  - Guard: maintenance window, disk preflight, WAL checkpoint/integrity receipt, offline size analysis.
- Риск: UI pin перегрузит строку сохранения.
  - Guard: маленькая icon button, без отдельной плашки, стабильная ширина строки, accessible label/focus.

Шаги отката:
- До production apply: выключить/не активировать policy; существующие rows остаются без изменений.
- При code regression: откатить frontend/backend commit; additive schema columns/indexes оставить совместимыми до отдельной миграции отката.
- При failed transaction: SQLite rollback, backup restore не требуется.
- После confirmed cleanup: восстановление возможно только из точного проверенного backup через отдельную manual `db:prod:restore` операцию и owner confirmation.

Подтверждение:
- [ ] Ожидает подтверждения реализации
- [x] Подтверждено пользователем
Подтвердил: владелец проекта
Подтверждено в: 2026-07-30, сообщением «план утверждаю — выполняй»

Отдельное подтверждение production cleanup:
- [x] Не получено
- Требуемая форма: `Подтверждаю очистку сохранений <hash>` после fresh preview и backup receipt.

Лог выполнения:
- [x] Начато: 2026-07-30
- [ ] Завершено: -

## Фактические результаты

### Автоматические проверки
- `npm run qa:contracts`: 107 PASS, 0 FAIL; migration zero-delete, rotation, pin swap, guarded unpin, operator drift/export/apply и route parity подтверждены.
- `npm test -- --run src/lib/api.savedStates.test.ts`: 3 PASS; Load возвращает payload, сохраняет backend error и отклоняет неполный success.
- `npm run qa:perf:critical`: 2 files / 3 tests PASS; `EXPLAIN QUERY PLAN` использует оба retention index.
- Финальный `npm run task:qa:agent -- --preview-mode restart`: lint/typecheck/build PASS; 157 test files / 944 tests PASS; isolated smoke 21 PASS, 5 skipped, 0 failed.

Ручные проверки:
- Проверка: read-only production inventory до создания плана.
  - Ожидалось: получить counts/schema/runtime без изменений данных.
  - Факт: production health PASS; 9 проектов, 140 снимков; schema без pin/retention; данные не изменялись.
- UI browser oracle:
  - Flow: Save/List/rotation, one-click pin/unpin, 11th-pin Cancel/Escape/replace, capacity-unpin Cancel/confirm, manual-delete Cancel, Load, Download, reload persistence и injected backend failure.
  - URL/base URL: `http://localhost:3372/gant`; backend `http://localhost:4372/api/health`.
  - Факт: PASS на desktop и 390x844; счётчики/feedback/accessible pin соответствуют contract.
  - Console/runtime errors: normal flow — 0; два известных `canonical-schedule` warnings. Error-path дал только ожидаемый injected HTTP 500 и показал точный UI `alert`.
  - Cleanup QA-сущностей: три exact QA-проекта удалены; read-back `remaining: 0`.

Codex applicability check:
- [x] Новые mandatory-правила не добавлялись; изменения `AGENTS.md`/`.memory-bank/*` не требуются.
- [x] Mandatory-правила только в `.cursorrules` не добавлялись.
- Итог: применимо только существующее product/data-safety governance; plan ему соответствует.

Изменённые файлы:
- `backend/package.json`
- `backend/src/db.js`
- `backend/src/routes/snapshots.js`
- `backend/src/saved-state-retention-cli.js`
- `backend/src/savedStateRetentionOperator.js`
- `backend/tests/contracts/db-migrations.test.mjs`
- `backend/tests/contracts/saved-state-retention-operator.test.mjs`
- `backend/tests/contracts/saved-state-retention.test.mjs`
- `backend/tests/contracts/saved-state-routes.test.mjs`
- `src/lib/api.ts`
- `src/lib/api.savedStates.test.ts`
- `src/app/page.tsx`
- `plans/2026-07-30-1048-saved-state-retention-20-10.md`
