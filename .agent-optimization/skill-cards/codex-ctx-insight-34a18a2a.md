---
skill_id: "codex:ctx-insight:34a18a2a"
name: "ctx-insight"
owner: GanttBB owner
source: codex-personal
source_path_hint: "~/.codex/skills/ctx-insight/SKILL.md"
status: generated-review
risk: medium
last_reviewed: 2026-06-03
eval: .memory-bank/eval-specs/skill-cleaner-routing.md
qa: npm run agent-skills:audit
---

# Skill Card: ctx-insight

## Простое назначение

Коротко: Open the context-mode Insight analytics dashboard in the browser. Shows personal metrics: session activity, tool usage, error rate, parallel work patterns, project focus, and actionable insights. First run installs dependencies (~30s). Subsequent runs open instantly. Trigger: /context-mode:ctx-insight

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
