---
deferred_work_file: '{implementation_artifacts}/deferred-work.md'
---

# Step One-Shot: Implement, Review, Present

## RULES

- YOU MUST ALWAYS SPEAK OUTPUT in your Agent communication style with the config `{communication_language}`
- NEVER auto-push.
- GanttBB product approval and UI design review are independent gates even on the one-shot route.

## INSTRUCTIONS

### Implement

If `{spec_file}` already has `route: 'one-shot'`, verify its immutable baseline manifest and dispatch directly to the first incomplete `one_shot_stage`; do not execute initialization again. Valid stages are `implement`, `review`, `trace`, `closing`, `commit`, `present`, and `complete`. `complete` is terminal only with route-specific commit/no-commit receipt, digest-matching immutable handoff artifact, `handoff_delivery: replayable`, and valid terminal control digest; a no-commit route does not require a Git payload tree. All other states resume their matching heading even if a legacy/interrupted artifact has status `done`; `present` jumps directly to Present without rerunning QA/commit, while verified `complete` replays the saved handoff when delivery is uncertain/requested.

Only when no one-shot trace exists: before any file or state mutation, persist an `in-progress` `{spec_file}` trace with clarified intent, boundaries/acceptance inputs, `route: 'one-shot'`, `one_shot_stage: 'implement'`, resolvable typed `product_approval_source` (or an allowed closed `not-required:` category when no product gate applies), independently resolved typed `ui_review_source`, declared `impact`, `baseline_worktree_fingerprint: '<manifest-artifact>@sha256:<digest>'`, and an initial `## Verification` log. The manifest must include exact initial status and safe digests for task-relevant tracked, staged, untracked, and ignored/state paths; HALT on unexplained dirt or ownership ambiguity. Never overwrite this baseline during resume.

- A feature or behavior change without a recorded exact product approval source must route to the GanttBB feature product plan and HALT.
- An `ui` change without the exact generated implementation prompt or exact-task owner opt-out must route to interactive design review and HALT. Product approval does not satisfy this gate.
- Spec status, a small diff, and zero-blast-radius classification are never approval evidence.

Implement the clarified intent directly. Before each batch, derive planned paths/behavior and impact, union it with declared impact, and revalidate product/UI gates. Capture a rollback-ready snapshot for exact task-owned paths/hunks; do not mutate first and ask later.

After each logical change batch, run the targeted deterministic check for the changed seam and immediately record the exact command, result, and checked snapshot in `## Verification`. Recompute actual impact from the changed paths/behavior, union it with declared/planned impact without downgrade, and persist expansions. If post-batch inspection exposes an unmet gate, restore only that batch's exact task-owned changes from its snapshot, verify exact equality with the pre-batch fingerprint, and HALT blocked on restore failure/overlap; never broad-revert or overwrite unrelated work. On FAIL, keep the spec `in-progress`, fix, and rerun before review. Set `one_shot_stage: 'review'` only after implementation checks pass.

### Review

Invoke the `bmad-review-adversarial-general` skill in a subagent with the changed files. The subagent gets NO conversation context — to avoid anchoring bias. If no sub-agents are available, write the changed files to a review prompt file in `{implementation_artifacts}` and HALT. Ask the human to run the review in a separate session and paste back the findings.

### Classify

Deduplicate all review findings. Three categories only:

- **patch** — trivially fixable. Auto-fix immediately.
- **defer** — pre-existing issue not caused by this change. Append to `{deferred_work_file}`.
- **reject** — noise. Drop silently.

If a finding is caused by this change but too significant for a trivial patch, HALT and present it to the human for decision before proceeding.

Before every auto-patch, derive planned paths/behavior and impact, revalidate product/UI gates, and capture an exact task-owned pre-patch snapshot. After the patch, rerun and record the targeted check and recompute effective impact. On unmet gate or failed check, restore the exact patch, verify equality with the pre-patch snapshot, and HALT blocked on restore failure/overlap. If the patch materially changes behavior, impact, or the diff, repeat the blind adversarial review before continuing. Set `one_shot_stage: 'trace'` only after review is clean.

### Generate Spec Trace

Set `{title}` = a concise title derived from the clarified intent.

Complete the existing `{spec_file}` trace using `./spec-template.md`. Retain its typed approval/impact frontmatter as the single source of truth and fill only these sections — delete all others:

