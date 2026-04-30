# Architecture Map

## High-Level Modules

- Frontend app shell and primary UI logic:
  - `src/app/page.tsx`
  - `src/app/layout.tsx`
- Frontend shared logic:
  - `src/lib/api.ts`
  - `src/lib/types.ts`
  - `src/lib/*.ts` helpers and tests
- Backend bootstrap and routing:
  - `backend/src/index.js`
  - `backend/src/routes/*.js`
  - `backend/src/db.js`

## Runtime Data Flow

1. UI mutates in-memory state.
2. Frontend serializes payloads (dates and snapshot fields) in `src/lib/api.ts`.
3. Backend routes validate and forward to DB layer.
4. SQLite persists project state, saves, scenarios, and plan baselines.
5. UI reloads snapshots/scenarios and rehydrates data types.

## Workspace Store

- Editable workspace entities must have one in-memory writable source: `workspaceStore` in `src/app/page.tsx` backed by `src/lib/workspace-store/*`.
- Store split:
  - `domain`: project snapshot entities (`tasks/groups/resources/assignments/calendars/...`).
  - `view`: persisted project view state (`activeTab`, filters, analytics ranges, comparison toggles, etc.).
  - `scenario`: scenario draft/editing state.
- All multi-surface editors must read from reducer-backed selectors/wrappers and write through the same store mutation seam.
- Derived models such as `schedulePreview.scheduledTasks`, `projectRollup`, planned allocation, and scenario metrics are read models only and must not be written back as a second editable source.
- Legacy deep links or persisted state targeting removed task-editor surface (`activeTab/tasks`) must normalize to `gantt`.

## Schedule Canonical Layer

- Canonical task schedule is defined by `startDate + duration + breakDates + manualWorkingDates`.
- Task `segments` are derived view data and must be synchronized from canonical window via `syncTaskToCanonicalSchedule` before downstream calculations.
- Planned allocation for heatmap and spillover must be calculated only via `calculatePlannedResourceAllocation` to keep Gantt/load dates consistent.

## API Surface Pointers

- Health: `/api/health` and `/gant/api/health`
- State: `/api/state` (+ `/gant/api/state`)
- Saves: `/api/saves` (+ `/gant/api/saves`)
- Scenarios: `/api/scenarios` (+ `/gant/api/scenarios`)
- Plans: `/api/plans` (+ `/gant/api/plans`)
- Projects: `/api/projects` (+ `/gant/api/projects`)
- Cross-project workload: `/api/cross-workload` (+ `/gant/api/cross-workload`)

## Risk Hotspots

- Date serialization and parsing consistency between frontend and backend.
- Divergence between canonical task window and legacy `segments` after partial task edits.
- Duplicated planned-allocation math in UI paths (can reintroduce Gantt vs heatmap mismatch).
- `projectId` query handling and defaults across routes.
- Contract drift between frontend payload types and backend DB expectations.
- Accidental mismatch between `/api/*` and `/gant/api/*` mounts.
- Governance import drift where reusable starter rules overwrite GanttBB product-specific charter, domain docs, adapters/profiles, SQLite data, or local operational state.

## Change Impact Checklist

When touching frontend state shape:
- Check `src/lib/types.ts`, `src/lib/api.ts`, and backend route/db handling.

When touching backend routes:
- Check route registration in `backend/src/index.js`.
- Check corresponding frontend API client calls.

When touching DB schema or persistence:
- Check migration/init logic and load/save behavior.
- Check snapshot/scenario/plan compatibility with existing records.

When touching starter baseline governance:
- Check `AGENTS.md`, `.memory-bank/*`, `CODEX_MEMORY.md`, and README parity.
- Confirm the change is reusable baseline governance, not GanttBB product behavior.
- Record deterministic QA evidence and any skipped product-specific areas.
