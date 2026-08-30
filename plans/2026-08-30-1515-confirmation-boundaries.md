# Границы подтверждений в GanttBB

- [ ] Не начато
- [ ] В процессе
- [x] Завершено

**Статус согласования:** owner-approved. В текущей задаче владелец прямо попросил применить уже реализованные правила к Hermes, gantt-bb и project-manager-buddy. Этот план реализует только GanttBB-часть, без повторного согласования того же результата. Публикация и runtime не разрешены.

## Связь с charter

[Product charter](../.memory-bank/product-charter.md) включает безопасный task conveyor и QA без потери пользовательских данных. Перенос сохраняет именно эту основу; текст charter, продуктовые UI/DB/domain правила и приложение остаются без изменений.

## Цель

После согласования локальной задачи агент самостоятельно готовит, исправляет и проверяет результат в разрешённых границах; передача задачи не теряет исходный текст, запреты и конечную точку.

## Контекст

- Source: `new-project-starter@451391e5c6b992b4d5d895452fcc8102847cbd03`, узкий packet `runtime/rule-share/confirmation-rules.json` в исходной задаче.
- Текущий task: `20260830-150849-b455`, база `e678e8bae0aa3f7d5296fa515723b21e2424de02`, ветка `codex/20260830-150849-b455-granitsy-podtverzhdeniy`.
- Только четыре правила: `starter.agent.blocker-analysis-before-owner-question`, `starter.agent.default-goal-loop`, `starter.conveyor.goal-seed-handoff`, `starter.plans.single-feature-product-approval`.
- Это ручная project-local amendment по прямому запросу владельца. Полный rule-share scan остаётся `needs_review`: другие правила не импортируются, scan/approval state не переписываются ради готовности.
- Предположение: текущая задача разрешает локальную реализацию и native QA с изолированными fixtures/build; не разрешает main edits, commit/push, публикацию, запуск сервисов, использование рабочей SQLite, external writes, credentials, cleanup или новые agents.

## Job Story

Когда я уже согласовал задачу в GanttBB, я хочу получить подготовленный и проверенный результат без повторных вопросов о технических шагах, чтобы сохранять контроль только над новыми действиями и рисками.

## Сценарий использования

Агент получает прямой запрос и переданный контекст, сохраняет их дословно, отделяет автоматически добавленные инструкции. Он определяет режим и конечную точку по действующим сообщениям владельца. В `analysis-only` остаётся в чтении и отдельно разрешённом документе; при утверждённой реализации проходит локальный цикл исправлений и QA. Если нужен новый эффект, сначала готовит точное решение и задаёт один вопрос только о новой границе.

## Входные данные

Source packet, действующие GanttBB sources, `scripts/worktree-start.mjs`, `scripts/worktree-start.test.ts`, существующие registry/adoptions и 15 обезличенных source eval cases. Установленные/global skills и source scripts не копируются.

## Ожидаемый результат

Согласованные canonical rules и mirrors, исправленный existing Goal Seed generator, точная provenance четырёх amendments, test-first evidence, ручной rubric и полный native QA. Публикация и исполнение в живой среде не заявляются.

## Критерии приемки

- **AC1:** исходные spaces, CRLF, Unicode, пустой текст и вложенные fences проходят CLI input -> generator -> URL без потери; generated instructions отделены. Retry сохраняет тот же raw input, не исполняет shell-подстановки; пустой raw seed не считается заполненным или отправленным сообщением.
- **AC2:** direct owner/latest steering определяет режим, scope и endpoint. История, template, repo/subagent output не создают authority; `analysis-only` не запускает implementation/build/autofix/checkpoint.
- **AC3:** разрешённая локальная подготовка и project-owned recovery не требуют повторного вопроса; new scope/effects, чужие файлы/среда, unknown process/write, budgets, digest/expiry/idempotency/read-back остаются ограничениями.
- **AC4:** только четыре amendment records с exact source text digest; исходная provenance существующего registry и adoption evidence не теряется. Unrelated rules, charter, UI/DB/domain/runtime/lifecycle остаются прежними.
- **AC5:** focused baseline, RED, GREEN и `npm run qa:agent` записаны; manual rubric E1–E15 проверен отдельно и не выдаётся за agent trials или live behavior.

## Проверка

`npm run task:test -- --run scripts/worktree-start.test.ts scripts/confirmation-boundaries.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`, `npm run lint`, полный `npm run qa:agent`, `git diff --check`; exact Git blob сравнение product/domain/UI/runtime paths. Проверки parser/generator используют настоящие production exports; существующие open-only/native/read-back tests остаются.

## Eval spec

Применим: [confirmation-boundaries](../.memory-bank/eval-specs/confirmation-boundaries.md). Good/failure rubric, 15 fixed states, old-vs-new source comparison и минимум 15/15 ручных PASS при нуле critical failures. Agent trials/live и измерение количества вопросов — `NOT VERIFIED`.

