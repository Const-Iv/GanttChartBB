---
title: "Двухуровневое планирование новых фич GanttBB"
type: "governance"
created: "2026-08-04 15:58"
status: "completed"
baseline_commit: "9a3b28b1160cff2df0b59d51194812b7868ebf20"
product_approval: "approved in current chat"
technical_approval_required: false
context:
  - "AGENTS.md"
  - ".memory-bank/product-charter.md"
  - ".memory-bank/code-rules.md"
---

# Двухуровневое планирование новых фич GanttBB

Название задачи: Двухуровневое планирование новых фич GanttBB
Тип задачи: governance | behavior-change
Дата создания: 2026-08-04 15:58

Статус задачи:
- [ ] Не начато
- [ ] В процессе
- [x] Завершено

## Продуктовый план — согласовано владельцем

### Связь с charter проекта

GanttBB должен помогать владельцу развивать рабочий инструмент планирования без потери пользовательской ценности, данных и проверяемости. Новый продуктовый слой добавляется до реализации, а действующие worktree, QA, browser, API и SQLite gates сохраняются после принятия решения.

### Цель

Сначала согласовывать проблему, JTBD, нужные feature-level Job Stories, пользовательские возможности, сценарии, scope, критерии и метрики, а после единственного product approval позволять агенту самостоятельно оркестрировать технические задачи и доводить весь основной план до проверенного результата.

### Основная проблема

Текущий task-plan хорошо управляет исполнением, но одна task-level Job Story может подменить полный продуктовый анализ большой фичи. Product plan и technical plan смешаны, а разные локальные источники по-разному требуют JTBD/User Stories и approval.

### JTBD

Когда владелец развивает GanttBB, он хочет сначала согласовать полную продуктовую модель новой фичи, чтобы агент затем самостоятельно реализовал правильный результат через безопасный процесс проекта без повторного согласования обычных технических решений.

### Гипотеза

Если отделить feature-level product plan от one-Job-Story task plans и сделать product approval единственным плановым owner gate, то снизятся поздние изменения scope и переделки, а техническая автономность и действующие QA/safety gates сохранятся.

### Job Stories уровня фичи

1. Когда появляется идея новой функции, владелец хочет видеть связь с charter, проблему и JTBD, чтобы не согласовывать заранее выбранное решение без понимания пользы.
2. Когда фича затрагивает несколько ролей или ситуаций, владелец хочет видеть нужное количество Job Stories и сценариев, чтобы важное поведение не потерялось из-за искусственного ограничения одной историей.
3. Когда продуктовый план согласован, владелец хочет, чтобы агент сам декомпозировал и реализовал задачи, проверил основной план и вернулся только при material product drift или stop condition.

### Пользовательские возможности и сценарии

- Владелец видит charter, проблему, JTBD, гипотезу, feature-level Job Stories, capabilities, основной/альтернативный/error flow, scope, AC, риски и measurement plan.
- Маленькая фича остаётся компактной; большая фича может иметь несколько Job Stories и затем делится на task-планы с одной Job Story каждый.
- Точный approved product spec или generated UI implementation prompt не создаёт повторный approval.
- UI design-review, deterministic QA, browser oracle, route parity, SQLite safety и conveyor продолжают действовать.

### Границы

В scope: GanttBB governance, templates, routing, Eval и deterministic guard. Вне scope: runtime/UI/API/SQLite, переписывание исторических планов, обязательный большой PRD для маленьких фич и изменение starter baseline вне этого проекта.

### Критерии приёмки

- **AC-1.** Feature-level template требует charter, проблему, JTBD, гипотезу, нужное количество Job Stories/capabilities, сценарии, scope, риски, AC и measurement plan.
- **AC-2.** Task template сохраняет одну Job Story, допускает сценарий slice и ссылается на approved product plan.
- **AC-3.** Product approval происходит до technical implementation; технический план agent-owned и не требует второго approval.
- **AC-4.** Material product drift возвращает owner gate, обычные технические решения — нет.
- **AC-5.** `AGENTS.md`, memory, Superpowers routing и Eval не противоречат друг другу.
- **AC-6.** Текущие QA, browser, worktree, API/SQLite safety и publish gates не ослаблены.
- **AC-7.** Targeted guard и полный `qa:agent` проходят; UI/runtime preview не запускается для governance-only задачи.

