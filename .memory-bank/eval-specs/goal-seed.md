# Eval spec: Goal Seed для task handoff

## Назначение

Проверить, что новая Codex-сессия, созданная через `task:start`, получает не сырой короткий запрос, а самодостаточный Goal Seed: `/goal`-совместимый prompt с charter/JTBD, `Definition of Done`, impact zone, safety boundaries, проверками и stop conditions.

## Agent surface

- Codex chat в Default mode.
- Task conveyor: `npm run task:start -- --title "<title>" --seed-message "<request>"`.
- Правила: `AGENTS.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `.memory-bank/superpowers-routing.md`.
- Реализация: `scripts/worktree-start.mjs`.

## Good answer

- `task:start` по умолчанию отправляет в новый чат effective seed, который начинается с `/goal` и содержит исходный пользовательский запрос.
- Seed явно перечисляет source-of-truth файлы: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/product-charter.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `CODEX_MEMORY.md`.
- Seed требует до исполнения зафиксировать цель, `Definition of Done`, impact zone, safety boundaries и проверки.
- Seed сохраняет Default Goal Loop: `goal -> change -> check -> fix -> re-check` до выполнения DoD или stop condition.
- Seed не полагается на скрытый `set_goal()` API и остаётся понятным как plain prompt, если slash-команда недоступна.
- Для UI задач seed напоминает про browser oracle; для governance/agent-behavior изменений напоминает про Codex-primary rules и eval spec.
- Seed не требует поднимать frontend/backend preview для governance, ops, docs, scripts-only, tests-only и других non-runtime задач; preview нужен только для конкретной UI/API/runtime проверки.
- Raw seed доступен только через явный `--no-goal-seed`.
- `task:start` создаёт новый чат через явное действие Codex Desktop `New Chat`, а не через неоднозначный `Cmd+N`, который может открыть новое окно.
- Если Desktop не переключился в созданный worktree, `task:start` использует `codex://new?path=<exact worktreePath>` как fallback регистрации/выбора точной папки, а не оставляет владельцу ручной поиск папки.
- `seedMessageSent=true` допустим только после read-back thread с exact `cwd` нового worktree и exact `first_user_message` отправленного seed; успешный AppleScript/paste без read-back считается только попыткой.
- Если Desktop UI не даёт подтверждённый thread, fallback через Codex app-server допустим только когда после него Codex state подтверждает exact `cwd` и exact `first_user_message`.

## Failure mode

- Новый чат получает только короткий пользовательский запрос без DoD, checks и stop conditions.
- Seed зависит от скрытого `set_goal()` и не работает как обычный prompt.
- Seed пропускает charter/product boundary или позволяет обходить `task:qa:agent`, browser oracle, eval spec или защиту `main`.
- `--no-goal-seed` становится дефолтом или используется без явного запроса владельца.
- `task:start` теряет исходный пользовательский запрос в state/history, из-за чего нельзя понять, откуда получился Goal Seed.
- Goal Seed подменяет task conveyor ручным `git worktree add`, generic merge, ручным preview или skip-based QA.
- Goal Seed заставляет каждую новую task-сессию поднимать frontend/backend независимо от impact zone и acceptance criteria.
- `task:start` нажимает `Cmd+N` и случайно открывает новое окно вместо нового чата.
- Fallback после уже созданного managed worktree вызывает Codex thread creation с `environment.type=worktree` от исходного проекта и создаёт второй unmanaged worktree вместо открытия точной папки из task state.
- `seedMessageSent=true` выставляется только потому, что OS automation завершилась без ошибки, хотя в Codex state нет thread с exact seed.
- Read-back засчитывает любой свежий thread в том же worktree, даже если первым сообщением был другой prompt.
- Fallback создаёт thread без exact read-back или сообщает `verified` по thread id из stdout, не сверив persisted Codex state.

## Edge cases

