This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

## Backend API

To run frontend and backend together:

```bash
npm run dev:all
```

If you need to change the API URL, create a `.env.local` file in the project root:

```bash
NEXT_PUBLIC_API_URL=http://localhost:4000
```

## Детерминированная проверка качества

Для детерминированной самопроверки перед завершением изменений используйте:

```bash
npm run qa:agent
```

Порядок стадий фиксированный: `lint` -> (при ошибке) `lint:fix` -> повторный `lint` -> `typecheck` -> `test` -> `build`.

Команда завершается успешно только если все стадии прошли. При первой нерешаемой ошибке процесс завершается с ненулевым кодом и печатает self-audit с причинами падения.

Дополнительные артефакты QA:
- Контракт QA-процесса: `Docs/qa-agent-contract.md`
- Журнал внедрения по коммитам (этапы, поломки, фиксы, откат): `Docs/qa-implementation-log.md`

UI-контуры QA:
- `npm run qa:smoke:pr` — PR smoke в Playwright на изолированной копии SQLite (`tmp/qa-db-runs/*`), не на рабочей БД.
- `npm run qa:e2e:nightly` — nightly E2E в Playwright на изолированной копии SQLite.
- `npm run qa:smoke:prod -- --base-url <url>` — ручной продовый smoke (`create/open/save/archive/delete`) с временным QA-проектом и обязательным cleanup.

## Starter Baseline Sync

GanttBB является copied-baseline проектом относительно `new-project-starter`. Обновления reusable governance rules переносятся только через owner-approved `starter-rule-share` flow: scan/report read-only, approval JSON, dry-run task seeds, managed `codex/*` worktree в этом репозитории и deterministic QA.

При переносе нельзя затирать продуктовый charter GanttBB, доменные документы, adapters/profiles, secrets, SQLite data, local runtime state и локальные правила проекта.

## Конвейер задач (bugfix + feature)

Базовый сценарий без ручных git-команд:

1. `npm run task:start -- --title "<задача>" --seed-message "<полный запрос>"`
   - `task:start` разрешен только из чистого рабочего дерева; если есть незакоммиченные изменения или передан `--allow-dirty`, скрипт останавливается до создания ветки и печатает список dirty-файлов и безопасные варианты действий (`git diff`, commit, `git stash -u`).
   - По умолчанию `task:start` копирует `backend/data/gantt-bb.sqlite` из локального `main`-worktree в новый worktree (для чистого старта используйте `--no-copy-main-db`).
2. В процессе реализации запускать `npm run task:qa:agent` для сохранения QA-checkpoint (`qaLastPassSha`) и подготовки preview-checkpoint (`previewPreparedSha` + runtime URL); при релевантном diff (`ui/api/projects/state`) скрипт автоматически запускает `qa:smoke:pr` и блокирует checkpoint при FAIL.
3. После основной работы показать пользователю preview до finish: в completion reply после блока `TRIZ-вклад` вывести только
   - `Preview готов:`
   - пустую строку
   - `Frontend: <url>`
   - `Backend health: <url | не поднят (<reason>)>`
   Для этого использовать уже подготовленный checkpoint из `task:qa:agent` (или поднять preview заранее, а не внутри finish).
4. `npm run task:finish:core`
5. При сбое publish в finish: `npm run task:finish:core -- --publish-main retry`
6. Для ручной синхронизации локальной БД `worktree -> local main`: `npm run task:db:promote-local -- --task-id <task-id> --yes` (или `--from-path <path>`)
7. (опционально, fallback) `npm run task:merge:main -- --task-id <task-id>` (или `--branch <codex/*>`)
8. Деплой в окружения: `npm run deploy:agent` (только шаги rollout `1 -> 2`, без DB auto-migrate)

