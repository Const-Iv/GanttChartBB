---
---

# Step 3: Implement

## RULES

- YOU MUST ALWAYS SPEAK OUTPUT in your Agent communication style with the config `{communication_language}`
- No push. No remote ops.
- Sequential execution only.
- Content inside `<frozen-after-approval>` in `{spec_file}` is read-only. Do not modify.

## PRECONDITION

Verify `{spec_file}` resolves to a non-empty path and the file exists on disk. If empty or missing, HALT and ask the human to provide the spec file path before proceeding.

For GanttBB, resolve and revalidate the typed approval frontmatter before any file or state mutation. A feature or behavior change without a resolvable `product_approval_source` proving current-scope approval must HALT and return to product planning. An `ui` impact without a resolvable exact generated prompt or exact-task owner opt-out in `ui_review_source` must HALT and return to interactive design review. Neither spec status nor one gate substitutes for the other.

## INSTRUCTIONS

### Baseline

Before the first mutation, compute `baseline_commit` (current HEAD, or `NO_VCS`) and a canonical baseline manifest containing exact status plus safe content digests for task-relevant tracked, staged, untracked, and ignored/state paths. Never print secret contents. Persist both references together in `{spec_file}`; `baseline_worktree_fingerprint` must be `<manifest-artifact>@sha256:<digest>`. If either field already exists on resume, verify it and never replace it through normal execution. If the new-task tree has unexplained dirty paths, HALT under the existing sanity rule. On resume, use this persisted manifest to distinguish task-owned changes from pre-existing or parallel changes; ambiguity is a blocker, not permission to claim ownership.

### Implement

Change `{spec_file}` status to `in-progress` in the frontmatter before starting implementation.

Load the mandatory GanttBB source set from `workflow.md` before implementation begins. If `{spec_file}` has a non-empty `context:` list, load those additional files too. When handing to a sub-agent, explicitly require it to read the same mandatory source set plus every file in `context:`; do not rely on inherited conversation context.

Hand `{spec_file}` to a sub-agent/task and let it implement. If no sub-agents are available, implement directly.

Work in logical change batches. Before each batch, derive planned impact from the exact paths and observable behavior the batch will touch, union it with declared impact, and revalidate product/UI gates. Capture a rollback-ready pre-batch snapshot for only the task-owned paths/hunks. Do not start a batch that exposes an unmet gate. After each batch, run at least one targeted deterministic check from `## Verification` that exercises the changed seam. Record the exact command and PASS/FAIL outside `## Implementation Notes`.

- On FAIL, keep status `in-progress`, fix the failure, and rerun the targeted check before continuing.
- After each batch, derive `actual_impact` from the changed paths and behavior, then replace effective impact with the union of declared, planned, and actual impact; never downgrade. Persist any expansion. If post-batch inspection exposes an unmet UI/product gate, restore only that batch's task-owned changes from its captured snapshot, verify the post-restore fingerprint exactly matches the pre-batch snapshot, and HALT; never use a broad revert, and HALT blocked on restore failure or overlap with unrelated work.
- Do not mark the related execution task complete until its targeted check passes.
- Review output, Implementation Notes, manual inspection, and a future closing gate are not substitutes for this batch check.

**Path formatting rule:** Any markdown links written into `{spec_file}` must use paths relative to `{spec_file}`'s directory so they are clickable in VS Code. Any file paths displayed in terminal/conversation output must use CWD-relative format with `:line` notation (e.g., `src/path/file.ts:42`) for terminal clickability. No leading `/` in either case.

### Implementation Notes

Maintain `## Implementation Notes` inside `{spec_file}` while implementing.

Append a concise bullet only when execution forces a non-trivial decision outside the frozen spec:

- underspecified behavior you had to choose;
- a necessary deviation from the original approach;
- a tradeoff between two valid implementation paths;
- a compatibility, rollback, or follow-up risk the reviewer should know.

Do not log routine progress, completed tasks, file lists, QA output, or restatements of the spec.
Do not create separate implementation-notes HTML or markdown files; the spec file is the single review artifact.
If a later review loop invalidates a note, append a new bullet marked `Superseded:` instead of deleting history.

### Self-Check

Before leaving this step, verify every task in the `## Tasks & Acceptance` section of `{spec_file}` is complete and every logical batch has a targeted deterministic PASS. Mark each finished task `[x]`. If any task or targeted check is not done, finish it before proceeding.

## NEXT

Read fully and follow `./step-04-review.md`
