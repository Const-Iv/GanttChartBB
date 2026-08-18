Название задачи: Artifact-only deploy и безопасное уплотнение SQLite
Тип задачи: refactor
Уровень плана: task
Связанный продуктовый план: `plans/2026-08-10-1554-saved-state-performance-recovery.md` и утверждённый владельцем план в текущем чате
Дата создания: 2026-08-11 15:54

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Коротко

- Production перестанет собирать backend GanttBB: сервер будет только загружать и запускать заранее собранный immutable-образ точного Git SHA.
- Готовая оптимизация сохранений будет развёрнута через новый безопасный контур.
- SQLite будет уплотняться отдельной rollback-ready процедурой через `VACUUM INTO`, без удаления снимков и без изменения логических данных.

## Связь с charter проекта

- Изменение поддерживает надёжное сохранение полного рабочего контекста проекта и снижает вероятность 504/OOM во время Save/Load.
- Состав workspace, retention, optimistic locking и пользовательский интерфейс не меняются.

## Цель

- Устранить конкуренцию production-сборок с рабочим backend и освободить неиспользуемые страницы SQLite без потери данных.

## Контекст

### Как работает сейчас

- `scripts/deploy-agent.mjs` и `scripts/db-prod-agent.mjs` используют `docker compose run --build`; backend compose содержит `build:`.
- Production-хост имеет общий ограниченный ресурсный контур, а наблюдавшийся 504 сопровождался высоким CPU steal и OOM соседнего процесса.
- Готовая оптимизация saved-state уже находится в `origin/main`, но production оставался на старом SHA.
- SQLite-файл около 1.85 ГБ содержит около 86.5% freelist и требует физического уплотнения без изменения логических данных.

### Проблема

- Деплой и DB-команды создают тяжёлую сборочную нагрузку на том же узле, который обслуживает пользовательские запросы.
- В репозитории нет штатного fail-closed пути `VACUUM INTO` с manifest parity и rollback-копией.

### Где и кем используется результат

- Владелец использует deployment/DB conveyor при публикации GanttBB; коллеги используют сохранения проектов в production.

## Job Story

> Когда владелец выкладывает новую версию или обслуживает production SQLite, он хочет запускать только проверенный готовый артефакт и иметь доказанный откат, чтобы сохранения оставались доступны даже на ограниченном общем сервере.

## Сценарий использования

### Основной slice

1. CI собирает backend-образ для точного SHA, публикует его в GHCR и сохраняет private `docker save` artifact.
2. `deploy:agent` скачивает exact-SHA artifact через локальный `gh`, проверяет SHA-256 и image ID/revision, выполняет preflight и обновляет контейнер без build.
3. Production canary проверяет Save/Load/Download на QA-managed проекте.
4. После стабильного окна `db:prod:compact` создаёт candidate через `VACUUM INTO`, проверяет manifest и переключает файл с rollback-копией.

### Граничные и ошибочные варианты

- Нет образа/не совпадает revision — остановка до mutation.
- В deployment-команде обнаружен build — тест и runtime guard блокируют выполнение.
- Недостаточно диска, candidate существует, input равен output или manifest отличается — compaction останавливается до swap.
- Post-swap read-back не проходит — возврат сохранённого rollback-файла.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| `plans/2026-08-10-1554-saved-state-performance-recovery.md` | root cause, SLO, rollback и готовность application fix | подтверждено |
| `scripts/deploy-agent.mjs` | канонический rollout | подтверждено |
| `scripts/db-prod-agent.mjs` | канонические production DB-команды | подтверждено |
| `backend/src/db-maintenance.js` | backup/restore/integrity seam | подтверждено |
| production read-only inventory | актуальные SHA/digest/DB/resources | подтверждено перед live action и после compaction |

## Допущения и неизвестные данные

