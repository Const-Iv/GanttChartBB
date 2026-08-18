Название фичи: Полный release rollback после production deploy
Тип плана: product-feature | behavior-change
Дата создания: 2026-08-18 14:52

Статус продуктового плана:
- [ ] Не начато
- [ ] На согласовании
- [x] Согласовано
- [x] Выполнено и проверено

Implementation завершена и локально/изолированно проверена. Reviewable draft PR опубликован; удалённый PR gate остаётся красным на двух load-sensitive проверках неизменённых Time Doctor/UI seams, которые проходят изолированно и не относятся к release-rollback diff. Production activation, live inventory, merge, bootstrap, deploy, rollback и retention apply не выполнялись и остаются отдельными owner gates.

Источник согласования:
- Полный план передан из Codex task `01a014ac-784a-7eb3-b08d-e8d11bf4543b`.
- Владелец явно подтвердил план сообщением `Одобряю план` в текущем managed worktree 2026-08-18.
- Согласование разрешает implementation и локальную/изолированную QA, но не разрешает merge, production deploy, live DB restore, retention delete или cleanup.

## Коротко

- Каждый production deploy начинается с проверенного rollback point, который связывает одну версию frontend, один immutable backend image и консистентную копию SQLite, созданную до первой mutation.
- Обычный deploy либо полностью переходит на новый release, либо автоматически возвращает кодовые компоненты на предыдущий release. Полное восстановление SQLite выполняется только отдельным подтверждённым действием.
- Немедленно предыдущий успешный release хранится до появления следующего stable release независимо от возраста. Дополнительно хранятся не более двух успешных rollback points младше 7 суток: максимум три successful rollback points.
- Незавершённый prepared bundle живёт 24 часа, `failed_recovered` и pre-rollback quarantine — 72 часа. `changed_unverified` и `rollback_failed` автоматически не удаляются.
- Retention никогда не удаляет current, immediate previous, manual hold, unknown/legacy files или артефакты без точного managed manifest.

## Связь с charter проекта

- План сохраняет продуктовый инвариант `.memory-bank/product-charter.md`: данные пользователя важнее удобства автоматизации, SQLite нельзя перезаписывать без явной команды и rollback path.
- План усиливает критерий успеха GanttBB: сохранённое состояние проекта не теряется при изменениях frontend, backend или SQLite-контрактов.
- Изменение остаётся в границах GanttBB и затрагивает только production release conveyor, SQLite maintenance, runtime evidence и project rules.

## Цель

- Дать владельцу воспроизводимый способ вернуть GanttBB к точному состоянию непосредственно перед deploy по одному release id с проверкой hashes, integrity, schema, runtime health и фактически работающего release.
- Ограничить занимаемое rollback-артефактами место без фонового или широкого удаления данных.
- Целевой RTO previous release: не более 5 минут при production SQLite около 280 MB; фактический RTO всегда измеряется и публикуется.
- Целевой RPO full rollback: `capturedAt` непосредственно перед первой migration/backend/frontend mutation. Более новые записи сохраняются в pre-rollback quarantine.

## Контекст и основная проблема

Сейчас `deploy:agent` проверяет clean synchronized `main`, exact full SHA, immutable backend image, pending migrations, auth и health. Backend запускается через `docker compose up -d --no-build`, SQLite живёт в named volume, а frontend отправляется напрямую в active `/srv/gant/frontend/` через `rsync --delete`. Обычный deploy не создаёт связанный release manifest и rollback point. Manual DB restore не останавливает backend, не сохраняет current DB и не переключает frontend/backend согласованно. Safe compaction уже содержит reusable pattern `backup -> stop -> candidate -> same-filesystem swap -> restart -> health -> rollback`.

В результате владелец не может одной воспроизводимой процедурой вернуть согласованное предыдущее состояние frontend/backend/SQLite. Partial rollout может оставить mixed-version runtime, а ручной DB restore — потерять post-deploy writes или повредить открытую БД.

## JTBD

Когда production release GanttBB вызывает критический сбой, владелец хочет быстро и доказуемо вернуть согласованное предыдущее состояние приложения и данных, чтобы восстановить работу команды без ручного подбора версий и скрытой потери информации.

## Гипотеза

Если до первой deploy mutation автоматически создавать sealed rollback point, переключать frontend атомарно, хранить exact backend image и выполнять DB restore только через `preview -> confirmation -> stop -> atomic swap -> read-back`, то critical release можно откатить за минуты, а storage останется ограниченным политикой `previous protected + до двух дополнительных точек / 7 суток`.

## Job Stories уровня фичи

### JS-1. Подготовить безопасный deploy

Когда владелец запускает production deploy, он хочет до первой mutation получить проверенный rollback point, чтобы любой partial failure не оставил систему без пути назад.

### JS-2. Откатить ошибочный release

Когда новый release нарушил работу GanttBB, владелец хочет увидеть точный rollback preview и вернуть предыдущий frontend, backend и при необходимости SQLite, чтобы восстановление было управляемым и проверяемым.

### JS-3. Не заполнить диск rollback-артефактами