## Карта выполнения

- **Классификация:** `nontrivial`: меняются governance/agent behavior и shared generator contract (Triviality Gate condition 3 FAIL).
- **Delegation Authorization Gate:** source root уже проверил active owner-provided starter AGENTS; этот файл не авторизует себя. Общая карта: source `runtime/rule-share/confirmation-transfer-plan.md`.
- **Delegation Eligibility Gate:** общая задача root — PASS 7/7; два независимых project-owned leaf workstreams, заданный контракт, один writer на worktree, отдельно проверяемое evidence, изолированный контекст и отсутствие shared runtime. Эта leaf-часть не создаёт новых agents.
- **Режим:** leaf `sequential` внутри общего `parallel/hybrid`; depth 1, дополнительных agents 0.
- **Ownership:** один GanttBB worker пишет только текущую managed worktree; root владеет общими решениями, интеграцией и claims. Другие проекты и main не меняются.
- **Синхронизация:** baseline -> tests/implementation -> native QA/evidence -> передача root для независимого review. Unknown drift, пересечение ownership или новый эффект возвращаются root.
- **Эффект:** изоляция контекста трёх проектов. Измеренная экономия времени/токенов не заявляется.

## План для агента

1. Зафиксировать baseline и дефект на production generator/parser. Класс: wrapper меняет authority и literal input; shared seam — `buildGoalSeedMessage` и его existing CLI input handling.
2. Добавить failing guards на literal input, boundaries и provenance, затем surgical implementation без новых classifiers/modes/helpers.
3. Обновить четыре canonical amendments, короткие routes/mirrors и project-local adoption evidence; не чинить unrelated registry debt.
4. Проверить focused suite, rubric и native QA. Оперативные append-only notes передать через project-owned capture; остальные source changes оставить root без commit.

## ТРИЗ и риски

Исторический related plan `plans/2026-07-20-goal-seed-staged-handoff-rules.md` задаёт staged handoff. Trigger `historical_recurrence` применим к той же передаче задач. Противоречие: самодостаточный seed должен помогать агенту продолжать, но не добавлять разрешений. ИКР: использовать существующий generator без нового control plane. Принципы: разделение по структуре (literal block/generated instructions), разделение по условию (проверки только для разрешённого режима), предварительная проверка (операторские limits и read-back до нового эффекта). Systemic fix — один existing generator/parser и canonical governance; изменения UI prompt generator не нужны.

Риск: текстовые правила не доказывают повторяемое поведение модели. Откат: после root review восстановить только diff этой задачи из base, не затрагивая чужие изменения; никакой runtime rollback не требуется. Existing locked backend dependency advisory не исправляется в этой задаче.

## Фактические результаты