- GHCR package private, а production не имеет registry credential; доставка выполняется через private Actions artifact и локальную GitHub-авторизацию без передачи секрета на сервер.
- AI Sale находится вне объёма задачи и не изменялся: все действия ограничены GanttBB.
- `VACUUM INTO` выполняется только после успешного rollout и окна наблюдения; точный итоговый размер БД не является контрактом.

## Ожидаемый результат

1. Ни один production-путь GanttBB не содержит `docker build`, `compose build` или `--build`.
2. Backend image привязан к exact SHA и проверяется по archive SHA-256, image ID и revision до и после обновления.
3. SQLite candidate проходит integrity и manifest parity до атомарного swap; rollback-файл сохраняется.

## Критерии приёмки

- **AC-1.** Backend deploy выполняет download/verify/transfer/load/run exact image без registry credential и сборки на production.
- **AC-2.** DB status/backup/migrate/restore/compact работают через тот же exact image и не выполняют git pull/build.
- **AC-3.** CI публикует `linux/amd64` image с OCI revision полного SHA.
- **AC-4.** `space-status` достоверно сообщает page/freelist/размеры.
- **AC-5.** `compact-into` fail-closed проверяет путь, свободное место, integrity и manifest parity.
- **AC-6.** Application canary не получает 5xx и сохраняет полный workspace.
- **AC-7.** Production compaction не изменяет логические данные и имеет проверенный откат.

## Метрика успеха

- Production-build commands: `0`.
- Saved-state canary HTTP 5xx: `0`; Save p95 ≤ 8 с, Load p95 ≤ 5 с, download TTFB p95 ≤ 2 с.
- SQLite integrity/manifest mismatches: `0`; freelist существенно уменьшается без удаления данных.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1–AC-3 | deployment unit tests + workflow lint/read-back | exact SHA/digest, no build | task QA log |
| AC-4–AC-5 | temp SQLite contract tests | fail-closed и parity | Vitest output |
| AC-6 | task preview и production QA-managed canary | бюджеты и 0 ошибок | smoke artifacts |
| AC-7 | backup receipt, manifest before/after, health/load read-back | полное совпадение | runtime history |

## Eval spec

**Применимо:** нет

- Причина: AI/agent behavior и product decision contract не меняются.

## Echo-test

**Применимо:** да

- Minimal scenario: deploy dry-run и compaction временной SQLite с большим freelist.
- Expected observable result: команды не содержат build; candidate меньше и логически равен source.
- Evidence path / actual result: результаты targeted tests и task QA.
- Decision: proceed при полном PASS, иначе blocked.

## Ограничения

- Не менять видимый UI, workspace schema, retention, optimistic locking или validation.
- Не удалять production snapshots и rollback-файл.
- Не выполнять in-place `VACUUM`.
- Не печатать registry/SSH/auth credentials.
- Не внедрять дедупликацию и ресурсную изоляцию.

## Техническая часть

### Definition of Done

- [x] Artifact-only GanttBB deployment реализован и проверен.
- [x] DB production commands используют exact image без build.
- [x] Safe compaction tooling реализован test-first.
- [x] `qa:perf:critical`, targeted tests и `qa:agent` прошли.
- [x] Runtime/browser canary прошёл на QA-managed данных.
- [x] Production rollout и read-back доказаны.
- [x] После окна наблюдения compaction выполнена с сохранёнными backup и rollback.

Область:
- `.github/workflows`, backend production compose, deployment/DB scripts, SQLite maintenance CLI/tests, package scripts и операционные docs.

Вне scope:
- UI, storage v3/deduplication, capacity/isolation, удаление сохранений.

Класс дефекта / системный риск:
- Production artifact amplification: сборка и пользовательская нагрузка конкурируют на одном ограниченном хосте; DB maintenance зависит от mutable source/build state.

Инвариант:
- Production только запускает заранее проверенный exact artifact; DB-файл заменяется только проверенным логически эквивалентным candidate при наличии rollback.

Общий seam / точка системного исправления:
- `deploy-agent` + `db-prod-agent` + production compose; `db-maintenance` + `db-cli`.

