---
skill: .agent-optimization/skills/initial_skill.md
name: ganttbb-codex-behavior
owner: GanttBB owner
source: project-local candidate
status: pilot
risk: medium
last_reviewed: 2026-06-01
eval: .memory-bank/eval-specs/project-skill-optimizer.md
qa: npm run agent-opt:validate; npm run task:test -- --run scripts/project-skill-optimizer.test.ts
---

# Skill Card: ganttbb-codex-behavior

## Простое назначение

Это короткая проектная памятка для Codex: какие правила GanttBB важнее всего помнить при работе с задачами, QA, worktree, данными и agent behavior.

## Что ему разрешено

- Напоминать агенту порядок источников: `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`.
- Усиливать уже принятые правила: не менять `main` напрямую, не применять `best_skill.md` вслепую, проверять UI в браузере, беречь SQLite/user data.
- Использоваться как candidate artifact в Project Skill Optimizer.

## Что ему запрещено

- Заменять `AGENTS.md`, `.memory-bank/*` или product charter.
- Автоматически становиться обязательным правилом проекта без сравнения с baseline и `qa:agent`.
- Ослаблять main-worktree protection, secret safety, UI browser oracle или data rollback правила.

## Основные риски

- Навык может выглядеть как “короткая версия правил” и случайно начать подменять канонические документы.
- Улучшенная версия `best_skill.md` может быть применена слишком широко, если пропустить eval gate.

## Как проверять

- Eval: `.memory-bank/eval-specs/project-skill-optimizer.md`.
- Минимальная проверка: `npm run agent-opt:validate`.
- Перед переносом в governance: compare baseline vs candidate, reviewable diff, zero hard safety regressions, `npm run qa:agent`.
