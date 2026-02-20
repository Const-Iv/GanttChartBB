# QA Playbook

## Agent QA Gate (Mandatory)

Primary deterministic gate:

1. `npm run qa:agent`

Gate order is fixed and must not be reordered:
- `lint`
- `lint:fix:changed` (one auto-fix attempt on changed files only)
- `lint` re-check
- `typecheck`
- `test`
- `build`

If any stage is non-recoverable:
- return non-zero exit code;
- print stage-level summary (`PASS`/`FAIL`/`SKIP`);
- print self-audit with failure reasons.

## Minimum Verification Baseline

Run in repository root unless task states otherwise.

1. `npm run qa:agent`
2. `npm test -- --run --pool=threads --poolOptions.threads.singleThread` (when isolated re-check is needed)

If UI behavior changed:

3. `npm run dev` (or `npm run dev:all` if backend is required)
4. Verify critical user flow manually in browser.

If backend/API behavior changed:

5. Verify `/api/health` and route behavior for impacted endpoint.
6. Verify equivalent `/gant/api/*` route mount for impacted endpoint.

## Impact-Based Manual Matrix

- `ui`: check critical UX flow in browser and record expected vs actual.
- `api`: verify both route mounts (`/api/*` and `/gant/api/*`) and contract safety.
- `core`: verify affected calculations/serialization paths and nearby regression risks.

## Bugfix QA Matrix

- Reproduce bug before fix.
- Confirm reproduction no longer fails after fix.
- Validate happy path.
- Validate at least two edge cases.
- Validate nearby regression-prone areas.

## CI Failure Triage

- Identify first failing job and first real failing test (ignore cascading failures initially).
- Fix minimal root cause.
- Re-run affected tests first, then full baseline.

## Evidence Capture

- Record exact commands run.
- Record pass/fail result per command.
- Record manual checks performed and outcome.
- Record residual risk when full verification is not possible.
- Update `Docs/qa-implementation-log.md` with commit-stage history, failures, fixes, and rollback command.

## Conveyor Finish QA (Default Mode)

- For chat command `Заверши задачу`, run `npm run qa:agent` in chunks of 3 attempts.
- If a chunk fails, run agent auto-triage before user prompt:
  - identify first failing stage and concrete failure evidence;
  - classify failure as `task-introduced`, `baseline`, or `environment`;
  - apply minimal in-scope fix when safe and re-run `npm run qa:agent`;
  - capture triage + fix evidence in `Docs/qa-implementation-log.md`.
- Ask user whether to `повторить` (another 3-attempt chunk) or `пропустить` only if QA is still failing after auto-triage pass.
- If user selects `пропустить`, continue commit/push with QA result `билд не прошел` and record decision in `Docs/task-history.md`.
- Always record each attempt as `QA_ATTEMPT #n` in `Docs/task-history.md`.