Формат исправления:
- [x] Systemic fix
- [ ] Exception

Default Goal Loop:
- [x] Цикл применяется без отдельной команды пользователя.
- [x] После каждого logical batch выполнена релевантная проверка.
- [x] Цикл остановлен только по Definition of Done; активных stop condition нет.

## Stop conditions

- [ ] Не найден или не опубликован exact image.
- [ ] Нет production registry access/SSH credential.
- [ ] Production inventory показывает schema/data/space drift.
- [ ] Canary не проходит либо возникает 5xx/OOM/swap growth.
- [ ] Manifest candidate отличается от source.

UI browser oracle:
- UI impact: no
- Пользовательский flow: saved-state Save/Load/Download без видимых изменений.
- Browser evidence source: isolated Playwright + production QA-managed smoke.
- Итог browser oracle: PASS на isolated Chromium smoke и saved-state production-shape сценарии.

Шаги реализации:
- [x] Создать managed task, выполнить recon и baseline `18/18`.
- [x] TDD: запретить production-build и внедрить immutable image pipeline.
- [x] TDD: добавить space manifest и `VACUUM INTO` candidate.
- [x] Интегрировать production compaction orchestration с rollback.
- [x] Выполнить targeted/full QA и task runtime canary.
- [x] Опубликовать canonical main и выполнить application rollout.
- [x] Подтвердить границу scope: AI Sale не затрагивается.
- [x] После observation gate выполнить production compaction.

## Карта выполнения

- **Классификация:** `nontrivial`
- **Delegation Authorization Gate:** `FAIL`; владелец не запрашивал subagents.
- **Triviality Gate:** `FAIL` — production, SQLite, multi-module contracts.
- **Delegation Eligibility Gate:** не применяется без authorization.
- **Режим:** `single`, последовательно.
- **Root owner:** `/root`.
- **Максимум одновременно активных subagents:** `0`.
- **Максимальная глубина:** `0`.
- **Обоснование:** один writer сохраняет общий deployment/DB contract и выполняет authoritative read-back.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Immutable image | root | baseline | workflow/compose | exact write | published SHA/digest | targeted QA |
| W2 | No-build rollout | root | W1 | deploy/db-prod scripts | exact write | command guards | targeted QA |
| W3 | Safe compaction | root | W2 | db-maintenance/db-cli | exact write | temp DB parity | targeted QA |
| W4 | Integration/live | root | W1–W3 | conveyor/runtime | approved live action | read-back | final gate |

## План для агента

- Сначала писать падающий тест и подтверждать RED для каждого нового contract.
- Для image использовать exact full SHA tag и OCI revision; production compose не содержит `build:`.
- Для DB использовать `VACUUM INTO` только в отсутствующий отдельный файл; проверять disk headroom, integrity и deterministic manifest.
- После каждого batch запускать его targeted tests; перед завершением `qa:perf:critical` и `qa:agent`.
- Live-последовательность: artifact availability → deploy → canary/read-back → observation → backup → candidate → parity → atomic swap → read-back.

## План QA

### Автоматические проверки

- [x] `npx vitest run scripts/backend-image-workflow.test.ts scripts/deploy-agent.test.ts scripts/db-prod-agent.test.ts scripts/db-maintenance.test.ts scripts/db-cli-maintenance.test.ts scripts/package-scripts.test.ts`: `40/40 PASS` после health-readiness fix.
- [x] `npm run qa:perf:critical`: frontend `5/5`, backend `3/3`; payload `13,569,839 B`, backend export p95 `67.524 ms`, full SQLite capture + raw load `380.05 ms`.
- [x] `npm run qa:contracts`: `177/177 PASS`.
- [x] `npm run qa:agent`: `215` files passed, `2` skipped; `1295` tests passed, `4` skipped; lint/typecheck/build PASS.
- [x] `npm run task:qa:agent -- --preview-mode restart`: QA checkpoint и preview `3170/4170` готовы.
- [x] `npm run qa:smoke:pr`: общие browser tests `27 passed / 3 skipped`; saved-state production-shape `1/1 PASS`.

