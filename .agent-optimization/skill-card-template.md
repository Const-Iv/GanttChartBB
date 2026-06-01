---
skill_id: <scope:name:hash, required for non-repo skills>
skill: <repo-relative path to the skill or candidate, when available>
name: <stable skill name>
owner: <person or project area that owns review>
source: <project-local | generated | external repo/package>
source_path_hint: <repo-relative path or redacted local source hint>
status: draft
risk: low
last_reviewed: YYYY-MM-DD
eval: <eval spec path or none>
qa: <command or manual check>
---

# Skill Card: <name>

## Простое назначение

Коротко: какую работу этот навык помогает делать и почему он нужен в GanttBB.

## Что ему разрешено

- Читать только те файлы, которые нужны для заявленной задачи.
- Создавать или менять только явно ожидаемые артефакты.
- Запускать только понятные локальные проверки, указанные в карточке или в задаче.

## Что ему запрещено

- Читать, печатать или переносить секреты.
- Удалять данные, skills, настройки агента или runtime state без отдельного подтверждения владельца.
- Становиться обязательным правилом проекта без reviewable diff, eval coverage и deterministic QA.

## Основные риски

- <risk 1>
- <risk 2>
- Если карточка создана автоматически со статусом `generated-review`, сначала просмотреть исходный `SKILL.md`.

## Как проверять

- Eval: `<eval spec path or none>`.
- QA: `<command or manual check>`.
- Coverage: `npm run agent-skills:audit` должен показывать `missing_skill_targets: 0`.
- Решение о включении принимает владелец после просмотра карточки и результата проверки.
