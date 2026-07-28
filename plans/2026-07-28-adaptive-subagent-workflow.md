# Подключение Adaptive Subagent Workflow

Название задачи: Импортировать portable workflow планирования из New Project Starter

Тип задачи: governance / agent behavior

## Связь с charter проекта

Изменение помогает безопасно развивать GanttBB как единый контур планирования, не меняя миссию, API parity, SQLite persistence, user-data safety, browser oracle, deploy или finish contracts.

## Цель

Добавить полный Adaptive Subagent Workflow, Triviality Gate, execution map и Eval в canonical governance GanttBB без публикации текущей task branch.

## Контекст

GanttBB уже разрешает bounded read-only subagent summary, но не имеет полного topology/ownership contract. New Project Starter содержит owner-approved portable правило.

## Job Story

Когда Codex планирует нетривиальную работу над GanttBB, владелец хочет видеть обоснованную topology, ownership и последовательные runtime/finish gates, чтобы параллельность не создавала конфликтов, не затрагивала SQLite и не обходила QA или публикационный read-back.

## Входные данные

- Current GanttBB charter и governance.
- Rule `starter.agent.adaptive-subagent-workflow` из New Project Starter.
- Подтверждённый owner scope: подготовить worktree и QA, остановиться до finish/merge/publish.

## Ожидаемый результат

- Canonical workflow и Eval доступны внутри GanttBB.
- Plan templates требуют карту выполнения.
- Registry/adoption содержат ровно одну подтверждённую запись.
- GanttBB-specific runtime, deploy, data и finish contracts сохранены.

## Критерии приёмки

- Присутствуют семь условий Triviality Gate и три topology.
- Запрещены overlapping writers и параллельные live/finish actions.
- Result contract включает `findings`, `evidence`, `risks`, `unresolved`, `recommended next step`.
- Registry/adoption JSON валиден и evidence существует.
- `task:qa:agent` проходит; UI/API/state diff отсутствует, поэтому новый browser smoke не требуется.
- Finish, merge и publish не выполняются.

## План проверки

- `node --test tests/unit/plan-template.test.mjs`
- `npm run task:qa:agent`

## Eval spec

Применим: `.memory-bank/eval-specs/adaptive-subagent-workflow.md`.

## Карта выполнения

- **Классификация:** `nontrivial`; governance и AI behavior меняются.
- **Triviality Gate:** FAIL по условиям 3 и 7.
- **Режим:** `sequential`.
- **Обоснование:** canonical/mirror/registry surfaces образуют один shared contract и требуют одного writer; live/runtime actions отсутствуют.
- **Root owner:** текущий Codex task.
- **Максимум одновременно активных subagents:** `0`.
- **Максимальная глубина:** `0`.
- **Ожидаемый эффект:** полнота и проверяемость governance.
- **Ожидаемое влияние на total usage:** дополнительный локальный QA; экономия не заявляется.
- **Fallback:** остановка при charter conflict, invalid registry или QA blocker.

### Workstreams

| ID | Цель | Role | Depends on | File/module ownership | Read/write scope | Result/evidence | Sync point |
| --- | --- | --- | --- | --- | --- | --- | --- |
| W1 | Импортировать и проверить workflow | root | charter read | exact governance files текущего task worktree | tracked write | tests + task QA | до owner finish decision |

### Последовательные этапы одного владельца

- Прочитать GanttBB sources и адаптировать portable contract.
- Проверить registry/adoption и deterministic tests.
- Остановиться до commit/publication/cleanup; deploy и SQLite не затрагивать.

## План для агента

- [x] Прочитать обязательные sources и зафиксировать identity/runtime boundary.
- [x] Добавить workflow, Eval, templates, routers и adoption.
- [x] Запустить targeted test и полный task QA.

## Риски и откат

- Риск: ослабить GanttBB runtime/data contracts. Guard: эти surfaces не меняются, live действия отсутствуют.
- Риск: объявить применение без полного evidence. Guard: deterministic test читает fragments и adoption evidence.
- Откат: task worktree остаётся неопубликованным до отдельного owner approval.