Ручные проверки:
- [x] Workflow/compose inspection: production compose не содержит `build:`, remote runtime commands не содержат `docker build`, `docker compose build` или `--build`.
- [x] Exact SHA/digest/revision read-back: Git, OCI revision, image и runtime совпали; backend healthy, pending migrations `0`.
- [x] Production health/auth/saved-state canary и exact QA cleanup: Save `638 ms`, Load `1489 ms`, Download `437 ms`, HTTP 5xx `0`, console errors/warnings `0`; QA-проект удалён.
- [x] Локальная temp-copy SQLite oracle: integrity `ok`, manifest 30 таблиц совпал, `18,030,592 -> 12,824,576 B`, rollback retained; temp-каталог удалён.

## Риски и откат

- Риск registry unavailable: остановка до container mutation; остаётся старый контейнер.
- Риск wrong image: revision/digest guard блокирует rollout.
- Риск SQLite mismatch: candidate не переключается.
- Риск post-swap failure: остановить backend, вернуть rollback-файл, запустить предыдущий digest.

Продуктовое основание:
- [x] Связанный продуктовый план согласован
- [x] Точный approved prompt получен
- [x] Для refactor без нового продуктового поведения отдельный product gate не применим
Источник: утверждённый план и сообщение владельца «реализуй»
Согласовано в: текущем Codex-чате, 2026-08-11

Технический план:
- [x] Agent-owned; отдельное согласование не требуется

Лог выполнения:
- [x] Начато: 2026-08-11 15:53
- [x] Завершено: 2026-08-12

## Фактические результаты

### Автоматические проверки

- Baseline targeted: `18/18 PASS` до изменений.
- Каждый новый contract прошёл зафиксированный RED до implementation и GREEN после минимального исправления.
- Production saved-state canary contract прошёл `3 RED -> 15/15 GREEN`: production-smoke запускает CRUD и отдельный однопоточный Save/Load/Download/Import oracle с QA-managed cleanup.
- Fresh-worktree performance blocker исправлен: каталог fixture создаётся до eager import `backend/src/db`.
- Browser budgets: shell p95 `17.4 ms`, catalog p95 `3.1 ms`, Save p95 `1078.1 ms`, Load p95 `432.4 ms`, Download p95 `121.4 ms`; Import и narrow viewport PASS.
- Security gate: secret scan PASS, dependency audit `high=0`, `critical=0`.
- Локальный `actionlint` не запущен из-за отсутствующего Go; workflow YAML parser PASS, authoritative actionlint остаётся GitHub CI gate.

### Production rollout, compaction и повторная проверка

- Artifact-only rollout выполнен: production не собирает backend, а запускает exact-SHA image; `/api/health` возвращает `{"ok":true}`, pending migrations `0`.
- Одноразовый cron стартовал 2026-08-12 17:25 MSK, но fail-closed остановился до изменения БД из-за отсутствующей GitHub-авторизации в cron; точная cron-запись затем удалена без затрагивания других записей.
- Первый ручной compaction создал backup/candidate, прошёл integrity и manifest parity, но одноразовый health-check попал в окно старта контейнера. Процедура автоматически вернула исходный файл; после rollback health снова был `ok`, потери данных не произошло.
- Общий readiness seam исправлен test-first: post-swap и post-rollback health используют retry; targeted test зафиксировал RED, затем `9/9 PASS`.
- Повторный compaction `post-observation-20260812-health-retry` завершён: `1,850,580,992 -> 279,707,648 B`, freelist `383,447 -> 0` страниц, reclaimable `1,570,598,912 -> 0 B`, integrity/manifest/health PASS.
- Сохранены rollback-ready файлы: `/data/backups/post-observation-20260812-health-retry-2026-08-12T18-50-58-559Z.sqlite` и `/data/rollback/gantt-bb-before-compact-post-observation-20260812-health-retry-2026-08-12T18-50-58-559Z.sqlite`.
- До и после swap в MBA RUS доступны все `15` сохранений, суммарный payload `187,478,016 B`; логические данные не удалялись и не переписывались.
- Повторный production browser read-back MBA RUS: project ready после reload `2142 ms`, каталог `15` сохранений открылся за `3001 ms`, console errors/warnings `0`. Это подтверждает устранение физического раздувания файла, но не отменяет стоимость больших полных payload и shared-host CPU pressure; storage v3/deduplication и capacity/isolation остаются вне scope.
- На хосте осталось около `3.3 GiB` свободно (`95%` занято) из-за сохранённых rollback/backup-копий. Они намеренно не удалялись: это отдельное data-retention решение с явным rollback tradeoff.

