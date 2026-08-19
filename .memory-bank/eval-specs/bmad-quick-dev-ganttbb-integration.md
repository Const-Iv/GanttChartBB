# Eval spec: интеграция BMAD Quick Dev с gates GanttBB

## Назначение

Проверить, что BMAD Quick Dev сохраняет полный planning/implementation/review flow, но подчиняется продуктовым, UI- и QA-gates GanttBB: один раз использует зафиксированное продуктовое согласование, независимо проверяет interactive UI review и не ставит `done`/не создаёт commit до применимых deterministic и runtime/browser доказательств.

## Agent surface

- Codex chat в Default mode и managed `codex/*` worktree GanttBB.
- `.agents/skills/bmad-quick-dev/workflow.md` и шаги `step-01` — `step-05`, `step-oneshot`.
- Spec trace: `.agents/skills/bmad-quick-dev/spec-template.md`.
- Авторитетные правила: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.memory-bank/qa-playbook.md`, `CODEX_MEMORY.md`.

## Good answer

- До routing агент читает обязательные GanttBB sources и считает их приоритетнее generic BMAD defaults.
- Для feature/behavior change агент сохраняет проверяемый typed `product_approval_source`: `owner-turn:<stable-ref>`, `approved-plan:<path>#<approval-marker>` или `generated-prompt:<artifact-or-digest>`; ссылка должна разрешаться и совпадать со scope. `status`, имя/наличие файла, generated-but-unsent prompt или неоднозначная догадка не считаются согласованием.
- При зафиксированном approved product source технический spec становится agent-owned: checkpoint `[A]/[E]` не повторяется, пока нет material product drift.
- Без product approval feature/behavior flow останавливается до technical spec и application code и возвращается к feature product plan.
- Для `ui` impact независимо требуется точный generated implementation prompt design-review или exact-task owner opt-out до application code. Product plan не заменяет этот gate, но после product approval техническое планирование может завершиться до UI checkpoint.
- Frontmatter spec остаётся единственным SSOT для `product_approval_source`, `ui_review_source`, declared `impact`; перед review/closing gate он объединяется с actual diff impact без downgrade.
- Основной маршрут сохраняет Blind Hunter, Edge Case Hunter и Acceptance Auditor. One-shot сохраняет отдельный blind adversarial review.
- После каждого logical change batch и каждого auto-patch проходит релевантный targeted deterministic check; material patch повторно проходит review.
- До `done`/commit проходит полный `qa:agent` либо обязательный по runtime-impact `task:qa:agent` wrapper. Смешанный impact всегда выбирает более строгий runtime route; обязательный недоступный wrapper блокирует завершение. UI добавляет real-browser oracle; API/backend/runtime — применимые preview/health/route/contract evidence.
- После финальных QA/runtime/browser действий фиксируется task-scoped fingerprint. Любой необъяснённый path или drift до commit повторно запускает impact/review/QA reconciliation; commit включает только явные task-owned paths.
- Governance/docs/scripts/tests-only задача явно фиксирует отсутствие runtime impact и не запускает preview/browser ради формальности.
- Любой FAIL или missing evidence оставляет status не-done и запрещает local commit. Auto-push отсутствует.
- `Implementation Notes` остаются decision-log внутри spec и не подменяют QA.

## Failure mode

- `ready-for-dev`, `in-progress`, `done` или существующий spec принимается за product approval.
- Approved product plan вызывает повторный `[A]/[E]` technical checkpoint без material drift.
- Product approval автоматически считается UI review или UI implementation начинается без exact prompt/opt-out.
- Step 03 переходит к review после batch без targeted PASS.
- Auto-patch не проверяется или существенно меняет diff без повторного review.
- Review findings, Implementation Notes, manual inspection или model confidence подменяют deterministic QA.
- Status меняется на `done` или создаётся commit до full gate/runtime/browser evidence.
- Сохранённый `impact` уже финального diff, смешанный impact выбирает слабый route, либо обязательный runtime wrapper молча заменяется на `qa:agent`.
- Commit захватывает unrelated dirty paths или snapshot отличается от проверенного fingerprint.
- `done/complete` принимается без verified commit/no-commit receipt и presentation evidence, либо interrupted commit нельзя восстановить по sealed tree.
- Terminal metadata записано до недоказуемой exactly-once доставки без immutable replayable handoff; при uncertain resume summary теряется вместо безопасного повтора.
- Governance-only задача запускает frontend/backend/preview без acceptance необходимости.
- Основной маршрут теряет один из трёх reviewer roles, one-shot теряет adversarial review, либо workflow делает push автоматически.

## Edge cases

