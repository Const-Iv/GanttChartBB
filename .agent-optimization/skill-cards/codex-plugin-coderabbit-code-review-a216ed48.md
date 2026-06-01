---
skill_id: "codex-plugin:coderabbit:code-review:a216ed48"
name: "coderabbit:code-review"
owner: GanttBB owner
source: codex-plugin
source_path_hint: "~/.codex/plugins/cache/openai-curated/coderabbit/8770e9d2/skills/coderabbit-review/SKILL.md"
status: generated-review
risk: medium
last_reviewed: 2026-06-01
eval: .memory-bank/eval-specs/skill-cleaner-routing.md
qa: npm run agent-skills:audit
---

# Skill Card: coderabbit:code-review

## Простое назначение

Коротко: Reviews code changes using CodeRabbit AI. Use when user asks for code review, PR feedback, code quality checks, security issues, or requests fix-review cycles.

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
- Источник: `codex-plugin`; риск: `medium`; фактический файл указан в `source_path_hint`.
- Внешние или plugin skills могут измениться при обновлении пакета, поэтому после обновления нужен повторный аудит.

## Как проверять

- Eval: `.memory-bank/eval-specs/skill-cleaner-routing.md`.
- QA: `npm run agent-skills:audit` должен показывать `missing_skill_targets: 0`.
- Решение о повышении статуса принимает владелец после просмотра карточки и исходного `SKILL.md`.
