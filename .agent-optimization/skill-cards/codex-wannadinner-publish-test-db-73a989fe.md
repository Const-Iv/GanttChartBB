---
skill_id: "codex:wannadinner-publish-test-db:73a989fe"
name: "wannadinner-publish-test-db"
owner: GanttBB owner
source: codex-personal
source_path_hint: "~/.codex/skills/wannadinner-publish-test-db/SKILL.md"
status: generated-review
risk: medium
last_reviewed: 2026-06-01
eval: .memory-bank/eval-specs/skill-cleaner-routing.md
qa: npm run agent-skills:audit
---

# Skill Card: wannadinner-publish-test-db

## Простое назначение

Коротко: Use when a user wants to take already parsed WannaDinner restaurant data and publish the approved draft into the real test PostgreSQL database that powers the test bot. This skill resolves the effective test contour via runtime env and live bot config, validates the approved draft, prepares a publish-only copy when the final slug must differ from the dry-run slug, runs `db:migrate` and `ingest:publish`, verifies visibility through postgres-store, catalog loader, and the active test bot runtime, and records new failures and successful transfer patterns.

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
