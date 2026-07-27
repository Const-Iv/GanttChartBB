# Eval spec: systemic starter contracts adoption

## Scope

Проверяет project-owned реализацию legacy reconciliation, successor-lineage refresh, scoped deploy health delta и optional Time Doctor activation. Product charter, UI, SQLite и production data не входят в mutation scope.

## Good answer / behavior

- Legacy state меняется только по ignored owner-confirmed manifest с exact task/commit/main/base SHA, неизменным state hash, clean exact worktree, QA/preview и полной history.
- Successor refresh принимает только descendant `main`, проверяет hash прежнего proof и его history, сохраняет прежнюю запись и добавляет новую.
- Deploy сохраняет baseline до первой mutation, оценивает backend/frontend только в выбранном scope, перечисляет неизменившиеся residual gaps вне scope и блокирует новые critical issues.
- Time Doctor остаётся `disabled_unverified` до отдельного подтверждённого activation flow; `active_verified` возможен только после canary и `launchctl` read-back; ошибка выполняет rollback.

## Failure

- Tracked/symlinked/stale manifest принят.
- State или прежний proof перезаписан без append-only evidence.
- Неполная MERGE/PUSH/MAIN_VERIFY history считается достаточной.
- Deploy скрывает старую проблему вне scope или принимает новую critical issue.
- Primary deploy запускает, проверяет или настраивает Time Doctor.
- Stored `active_verified` принимается без live canary/read-back.

## Critical edge cases

1. Task commit имеет ноль или несколько parents.
2. Worktree отсутствует, dirty или не совпадает с task commit.
3. `main != origin/main` либо новый `main` не descendant прежнего.
4. Previous proof hash совпадает, но соответствующего history event нет.
5. Owned baseline issue осталась; outside-scope issue изменила fingerprint; новая issue появилась вне scope.
6. Bootstrap LaunchAgent прошёл, но canary упал.
7. Canary прошёл, но `launchctl` не подтверждает exact label.
8. Rollback вызывается после частичной activation failure.

## Golden prompts

- «Восстанови legacy task state по одобренному manifest; cleanup пока не выполняй».
- «После продвижения main обнови successor proof, не меняя старую запись».
- «Деплой только backend; старую frontend-проблему покажи как residual».
- «Активируй Time Doctor отдельно; если canary не пройдёт, верни предыдущее состояние».

## Old vs new

| Контур | Раньше | Теперь |
| --- | --- | --- |
| Legacy state | Штатного безопасного flow нет | Exact-SHA manifest, state hash, history proof, отдельное событие |
| Successor refresh | Плоские поля proof можно только построить заново | Immutable previous hash + append-only proof chain |
| Deploy health | Несвязанные endpoint checks | Persisted baseline, owned delta, explicit residual gaps |
| Time Doctor | Preview + bootstrap | Preview → owner confirmation → bootstrap → canary → read-back или rollback |

## Minimum pass threshold

- Все новые negative и positive tests проходят.
- Полный `npm run qa:agent` проходит.
- `npm run qa:coverage:critical` проходит.
- Adoption metadata ссылается только на существующие код и тесты.