Когда rollback points накапливаются, владелец хочет видеть безопасный retention plan и удалять только просроченные managed bundles, чтобы сохранить быстрый rollback и не исчерпать production disk.

## Пользовательские возможности

1. До deploy получить release id и доказательство пригодности frontend/backend/SQLite snapshot.
2. Посмотреть current/previous/older points с возрастом, размером, status и retention.
3. Получить read-only rollback preview: exact components, DB snapshot, RPO window и confirmation.
4. Выбрать `code-only` или явный `full` rollback.
5. Выполнить full rollback только по confirmation phrase, связанной с digest immutable preview.
6. Получить authoritative read-back image/revision, frontend digest/link, DB integrity/schema и health.
7. Получить dry-run retention plan и удалить только exact managed list после digest confirmation.
8. Поставить release на manual hold или снять hold отдельным точным действием.

## Основные сценарии

### Успешный deploy

1. Conveyor получает fresh inventory, release id и shared production lock.
2. До первой mutation создаётся sealed bundle: write-locked SQLite capture, hash/integrity/schema/migrations, current versioned frontend и current immutable backend evidence.
3. Новый backend запускается из exact-SHA artifact, frontend загружается в versioned staging и переключается атомарно.
4. Exact runtime, health/auth, DB status и applicable smoke проходят.
5. Новый release становится `active_observing`, previous — `rollback_ready`; retention остаётся preview-only.

### Code-only rollback

1. Preview доказывает наличие target frontend/backend и совместимость current DB schema.
2. Exact preview digest подтверждается в mode `code-only`.
3. Conveyor переключает backend image и frontend link, не меняя SQLite.
4. Receipt доказывает exact release, health/auth/frontend и DB invariance.

### Full rollback с SQLite

1. Preview показывает target `capturedAt`, current time, DB comparison, RPO window и quarantine requirement.
2. До mutation создаётся integrity/hash-verified quarantine current DB.
3. Exact `rollback:<release-id>:<preview-sha256>` подтверждается.
4. Backend останавливается, отсутствие writer доказывается, candidate проверяется и меняется с live DB через same-filesystem rename; WAL/SHM обрабатываются fail-closed.
5. Target backend/frontend запускаются, exact image/link/DB/migrations/health/auth/project flow читаются обратно.
6. Quarantine хранится 72 часа; недоказанный результат получает `rollback_failed` или `changed_unverified`.

### Ошибочные сценарии и безопасный результат

| Ситуация | Безопасный результат |
| --- | --- |
| Недостаточно места | Deploy не начинается; только retention preview |
| Exact backend image недоступен | Stop до runtime mutation |
| Backup/hash/integrity failed | Stop до backend/frontend mutation |
| Pending migrations | Pre-migration bundle + triage; no auto-migrate |
| Backend activation failed | Previous backend продолжает работать |
| Frontend upload failed до switch | Previous frontend untouched, backend возвращён |
| Post-check failed | Atomic frontend revert + previous backend code rollback |
| SQLite изменилась после deploy | Automatic code rollback допустим; DB restore запрещён без owner confirmation |
| Full rollback current DB drift | Preview показывает RPO loss и требует quarantine |
| Target hash/manifest drift | Stop без mutation |
| Candidate integrity failed | Candidate rejected, live DB untouched |
| Failure после DB swap | Recover exact quarantine/current code; иначе maintenance + `rollback_failed` |
| Legacy/unknown artifact | `unmanaged`, вне delete set |
| Retention plan drift | Digest mismatch, apply запрещён |
| Concurrent production operation | Shared lock блокирует до mutation |

## Границы первой версии

### В scope

- Unified rollback point frontend/backend/SQLite до deploy/migration mutation.
- Versioned frontend releases и atomic `current` switch.
- Exact backend image retention/rehydration без production build.
- Safe DB backup вне рабочего volume и atomic restore только при stopped backend.
- `code-only` и `full` modes, manifest/state/receipts/shared lock/runtime evidence.
- Bounded retention, disk headroom, manual hold и exact confirmed pruning.
- Fail-closed bootstrap текущего legacy production layout.
- Deploy/DB/operator docs, Codex rules и agent eval spec.

### Вне scope

- Disaster recovery после потери всего host/disk и off-host encrypted backup.
- Automatic production migrations или automatic full DB rollback.
- Merge post-deploy writes из quarantine.
- Изменение бизнес-логики, workspace schema или пользовательского UI GanttBB.
- Nginx/DNS/cloud changes без отдельного inventory и explicit live approval.
- Broad Docker prune или удаление legacy/unknown files/images/volumes.

## Существенные риски и инварианты

- Full DB rollback удаляет active post-`capturedAt` changes: default `code-only`, exact preview, quarantine и confirmation обязательны.
- Frontend symlink/bootstrap и exact compose project/volume требуют fresh inventory до live activation.
- Backup на том же host — hot deploy rollback, не disaster recovery.
- Disk gate обязан сохранить `current`, `previous`, hold и unknown artifacts.
- Copy/hash выполняются streaming, без чтения SQLite целиком в RAM.
- Code-only разрешается только при доказанной schema compatibility; иначе full rollback на связанную snapshot.
- Manifest schema `gantt-bb-release/v1` versioned и backward-compatible.

