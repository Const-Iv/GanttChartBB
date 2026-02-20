# QA Implementation Log

## 2026-02-20 — GANT heatmap: группировка активных/неактивных сотрудников

- Workspace: `/Users/constantine.ivshin/.codex/worktrees/3958/gantt-bb`
- План: `plans/2026-02-20-1541-gantt-heatmap-resource-groups.md`
- Commit: `N/A` (изменения в рабочем дереве, без коммита)

### История стадий

1. `npm ci` -> `PASS`
- Причина запуска: отсутствовали `node_modules`, без этого обязательные проверки не стартуют.

2. `npm run qa:agent` -> `FAIL`
- Stage summary:
  - `lint` -> `FAIL`
  - `lint:fix:changed` -> `FAIL`
  - `lint (re-check)` -> `FAIL`
  - `typecheck` -> `SKIP`
  - `test` -> `SKIP`
  - `build` -> `SKIP`
- Корневая причина: baseline-ошибки репозитория вне scope задачи (в т.ч. `@typescript-eslint/no-require-imports`, `@typescript-eslint/no-explicit-any`, `react/no-unescaped-entities`).

3. `npm run typecheck` -> `FAIL`
- Корневая причина: baseline-ошибки типизации в существующих тестах сценариев (`src/lib/scenarios/calculateResourceBasedSchedule.test.ts`) вне scope текущей UI-задачи.

### Исправления в рамках задачи

- Реализована группировка строк heatmap в GANT на активных/неактивных сотрудников.
- Неактивная секция сделана скрытой по умолчанию с ручным раскрытием.
- Добавлен сброс раскрытия неактивной секции при каждом повторном включении чекбокса `Загрузка`.
- Для heatmap введена сортировка по фамилии (далее имя, далее id) и отображение полного имени `Имя Фамилия`.

### Rollback notes

- Безопасный откат изменений задачи:
  1. `git restore --source=HEAD -- src/app/page.tsx`
  2. `git restore --source=HEAD -- plans/2026-02-20-1541-gantt-heatmap-resource-groups.md`
  3. `git restore --source=HEAD -- Docs/qa-implementation-log.md`
  4. `git restore --source=HEAD -- CODEX_MEMORY.md`

- При частичном откате UI оставить документацию как исторический след QA.
