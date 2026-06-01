---
skill_id: "codex:starter-rule-share:e51b03b8"
name: "starter-rule-share"
owner: GanttBB owner
source: codex-personal
source_path_hint: "~/.codex/skills/starter-rule-share/SKILL.md"
status: generated-review
risk: medium
last_reviewed: 2026-06-01
eval: .memory-bank/eval-specs/skill-cleaner-routing.md
qa: npm run agent-skills:audit
---

# Skill Card: starter-rule-share

## Простое назначение

Коротко: Primary project-local skill for sharing the current approved new-project-starter governance baseline outward to owner-approved active downstream projects. Use after starter-rule-import has imported and verified reusable rules in New Project Starter, when Codex needs to propose target projects, require owner approval, run guarded one-run sharing when explicitly requested, and prepare or execute approval-safe per-project task updates without overwriting downstream product-specific governance.

## Что ему разрешено

- Помогать только в рамках задачи, для которой навык явно подходит.
- Читать минимальный нужный контекст и следовать локальным правилам GanttBB.
- Предлагать изменения как reviewable diff и подтверждать результат проверками.

## Что ему запрещено

- Читать, печатать или переносить секреты.
- Удалять данные, менять личные настройки агента или править skill roots без отдельного решения владельца.
- Становиться обязательным правилом проекта только из-за наличия этой карточки.

## Основные риски

- Карточка создана автоматически: статус `generated-review` означает, что нужен ручной просмотр источника.
- Источник: `codex-personal`; риск: `medium`; фактический файл указан в `source_path_hint`.
- Внешние или plugin skills могут измениться при обновлении пакета, поэтому после обновления нужен повторный аудит.

## Как проверять

- Eval: `.memory-bank/eval-specs/skill-cleaner-routing.md`.
- QA: `npm run agent-skills:audit` должен показывать `missing_skill_targets: 0`.
- Решение о повышении статуса принимает владелец после просмотра карточки и исходного `SKILL.md`.