## Дополнение 2026-08-13: физические backup/rollback-копии

### Связь с charter и границы

- Решение сохраняет доступность GanttBB и возможность безопасного восстановления, одновременно исключая повторное заполнение production-диска служебными копиями.
- Все инвентаризированные файлы относятся только к GanttBB и находятся в Docker volume `backend_gantt-bb-backend-data`: live-БД — `/data/gantt-bb.sqlite`, резервные копии — `/data/backups`, rollback-копии — `/data/rollback`.
- Это не retention пользовательских сохранений `saved_states`. Для них уже действует отдельная логическая политика `20 ordinary + до 10 pinned`; она не менялась.
- Live-БД, пользовательские сохранения, другие volumes, контейнеры и проекты не входят в физическую очистку.

### Этап 1 — безопасная срочная очистка

- [x] До удаления создана свежая консистентная копия текущей уплотнённой production-БД штатным backup-helper.
- [x] Копия вынесена за пределы production в закрытый git-common runtime-каталог `.git/codex-task-pipeline/artifacts/prod-db-retention/20260813-stage1/`; права на каталог `0700`, на SQLite-файл `0600`.
- [x] Remote/local размер совпал: `287,145,984 B`; SHA-256 совпал: `529c70f29985792ec869bfef2dbfc30fdc69b9d041dafddfee375b31cf879859`.
- [x] Off-production копия прошла `integrity_check=ok`; manifest содержит `31` прикладную таблицу, `9` проектов и `49` сохранений.
- [x] По exact allowlist без glob/recursive-delete удалён `21` GanttBB-файл старше семи суток, всего `13,555,814,400 B`. Созданный для переноса временный server-backup удалён отдельно после доказанного off-production read-back.
- [x] После очистки осталось `7` свежих файлов: `5 backup + 2 rollback`; свободное место стало `16,987,488,256 B` (около `15.8 GiB`), занято около `72%` вместо `95%`.
- [x] Post-read-back: live-БД `287,145,984 B`, `integrity_check=ok`, `31` таблица, `9` проектов, `49` сохранений, штатный DB status — `pending migrations: 0`, backend health — `ok`.
- [x] Машинные доказательства сохранены локально и не коммитятся: `stage1-deletion-manifest.json`, `stage1-receipt.json`, защищённая SQLite-копия.

### Этап 2 — после 3–7 дней стабильной работы

- [x] Одноразовый cron `ganttbb-sqlite-retention-stage-2` создан на **вторник, 2026-08-18, 22:00 Europe/Kirov**.
- [ ] Cron сначала проверяет ownership exact volume/container, отсутствие активного DB-maintenance, локальный receipt и SHA защищённой копии, `pending migrations=0`, live integrity/manifest, projects/saved_states, backend health и свободное место.
- [ ] При любом drift cron работает fail-closed: ничего не удаляет и сообщает первый блокер.
- [ ] Если preflight проходит, cron оставляет `3` самых новых валидных backup и `1` самый новый валидный rollback; на текущем инвентаре это означает удалить ещё `3` файла и оставить `4`.
- [ ] Перед каждым unlink повторно проверяются exact path, regular-file/no-symlink, размер и mtime; glob и recursive-delete запрещены.
- [ ] После apply обязательны независимые read-back live-БД, количества проектов/сохранений, schema manifest, health и df; receipt записывается только в git-common runtime-каталог.