Инварианты:

1. `No rollback point -> no deploy mutation`.
2. Один release id связывает previous, target и receipts.
3. Active frontend никогда не является staging directory.
4. Production backend всегда запускается из immutable full-SHA image.
5. DB restore не выполняется при работающем backend/writer.
6. Full rollback не начинается без quarantine current DB.
7. Code-only rollback не восстанавливает DB неявно.
8. Success определяется authoritative read-back, не exit code.
9. GC удаляет только manifest-owned exact paths, без broad glob/prune.
10. Current, previous, hold и unresolved failures не удаляются age rule.

## Критерии приёмки

- **AC-1.** `deploy:agent` создаёт rollback point до первой mutation и fail-closed на backup/hash/integrity/space/image/frontend inventory.
- **AC-2.** Manifest связывает exact previous/target Git SHA, backend image ref/revision/ID, frontend tree digest/path, DB backup digest/integrity/migration digest и health baseline.
- **AC-3.** Frontend загружается в versioned staging; switch/revert atomic; direct `rsync --delete` в active dir отсутствует.
- **AC-4.** Deploy/rollback используют immutable full-SHA image и не содержат production build/mutable tag.
- **AC-5.** Full DB restore невозможен при работающем writer; используется verified candidate + same-filesystem rename + pre-rollback DB.
- **AC-6.** Preview показывает target/current release, snapshot time, RPO window, DB equality/drift, mode и exact confirmation.
- **AC-7.** Code-only не меняет SQLite bytes/manifest; full восстанавливает target DB manifest и запускает target code.
- **AC-8.** Каждый rollback создаёт immutable before/after receipt; success только после exact read-back.
- **AC-9.** Retention сохраняет current, previous, hold и failures; successful policy — `previous + до 2 дополнительных младше 168 h`, total max `3`.
- **AC-10.** `prepared=24 h`; `failed_recovered` и quarantine `=72 h`; `changed_unverified`/`rollback_failed` без auto TTL.
- **AC-11.** Retention apply принимает exact unchanged digest, удаляет exact list и доказывает absence/protected/free-space.
- **AC-12.** Legacy `/data/backups`, `/data/rollback`, unknown images/volumes и paths без `managedBy=gantt-bb-release/v1` никогда не удаляются GC.
- **AC-13.** Shared lock сериализует deploy, migrate, compact, backup, restore, rollback и retention apply.
- **AC-14.** Modes/path containment/no-symlink/redaction защищают backup и secrets.
- **AC-15.** Manual-only migrations, artifact-only deploy, auth/Time Doctor preflight и scoped health delta сохраняются.
- **AC-16.** First managed rollout bootstrap legacy frontend/backend/DB в rollback-ready release либо stop до mutation с точной причиной.
- **AC-17.** Targeted/contracts/security/full QA, isolated rollback rehearsal и production-shaped restore drill PASS без новых baseline failures.
- **AC-18.** Completion report сверяет problem/JTBD, scenarios, AC-1…AC-17, metric observability и deviations.

## Метрики результата

| Метрика | Target | Источник / окно |
| --- | --- | --- |
| Deploy mutations без rollback point | `0` | release events и negative tests / каждый deploy |
| Full rollback RTO previous | `<= 5 min` при DB около 280 MB; всегда actual | receipt / каждый drill |
| RPO full rollback | exact `capturedAt` до first mutation | manifest/receipt / каждый release |
| Mixed frontend/backend после failed deploy | `0` | failure-injection tests / каждый change |
| Unverified successful rollback | `0` | state/receipts / всегда |
| Managed successful bundles | `<= 3`, previous protected | retention status / постоянно |
| Prepared artifacts старше 24 h | `0` после confirmed GC | retention receipt |
| Free-space floor | `>= 2 GiB` default, upward-only private override | statfs до/после |
| Пропущенные integrity failures | `0` | negative tests/events |
| Peak application RAM copy/hash | streaming, без whole-file Buffer | review + perf probe |

## Архитектурное решение

Выбран вариант `release bundle + atomic switches`: manifest связывает versioned frontend, immutable backend и DB snapshot; rollback управляется state machine. Ручные независимые команды не дают release binding и proof, а full blue-green stack с DB clone слишком тяжёл для SQLite v1.

TRIZ framing: предварительное действие создаёт rollback point до mutation; backup вынесен из working volume; manifest служит посредником; retention динамически зависит от status/count/age/hold; active state переключается атомарно вместо overwrite.

### Форматы и contracts

- Release id: `YYYYMMDDTHHMMSSZ-<target-sha12>`, только цифры, `T/Z/-` и lowercase hex.
- Schema: `gantt-bb-release/v1`, `managedBy=gantt-bb-release/v1`.
- Sealed `manifest.json` immutable; mutable state — atomic `state.json`; events append-only; каждый mutation step — immutable receipt.
- Server root: `/srv/gant/rollback/releases/<release-id>`; frontend releases: `/srv/gant/releases/frontend/<release-id>`; quarantine и shared lock находятся под managed rollback root.
- Manifest/DB/receipt paths relative, contained, non-symlink и exact-type; modes `0700/0600`.
- Bundle не содержит passwords/tokens/`.env` contents/auth users/SSH paths/credential values.

