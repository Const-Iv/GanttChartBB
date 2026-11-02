# Один результат: одна папка, несколько циклов публикации

Связанные исправления сохраняют основной разговор и папку. До публикации они входят в текущий цикл; после публикации перед новыми правками запускается отдельный цикл в той же папке. Новая папка нужна для независимого результата или явного запроса владельца, а не каждого найденного бага.

## Продолжение

В exact существующей managed task-папке, до новых правок:

```bash
npm run task:continue -- --title "Связанное исправление" --preflight-json
npm run task:continue -- --title "Связанное исправление"
```

Preflight не создаёт цикл и не переключает Git. Обычный вызов создаёт отдельные taskId, `codex/*` branch, QA/state/history/artifacts, сохраняя worktreePath и workspaceId первоначальной папки. Команда не открывает чат, не создаёт worktree, не устанавливает зависимости, не публикует, не запускает приложение и не выполняет cleanup. После неё используются обычные QA/finish gates; process-only работа не требует frontend/backend preview.

Старый `task:finish:core -- --continue-published` больше не сбрасывает прошлые доказательства и всегда останавливается с указанием `task:continue`. Если после публикации уже есть новые правки, сохранить их и разобрать recovery: автоматические stash/reset/delete и ручное reopening JSON запрещены.

## Доказательства и восстановление

- Первый legacy task без workspaceId считается первым циклом без миграции старого JSON. Новые task:start сохраняют workspaceId и cycleNumber=1.
- Продолжение требует clean exact опубликованный task tip, clean canonical main того же repo с `main == origin/main`, native passing task/main QA и ordered `QA_REUSE|QA_CHECKPOINT|QA_ATTEMPT -> COMMIT_PUSH -> MERGE_MAIN -> PUSH_MAIN`. SHA и snapshot evidence сверяются по native полям. Отсутствующий в обычном Gantt publish `MAIN_VERIFY` не подменяется выдуманным доказательством.
- После разрешения конфликта допустим native путь `COMMIT_PUSH(original) -> TASK_CONFLICT_PREPARED -> QA -> TASK_CONFLICT_RESOLVED(resolved) -> MERGE_MAIN -> PUSH_MAIN`. Проверяются точные SHA исходной задачи, main и результата, повторный QA и ancestry; исторические события не переписываются.
- No-change/artifact-only, abandoned, legacy reset/reconciliation, pending operational artifacts и incomplete publication не продолжаются автоматически.
- Immutable `codex-task-pipeline/cycles/<previousTaskId>.json` связывает raw bytes прежнего state, raw строки только его history, SHA-256/mode артефактов и точное начальное состояние следующего цикла. Native operational artifact hashes отдельно проверяются по SHA-1. Receipt/state создаются atomic no-overwrite; исторические данные не переписываются.
- History seal сохраняет точные bytes и окончания строк, включая whitespace/CRLF/final-newline. `CYCLE_START` обязан быть единственным и первым event нового task с exact identity/branch/base/workspace/previous/cycle fields и receipt digest. Перенос этого event на чужой taskId с прежним digest тоже блокируется. Symlink в lock/state/receipt и любом lifecycle-owned родительском каталоге отклоняется до чтения/записи, без перехода по ссылке или её удаления.
- Workspace lock сериализует QA, finish/cleanup, merge, operational capture/migration, abandonment, reconciliation и continuation. Continuation использует также общий main-publish lock. Живой/неизвестный владелец не вытесняется по возрасту; умерший владелец восстанавливается через отдельный exact recovery claim.
- После сбоя повторить ту же команду с `--task-id <previousTaskId>`. Receipt фиксирует исходный main SHA; его advancement не подменяет базу retry. Повтор после успешного перехода возвращает тот же next taskId, пока этот цикл остаётся текущим.
- Новые edits, mismatch state/history/artifacts, ignored collision, unknown identity/lock или незавершённый переход блокируют мутацию без удаления данных. Lifecycle lock защищает repository commands, не произвольные сторонние Git/редактор процессы.
- Git inventory читается полностью с буфером до 64 МиБ, как в snapshot helper: обычный список зависимостей больше 1 МиБ не должен ломать continuation. Ошибка чтения или превышение лимита блокируют переход; усечение списка и отключение ignored-collision guard запрещены.
- Старый taskId не может менять историю/артефакты или удалять папку следующего цикла. Cleanup адресует только текущий цикл; контейнер определяется `workspaceId ?? taskId`. Все прежние QA, local-only backup, main-equivalence, runtime read-back и явный выбор удаления сохраняются. Исторические локальные ветки и remote refs автоматически не удаляются.

## Проверка

`scripts/workspace-cycles.test.ts`: пять исправлений/три публикации, preflight/retry, сбои receipt/state, main advancement, raw evidence drift, dirty edits, ignored collision, native proof, stale-id CLI guards и конкурирующие lock owners. Полный `npm run qa:agent` обязателен. Agent rubric: `eval-specs/workspace-cycles.md`; она не заменяет исполняемые проверки.
