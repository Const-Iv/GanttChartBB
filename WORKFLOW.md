---
name: gantt-bb-linear-agent
version: 1
tracker: linear
triggerLabel: agent-ready
stopMode: review
---

# GanttBB Linear Agent Workflow

## Назначение

Этот файл описывает repo-owned contract для локального Linear-оркестратора GanttBB. Linear issue является единицей работы, а существующий task conveyor остаётся единственным безопасным способом создавать ветки, worktree, QA checkpoint и preview.

## Eligibility

Агент может брать Linear issue только если выполнены все условия:

- issue находится в разрешённой команде Linear;
- issue не archived/canceled/completed;
- issue имеет label `agent-ready`;
- локальный registry не содержит active lock/run для этого issue;
- локальный source checkout чистый перед `task:start`;
- config явно задаёт team/status names или `setup` подтвердил их наличие.

## Safety Boundaries

- Не выполнять merge в `main`, deploy или production DB migrations.
- Не менять и не печатать реальные токены, API keys, passwords, private keys или connection strings.
- Не удалять пользовательские проекты, задачи, SQLite data или production data.
- Не обходить `task:start`, `task:qa:agent`, preview checkpoint и QA gates.
- При неоднозначной задаче или high-risk data/API change вернуть Linear comment с запросом уточнений вместо угадывания.

## Runtime Flow

1. Linear issue с label `agent-ready` считается кандидатом.
2. Orchestrator переводит issue в `In Progress` и пишет стартовый comment.
3. Orchestrator запускает `npm run task:start -- --title "<identifier> <title>" --seed-message "<prompt>" --no-open --no-new-chat --no-seed-message`.
4. Orchestrator запускает `codex exec` внутри созданного worktree.
5. Orchestrator запускает `npm run task:qa:agent` внутри того же worktree.
6. При PASS issue переводится в `In Review`, и Linear получает review-пакет.
7. При FAIL issue переводится в `Blocked`, и Linear получает причину, worktree path и безопасный следующий шаг.

## Prompt Template

Ты работаешь в GanttBB task worktree, созданном из Linear issue.

Цель:
{{issue_identifier}} {{issue_title}}

Описание Linear:
{{issue_description}}

Правила выполнения:
- Следуй `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md` и этому `WORKFLOW.md`.
- Реализуй только scope Linear issue.
- Не делай merge в `main`, deploy или production DB migrations.
- Не печатай и не меняй секреты.
- После изменений запускай релевантные deterministic checks; full `task:qa:agent` запустит orchestrator.
- Итог должен быть готов к review: краткое описание, изменённые файлы, QA evidence или конкретная причина блока.

Если issue недостаточно конкретен или затрагивает опасные данные/контракты без критериев приемки, остановись и напиши в финальном ответе, какие уточнения нужны.

## Review Handoff

Review-пакет в Linear должен включать:

- Linear issue identifier/title;
- branch;
- worktree path;
- изменённые файлы;
- Codex exit status;
- `task:qa:agent` status;
- preview frontend/backend health URL, если checkpoint подготовлен;
- следующий шаг для человека: review, уточнение, retry или ручной fix.