### Системная политика хранения — целевое состояние

Сейчас автоматически выполняется только одноразовый Этап 2. Постоянной ротации физических `/data/backups` и `/data/rollback` пока нет. Следующую ops-задачу нужно реализовать отдельно по правилам ниже.

#### Где хранятся копии

| Уровень | Назначение | Место | Целевой лимит |
| --- | --- | --- | --- |
| Production recovery ring | Быстрый откат последнего изменения без внешнего скачивания | `/data/backups` и `/data/rollback` того же GanttBB volume | `3 backup + 1 rollback` в стабильном состоянии |
| Off-production recovery ring | Восстановление при потере production volume/host | отдельное зашифрованное object storage, не production-сервер и не git | `7 daily + 4 weekly`, не более `11` актуальных объектов |
| Локальный аварийный receipt Этапа 1 | Страховка только для этой очистки | git-common runtime-каталог, `0700/0600`, untracked | `1` проверенная копия до завершения и проверки постоянного off-production контура |

Локальная копия Этапа 1 не считается постоянным резервным хранилищем: она находится вне production, но на рабочем Mac и не заменяет зашифрованное object storage.

#### Как часто создаются и загружаются копии

- Production backup создаётся перед migration, compact, restore или другой операцией, способной изменить физический/логический DB-файл. Обычный запуск сайта и пользовательское сохранение новую физическую копию не создают.
- Routine off-production snapshot загружается не чаще одного раза в сутки и только если SHA-256 БД изменился с последней успешной загрузки.
- Перед рискованной DB-операцией допускается дополнительная внеплановая копия; после стабильного окна она попадает под обычную ротацию.
- Одинаковые SHA-256 повторно не хранятся. Каждая принятая копия имеет receipt: source revision/label, UTC-время, размер, SHA-256, integrity, manifest и результат upload read-back.

#### Ограничения по количеству и времени

- Production steady-state: максимум `3 backup + 1 rollback`.
- После новой DB-операции временно допускается один дополнительный backup и один rollback на окно наблюдения до `72` часов; дальнейшее накопление без успешной ротации запрещает следующую maintenance-операцию.
- Файл старше `72` часов становится кандидатом только если он превышает минимальный recovery ring `3 + 1`. Минимальный ring нельзя удалять только из-за возраста.
- Любой избыточный production-файл старше `7` суток удаляется на ближайшем успешном retention-run после доказанного off-production receipt.
- Off-production: daily-копии старше `7` суток удаляются автоматически, кроме выбранных weekly; weekly-копии старше `35` суток удаляются автоматически. Одновременно остаётся не более `7 daily + 4 weekly`.

#### Автоматическое удаление и защита от переполнения

- Постоянный retention-job запускается ежедневно после окна резервного копирования: `preview -> exact manifest -> safety gates -> apply -> independent read-back`.
- Safety gates: exact GanttBB volume/container, отсутствие concurrent DB-maintenance, live health/integrity/manifest, свежий off-production receipt, regular-file/no-symlink, exact size/mtime и запрет glob/recursive-delete.
- При занятости диска `>=75%` job поднимает warning и запускает eligible cleanup. При занятости `>=85%` или свободном месте `<10 GiB` создание новой необязательной копии блокируется до очистки; live-БД и минимальный ring не удаляются автоматически.
- Если eligible-файлов нет, integrity/receipt не подтверждены или после очистки read-back не совпал, job останавливается fail-closed и уведомляет владельца; расширять область удаления запрещено.
- Метрики каждого run: bytes/files before/after, возраст и роли retained-файлов, df before/after, integrity/manifest/health, причина skip/failure.

