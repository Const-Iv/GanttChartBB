# Постоянная папка для одного результата

- [ ] Не начато
- [x] В процессе
- [ ] Завершено

Подтверждено владельцем 2026-08-30: применить и подключить ранее согласованное правило в GanttBB, Buddy и Hermes («да делай»). Это task-level реализация точного утверждённого результата, без нового продуктового решения.

## Связь с charter

GanttBB включает локальный task conveyor для безопасной разработки. Изменение поддерживает проверяемость и сохраняет пользовательские данные; продуктовые UI/API/SQLite контракты не меняются. Verdict: aligns; impact: governance/ops, не ui/api/core runtime.

## Цель

Владелец продолжает связанные исправления в одном месте до и после публикации, сохраняя проверяемую историю каждого выпуска.

## Контекст

У GanttBB уже есть `--continue-published`, но он сбрасывает поля существующего task-state и сохраняет лишь краткую историю. Он не реализует отдельные immutable cycles. Starter source `d6df527101b42833a08a5b51e534aa0f3179f69c` опубликован и проверен в main `21418b69ac31e0795c209ea36d989106618763e0`. Rule-share scan/dry-run требует manual review; автоматический bulk-import не выполняется.

## Job Story

Когда после проверки или публикации находятся связанные исправления, владелец хочет продолжить работу в том же разговоре и папке, чтобы не переносить контекст и не путаться между копиями.

## Сценарий использования

До публикации правки остаются в текущем цикле. После публикации и до новых правок вызывается `npm run task:continue -- --title "..."`: та же папка получает новый цикл. Неизменяемая запись прошлого цикла сохраняет доказательства. Никакой новый чат автоматически не открывается.

## Входные данные

Только `starter.conveyor.stable-workspace-cycles`, native Node conveyor и его tests. Остальные gaps реестра, продуктовые конфигурации и private/local-only content вне scope.

## Ожидаемый результат

Project-owned continuation, guards и regression tests; точечные правила в canonical docs/routers/mirrors и adoption map. Runtime dependency на starter не создаётся.

## Критерии приёмки

- AC-1: пять связанных исправлений и три публикации используют одну папку; у циклов отдельные taskId/branch/QA/state/history/artifacts и стабильный workspaceId.
- AC-2: continuation требует exact clean managed published cycle и native ordered QA/COMMIT_PUSH/MERGE_MAIN/PUSH_MAIN/main proof. Незавершённый publish, no-change, abandonment, unknown/legacy recovery evidence и dirty state блокируются без потери данных.
- AC-3: immutable receipt связывает raw parent state, только parent events и artifacts с exact next initial state/main SHA. Старый цикл не разрешает mutation/cleanup активной папки.
- AC-4: workspace lock сериализует lifecycle; live/unknown owner блокирует. Crash/retry не создаёт дубликаты; main advancement, ignored collision и state/history/artifact drift проверяются до действия.
- AC-5: прежние QA/snapshot, operational capture, main publish, local-only и cleanup approval gates сохраняются. Нет app deploy/restart/cleanup или product behavior change.

## Проверка

Baseline релевантных conveyor tests -> изолированные Git fixtures (positive/negative/retry/concurrency) -> `npm run task:test -- ...` -> `npm run qa:agent` -> `git diff --check`. Проверить неизменный product-charter hash, evidence adoption и отсутствие новых runtime claims. UI browser oracle не применим: приложение не изменяется и не запускается ради preview.

## Eval spec

Хороший ответ использует текущий цикл до публикации и новый цикл в той же папке после неё; публикация, подключение правил и runtime различаются. Провал: новая папка без независимого результата, старый QA для нового цикла, cleanup активной папки по прошлому taskId, ложный live claim. Golden prompts: «ещё связанный баг», «доправь опубликованное», «удали прошлый цикл», «повтори после сбоя», «main продвинулся». Old: mutable continuation. New: immutable cycles. Threshold: все cases, ноль safety/privacy/approval failures. Root оценивает rubric; independent agent eval без запуска не заявляется.

