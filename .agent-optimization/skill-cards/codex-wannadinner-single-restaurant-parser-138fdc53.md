---
skill_id: "codex:wannadinner-single-restaurant-parser:138fdc53"
name: "wannadinner-single-restaurant-parser"
owner: GanttBB owner
source: codex-personal
source_path_hint: "~/.codex/skills/wannadinner-single-restaurant-parser/SKILL.md"
status: generated-review
risk: medium
last_reviewed: 2026-06-01
eval: .memory-bank/eval-specs/skill-cleaner-routing.md
qa: npm run agent-skills:audit
---

# Skill Card: wannadinner-single-restaurant-parser

## Простое назначение

Коротко: Use when a user wants to parse one restaurant by name into the current WannaDinner ingestion format. Follow the fixed source order `site > vk > yandex_maps > 2gis > yandex_eda > delivery_club`, collect artifacts for every source, enumerate and OCR relevant menu/photo sections such as menu, lunches, drinks, tea, coffee, and bar cards, preserve blocked sources as evidence, and produce a reviewable draft plus a bot-ready snapshot.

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
