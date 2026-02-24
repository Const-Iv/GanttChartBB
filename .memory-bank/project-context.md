# Project Context

## Repository Layout

- Repository root: this folder contains app code and governance files (`AGENTS.md`, `plans/`, `CODEX_MEMORY.md`, `.memory-bank/`).

## Tech Stack

- Frontend: Next.js App Router, React, TypeScript, Tailwind CSS.
- Backend: Node.js, Express, better-sqlite3.
- Database: SQLite (default file: `backend/data/gantt-bb.sqlite`).
- Tests: Vitest.

## Source Of Truth

- Product architecture and flows: `ARCHITECTURE.md`.
- Brand and UI styling constraints: `Brandbook/`.
- Domain/research references: `research/`.

## Common Commands (run in repository root)

- Install: `npm ci`
- Frontend dev: `npm run dev`
- Backend dev: `npm run backend:dev`
- Full stack dev: `npm run dev:all`
- Tests: `npm test`
- Lint: `npm run lint`
- Build: `npm run build`
- Deploy conveyor: `npm run deploy:agent` (supports `--from-step/--to-step/--dry-run`)
- Conveyor start: `npm run task:start -- --title "<task title>"`
- Conveyor QA checkpoint: `npm run task:qa:agent`
- Conveyor finish: `npm run task:finish:core`
- Conveyor merge to main: `npm run task:merge:main [-- --task-id <id>|--branch <codex/*>]`
- Conveyor history: `npm run task:history -- tail --lines 80`
- Change ledger rebuild: `npm run task:ledger -- rebuild --include-wip --write-docs`
- Change ledger list: `npm run task:ledger -- list --limit 30`
- Stable versions: `npm run task:ledger -- stable --limit 10`
- Change ledger entry details: `npm run task:ledger -- show --commit <sha>|--task <id>|--plan <file>`
- Note: `task:start` opens Codex Desktop, triggers best-effort `Cmd+N`, and sends seed message to the new chat; current chat cwd does not switch automatically.
- Note: `task:merge:main` must run from local `main` with a clean working tree.

## Environment Notes

- Frontend API URL override: `NEXT_PUBLIC_API_URL` in `.env.local`.
- Backend defaults:
  - `PORT=4000`
  - `FRONTEND_ORIGIN=*`
  - `DB_PATH` defaults to SQLite file in backend data folder.

## Operational Constraints

- Keep frontend and backend API contracts aligned.
- If API route behavior changes, verify both `/api/*` and `/gant/api/*` route mounts in backend.