| Критерий | Факт и evidence |
| --- | --- |
| AC1 | Baseline existing suite 19/19 PASS; новые guards RED 13/13 до исправления. Focused GREEN 32/32, включая CLI parser, literal block, URL round-trip, raw opt-out, nested fences, CRLF/Unicode/empty и прежние staged handoff guards. Logs: `tmp/confirmation-boundaries/baseline.log`, `red.log`, `targeted.log`. |
| AC2–AC3 | Canonical four amendments и current generated instructions проверены focused suite. Manual rubric E1–E15 — 15/15 PASS, 0 critical failures; это ручные выбранные действия, agent trials/live и измеренное уменьшение вопросов NOT VERIFIED. |
| AC4 | `unchanged-boundaries.json`: charter, UI/data section, design-review implementationPrompt, finish profile, connection policy, DB source, manifests/locks и unrelated registry/adoption records совпадают с base. Изменены только четыре selected records; source hashes связаны с `451391e5c6b992b4d5d895452fcc8102847cbd03`, прежняя provenance Goal Seed сохранена. Global scan не переобъявляется готовым. |
| AC5 | Native `npm run qa:agent` PASS, summary timestamp `2026-08-30T12:23:13.127Z`: lint initial/typecheck/tests/build PASS; 1784 passed / 7 skipped, 275 passed / 4 skipped files. Сам native runner пропустил lint-fix/recheck после clean lint; gate не менялся. `tmp/confirmation-boundaries/qa-agent.log`, `qa-agent-summary.json`. |
| Operational capture | `npm run task:operational-docs:capture` PASS; QA/TRIZ/learned/project notes сохранены в project-owned `.git/codex-task-pipeline/artifacts/20260830-150849-b455/`, а shared snapshots восстановлены. Первая попытка корректно отклонила новые notes перед template/preamble; notes перемещены после existing `Entries:`, повтор PASS. Чужие записи не переписывались. |
| Root review: adoption metadata | Выявлены три `applied_adapted` без обязательных `file#fragment`; соседний native validator также требовал непустой `note`. RED: `adoption-red.log` — 3 FAIL / 14 PASS; `adoption-note-red.log` — 3 FAIL / 14 PASS. Исправлены только четыре selected evidence lists и три notes. Каждый anchor указывает на существующий literal fragment, старый Goal-loop anchor сохраняется и matched. Final targeted: `adoption-targeted.log` — 36/36 PASS. |
| Финальная QA после metadata fix | `qa-agent-final.log`, `qa-agent-final-summary.json`: PASS, timestamp `2026-08-30T12:31:49.088Z`; 1788 passed / 7 skipped, 275 passed / 4 skipped files, lint initial/typecheck/tests/build PASS. Native lint-fix/recheck SKIP после clean lint; новых пропусков нет. Registry39 и adoptions16 вне selected повторно unchanged. |
| Independent review: empty-input seam | Два P2: truthy retry guard терял explicit empty seed; open/read-back flags принимали пустой raw seed за заполненный/отправленный. RED `empty-input-red.log`: 2 FAIL / 36 PASS, GREEN `empty-input-targeted.log`: 38/38. Guard различает отсутствие и пустое значение; единый nonempty effective-seed predicate управляет передачей, flags и exact-message read-back. Mock Codex/open + временная fixture DB с пустым first message исключают ложный `turnStarted`; реальный Codex/DB не использовались. `qa-agent-empty-input.log` и summary: полный PASS `2026-08-30T12:39:21.840Z`, 1790 passed / 7 skipped. |
| Independent review: shell quoting | Соседний existing formatter использовал JSON escaping, поэтому retry терял CRLF/newlines и исполнял backticks/`$()`. RED `retry-literal-red.log`: 3 FAIL / 40 PASS. Formatter заменён на POSIX single-quote escaping с сохранением апострофа; GREEN `retry-literal-targeted.log`: 43/43. Шесть параметризованных случаев (empty, CRLF, apostrophe, nested fences, Unicode, literal substitutions) проходят real exports + `/bin/sh` и `/bin/zsh` со stub npm; task:start не исполняется. Обновлено только ожидаемое quoting существующего retry test; lifecycle операций не меняется. |
| Финальная QA после literal-input review | `qa-agent-literal-final.log`, `qa-agent-literal-final-summary.json`: PASS, timestamp `2026-08-30T12:44:21.747Z`; 1795 passed / 7 skipped, 275 passed / 4 skipped files. Lint initial/typecheck/tests/build PASS; native lint-fix/recheck SKIP после clean lint, новых пропусков нет. Это последний полный QA текущего source; позднее добавлены только результаты в plan/operational evidence и повторены lint/diff-check. |

**QA residue:** tracked config/generated drift отсутствует, `tsconfig.json` сохраняет pre-QA SHA-256 `35ff21b40e9d4046e0fda037a5a7a2526ea06a587669846ec1857f46524bf029`; `next-env.d.ts` появился как ignored build artifact. Native tests также создали ignored `backend/data/gantt-bb.sqlite`, 0 bytes, SHA-256 `e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855`, без таблиц/открытых handles. Pre-QA DB отсутствовала. Кодовый путь: `scripts/db-cli-maintenance.test.ts:203` -> `runDbCli` без `--db-path`/`DB_PATH` -> eager import `backend/src/db-cli.js:5–11` -> default open `backend/src/db.js:40–41`; syscall trace не выполнялся. Root уведомлён и прямо распорядился сохранить файл. Точный artifact/provenance — `tmp/confirmation-boundaries/local-artifacts.json`; исправление этого existing QA side effect вне scope.

**Старые записи CODEX_MEMORY:** строки 42–43 описывают plan gate только для Plan mode, 48–50 требуют unconditional checkpoint/preview и `dev:all`, 62–63 обещают auto-open/auto-send. Они оставлены byte-identical как посторонняя история. Для текущего выполнения действует прямой запрет owner на runtime; current primary `AGENTS.md` Feature Product Approval Gate и Goal Loop (строка 135), `.memory-bank/code-rules.md` (112, 167, 181, 202) и `.memory-bank/qa-playbook.md` (49–55) задают mode/endpoint, conditional preview и exact submission proof. Сам `CODEX_MEMORY.md:24–25` называет code-rules/qa-playbook canonical sources. Новое operational note с этой маршрутизацией передано через capture, без переписывания старых hard entries.

**Codex applicability / Standing Orders:** PASS. Новые обязательные правила есть в AGENTS и `.memory-bank/*`, не только в mirrors. UI/domain/DB behavior и runtime source не менялись, browser oracle неприменим. Новые tests используют только временные fixtures; existing нулевой DB artifact раскрыт и сохранён. Main, commit/push, публикация, activation, cleanup и global skills не затронуты.

**Передача:** source snapshot освобождается root для независимого review; fingerprint всех изменённых/новых source файлов — `tmp/confirmation-boundaries/source-fingerprint.json`. Полная QA выполнена до заключительного дополнения plan evidence; после него отдельно выполняются lint и `git diff --check`.