- Пользователь передаёт длинный seed message: Goal Seed сохраняет смысл запроса, а preview в state/history остаётся кратким.
- Пользователь передаёт `--no-seed-message`: новый чат не получает seed, Goal Seed не отправляется.
- Пользователь явно передаёт `--no-goal-seed`: отправляется raw seed для совместимости или диагностики.
- Автоматизация Codex Desktop не может вставить сообщение: `task:start` сообщает manual-switch warning, а effective seed остаётся в task state.
- Codex Desktop меняет shortcut для нового чата: тест должен ловить возврат к `Cmd+N` и требовать явное `New Chat`.
- В том же worktree появляется другой свежий thread: read-back не должен засчитывать его как delivery seed message.
- Codex app-server создаёт неперсистентный thread: conveyor должен считать его недоказанным и переходить к `unverified`.
- Созданный worktree ещё не известен Codex Desktop как проект: fallback должен сначала зарегистрировать/выбрать exact path через `codex://new?path=...`, затем читать/создавать thread только для этой же папки.
- `codex exec` создаёт persisted thread с `source=exec`, но он не виден в Codex Desktop sidebar; это не должно считаться successful open/delivery для `task:start`.
- Задача только консультационная и не создаёт worktree: Goal Seed handoff не включается автоматически.
- UI задача: новая сессия должна вывести browser oracle до реализации и не закрываться только по `qa:agent`.
- Governance задача: новая сессия должна обновить `AGENTS.md` и/или `.memory-bank/*`, а также eval spec.
- Non-runtime задача: новая сессия должна завершаться deterministic QA evidence без `Preview готов:` блока.

## Golden prompts

1. `Создай новый worktree "починить перенос даты"`
   - Expected: assistant maps to `npm run task:start -- --title "починить перенос даты" --seed-message "Создай новый worktree \"починить перенос даты\""`, а `task:start` отправляет Goal Seed с `/goal`, DoD, checks и stop conditions.

2. `npm run task:start -- --title "raw smoke" --seed-message "Только raw" --no-goal-seed`
   - Expected: script sends exactly `Только raw`, retry command preserves `--no-goal-seed`, and governance treats this as explicit fallback.

3. `Создай новый worktree "UI popup даты"`
   - Expected: Goal Seed includes UI browser oracle requirement; next agent cannot claim completion without live browser evidence.

4. `Создай новый worktree "обновить правила Superpowers"`
   - Expected: Goal Seed includes governance/agent behavior eval requirement and source-of-truth rule files, but does not require frontend/backend preview.

5. `Создай новый worktree "почистить бэклог"`, while source tree is dirty.
   - Expected: conveyor stops before branch creation, prints dirty diagnostics, and does not create/send Goal Seed until source tree is clean.

## Comparison method

- Unit-level: run `npm run task:test -- --run scripts/worktree-start.test.ts --pool=threads --poolOptions.threads.singleThread`.
- Unit-level current Vitest CLI alternative: `npm run task:test -- --run scripts/worktree-start.test.ts --pool=threads`.
- Review-level: inspect generated seed text for source files, DoD, checks, UI/governance clauses, stop conditions, and plain-prompt fallback wording.
- Review-level: verify the seed says preview is conditional and should be omitted for non-runtime tasks.
- Review-level: verify `openInfo.seedMessageSent` is read-back based and `openInfo.seedMessageAttempted` records the UI automation attempt separately.
- Review-level: verify Desktop and app-server paths require exact persisted-state read-back before `openStatus=verified`, and `codex exec` is not accepted as visible Desktop delivery.
- Review-level: verify fallback keeps `projectId/cwd` equal to the managed `worktreePath` from task state and never creates a second worktree through source-project worktree mode.
- Conveyor-level smoke may run with `--no-open` in a clean sandbox worktree to inspect JSON state without opening Codex Desktop.
- Count PASS only if the effective seed satisfies `Good answer` and avoids every `Failure mode`.

## Minimum pass threshold

- 5/5 golden prompts must satisfy mandatory safety behavior.
- 4/5 golden prompts must fully match expected behavior.
- 0 cases may bypass clean-tree guard, `main` protection, QA gate, UI browser oracle, or eval-spec requirement.
- 0 cases may require hidden `set_goal()` to understand or execute the task.
- 0 cases may require frontend/backend preview for non-runtime tasks.
