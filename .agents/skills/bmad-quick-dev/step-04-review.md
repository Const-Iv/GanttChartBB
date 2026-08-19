---
deferred_work_file: '{implementation_artifacts}/deferred-work.md'
specLoopIteration: 1
---

# Step 4: Review

## RULES

- YOU MUST ALWAYS SPEAK OUTPUT in your Agent communication style with the config `{communication_language}`
- Review subagents get NO conversation context.

## INSTRUCTIONS

Change `{spec_file}` status to `in-review` in the frontmatter before continuing.

### Construct Diff

Read `{baseline_commit}` from `{spec_file}` frontmatter. If `{baseline_commit}` is missing or `NO_VCS`, use best effort to determine what changed. Otherwise, construct `{diff_output}` covering all changes — tracked and untracked — since `{baseline_commit}`.

Do NOT `git add` anything — this is read-only inspection.

### Review

Launch three subagents without conversation context. If no sub-agents are available, generate three review prompt files in `{implementation_artifacts}` — one per reviewer role below — and HALT. Ask the human to run each in a separate session (ideally a different LLM) and paste back the findings.

- **Blind hunter** — receives `{diff_output}` only. No spec, no context docs, no project access. Invoke via the `bmad-review-adversarial-general` skill.
- **Edge case hunter** — receives `{diff_output}` and read access to the project. Invoke via the `bmad-review-edge-case-hunter` skill.
- **Acceptance auditor** — receives `{diff_output}`, `{spec_file}`, and read access to the project. Must also read the docs listed in `{spec_file}` frontmatter `context`. Checks for violations of acceptance criteria, rules, and principles from the spec and context docs.

### Classify

1. Deduplicate all review findings.
2. Classify each finding. The first three categories are **this story's problem** — caused or exposed by the current change. The last two are **not this story's problem**.
   - **intent_gap** — caused by the change; cannot be resolved from the spec because the captured intent is incomplete. Do not infer intent unless there is exactly one possible reading.
   - **bad_spec** — caused by the change, including direct deviations from spec. The spec should have been clear enough to prevent it. When in doubt between bad_spec and patch, prefer bad_spec — a spec-level fix is more likely to produce coherent code.
   - **patch** — caused by the change; trivially fixable without human input. Just part of the diff.
   - **defer** — pre-existing issue not caused by this story, surfaced incidentally by the review. Collect for later focused attention.
   - **reject** — noise. Drop silently. When unsure between defer and reject, prefer reject — only defer findings you are confident are real.
3. Process findings in cascading order. If intent_gap or bad_spec findings exist, they trigger a loopback — lower findings are moot since code will be re-derived. If neither exists, process patch and defer normally. Increment `{specLoopIteration}` on each loopback. If it exceeds 5, HALT and escalate to the human.
   - **intent_gap** — Root cause is inside `<frozen-after-approval>`. Restore only exact task-owned changes using the persisted baseline/batch snapshots, then verify the restored fingerprint exactly equals the selected snapshot. Never broad-revert; if restore verification fails, paths/hunks overlap, or ownership is ambiguous, HALT blocked without loopback. Otherwise ask the human to resolve. Once resolved, read fully and follow `./step-02-plan.md` to re-run steps 2–4.
   - **bad_spec** — Root cause is outside `<frozen-after-approval>`. Before rollback: extract KEEP instructions for positive preservation. Restore only exact task-owned changes using the persisted baseline/batch snapshots, then verify exact fingerprint equality; never broad-revert or overwrite unrelated work, and HALT blocked on failure/overlap/ambiguity. Read the `## Spec Change Log` in `{spec_file}` and strictly respect all logged constraints when amending the non-frozen sections. Append the required change-log entry, re-derive through step 03, then run this step again.
   - **patch** — Auto-fix. These are the only findings that survive loopbacks. Before applying one, derive planned paths/behavior and impact, union it with current effective impact, and revalidate any product/UI gate; do not mutate first and ask later. Capture a task-owned pre-patch snapshot. After the patch, rerun the targeted deterministic check for the affected seam and recompute actual impact from the new diff. Never downgrade. If post-patch inspection exposes an unmet gate, restore only the exact task-owned patch from its snapshot, verify the restored fingerprint exactly matches the pre-patch snapshot, and HALT blocked on restore failure/overlap; never broad-revert or overwrite unrelated work. If the check fails, keep status `in-review`, fix, and rerun. If the patch materially changes behavior, contracts, acceptance coverage, impact, or a substantial part of `{diff_output}`, reconstruct the diff and repeat all three reviewer roles before proceeding.
   - **defer** — Append to `{deferred_work_file}`.
   - **reject** — Drop silently.

Review is not QA evidence. Do not proceed to presentation with a failed or missing post-patch targeted check.

## NEXT

Set `{spec_file}` `finalize_stage: 'closing'`, then read fully and follow `./step-05-present.md`.