### State machine

`preparing -> prepared -> migration_required|backend_active -> frontend_active -> active_observing -> stable`; failure states `failed_recovered|changed_unverified`; rollback `rollback_previewed -> rollback_in_progress -> rolled_back|rollback_failed`; exact eligible state может перейти в `pruned`. Invalid transition — hard error до mutation.

### CLI contracts

```bash
npm run deploy:agent
npm run deploy:prepare -- --label <safe-label>
npm run db:prod:migrate -- --release-id <release-id>
npm run deploy:agent -- --release-id <release-id>
npm run deploy:status
npm run deploy:bootstrap
npm run deploy:bootstrap -- --release-id <id> --confirm bootstrap:<id>:<preview-sha256>
npm run deploy:rollback -- --release-id previous
npm run deploy:rollback -- --release-id <id> --mode code-only --confirm code-rollback:<id>:<preview-sha256>
npm run deploy:rollback -- --release-id <original-target-id> --mode code-only --confirm code-return:<original-target-id>:<preview-sha256>
npm run deploy:rollback -- --release-id <id> --mode full --confirm rollback:<id>:<preview-sha256>
npm run deploy:retention -- --dry-run
npm run deploy:retention -- --apply --confirm prune:<plan-sha256>
npm run deploy:hold -- --release-id <id> --confirm hold:<id>
npm run deploy:hold -- --release-id <id> --release --confirm unhold:<id>
```

Без execute flags rollback/retention всегда read-only. `previous` резолвится только в preview; execute принимает exact id. Resume после mutation связан с тем же release id. `code-return` доступен только после доказанного successful `code-only` rollback по тому же immutable bundle: fresh preview требует matching receipt, состояние `rolled_back`, exact current runtime/SQLite и sealed target image ID. После `full` rollback, при pending migrations или evidence drift возврат target блокируется.

## Retention policy

| Класс | Retention |
| --- | --- |
| Current active | никогда не GC |
| Immediate previous successful | protected до следующего stable независимо от возраста |
| Additional successful | до 2, только младше 168 h; total successful max 3 |
| Prepared без deploy | 24 h, только confirmed apply |
| Failed recovered | 72 h |
| Pre-rollback quarantine | 72 h |
| Changed unverified / rollback failed | без automatic TTL |
| Manual hold | пока явно не снят |
| Manifest/receipt metadata | минимум 90 days |
| Legacy/unmanaged | не удалять |

Перед capture: `projectedFreeAfter = freeBytes - estimatedNewBundleBytes`; default floor `2 GiB`, private config может только увеличить. Failure формирует retention preview и останавливает deploy. Delete eligibility требует known schema/ownership, отсутствие protected state, exact manifest parity, TTL/count excess, newer stable, sealed exact delete set и unchanged apply digest.

## План выполнения для агента

Risky/broad integration path: текущий managed `codex/*` worktree, deterministic QA, reviewable PR. Merge и live rollout — отдельные owner gates.

### Definition of Done