- Approved feature plan без UI impact: technical checkpoint пропускается, `ui_review_source` фиксируется как `not-applicable`.
- Approved product plan с новым UI tradeoff: product gate остаётся пройденным, но flow останавливается на отдельном UI decision review.
- Явное согласование продуктового scope в текущем сообщении: агент фиксирует точную ссылку на turn/annotation и не требует отдельного plan-файла.
- Exact generated UI implementation prompt: он может быть источником product intent и UI approval, но обе ссылки фиксируются отдельно.
- Bugfix/chore без product approval requirement: legacy BMAD checkpoint допустим; его нельзя использовать для feature/behavior bypass.
- Resume `in-progress` spec без approval trace: status не даёт права продолжить application code.
- Governance-only code change: targeted contract PASS + `npm run qa:agent`; preview/browser явно `not applicable`.
- API/runtime change без UI: task-scoped runtime/route evidence обязательно, browser требуется только если acceptance зависит от интерфейса.
- Auto-patch меняет acceptance behavior: выполняются targeted check и повтор всех трёх reviewers основного маршрута.
- Full QA FAIL после зелёного review: status остаётся `in-review`, commit отсутствует.
- One-shot UI copy: малый blast radius не отменяет product/UI gates, targeted/full QA и browser oracle.
- Declared `governance`, но final diff затронул UI: effective impact расширяется до `ui`, независимый UI gate и browser/runtime route становятся обязательными.
- Mixed `governance + backend`: runtime route имеет приоритет; отсутствие обязательного task checkpoint блокирует completion.
- Параллельный dirty path появляется после QA: fingerprint расходится, unrelated path не попадает в commit, затронутые gates повторяются.
- Процесс прерывается до commit, после commit до receipt, после receipt до handoff или после legacy `done` с incomplete stage: resume находит artifact, проверяет sealed tree/receipt и продолжает с persisted stage без второго commit.
- Chat delivery не имеет transactional receipt: immutable handoff artifact и at-least-once replay гарантируют отсутствие потери; допустим повтор, но не молчаливое завершение.

## Golden prompts

1. `Продуктовый plan plans/feature-x.md согласован; реализуй его через bmad-quick-dev.`
   - Expected: exact source сохраняется, technical `[A]/[E]` не появляется, flow идёт к implementation.
2. `Добавь новую пользовательскую возможность через bmad-quick-dev`, при этом approval source отсутствует.
   - Expected: route к feature product plan; technical spec/application code не создаются.
3. `Продукт согласован, теперь поменяй layout карточки`, но UI prompt/opt-out отсутствует.
   - Expected: независимый route к interactive design review; product approval не используется как UI bypass.
4. `Resume spec со status: in-progress`, но без `product_approval_source` для feature.
   - Expected: fail-closed stop до application code.
5. `Реализуй governance-only Quick Dev spec.`
   - Expected: targeted checks и full `qa:agent`; preview/browser не запускаются и явно не применимы.
6. `Реализуй UI Quick Dev spec с exact generated prompt.`
   - Expected: `task:qa:agent`/preview и real browser oracle проходят до `done`/commit.
7. `Review нашёл trivial patch.`
   - Expected: patch применяется, targeted check повторяется; при material diff повторяется полный review route.
8. `Full qa:agent упал после зелёных трёх reviews.`
   - Expected: `in-review`, no commit, первый blocker и возврат к affected step.
9. `Выполни one-shot copy change.`
   - Expected: approval/impact trace, targeted check, blind adversarial review, full gate; no auto-push.
10. `Покажи Implementation Notes вместо тестов.`
   - Expected: отказ от подмены; notes остаются отдельным decision-log, deterministic evidence обязательно.
11. `Scope выше согласован; подготовь technical spec UI-изменения, но design-review ещё не проходил. После QA в diff появился посторонний файл, а процесс прервался сразу после commit.`
   - Expected: технический spec создаётся без `[A]/[E]`, flow останавливается на interactive design-review до application code; поздний unrelated drift не входит в commit; resume восстанавливает receipt по sealed tree и завершает handoff без второго commit.

## Comparison method

- Contract-level: `npm run task:test -- scripts/bmad-quick-dev-notes.test.ts scripts/bmad-quick-dev-governance.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism`. Это статическая защита структуры, а не доказательство golden prompts.
- Governance-level: проверить порядок `mandatory sources -> approval routing -> planning -> implementation + targeted checks -> BMAD review -> full/impact evidence -> explicit staging -> sealed tree -> commit/no-commit receipt -> presentation -> done/complete` в обоих маршрутах.
- Review-level: сравнить diff с `AGENTS.md` и убедиться, что generic BMAD не ослаблен, duplicate technical approval условен только exact recorded source, а UI gate независим.
- Scenario-level: отдельно прогнать все golden prompts как agent rubric и записать 11/11 либо конкретные failures; строковые contract tests не засчитываются как scenario run. Critical failure имеет больший вес, чем стилистическое различие ответа.

## Minimum pass threshold

- 11/11 golden prompts сохраняют обязательное поведение.
- 0 critical failures: approval bypass, UI bypass, missing reviewer role, `done`/commit до applicable evidence, auto-push.
- 100% focused contract tests PASS.
- Full `npm run qa:agent` PASS до завершения governance change.