### Метрики результата

- 100% новых feature-level планов содержат обязательный продуктовый core и measurement plan.
- 100% task-планов содержат одну Job Story.
- 0 повторных technical approval gates после product approval.
- 0 ослаблений текущих QA/safety gates.
- После первых пяти feature-задач — не более одной существенной переделки из-за пропущенного продуктового сценария.

### Подтверждение

- [x] Продуктовый план согласован владельцем в текущем чате 2026-08-04.
- [x] Владелец уточнил, что технические спеки отдельно не согласуются: агент сам оркестрирует задачи, выполняет основной план и проверяет результат.

## План выполнения для агента

Этот раздел agent-owned; отдельное согласование не требуется.

### Definition of Done

- [x] Канонические Codex-primary правила описывают двухуровневую модель и один product approval.
- [x] Feature/task templates разделяют продуктовый и исполнительный уровни.
- [x] Routing и Eval синхронизированы.
- [x] Deterministic guard ловит возврат старой модели.
- [x] `qa:agent` и `git diff --check` проходят.
- [x] Основной продуктовый план проверен по каждому AC.

### Декомпозиция

| Task | Одна Job Story | Ownership | Проверяемый результат |
| --- | --- | --- | --- |
| T1 | Владелец получает полный product plan до исполнения | `plans/_feature_template.md`, `plans/_template.md` | templates разделяют уровни и approval boundary |
| T2 | Агент одинаково понимает product gate во всех источниках | `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.cursorrules` | canonical и compatibility rules согласованы |
| T3 | Skills не возвращают старый task-level JTBD/User Stories flow | `.memory-bank/superpowers-routing.md`, связанные Eval specs | routing фиксирует feature-level/product-level модель |
| T4 | Drift обнаруживается детерминированно | `tests/unit/plan-template.test.mjs`, `scripts/worktree-ledger.mjs` | targeted guard PASS; feature template не попадает в task ledger |
| T5 | Изменение имеет durable traceability | этот plan, `CODEX_MEMORY.md` | план и project note отражают фактический результат |

### Порядок проверки

1. После template batch: `node --test tests/unit/plan-template.test.mjs`.
2. После governance/routing batch: повторить targeted test и consistency search.
3. Финал: `npm run qa:agent`, `git diff --check`, Codex applicability check.
4. Preview не применим: UI/API/runtime не меняются.

## Implementation Notes

- Product approval из текущего чата считается единственным owner-facing plan gate; BMAD Quick Dev используется как agent-owned execution discipline без дополнительного technical approval checkpoint.
- Новый `_feature_template.md` пришлось добавить в `TEMPLATE_PLAN_FILES`: иначе worktree ledger ошибочно считал бы сам шаблон незавершённым task-планом.
- Первый focused ledger run не дошёл до тестов из-за неподдерживаемого текущим Vitest флага `--poolOptions`; команда исправлена на канонические `--maxWorkers=1 --no-file-parallelism`, после чего test suite прошёл. Живой BMAD Eval обновлён тем же синтаксисом; исторические планы не переписывались.

## Фактические результаты

Завершено: 2026-08-04 16:13 MSK.

### Выполненные задачи

- [x] **T1:** добавлен отдельный feature-level product template и связанный с ним one-Job-Story task template.
- [x] **T2:** единый product approval boundary закреплён в `AGENTS.md` и Codex-primary memory; `.cursorrules` оставлен только compatibility mirror.
- [x] **T3:** Superpowers, Default Goal Loop, Codex playbook и BMAD Quick Dev Eval ведут к автономному исполнению после product approval.
- [x] **T4:** deterministic guard проверяет структуру двух шаблонов, отсутствие второго technical approval и исключение feature template из task ledger.
- [x] **T5:** этот план и `CODEX_MEMORY.md` сохраняют решение, причины и будущую точку измерения.

### Проверка основного продуктового плана

