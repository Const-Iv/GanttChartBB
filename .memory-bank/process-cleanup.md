# Очистка GanttBB через внешний исполнитель

Связь с [charter](product-charter.md): сохраняем SQLite и принятый результат задачи, проверяем конвейер до удаления папки.

Canonical finish-profile объявляет `processCleanup.version=1` и `node scripts/worktree-process-cleanup.mjs`. Профиль остаётся `runtime/test`, с exact required `backend/data/gantt-bb.sqlite` и существующими pre/post scripts. Маршрут доступен после публикации адаптера и профиля в clean canonical main. Локальный candidate не является опубликованной возможностью.

## Использование

Установленный `worktree-cleanup/scripts/cleanup-runner.mjs` и его shared verifier должны находиться вне source. Адаптер разрешает verifier из установленного skill в Codex home (`CODEX_HOME` либо `~/.codex`), `skills/worktree-cleanup/scripts/process-release.mjs`; missing capability блокирует работу. Starter core не копируется в GanttBB.

1. Зафиксировать exact source и разрешение владельца. Вызвать внешний runner с `--source-worktree <absolute-source> --preview`. Показать папку, последствия, digest и путь результата. При blocked не предлагать удаление.
2. Отдельным вызовом выполнить `--source-worktree <same-source> --confirm <digest>`. Runner передаёт исполнение наружу и освобождает только доказанные процессы.
3. Читать `--status <absolute-result.json>` с явным shell cwd canonical main. После исчезновения source default cwd исходной задачи непригоден. Повтор status не запускает cleanup.

Полный список чатов, архивирование и новый чат не требуются. Исторические задачи могут ссылаться на удалённую папку; это не доказывает архивирования или отсутствия процессов.

## Native контракт

Адаптер принимает absolute `--source-worktree`, одну операцию `--preflight-json|--confirm-delete` и не более одного `--process-preview|--process-release`. Preview proof не разрешает delete. Release проверяется shared verifier: binding, producer, expiry, digest, живой внешний runner и свежие process scans.

Readiness содержит `repository.checks`, `processChecks`, `blockers`, `deleteEligible`, `disposition`. Во время preview нет записи task state/history, backup или удаления; временный context среды хранится вне source и убирается после проверки. `task:cleanup` без выбора возвращает structured readiness, а без capability — blocker. Обычный `task:cleanup --cleanup 1` при configured adapter останавливается до изменения state и направляет к внешнему runner. Старые explicit successor/recovery entrypoints сохраняют прежние guards; они не являются автоматическим fallback при ошибке адаптера. Новый adapter принимает normally published pending cycle; terminal/recovery state требует отдельного read-back, без автоматического reopening.

Проверки: current cycle и native QA/commit/merge/publish history; clean source/main и Git registration; task-blob equivalence либо прежний sealed composed proof; read-only remote parity; SHA-256 manifests/locks и версии установленных packages; shared local-only inventory; canonical SQLite fingerprint и native pre-cleanup script; shared process proof. Отсутствующие optional npm packages допустимы по lock policy, несовпадающая установленная версия блокирует cleanup.

Confirm сравнивает native repository evidence с sealed preview, повторяет readiness под workspace/lifecycle locks. Backup и удаление используют существующие функции GanttBB. Перед удалением повторяются process, Git, remote и data guards. Unknown ignored/private files, SQLite WAL/SHM без declared policy, drift, survivor и неизвестный outcome блокируют дальнейшие действия. Нельзя менять runtime на process-only, выбирать legacy fallback или произвольно обновлять digest.

Удаляется только выбранный local worktree, его ветка и пустой managed container. Посторонние соседние файлы в контейнере блокируют preview; разрешённая существующим конвейером metadata проверяется по digest перед удалением. Глобальный prune, ручное fallback-удаление исчезнувшей регистрации и sweep других контейнеров отключены. Remote refs читаются через `ls-remote`, без fetch. После удаления проверяются processes, backup digest, Git/filesystem absence, remote parity и native post-cleanup script. PASS фиксируется после post guards.

Native receipt: Git-common `codex-task-pipeline/artifacts/<taskId>/process-cleanup-result.json`. Внешний terminal result: Git-common `codex-process-cleanup/<digest>/result.json`. Started/ready не равны passed. При частичном сбое читать оба результата и native state/history; не повторять delete автоматически.

## Проверка и ограничения

`scripts/worktree-process-cleanup.test.ts` требует установленный внешний skill и запускает настоящий runner на disposable Git/SQLite fixtures. Зависимости доступны через общий read-only путь. Pre/post hooks в transport fixture проверяют тестовую SQLite: это проверка контракта, а не работающего приложения. Реальный GanttBB verifier сохраняет проверки canonical source, присутствия SQLite и API contracts; не запускает и не переносит production runtime.

Targeted: `npm run task:test -- --run scripts/worktree-process-cleanup.test.ts scripts/worktree-finish-core.test.ts scripts/worktree-local-only-inventory.test.ts scripts/workspace-cycles.test.ts`. Затем полный `npm run qa:agent`. Scripts-only UI/browser preview неприменим. [Eval](eval-specs/process-cleanup.md) отделяет контракт от повторяемого agent behavior.
