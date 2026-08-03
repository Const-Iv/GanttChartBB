# Унификация Adaptive Subagent Workflow в GanttBB

Название задачи: Синхронизировать единый bounded-subagent contract
Тип задачи: governance
Дата создания: 2026-08-03

Статус задачи:
- [ ] Не начато
- [x] В процессе
- [ ] Завершено

## Связь с charter проекта

Изменение усиливает безопасный task-конвейер GanttBB, не меняя mission, product charter, API/SQLite contracts, пользовательские данные или deploy/finish gates.

## Цель

Оставить один canonical Adaptive Subagent Workflow: после двух fail-closed gates root автоматически маршрутизирует только доказанно независимые bounded workstreams, а shared seams и live/finish actions сохраняются последовательными.

## Контекст

GanttBB уже содержит canonical workflow, но сохраняет отдельный legacy `starter.agent.read-only-subagent-summary` в registry и mirrors; execution map и Eval не фиксируют Delegation Eligibility Gate и automatic routing.

## Job Story

Когда владелец запускает нетривиальную задачу в GanttBB, он хочет получить одно проверяемое правило маршрутизации bounded workers, чтобы параллельность не создавала overlapping writes, ложные model claims или обход shared/live/finish gates.

## Входные данные

| Источник | Что используем | Статус |
| --- | --- | --- |
| frozen `.memory-bank/subagent-workflow.md` | Canonical gates, topology, ownership, result contract и safety | подтверждено |
| frozen adaptive Eval | Golden prompts и minimum pass threshold | подтверждено |
| GanttBB registry, mirrors, templates и tests | Surgical migration targets | подтверждено |

## Ожидаемый результат

1. `.memory-bank/subagent-workflow.md` и Eval совпадают с frozen contract.
2. Registry содержит ровно один adaptive rule; legacy id отсутствует в active mirrors.
3. Templates фиксируют Delegation Eligibility Gate; deterministic tests проверяют пять result fields, automatic `PASS 7/7` routing и provider-neutral roles.

## Критерии приёмки

- **AC-1.** Canonical workflow содержит Triviality Gate, Delegation Eligibility Gate, `single | sequential | parallel/hybrid`, Role routing и five-field result contract.
- **AC-2.** Registry содержит ровно один `starter.agent.adaptive-subagent-workflow`; `starter.agent.read-only-subagent-summary` отсутствует в registry и active mirrors.
- **AC-3.** Plan templates содержат Delegation Eligibility Gate и execution-map ownership/depth fields без переписывания GanttBB product sections.
- **AC-4.** Targeted deterministic tests подтверждают automatic `PASS 7/7` routing, sequential fallback и отсутствие provider-specific role/model names.

## План проверки

| Критерий | Способ проверки | Ожидаемое наблюдение | Evidence |
| --- | --- | --- | --- |
| AC-1 | `node --test tests/unit/plan-template.test.mjs` | Frozen sections и пять полей проходят | test output |
| AC-2 | Registry + mirror assertions | Один adaptive id; legacy id отсутствует | test output |
| AC-3 | Template assertions | Eligibility Gate присутствует в обоих шаблонах | test output |
| AC-4 | Canonical/provider-neutral assertions и lint | PASS/role/fallback checks проходят | test/lint output |

## Eval spec

**Применимо:** да — меняется AI/agent behavior.

- Хороший ответ: root применяет оба gate, автоматически использует bounded routing только при `PASS 7/7`, возвращает пять полей и оставляет integration/live/finish одному operator.
- Провал: mechanical fan-out, overlapping writers, legacy duplicate rule, provider-specific model name или отсутствие deterministic evidence.
- Критичные случаи: governance-only change, два независимых read-only workstreams, shared registry write, неизвестная role и integrated review.
- Golden prompts и minimum pass threshold: `.memory-bank/eval-specs/adaptive-subagent-workflow.md`.
- Eval owner: Sol/root текущего managed task.

## Техническая часть

### Область изменений

- Canonical workflow, Eval, registry, active mirrors, execution-map templates, deterministic tests и этот plan.

### Вне scope

- Product charter, domain/API/SQLite behavior, generated BMAD skills, historical completed plans, external actions, merge и publication.

### Инварианты

- Один writer на файл/shared contract; root владеет решениями и claims; depth и live/finish boundaries следуют frozen contract.
- Portable governance не hardcode'ит provider/model mapping.

## Карта выполнения

- **Классификация:** `nontrivial`
- **Triviality Gate:** FAIL 3, 4, 5 и 6 — меняются governance/AI behavior, несколько mirrors и deterministic Eval.
- **Delegation Eligibility Gate:** failed — shared registry/mirror seam и один интегрируемый contract требуют одного writer.
- **Режим:** `sequential`
- **Обоснование:** canonical contract, registry, mirrors, templates и tests образуют один shared governance seam.
- **Root owner:** `/root`
- **Максимум одновременно активных subagents:** `0`
- **Максимальная глубина:** `0`
- **Ожидаемый эффект:** consistency и deterministic evidence; coordination не окупается.
- **Ожидаемое влияние на total usage:** дополнительного multi-agent usage нет.
- **Fallback:** при drift/failure остановиться и вернуться к single/sequential с blocker analysis.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Синхронизировать canonical/Eval/registry/mirrors/templates/tests | root | frozen source | exact governance files | one writer | focused tests + lint | перед финальным QA |

### Последовательные этапы одного владельца

- Проверить frozen contract и сохранить product-specific sections.
- Выполнить deterministic tests и lint.
- Передать root итоговый diff/evidence; merge/publication/cleanup остаются вне scope.

## План для агента

- [x] Синхронизировать canonical workflow и Eval.
- [x] Удалить legacy registry/mirror duplicates и обновить active adoption evidence.
- [x] Обновить execution-map templates и deterministic tests.
- [x] Прогнать focused tests/lint и записать фактический результат.

## План QA

### Автоматические проверки

- [x] `node --test tests/unit/plan-template.test.mjs`
- [x] `npm run lint`

## Риски и откат

- Риск: broad copy может затереть project-specific template/product rules.
- Снижение: surgical diffs и assertions на charter/Job Story/template structure.
- Откат: revert только task-local governance diff до последнего clean baseline.

## Stop conditions

- Frozen source drift, overlapping external edit, failing deterministic test или обнаруженный provider/product contract conflict.

## Фактические результаты

### Автоматические проверки

- `node --test tests/unit/plan-template.test.mjs`: 4/4 PASS.
- `npm run lint`: PASS.
- `npm run qa:agent`: lint, typecheck и 989 tests PASS; runner дошёл до build, но orchestration call не вернул финальный exit.
- Отдельный exact `npm run build`: PASS; Next.js compile, TypeScript и static export завершены.
- Exact task-commit QA и independent Sol review ожидают выполнения.

Изменённые файлы:

- `.memory-bank/subagent-workflow.md`
- `.memory-bank/eval-specs/adaptive-subagent-workflow.md`
- `.memory-bank/starter-rule-registry.json`
- active mirrors, templates и `tests/unit/plan-template.test.mjs`
