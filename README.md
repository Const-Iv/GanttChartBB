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

## Конвейер задач (bugfix + feature)

Базовый сценарий без ручных git-команд:

1. `npm run task:start -- --title "<задача>" --seed-message "<полный запрос>"`
2. В процессе реализации запускать `npm run task:qa:agent` для сохранения QA-checkpoint (`qaLastPassSha`).
3. `npm run task:finish:core`
4. `npm run task:merge:main -- --task-id <task-id>` (или `--branch <codex/*>`)
5. Опционально: `npm run deploy:agent`

Поведение `task:finish:core`:
- если `HEAD == qaLastPassSha`, повторный `qa:agent` не запускается (логируется `QA_REUSE`);
- иначе запускается стандартный QA-цикл с решениями `retry/skip` после 3 неуспешных попыток.

Поведение `task:merge:main`:
- выполняет `fetch -> pull --ff-only main -> merge --no-ff origin/codex/* -> qa:agent -> push main`;
- при ошибке останавливается и выводит команду повтора.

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
- Состояние конвейера task history: `npm run task:history -- tail --lines 80`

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