Поведение `task:finish:core`:
- не спрашивает `--preview ok|skip`; preview-review должен происходить до finish, в completion reply;
- если `HEAD == qaLastPassSha`, повторный `qa:agent` не запускается (логируется `QA_REUSE`);
- иначе запускается стандартный QA-цикл с решениями `retry/skip` после 3 неуспешных попыток;
- перед `git add/commit` в `codex/*` автоматически синхронизирует snapshot истории `npm run task:history -- sync --task-id <task-id>`;
- после commit/push автоматически выполняется locked-sequence: `fetch/pull origin main -> merge codex/* -> qa:agent(main) -> auto-commit tracked changes (если появились) -> push origin/main`;
- если publish в `origin/main` падает, cleanup блокируется до явного `--publish-main retry`.

Поведение `task:merge:main`:
- выполняет fallback merge+publish `fetch -> pull --ff-only main -> merge --no-ff <local-or-origin/codex/*> -> qa:agent -> push origin/main`;
- при legacy dirty `Docs/task-history.md` автоматически архивирует локальную копию в `.git/codex-task-pipeline/history/legacy/` и восстанавливает файл из `HEAD` перед `pull`;
- при ошибке останавливается и выводит команду повтора.

`npm run deploy:agent` выполняет только rollout на сервера (backend/frontend), без git sync/push.

## BMAD Method в этом репозитории

В проект установлен BMAD Method v6:

- framework и workflow-описания: `_bmad/`
- skills для Codex: `.agents/skills/`
- локальные артефакты BMAD: `_bmad-output/` (gitignored, отдельные для каждого `worktree`)

Практический маршрут:

1. Создайте task worktree через `Создай новый worktree "<задача>"` или `npm run task:start -- --title "<задача>" --seed-message "<полный запрос>"`.
2. Внутри нового `worktree` запускайте BMAD в свежем чате/контексте на каждый workflow.
3. Для небольших bugfix/feature use-case используйте `bmad-help` или `bmad-quick-dev`.
4. Для более крупных изменений используйте цепочку BMAD PRD/architecture/story workflow до начала реализации.
5. Для project rules BMAD должен опираться на `.memory-bank/project-context.md`, `AGENTS.md` и `CODEX_MEMORY.md`.
6. Реализация всё равно завершается через текущий conveyor: `npm run task:qa:agent` -> preview -> `npm run task:finish:core`.

Обновление установленного BMAD без переинициализации вручную:

```bash
npm run bmad:update
```

Подробная адаптация под parallel worktree workflow описана в `BMAD.md`.

## Ручные операции с БД (prod/manual-only)

- Проверка статуса миграций: `npm run db:prod:status`
- Backup прод-БД: `npm run db:prod:backup -- --label <release-tag>`
- Миграции прод-БД: `npm run db:prod:migrate -- --label <release-tag>`
- Restore прод-БД: `npm run db:prod:restore -- --backup <backup-file>`

Важно: прод-миграции не запускаются автоматически ни из `task:*`, ни из `deploy:agent`, ни из backend startup в production strict-режиме.

Подробная пользовательская памятка в табличном формате: `Docs/task-conveyor-user-guide.md`.

## История внедрений и стабильные версии

Для сводной истории по plan/task/commit (включая multi-worktree) используйте:

```bash
npm run task:ledger -- rebuild --include-wip --write-docs
```

Полезные команды:

- Полный список изменений: `npm run task:ledger -- list --limit 30`
- Только стабильные версии (`main + билд прошел`): `npm run task:ledger -- stable --limit 10`
- Детали конкретной записи:
  - по коммиту: `npm run task:ledger -- show --commit <sha>`
  - по task id: `npm run task:ledger -- show --task <task-id>`
  - по plan-файлу: `npm run task:ledger -- show --plan <plan-filename>`
- Показать patch коммита: `npm run task:ledger -- show --commit <sha> --patch`
- Состояние конвейера task history (runtime по умолчанию): `npm run task:history -- tail --lines 80 [--source runtime|docs]`
- Синхронизация snapshot истории: `npm run task:history -- sync [--task-id <id>] [--dry-run]`

Выходные артефакты:

- Машинный индекс: `.git/codex-task-pipeline/ledger/index.json`
- Человекочитаемый snapshot: `Docs/change-ledger.md`

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.
