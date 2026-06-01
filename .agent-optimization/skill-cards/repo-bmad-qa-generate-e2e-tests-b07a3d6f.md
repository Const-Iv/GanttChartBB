---
skill_id: "repo:bmad-qa-generate-e2e-tests:b07a3d6f"
skill: ".agents/skills/bmad-qa-generate-e2e-tests/SKILL.md"
name: "bmad-qa-generate-e2e-tests"
owner: GanttBB owner
source: repo-local
source_path_hint: ".agents/skills/bmad-qa-generate-e2e-tests/SKILL.md"
status: generated-review
risk: low
last_reviewed: 2026-06-01
eval: .memory-bank/eval-specs/skill-cleaner-routing.md
qa: npm run agent-skills:audit
---

# Skill Card: bmad-qa-generate-e2e-tests

## Простое назначение

Коротко: Generate end to end automated tests for existing features. Use when the user says "create qa automated tests for [feature]"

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
- Источник: `repo-local`; риск: `low`; фактический файл указан в `source_path_hint`.
- Внешние или plugin skills могут измениться при обновлении пакета, поэтому после обновления нужен повторный аудит.

## Как проверять

- Eval: `.memory-bank/eval-specs/skill-cleaner-routing.md`.
- QA: `npm run agent-skills:audit` должен показывать `missing_skill_targets: 0`.
- Решение о повышении статуса принимает владелец после просмотра карточки и исходного `SKILL.md`.
