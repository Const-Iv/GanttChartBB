# Доверие Codex к новой рабочей копии GanttBB

## Связь с charter

Сохраняем безопасный локальный task conveyor из product-charter; продуктовые данные и API не меняются.

## Цель

Не запрашивать повторное доверие при открытии новой рабочей копии уже доверенного проекта.

## Контекст

Прямое поручение владельца 2026-09-24: «добавьт в hermes и в ganttbb». Утверждён перенос опубликованной в starter логики точного trust перед открытием. Публикация/активация/cleanup — отдельные этапы.

## Job Story

Когда я создаю worktree доверенного GanttBB, я хочу сразу открыть его в Codex, чтобы не подтверждать ту же операцию вручную.

## Сценарий использования

task:start создаёт worktree, сохраняет ownership, переносит доверие только на новый точный путь, читает результат и открывает workspace с прежним handoff mode.

## Входные данные

Starter scripts/lib/codex-worktree-trust.mjs, accepted commit 90ed5fc; локальный scripts/worktree-start.mjs.

## Ожидаемый результат

Тот же документированный config RPC, version guard, explicit untrusted preservation, no-open без config mutation, bounded failure fallback. No new threads/turns or database writes.

## Критерии приёмки

- Точный trusted source → exact created target, read-back до open.
- Untrusted/missing source, explicit denied target, RPC failure и no-open не расширяют доверие.
- Config error не мешает обычному open; state/history честно разделяют trust/open/turn.
- Исходные mode, dirty guard и DB safety сохранены.

## Проверка

Targeted regression suite и полный npm run qa:agent. UI отсутствие окна NOT VERIFIED: инструмент Computer Use запрещает доступ к Codex; не обходить запрет.

## Карта выполнения

Authorization: активный mandatory project Adaptive Subagent Workflow; isolated worker не получает live effects. Nontrivial (Triviality 3/4/6/7 fail). Eligibility PASS 7/7: Hermes root и GanttBB bounded worker имеют разные worktree, файлы и isolated test state, установленный общий contract, независимо проверяемые результаты. Hybrid: один GanttBB writer, root Hermes/decisions/integration/final checks, depth 1. Root owns any future publication/live operation; worker не выполняет их. Экономия usage не заявляется.

## План для агента

Механически адаптировать proven helper, сохранить durable trust receipt перед open, добавить regression tests и краткую документацию, выполнить проверки. Не менять пользовательский config, main, secrets, реальные SQLite, Hermes или starter. Не создавать worktree/thread.

## Eval spec

AI prompts/skills не меняются; deterministic script behavior проверяется regression tests.

## Риски и откат

Доверие разрешает project config/hooks; только trusted source и exact new target. Откат source change возвращает обычный prompt; существующие trust records автоматически не удалять.

## Фактические результаты

- Baseline: `npm run task:test -- scripts/worktree-start.test.ts scripts/confirmation-boundaries.test.ts` — PASS, 43 теста.
- После изменения: `npm run task:test -- scripts/codex-worktree-trust.test.ts scripts/worktree-start.test.ts scripts/confirmation-boundaries.test.ts` — PASS, 54 теста. Fixtures проверяют version guard, exact path, untrusted/idempotency, read-back mismatch, отсутствие версии, отказ/недоступность RPC, no-open, unmanaged path и зависший config-only процесс; существующие mode/no-prompt/DB bootstrap тесты сохранены.
- Helper перенесён из accepted starter; адаптированы только имя config-only клиента и JSDoc без `any`. Ownership сохраняется с `trustStatus=pending`; результат записывается в task state и `CODEX_WORKTREE_TRUST` до прежнего open route. Runtime history сохраняет исходные `createdAt/baseRef/startedSha`.
- Codex applicability PASS: правило находится в `.memory-bank/code-rules.md`, а не только в compatibility mirror.
- После root review текстовый guard порядка заменён runtime integration: настоящий `worktree-start.mjs` выполняется в disposable Git repository и временном home; fake Codex проверяет `pending` ownership во время RPC write, сохранённые trust receipt/history перед `codex app`, точный worktree path и отсутствие prompt/thread/turn для open-only/native. Третий сценарий доказывает обычное открытие после RPC rejection. SQLite bootstrap отключён, dependency validator использует только `:memory:`.
- Повтор после изменения только теста: targeted 54/54 PASS (17:43:13, 14.10s), scoped lint PASS, `npm run typecheck` PASS. Журналы `/tmp/gantt-worktree-trust-runtime-targeted.log` и `/tmp/gantt-worktree-trust-runtime-typecheck.log`. Первый запуск нового fixture выявил только неверную ожидаемую строку `copy_disabled`; она исправлена на существующий `disabled_by_flag`, source implementation не менялся. Прежний полный QA остаётся evidence неизменённой реализации.
- Полный `npm run qa:agent` — PASS, machine summary от `2026-09-24T14:37:57.893Z`; lint/typecheck/tests/build PASS, 1893 теста PASS / 7 существующих SKIP, lint recovery SKIP (исходный lint уже PASS). Журнал `/tmp/gantt-worktree-trust-qa.log`. Дополнительно lint изменённых scripts и `git diff --check` PASS после добавления исходных полей history.
- Реальный Codex UI / отсутствие запроса доверия — NOT VERIFIED; пользовательский config не изменялся, приложение не открывалось. Продуктовый UI/API не менялись; browser preview не запускался. Commit, publication, activation и cleanup не выполнялись.
- Откат: отмена точного source diff возвращает прежний запрос доверия; существующие trust records не удаляются.