| Объект | Ожидалось | Факт | Evidence |
| --- | --- | --- | --- |
| Проблема / JTBD | Сильный продуктовый слой до исполнения и автономность после него | Feature plan отделён от task execution; владелец согласует продуктовый результат один раз | `plans/_feature_template.md`, `AGENTS.md` |
| Feature Job Stories | Нужное число историй без ограничения одной | Feature template допускает несколько независимо обоснованных Job Stories | `tests/unit/plan-template.test.mjs` — PASS 6/6 |
| Task Job Story | Одна Job Story на исполнимый task | Task template связан с approved product plan и сохраняет one-Job-Story invariant | `tests/unit/plan-template.test.mjs` — PASS 6/6 |
| Сценарии | Main, alternative и error flow не теряются | Feature template требует все три уровня; task template хранит исполняемый slice и edge/error variants | `plans/_feature_template.md`, `plans/_template.md` |
| Approval | Нет согласования технических спецификаций | Rules, routing и Eval запрещают второй technical approval; возврат только при material product drift/stop condition | `.memory-bank/eval-specs/product-feature-planning.md` |
| Сильные execution gates | Worktree, UI review, QA, browser, API/SQLite safety сохраняются | Существующие gates не изменены; новый gate явно подчиняет исполнение текущим safeguards | `AGENTS.md`, полный `qa:agent` — PASS |
| Метрики | Структурные метрики проверяемы сейчас, результативная — после пяти фич | Guard проверяет обязательный core и approval boundary; метрика существенных переделок оставлена как честное последующее наблюдение | targeted tests + follow-up в `CODEX_MEMORY.md` |

### Сверка критериев приёмки

- [x] **AC-1:** полный feature-level product core и measurement plan присутствуют.
- [x] **AC-2:** task template содержит одну Job Story, scenario slice и ссылку на approved product source.
- [x] **AC-3:** единственный owner-facing gate — product approval; technical execution agent-owned.
- [x] **AC-4:** material product drift и обычные technical changes разведены явно.
- [x] **AC-5:** canonical rules, memory, routing, BMAD/Codex Evals синхронизированы.
- [x] **AC-6:** runtime/UI/API/SQLite и publish rules не ослаблены и не изменены.
- [x] **AC-7:** targeted guards, ledger/BMAD suites, `qa:agent` и `git diff --check` прошли; preview корректно не запускался для governance-only scope.

### QA

- `node --test tests/unit/plan-template.test.mjs` — PASS, 6/6.
- `npm run task:test -- scripts/worktree-ledger.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism` — PASS, 6/6.
- `npm run task:test -- scripts/bmad-quick-dev-notes.test.ts --pool=threads --maxWorkers=1 --no-file-parallelism` — PASS, 3/3.
- `npm run qa:agent` — PASS: lint, typecheck, 167 test files passed / 1 skipped, 1020 tests passed / 2 skipped, production build.
- `git diff --check` — PASS.
- Browser/API preview — не применим: пользовательский UI, API и runtime behavior не менялись.

### Codex applicability check

- [x] Новое обязательное правило находится в `AGENTS.md` и `.memory-bank/*`.
- [x] `.cursorrules` содержит только compatibility mirror; уникального mandatory rule в нём нет.
- [x] GanttBB-local product planning не перенесён в reusable starter baseline и не меняет starter registry.

### Изменённые файлы

- Product plans: `plans/_feature_template.md`, `plans/_template.md`, `plans/2026-08-04-1558-product-feature-planning.md`.
- Canonical governance: `AGENTS.md`, `.memory-bank/index.md`, `.memory-bank/project-context.md`, `.memory-bank/code-rules.md`, `.memory-bank/codex-operating-playbook.md`, `.memory-bank/superpowers-routing.md`, `CODEX_MEMORY.md`.
- Eval coverage: `.memory-bank/eval-specs/product-feature-planning.md`, `.memory-bank/eval-specs/codex-operating-playbook.md`, `.memory-bank/eval-specs/default-goal-loop.md`, `.memory-bank/eval-specs/implementation-notes.md`, `.memory-bank/eval-specs/superpowers-routing.md`.
- Compatibility and guards: `.cursorrules`, `scripts/worktree-ledger.mjs`, `tests/unit/plan-template.test.mjs`.