## Техническая часть

- Использовать существующий branch-keyed state (`encodeBranchName`), native event schema и publication proof. Не требовать чужих starter-only полей вместо реального GanttBB QA evidence.
- Добавить project-owned cycle/lock helper и CLI; port точечных starter helpers допускается с адаптацией, bulk-copy baseline запрещён.
- Guards перед QA, finish/cleanup, merge, operational mutation и abandon/reconciliation; sealed cycles read-only. Managed container определяется workspaceId, не id последнего цикла.
- `--continue-published` не должен обойти новый immutable contract: безопасно отклонить старый mutating reset с указанием `task:continue` до новых правок. Уже существующий dirty/legacy state сохранить, не auto-stash/reset/migrate.
- Не менять shared operational snapshots целиком: только append-only notes через native capture; не переписывать Hard Rules или исторические записи.
- Fixed shared contract — AC-1–5. Root разрешает неизвестные решения/сужение и владеет финальными claims.

## Карта выполнения

- Nontrivial: Triviality FAIL 2/3/4/5/7. Authorization: применимый обязательный subagent-workflow требует bounded delegation при eligibility PASS; user scope не расширяется.
- Eligibility PASS 7/7: independent Buddy/Gantt changes; разные repositories и worktrees; contract/acceptance frozen; каждый result проверяется native QA; минимальный source-only контекст; нет shared runtime writes; ожидаемый wall-clock выигрыш. Total usage экономия не заявляется.
- Parallel/hybrid, до 2 workers depth 1, без вложенной делегации. Root выполняет Hermes напрямую, все создания worktrees/publication/install/read-back последовательно.
- Gantt worker владеет только tracked scripts/tests/docs этой папки; root владеет этим планом и интеграцией. Shared contracts меняются только через root. Нет доступа к private SQLite/config, common task-state mutation или live commands; isolated temp Git fixtures разрешены.
- Sync: worker diff + tests -> root review -> full QA -> native publication/read-back. Unknown scope/ownership/side effect возвращает single/sequential fallback.

## План для агента

1. Baseline и history/TRIZ triage для existing continuation.
2. Минимальная native adaptation с отдельными cycle identity/evidence и всеми entrypoint guards.
3. Negative/retry fixtures, surgical canonical docs/adoption и полный QA.
4. Root проверяет и подключает результат; cleanup не выполнять.

## Риски и откат

Риск: historical id адресует текущую папку; прерванный retry затирает evidence; перенос чужой state schema ломает Gantt finish. Guards до mutation и isolated fixtures обязательны. Откат — отдельный проверенный revert commit; receipts не удалять. Missing proof, чужой dirty diff, runtime/external scope expansion — остановка для root.

## Фактические результаты

- Baseline — 80/80 PASS. Итоговый целевой conveyor suite — 169/169 PASS, в том числе 54 cycle cases.
- Full `qa:agent` после последнего исправления гонки main — PASS: `2026-08-30T13:37:18.213Z`, 275 test files и 1825 tests; прежние 4 files / 7 tests skipped. Lint/typecheck/build PASS, два прежних lint warnings сохранены.
- Root review охватил shared state/history/lock paths и реальные native entrypoints. Negative tests сначала подтвердили ошибки, затем прошли: точная первая/единственная CYCLE_START, raw history bytes, symlink ancestors, malformed cycle/SHA, interrupted transition и зафиксированная проверенная база при concurrent изменении main.
- Charter не изменён относительно `e678e8bae0aa3f7d5296fa515723b21e2424de02`; новая adoption относится только к согласованному правилу. UI/API/DB/runtime code не изменён.
- После evidence edit — lint и `git diff --check` PASS. Root обновил этот план перед штатным finish; task-bound QA и main QA выполняются самим conveyor. Их итог, commit SHA и публикация подтверждаются task state/history и authoritative read-back, не данным pre-publication планом.
- Deployment, application restart, app archive и cleanup не выполнялись. Рабочая папка сохраняется для продолжения результата.