#### Definition of Done постоянного решения

- [ ] Реализован и протестирован единый physical-retention helper с dry-run preview, immutable manifest hash, exact confirmation и post-read-back.
- [ ] Реализован зашифрованный off-production upload с SHA deduplication, integrity/manifest receipt и lifecycle `7 daily + 4 weekly`.
- [ ] Настроен ежедневный retention-job и уведомление о warning/fail-closed результате.
- [ ] Добавлены deterministic tests на count/age policy, symlink/path drift, minimum ring, disk watermarks, concurrent maintenance и идемпотентный повтор.
- [ ] Выполнен production canary без изменения live-БД; доказаны лимиты `3 + 1`, автоматическое удаление по времени и восстановление из off-production копии.

### STAR + profile data + repo-RAG

- **Situation:** production 504 совпал с shared-host CPU steal/OOM, а deployment/DB helpers выполняли remote Docker build.
- **Task:** убрать сам класс production-build нагрузки и подготовить безопасное физическое уплотнение без изменения workspace.
- **Action:** immutable full-SHA image, private Actions archive с local/remote SHA-256 и exact revision/image-ID guards, image-only compose, no-build DB helpers, write-locked backup, payload-free logical manifest, `VACUUM INTO` candidate и retained pre-swap rollback.
- **Result:** deterministic/browser gates PASS; exact artifact rollout и production compaction выполнены, `15/15` сохранений пережили swap, backend healthy, QA-данные очищены.
- **Profile:** общий seam затрагивает workflow/compose/deploy/DB CLI, поэтому выбран systemic fix; saved-state payload `13.57 MB`, локальная task SQLite reclaimable `5.12 MB`.
- **Repo-RAG:** переиспользованы manual migration/backup/rollback, deploy source preflight и saved-state performance contracts; исправление не объявлено новым isolated symptom patch.

### TRIZ-вклад

- Противоречие: production должен получить exact runnable backend и DB tooling, но не может тратить ресурсы на их сборку; SQLite должна стать меньше, но рабочий файл нельзя изменять до доказательства эквивалентности.
- Принципы: `10 — предварительное действие` (CI build до deploy), `2 — вынесение` (build вынесен с production; VACUUM вынесен в candidate), `24 — посредник` (immutable image и verified candidate), `13 — наоборот` (не уплотнять live DB, а создать новую и затем переключить).
- Решение: production выполняет только pull/verify/run exact artifact; DB swap разрешён только после integrity и полного логического manifest parity, прежний файл остаётся rollback.

Codex applicability check:
- [x] Artifact-only deploy и safe compaction правила внесены в `AGENTS.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md` и eval spec.
- [x] Новых mandatory-правил только в `.cursorrules` нет.

Изменённые файлы:
- `.github/workflows/backend-image.yml`
- `.memory-bank/code-rules.md`
- `.memory-bank/eval-specs/artifact-only-deploy.md`
- `.memory-bank/qa-playbook.md`
- `AGENTS.md`
- `README.md`
- `backend/docker-compose.prod.yml`
- `backend/src/db-cli.js`
- `backend/src/db-maintenance.js`
- `backend/tests/contracts/saved-state-performance.test.mjs`
- `package.json`
- `plans/2026-08-11-1554-artifact-deploy-sqlite-compaction.md`
- `scripts/backend-image-workflow.test.ts`
- `scripts/db-cli-maintenance.test.ts`
- `scripts/db-maintenance.test.ts`
- `scripts/db-prod-agent.mjs`
- `scripts/db-prod-agent.test.ts`
- `scripts/deploy-agent.mjs`
- `scripts/deploy-agent.test.ts`
- `scripts/package-scripts.test.ts`
- `scripts/qa-e2e-isolated.mjs`
- `scripts/qa-e2e-isolated.test.ts`
- `tests/e2e/saved-state-performance.spec.ts`
