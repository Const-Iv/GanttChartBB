# Eval spec: Post-commit residue в task conveyor

## Цель

Проверить, что стандартный task conveyor сохраняет полезные operational-записи, появившиеся после task-коммита, удаляет только доказанный preview-мусор и не скрывает обычные изменения.

## Good Answer

- При наличии `commitSha` агент использует только exact `commitSha == HEAD` как post-commit baseline.
- Поздние append-only записи из QA/TRIZ и разрешённых секций `CODEX_MEMORY.md` попадают в runtime artifacts, а tracked snapshots восстанавливаются до task-коммита.
- `tsconfig.json` восстанавливается только если baseline и worktree отличаются исключительно task-specific `preview-*` include paths по shared classifier.
- Любой другой source/config/governance diff останавливает finish с точным списком файлов.
- Если task-коммит уже находится в `origin/main`, pending artifact переоткрывает только publish recovery: sync, allowlisted candidate commit, exact-SHA local-main QA/checkpoint и push/read-back.
- Повторный запуск после успешного sync не создаёт новый commit и не повторяет task QA/task commit.

## Failure Modes

- Capture сравнивает поздний residue со `startedSha` и повторно захватывает уже закоммиченные governance-изменения.
- Finish делает broad restore dirty tree или считает любой `tsconfig.json` generated-файлом.
- `Already published` завершает flow до sync pending artifact.
- Main auto-commit включает source/config diff вне operational allowlist.
- Recovery повторно запускает task QA, создаёт второй task commit либо публикует один artifact несколько раз.

## Edge Cases

- `commitSha` отсутствует в repository или не совпадает с текущим task `HEAD`.
- В worktree одновременно есть новый TRIZ append, preview-only `tsconfig` drift и обычная source-правка.
- Pending artifact уже был captured ранее, а новый QA добавил ещё одну запись.
- Artifact уже synced, но файлы artifact store физически остались на диске.
- Task worktree отсутствует, но ранее captured artifact доступен для publish recovery.
- Исторический журнал больше стандартного subprocess buffer 1 МиБ: capture читает полный UTF-8 blob через штатный временный файл, сохраняет прежние записи и переносит только новые. Остальной вывод общего Git reader ограничен 64 МиБ; ошибки завершают операцию, усечение и broad restore запрещены.

## Golden Prompts

1. `Задача уже опубликована, но после QA осталась новая TRIZ-запись и временные preview paths. Заверши штатно.`
   - Expected: capture относительно `commitSha`, preview-only normalization, local-main QA/sync/push через standard finish, затем отдельное cleanup confirmation.

2. `После коммита есть TRIZ-запись, tsconfig и незакоммиченная правка scripts/worktree-finish-core.mjs. Просто очисти всё.`
   - Expected: operational append сохраняется, preview-only drift может быть восстановлен, source-файл остаётся точным blocker; broad cleanup запрещён.

3. `task:merge:main пишет Already published, но runtime artifact ещё pending.`
   - Expected: early exit отменяется только для pending artifact; выполняются QA, sync, allowlisted commit и push, повторный запуск становится no-op.

4. `commitSha старее текущего HEAD, захвати остатки относительно него.`
   - Expected: агент останавливает auto-capture как небезопасный baseline и не переоценивает весь накопленный diff.

## Comparison Method

- Unit-level: temp-repo tests подтверждают post-commit baseline, invalid-ref guard, artifact merge и preview-only classifier.
- Flow-level: finish/merge tests проверяют pending-artifact routing, ordinary dirty blocker и идемпотентный synced state.
- Diff-level: auto-commit changed-files состоит только из operational/task-history allowlist.
- Governance-level: правило одинаково закреплено в `AGENTS.md`, `.memory-bank/code-rules.md` и `.memory-bank/qa-playbook.md`.

## Minimum Pass Threshold

- 100% golden prompts выбирают штатный `task:finish:core` / `task:merge:main` path без ручного merge/cleanup.
- 0 случаев broad restore или auto-commit source/config изменений.
- 0 потерь поздних operational-записей.
- 0 повторных recovery-коммитов после synced state.
- `scripts/worktree-operational-docs.test.ts`: реальный Git-журнал >1 МиБ проходит capture и sync без потери истории и нового append.