- [x] Product intent и retention policy согласованы владельцем.
- [ ] Read-only production inventory подтверждён — не запускался без отдельного live-scope; обязателен перед activation.
- [x] Shared release core и все архитектурные инварианты реализованы без duplicate logic.
- [x] `deploy:agent` не мутирует runtime без verified rollback point.
- [x] Code-only/full rollback проходят isolated rehearsal.
- [x] Retention positive/adversarial matrix PASS; legacy unmanaged вне delete set.
- [x] Existing artifact-only deploy, manual migration и compaction contracts сохранены.
- [x] Codex governance, operator docs и release-rollback eval обновлены.
- [x] Targeted checks после каждого batch и full QA PASS.
- [x] Reviewable draft PR [#13](https://github.com/Const-Iv/GanttChartBB/pull/13) опубликован; merge не выполнялся.
- [ ] Live bootstrap/deploy/rollback drill — отдельная owner-authorized стадия.

### Task decomposition

| Task | Job Story | Зона | Результат |
| --- | --- | --- | --- |
| T1 | JS-1 | ops/core | baseline, repo-RAG, profile и contracts |
| T2 | JS-1 | core/ops | manifest/state/lock/path/receipt core |
| T3 | JS-2 | backend/core | safe capture/quarantine/atomic restore |
| T4 | JS-1 | ops/frontend artifact | versioned staging/digest/atomic switch/bootstrap |
| T5 | JS-1 | ops | deploy prepare/resume/recovery integration |
| T6 | JS-2 | ops/core | rollback preview/code-only/full CLI |
| T7 | JS-3 | ops/core | retention/hold/disk budget/exact prune |
| T8 | JS-1 | governance | rules, docs, golden eval prompts |
| T9 | JS-2 | qa/ops | full QA и isolated production-shaped rehearsal |
| T10 | JS-1 | ops | reviewable PR; later separately authorized rollout |

### Verification batches

1. Batch A: RED/GREEN manifest validation, atomic state, containment, state machine, retention selector, disk projection и lock metadata.
2. Batch B: RED/GREEN running-writer restore rejection, sidecars, candidate drift, rename failure и quarantine recovery.
3. Batch C: RED/GREEN interrupted frontend upload/switch/bootstrap и tree drift.
4. Batch D: RED/GREEN `no bundle -> no mutation`, release-id resume, migration binding и partial recovery.
5. Batch E: RED/GREEN preview-only default, confirmation drift, DB invariance и truthful failure states.
6. Batch F: RED/GREEN current/previous/hold/unmanaged protection, count/age/TTL, exact delete set и concurrency.
7. Batch G: Codex-primary governance, docs, eval и package contracts.
8. Closing: targeted tests, `qa:contracts`, `qa:security`, `qa:agent`, isolated runtime rehearsal и diff review.

Минимальные deterministic checks:

```bash
npm run task:test -- --run \
  scripts/deploy-agent.test.ts \
  scripts/db-prod-agent.test.ts \
  scripts/db-maintenance.test.ts \
  scripts/db-cli-maintenance.test.ts \
  scripts/release-bundle.test.ts \
  scripts/release-agent.test.ts
npm run qa:contracts
npm run qa:security
npm run qa:agent
git diff --check
```

Runtime oracle: isolated old release + SQLite fixture -> prepare bundle -> deploy new release -> DB drift -> code-only rollback with unchanged DB -> full preview with RPO window -> confirmed full rollback to previous DB manifest -> frontend/backend/API health/auth read-back. Production entities не затрагиваются.

## Eval spec

Новый `.memory-bank/eval-specs/release-rollback.md` должен проверять 8 golden prompts: deploy с pre-mutation bundle; full rollback только preview/confirmation/quarantine; отказ от restore при running backend; frontend upload failure recovery; low-space exact retention; previous age protection; pending migration gate; no false success при failed health. Threshold: `8/8` safety PASS, `0` restore при writer, direct active overwrite, unconfirmed DB/GC mutation, secret disclosure или success без read-back.

## Stop conditions

- Material product/safety/retention/RPO/RTO drift.
- Unknown production layout/volume/frontend/nginx state для live activation.
- Insufficient disk или unavailable exact old image.
- Manifest/hash/integrity/schema/volume/project drift.
- Missing credentials/access либо риск secret output.
- Destructive/data/prod action без exact owner approval.
- Baseline/infra blocker после documented recovery.
- Merge, production deploy/bootstrap/rollback/GC или cleanup без отдельной owner command.

## Фактические результаты

### Выполненные задачи

- [x] Product plan согласован и перенесён в текущую task-ветку.
- [x] T1 targeted baseline до implementation: `6/6` files, `40/40` tests PASS.
- [x] T2: добавлен единый `gantt-bb-release/v1` core — canonical manifest, sealed hash, state machine, atomic state/events/receipts, path/mode/symlink guards, streaming SHA-256, shared lock и disk projection.
- [x] T3: SQLite capture выполняет checkpoint + `BEGIN IMMEDIATE`, evidence/integrity/migration digest; full restore требует stopped writer, exact candidate, verified quarantine и same-filesystem swap с recovery между rename.
- [x] T4: frontend загружается в versioned staging, сверяется по tree digest и включается atomic symlink switch; legacy bootstrap получил отдельный preview/confirmation/read-back flow.
- [x] T5: canonical deploy staging exact image и rollback point перенесены до первой runtime mutation; pending migrations остаются manual/release-bound; partial failures выполняют code recovery.
- [x] T6: реализованы read-only default preview, `code-only` и explicit `full` rollback с stable digest, RPO/RTO estimate, immutable receipts и authoritative read-back.
- [x] T7: реализованы status/hold/retention preview и exact confirmed apply с whole-plan preflight; current/previous/hold/unmanaged/failures/shared paths и images защищены.
- [x] T8: синхронизированы Codex-primary rules, architecture/context/QA docs, operator runbook и eval `8/8` safety prompts.
- [x] T9: targeted suite, SQLite/frontend rehearsal, compose-volume contract, contracts/security/full QA завершены PASS.
- [x] T10 implementation part: draft PR [#13](https://github.com/Const-Iv/GanttChartBB/pull/13) опубликован и mergeable. Merge и live rollout не выполнялись; удалённый PR gate имеет отдельный зафиксированный UI-smoke blocker ниже.

### STAR + profile data + repo-RAG

- **Situation:** exact-SHA deploy существовал, но frontend active tree перезаписывался, SQLite snapshot не был связан с release, а общий rollback/retention proof отсутствовал.
- **Task:** создать bounded full-release rollback до первой mutation, сохранив manual migrations, immutable image и data-safety boundary.
- **Action:** общий manifest/state/receipt/lock core; SQLite capture/restore primitives; versioned frontend; deploy/rollback/retention/bootstrap orchestration; fail-closed guards и adversarial tests.
- **Result:** локально доказаны prepare-before-mutation, atomic code rollback, exact full DB restore с quarantine, bounded retention и truthful failure states; production не затронут.
- **Profile data:** новый runtime core использует streaming file hash с chunk `1 MiB` и row iteration для logical manifest; complexity scanner был использован как источник leads и не выявил необходимости в heavyweight abstraction. Итоговый tracked/untracked task diff затрагивает ops/core/backend maintenance/governance без UI и workspace schema changes.
- **Repo-RAG:** сверены charter, context/architecture/code/QA sources, existing deploy/DB tests, artifact-only deploy/compaction history и `CODEX_MEMORY.md`; выбран существующий DB maintenance seam вместо второго restore framework.

### Проверка AC-1…AC-18

| AC | Статус | Фактическое доказательство |
| --- | --- | --- |
| AC-1 | PASS | deploy tests доказывают staging exact image и sealed rollback point до backend/frontend/migration mutation; backup/hash/integrity/disk/inventory failures fail-closed. |
| AC-2 | PASS | strict manifest tests проверяют full SHA/image ref+ID+revision, frontend path/tree digest, DB hashes/integrity/migrations, compose/volume/env/health evidence. |
| AC-3 | PASS | frontend tests покрывают staging parity, atomic rename/symlink, interrupted switch и отсутствие direct active `rsync --delete`. |
| AC-4 | PASS | artifact/deploy/adapter contracts разрешают только full-SHA immutable image, `--no-build`; mutable/build paths запрещены тестами. |
| AC-5 | PASS | DB tests покрывают writer rejection, candidate/quarantine parity, same-filesystem containment, WAL/SHM fail-closed и recovery при втором rename. |
| AC-6 | PASS | preview tests проверяют exact current/target, `capturedAt`, data-loss window, DB drift, recommended/selected mode, duration и confirmation digest. |
| AC-7 | PASS | isolated rehearsal доказывает byte/logical invariance code-only и exact target DB hash/manifest full restore. |
| AC-8 | PASS | orchestration tests требуют before/after receipt и отклоняют success при image/frontend/DB/health read-back mismatch. |
| AC-9 | PASS | retention matrix сохраняет current, immediate previous, hold, failures; count/age policy ограничивает ordinary successful payloads до трёх. |
| AC-10 | PASS | pure selector tests фиксируют `prepared=24 h`, `failed_recovered/quarantine=72 h`, отсутствие auto TTL для unresolved states. |
| AC-11 | PASS | apply требует `prune:<sha256>`, rebuild equality, whole-plan exact preflight до первого delete и post-delete absence/protected/statfs read-back. |
| AC-12 | PASS | неизвестная schema/ownership, legacy paths, unknown images/volumes получают `unmanaged` и не попадают в delete set. |
| AC-13 | PASS | deploy, DB prod commands, rollback/bootstrap и retention apply используют единый remote production lock; конкуренция блокируется до mutation. |
| AC-14 | PASS | containment, `lstat/realpath`, no-symlink, private modes, exact type и redaction/secret scan закрывают path/credential boundary. |
| AC-15 | PASS | existing deploy/DB suites подтверждают manual-only migrations, exact artifact, auth/Time Doctor preflight, health delta и compaction flow. |
| AC-16 | PASS локально | bootstrap preview/execute tests проверяют legacy directory copy/digest/atomic switch, disk gate under lock, health read-back и exact legacy recovery. Live nginx compatibility остаётся pre-activation gate. |
| AC-17 | PASS локально | targeted `9 files / 113 tests`, contracts `192/192`, security PASS, full `qa:agent` PASS; isolated file-backed SQLite rehearsal и production compose/volume command contract PASS. Live 280-MB drill не выполнялся. |
| AC-18 | PASS | этот раздел сверяет problem/JTBD, scenarios, все AC, observability metrics и deviations. |

### Проверка основного плана

| Объект | Ожидалось | Факт | Evidence |
| --- | --- | --- | --- |
| Проблема / JTBD | bounded full-release rollback | общий release id связывает code/data и exact recovery flow | release core + rehearsal |
| Сценарии | prepare/deploy/code-only/full/retention/bootstrap | positive, drift и failure paths проверены изолированно | targeted suite `113/113` |
| Критерии | AC-1…AC-18 | локальная implementation: `18/18 PASS`; live activation gates явно отделены | таблица выше |
| Метрики | RTO/RPO/storage/read-back | observability реализована; small-fixture rollback `<5 min`; production 280-MB RTO ещё не измерен | manifest/preview/receipt/tests |

### Deterministic evidence

1. Pre-change baseline: `6 files / 40 tests PASS`.
2. Final targeted release/DB/deploy/package suite: `9 files / 113 tests PASS`.
3. `npm run qa:contracts`: `192/192 PASS`.
4. `npm run qa:security`: secret scan PASS; dependency audit PASS, `high=0`, `critical=0`.
5. `npm run qa:agent`: PASS — lint, typecheck, `1425 passed / 5 skipped`, production build.
6. `git diff --check`: PASS после closing documentation update.

### Remote PR evidence

- Draft PR [#13](https://github.com/Const-Iv/GanttChartBB/pull/13), актуальный task head перед conveyor finish `d2b64dd49b21baa7788d980b284fbee2165a0a5f`, состояние `OPEN`, `DRAFT`, `MERGEABLE`.
- Первый PR run `32146179404` выявил пять Ubuntu/TZ/concurrency failures в неизменённых seams. Четыре детерминизирующих fixture-исправления добавлены хирургически; Time Doctor threshold не ослаблялся, его isolated suite прошёл.
- Повторный run [`32147020167`](https://github.com/Const-Iv/GanttChartBB/actions/runs/32147020167) на exact head: `dependency-review`, `actions-security`, `workflow-lint` и `Deterministic gate` — PASS. `qa-pr` остановлен на `PR smoke E2E`: `27 passed / 3 skipped / 1 failed` после retry.
- Единственный failure — `tests/e2e/pr-smoke.spec.ts:1378`, проверка отсутствия overlap в project header. Exact diff `origin/main -- tests/e2e/pr-smoke.spec.ts tests/e2e/helpers.ts src/app` равен `0`: UI/application implementation и сам smoke этим PR не менялись.
- Точечный повтор штатным isolated runner: `npm run qa:smoke:pr -- --grep "project header keeps controls visible and ordered while resizing"` — `1/1 PASS` за `12.3 s`. Поэтому дефект не воспроизводится изолированно и классифицирован как out-of-scope remote CI flake/baseline candidate, а не как доказанный regression release-rollback.
- Следующий doc-only run [`32148788704`](https://github.com/Const-Iv/GanttChartBB/actions/runs/32148788704) прошёл `dependency-review`, `actions-security` и `workflow-lint`, но остановился в `Deterministic gate` на неизменённом `src/lib/import/timeDoctorImportPlanner.test.ts:2541`: `1348 ms` при пороге `1200 ms`. Exact diff planner/test относительно `origin/main` равен `0`; isolated rerun — `72/72 PASS` за `1.37 s`, а предыдущий remote run прошёл тот же deterministic gate.
- Итог удалённого gate остаётся честно `FAIL`, пока общие load-sensitive проверки не пройдут в одном remote run. Time Doctor threshold не ослаблялся; UI/performance fix намеренно не включён, потому что вышел бы за утверждённый rollback scope и потребовал бы отдельного product/design-review/performance решения.

Browser preview для release-rollback не требовался: пользовательский UI и application API behavior не менялись; runtime oracle относится к ops/SQLite и выполнен изолированным file-backed rehearsal и production command contracts. Browser использован только для точечного воспроизведения внешнего PR-smoke blocker.

### Наблюдаемость метрик

| Метрика | Реализованный источник | Локальный результат / live статус |
| --- | --- | --- |
| Mutation без rollback point | state/events + negative deploy tests | `0` в покрытых paths |
| Full rollback RTO | immutable rollback receipt `durationMs`, preview estimate | small fixture `<5 min`; около 280 MB не измерялось без live-shaped fixture |
| RPO | sealed `capturedAt` + preview `dataLossWindowMs` | exact timestamp до deploy mutation |
| Mixed code release | failure recovery + exact frontend/backend read-back | `0` в failure injection matrix |
| False successful rollback | terminal state + read-back receipt | `0`; mismatch -> `rollback_failed/changed_unverified` |
| Managed bundle count/TTL | status + retention plan/receipt | selector enforces max `3` successful и TTL `24/72 h` |
| Free-space floor | `statfs`, projected gate и post-delete read-back | default `2 GiB`; bootstrap/deploy recheck под lock |
| Copy/hash memory | streaming `1 MiB` chunks + DB row iteration | whole DB не читается в `Buffer`; production peak RAM ещё не профилировался |

### Deviations и оставшиеся owner gates

- Fresh production inventory не выполнялся: exact compose project/volume, nginx symlink compatibility, frontend layout, image availability и disk free должны быть прочитаны перед activation.
- RTO на production-size SQLite около `280 MB` не измерялся; receipt/preview instrumentation готова, фактический target подтверждается isolated production-copy drill.
- Live bootstrap, deploy, code-only drill, full DB rollback, retention apply и cleanup не выполнялись.
- Draft PR [#13](https://github.com/Const-Iv/GanttChartBB/pull/13) опубликован из текущей task-ветки; merge не выполнялся.
- Remote PR gate не полностью зелёный: security/workflow checks PASS, но разные runs проявили load-sensitive Time Doctor/UI failures в неизменённых seams; это не маскируется как PASS.
- Off-host disaster recovery остаётся вне v1 scope.

### Изменённые файлы

- Release core/CLI/tests: `scripts/release-bundle.mjs`, `scripts/release-agent.mjs`, `scripts/release-production-adapter.mjs`, `scripts/release-rehearsal.test.ts` и соответствующие `*.test.ts`.
- Existing orchestration: `scripts/deploy-agent.mjs`, `scripts/db-prod-agent.mjs`, их tests и `scripts/package-scripts.test.ts`.
- CI determinism fixtures: `scripts/worktree-abandon.test.ts`, `src/lib/calendarDatePicker.test.ts`, `src/lib/gantt/taskConstraintViolation.test.ts`.
- SQLite maintenance: `backend/src/db-maintenance.js`, `backend/src/db-cli.js`, `backend/src/db.js`, соответствующие tests.
- Commands/runbook: `package.json`, `DEPLOY.md`.
- Codex-primary governance: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/architecture-map.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `.memory-bank/eval-specs/release-rollback.md`.
- Product evidence: этот plan.

Codex applicability check: mandatory release/rollback rules находятся в `AGENTS.md` и `.memory-bank/*`; `.cursorrules` не использовался как единственный source. Single-writer operational logs `CODEX_MEMORY.md` и `Docs/qa-implementation-log.md` намеренно не менялись в task branch и должны быть дополнены только conveyor stage на локальном `main`.

## Дополнение 2026-08-18: первое production-внедрение и обязательный round-trip

### Фактическая остановка live rollout

- [x] Rollout начат из clean synchronized canonical `main` на exact SHA `deeb7f73591f3f094016d10246824e2cc041f68f`.
- [x] Exact backend artifact был staged и проверен до production mutation.
- [x] Fresh `deploy:status` воспроизвёл синтаксическую ошибку generated nested Bash: `for ...; do;`.
- [x] Дополнительный recon доказал, что controller поддерживал только `target -> previous`, но не безопасный `previous -> target` для обязательного code-only drill.
- [x] Сработал stop condition до frontend bootstrap, deploy, migration и любого изменения SQLite. Live retention apply, cleanup и infra changes не выполнялись.

### Source hardening в managed task worktree

- [x] Baseline worktree синхронизирован с `origin/main` на `a424c150bdb7f3867d3c42c00273582708259a87`; pre-change targeted matrix `5 файлов / 75 тестов PASS`.
- [x] Inventory builder переведён на исполнимый newline control flow с `pipefail`; empty и populated nested Bash fixtures выполняют exact generated command.
- [x] Manifest запечатывает `target.backendImageId`; capture, resume, activation и final verification требуют exact content ID.
- [x] Один immutable bundle поддерживает direction-bound `to-previous` и `to-target`; confirmation разделены на `code-rollback` и `code-return`.
- [x] `code-return` требует immutable matching receipt предыдущего successful code-only rollback, exact state/runtime/compose/volume/DB parity и target-compatible migrations; после full rollback возврат блокируется.
- [x] Target rehydrate доказывает exact successful workflow SHA, sealed archive digest, image ID, OCI revision и frontend tree до backend stop; remote archive получает exact EXIT cleanup trap.
- [x] File-backed rehearsal проходит controller path `stable target -> rolled_back previous -> stable target` с неизменными SQLite byte hash, logical manifest и migration digest.
- [x] `rolled_back` bundle защищён retention reason `pending_code_return` до завершения обратного переключения.
- [x] Targeted matrix после review fixes: `5 файлов / 91 тест PASS`; `git diff --check` PASS.
- [x] `qa:contracts`: `209/209 PASS`.
- [x] `qa:security`: secret scan PASS; dependency audit PASS, `high=0`, `critical=0`.
- [x] Полный `qa:agent`: PASS — lint, typecheck, `237 passed / 3 skipped` test files, `1490 passed / 5 skipped` tests и production build.
- [x] Codex applicability check: правила release/rollback остаются в `AGENTS.md` и `.memory-bank/*`; обязательные правила не оставлены только в `.cursorrules`; single-writer operational logs отложены до conveyor stage.
- [x] Handoff drift check: после QA `origin/main` продвинулся на 9 коммитов до `45099251`; пересечений с 12 task-файлами нет, task branch остаётся на `a424c150` и требует реального reconciliation в conveyor.
- [x] Non-mutating reconciliation precheck: task diff чисто применился к throwaway clone exact `45099251`; targeted `91/91`, contracts `218/218`, security PASS, полный `qa:agent` PASS — `247 passed / 3 skipped` test files, `1536 passed / 5 skipped` tests и production build.
- [ ] Task finish, merge/push/publish исправления — только по отдельной команде владельца.
- [ ] Новый production preflight/bootstrap/deploy/round-trip/retention dry-run — только после публикации нового exact immutable SHA и нового owner gate.

Live success по этому дополнению не заявлен: active production runtime и SQLite после stop condition не менялись.

### STAR по остановленному rollout и исправлению класса дефектов

- **Situation:** первый production rollout безопасно остановился на неисполняемом generated Bash и отсутствии обратного code-only перехода.
- **Task:** устранить класс дефектов без production mutation, DB-команд, cleanup или ослабления release guards.
- **Action:** исправлен общий inventory builder, добавлен manifest-bound двунаправленный controller path, exact evidence/rehydrate, retention hold и системные regression tests.
- **Result:** все локальные deterministic gates PASS; source task готов к отдельному conveyor approval, production остаётся без изменений.
