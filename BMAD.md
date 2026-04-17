# BMAD Method в `gantt-bb`

В репозиторий установлен [BMAD Method](https://github.com/bmad-code-org/BMAD-METHOD) с адаптацией под параллельную работу через отдельные `worktree`.

## Что считается source of truth

- BMAD framework: `_bmad/`
- project context для BMAD: `.memory-bank/project-context.md`
- обязательные governance-правила: `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`
- архитектурный и продуктовый контекст: `ARCHITECTURE.md`, `Brandbook/`, `research/`, `README.md`

## Что изолируется по каждому `worktree`

- `_bmad-output/` используется только как локальная рабочая зона BMAD
- содержимое `_bmad-output/` не коммитится
- каждый workflow BMAD лучше запускать в свежем чате внутри конкретного task `worktree`

Это нужно, чтобы parallel-задачи не спорили за одни и те же промежуточные spec/notes/artifacts.

## Рекомендуемый рабочий маршрут

1. Создать task worktree через `Создай новый worktree "<задача>"` или `npm run task:start -- --title "<задача>" --seed-message "<полный запрос>"`.
2. В новом `worktree` открыть свежий чат.
3. Для мелкого изменения использовать `bmad-help` или `bmad-quick-dev`.
4. Для крупной задачи идти по BMAD-цепочке `brief/prd -> architecture -> epics/stories -> implementation`.
5. Реализацию и завершение задачи всё равно вести через штатный conveyor этого репозитория:
   - `npm run task:qa:agent`
   - preview checkpoint
   - `npm run task:finish:core`
   - при необходимости `npm run task:merge:main`
   - для rollout `npm run deploy:agent`

## Границы ответственности BMAD в этом проекте

- BMAD помогает с discovery, planning, architecture, story slicing и implementation workflows.
- BMAD не заменяет repo-specific правила QA, preview, publish, deploy и operational-doc capture.
- Если нужен plan-файл для Codex Plan mode, он по-прежнему создаётся в `plans/` и должен быть на русском.
- Если нужен общий коммитимый документ, переносите итог в репозиторий осознанно; `_bmad-output/` не считается долговременным хранилищем.

## Обновление BMAD

Для update-safe обновления используйте:

```bash
npm run bmad:update
```

После обновления репозиторий автоматически возвращает `project_knowledge` на `.memory-bank`, чтобы BMAD оставался привязан к текущей системе правил проекта, а не к дефолтному `docs`.