1. **Frontmatter** — set `title: '{title}'`, `type`, `created`, `status: 'in-review'`, `one_shot_stage: 'closing'`. Retain `route: 'one-shot'`, `product_approval_source`, `ui_review_source`, `impact`, and `baseline_worktree_fingerprint`.
2. **Title and Intent** — `# {title}` heading and `## Intent` with **Problem** and **Approach** lines. Reuse the summary you already generated for the terminal.
3. **Verification** — record targeted checks, the full closing gate, and applicable runtime/browser evidence.
4. **Suggested Review Order** — append after Intent. Build using the same convention as `./step-05-present.md` § "Generate Suggested Review Order" (spec-file-relative links, concern-based ordering, ultra-concise framing).

### Closing Gate

Before `done` or commit, derive actual impact from the final diff, union it with declared impact without downgrade, then apply the same impact-aware gate as `./step-05-present.md`:

- Any UI impact requires the task-scoped preview and real browser oracle. If effective impact contains `ui` / `api` / `backend` / `runtime` and canonical rules require a checkpoint/preview, targeted PASS plus `npm run task:qa:agent` is mandatory; a missing required wrapper is a blocker, not a reason to downgrade.
- Otherwise targeted PASS plus full `npm run qa:agent` is mandatory. Governance/docs/scripts/tests-only work explicitly skips preview/browser. API records real affected-route requests and applicable `/api/*` + `/gant/api/*` parity; backend records startup/health plus the affected operation; other runtime work records its authoritative acceptance read-back.
- Any missing or failed evidence keeps status `in-review` and forbids a local commit.

Review output is not QA evidence. After all applicable checks pass, keep status `in-review` and set `one_shot_stage: 'commit'`. If that mutation affects a tracked task file, rerun its targeted contract check; on failure restore stage `closing`. Do not mark `done` yet.

### Commit

On entry, recover a previously successful commit only when `HEAD^{tree}` equals persisted `final_payload_tree`, HEAD descends from the baseline, and task-owned index/worktree/untracked/state has no unexplained drift; persist `final_commit_sha` and never call it `no-diff`. Otherwise stage only explicit task-owned paths, assert the cached set exactly matches, compute/persist `final_payload_tree` from the staged index, and exclude mutable ignored BMAD control artifacts from this payload seal. Recompare the staged tree immediately before creating the local commit, then verify the commit tree and absence of unexplained post-commit residue before persisting `final_commit_sha`; or persist typed `no_commit_outcome: no-vcs|no-diff` only when proven. Set `one_shot_stage: 'present'` and continue to the Present section. Never include unrelated changes and never push.

### Present

1. Open the spec in the user's editor so they can click through the Suggested Review Order:
   - Resolve two absolute paths: (1) the repository root (`git rev-parse --show-toplevel` — returns the worktree root when in a worktree, project root otherwise; if this fails, fall back to the current working directory), (2) `{spec_file}`. Run `code -r "{absolute-root}" "{absolute-spec-file}"` — the root first so VS Code opens in the right context, then the spec file. Always double-quote paths to handle spaces and special characters.
   - If `code` is not available (command fails), skip gracefully and tell the user the spec file path instead.
2. Prepare the summary, persist it as an ignored immutable `handoff_artifact` with SHA-256, and include:
   - The commit hash (if one was created).
   - List of files changed with one-line descriptions. Any file paths shown in conversation/terminal output must use CWD-relative format (no leading `/`) with `:line` notation (e.g., `src/path/file.ts:42`) for terminal clickability — this differs from spec-file links which use spec-file-relative paths.
   - Review findings breakdown: patches applied, items deferred, items rejected. If all findings were rejected, say so.
   - A note that the spec is open in their editor (or the file path if it couldn't be opened). Mention that `{spec_file}` now contains a Suggested Review Order.
   - **Navigation tip:** "Ctrl+click (Cmd+click on macOS) the links in the Suggested Review Order to jump to each stop."
3. Offer to push and/or create a pull request.
4. After editor-open and handoff preparation complete, set status `done`, stage `complete`, and `handoff_delivery: replayable`; compute `verification_digest` and the exact `workflow.md` GanttBB terminal receipt v1 digest, then deliver the prepared summary and HALT. Terminal resume recomputes the same payload and replays the immutable handoff under at-least-once semantics when delivery is uncertain/requested.

HALT and wait for human input.

Workflow complete.
