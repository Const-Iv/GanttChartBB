---
skill_id: "codex:context-mode:494ee60b"
name: "context-mode"
owner: GanttBB owner
source: codex-personal
source_path_hint: "~/.codex/skills/context-mode/SKILL.md"
status: generated-review
risk: medium
last_reviewed: 2026-06-03
eval: .memory-bank/eval-specs/skill-cleaner-routing.md
qa: npm run agent-skills:audit
---

# Skill Card: context-mode

## Простое назначение

Коротко: Use context-mode tools (ctx_execute, ctx_execute_file) instead of Bash/cat when processing large outputs. Triggers: "analyze logs", "summarize output", "process data", "parse JSON", "filter results", "extract errors", "check build output", "analyze dependencies", "process API response", "large file analysis", "page snapshot", "browser snapshot", "DOM structure", "inspect page", "accessibility tree", "Playwright snapshot", "run tests", "test output", "coverage report", "git log", "recent commits", "diff between branches", "list containers", "pod status", "disk usage", "fetch docs", "API reference", "index documentation", "call API", "check response", "query results", "find TODOs", "count lines", "codebase statistics", "security audit", "outdated packages", "dependency tree", "cloud resources", "CI/CD output". Also triggers on ANY MCP tool output that may exceed 20 lines. Subagent routing is handled automatically via PreToolUse hook.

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
