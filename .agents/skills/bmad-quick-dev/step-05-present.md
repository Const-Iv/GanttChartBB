---
---

# Step 5: Present

## RULES

- YOU MUST ALWAYS SPEAK OUTPUT in your Agent communication style with the config `{communication_language}`
- NEVER auto-push.
- Never set `done` or create a local commit until the impact-aware deterministic and runtime/browser gates below pass for the current diff.

## INSTRUCTIONS

### Resume Dispatcher

Read `finalize_stage` before doing anything else:

- `review` or `closing`: continue with Generate Suggested Review Order and the Closing Gate.
- `commit`: skip generation/QA and jump to Commit and Present item 2 for receipt recovery or sealed commit completion.
- `present`: verify the receipt and current task-owned worktree/state, then jump directly to Commit and Present item 6; do not rerun QA or commit.
- `complete`: verify terminal receipt, handoff artifact digest, and terminal control digest. Replay the saved handoff on uncertain/requested delivery, then HALT without reimplementation.

### Generate Suggested Review Order

Read `{baseline_commit}` from `{spec_file}` frontmatter and construct the diff of all changes since that commit.

Read `## Implementation Notes` from `{spec_file}`. Use these notes to frame reviewer attention when they explain a non-obvious implementation choice, but do not duplicate them inside `## Suggested Review Order`.

Upsert exactly one `## Suggested Review Order` section in `{spec_file}` **after the last existing section**: replace an existing section on re-entry instead of appending a duplicate. Do not modify the Code Map.

Build the trail as an ordered sequence of **stops** — clickable `path:line` references with brief framing — optimized for a human reviewer reading top-down to understand the change:

1. **Order by concern, not by file.** Group stops by the conceptual concern they address (e.g., "validation logic", "schema change", "UI binding"). A single file may appear under multiple concerns.
2. **Lead with the entry point** — the single highest-leverage file:line a reviewer should look at first to grasp the design intent.
3. **Inside each concern**, order stops from most important / architecturally interesting to supporting. Lightly bias toward higher-risk or boundary-crossing stops.
4. **End with peripherals** — tests, config, types, and other supporting changes come last.
5. **Every code reference is a clickable spec-file-relative link.** Compute each link target as a relative path from `{spec_file}`'s directory to the changed file. Format each stop as a markdown link: `[short-name:line](../../path/to/file.ts#L42)`. Use a `#L` line anchor. Use the file's basename (or shortest unambiguous suffix) plus line number as the link text. The relative path must be dynamically derived — never hardcode the depth.
6. **Each stop gets one ultra-concise line of framing** (≤15 words) — why this approach was chosen here and what it achieves in the context of the change. No paragraphs.

Format each stop as framing first, link on the next indented line:

```markdown
## Suggested Review Order

**{Concern name}**

- {one-line framing}
  [`file.ts:42`](../../src/path/to/file.ts#L42)

- {one-line framing}
  [`other.ts:17`](../../src/path/to/other.ts#L17)

**{Next concern}**

- {one-line framing}
  [`file.ts:88`](../../src/path/to/file.ts#L88)
```

> The `../../` prefix above is illustrative — compute the actual relative path from `{spec_file}`'s directory to each target file.

When there is only one concern, omit the bold label — just list the stops directly.

### GanttBB Closing Gate

Evaluate the current diff against the `impact` and `## Verification` contract in `{spec_file}` before changing status:

1. Derive `actual_impact` from every tracked, staged, and untracked path in the task diff plus the behavior it changes. Set `effective_impact` to the union of declared and actual impact; never downgrade. Persist any expansion. If the expansion exposes `ui` work without the exact UI source, or material product drift, keep `in-review` and return to the corresponding owner gate before QA.
2. Re-run or validate the targeted deterministic checks against the current post-review snapshot.
3. Run exactly one full deterministic route, with runtime impact taking precedence over mixed non-runtime values:
   - Any `ui` impact always requires the canonical task-scoped preview/browser route. If `effective_impact` contains `ui`, `api`, `backend`, or `runtime` and the canonical task checkpoint/preview is required, run `npm run task:qa:agent`; its internal full `qa:agent` result must pass. If that required wrapper/preview cannot run after normal recovery, HALT as blocked; do not silently fall back.
   - Otherwise run `npm run qa:agent`, including runtime work only when the canonical project rules explicitly make a task checkpoint/preview unnecessary. Runtime/route evidence below remains mandatory.
4. Add impact evidence without replacing the full gate:
   - `ui`: exercise the real browser oracle on the task-scoped preview and record exact URL, expected/actual visible result, focus/close/click behavior where relevant, and zero console/runtime errors.
   - `api`: record a real request to every affected route family and verify the response contract; include `/api/*` and `/gant/api/*` parity when both mounts apply.
   - `backend`: record startup/health plus the affected operation's real task-scoped read-back.
   - other runtime behavior: record the authoritative task-scoped live/read-back named by the acceptance criteria. "Not applicable" requires a concrete canonical-rule reason; it cannot erase all runtime evidence.
   - Governance/docs/scripts/tests-only work: explicitly record `preview/browser: not applicable (non-runtime impact)` and do not start frontend/backend.
5. Record exact commands and results in `## Verification`, never in `## Implementation Notes`.

If any targeted, full, runtime, preview, or browser requirement fails or is missing, keep the status not-done (`in-review`), create no commit, report the first blocker, and return to the smallest affected implementation/review step. Review findings or model confidence cannot waive a failed gate.

### Commit and Present

1. Only after the closing gate passes, keep status `in-review` and set `finalize_stage: 'commit'`. If this mutation changes a tracked task file, rerun its targeted contract check; on failure restore `finalize_stage: 'closing'` and return to the affected step.
2. On entry to `finalize_stage: commit`, recover before mutating: if `HEAD^{tree}` equals the persisted `final_payload_tree`, the commit descends from `{baseline_commit}`, and task-owned index/worktree/untracked/state has no unexplained drift from the sealed post-commit expectation, persist `final_commit_sha: HEAD` as the recovered receipt and continue to presentation. Never reinterpret this state as `no-diff`.
3. Otherwise, if version control is available and task-owned files are dirty, stage only the explicit task-owned paths and assert the complete cached path set equals that explicit set; HALT if unrelated/pre-existing paths are staged. Compute the staged index tree hash as `final_payload_tree` and persist it in the ignored BMAD control spec. The commit-payload seal covers the staged tree plus required runtime/state evidence but explicitly excludes mutable ignored BMAD control artifacts, whose terminal digest is recorded separately after completion.
4. Allow no commit-payload mutation after the seal. Recompare the staged tree immediately before commit, then create the local commit from the already-staged task-owned index using the project's mandatory commit format. Verify its tree equals `final_payload_tree` and verify task-owned index/worktree/untracked/state has no unexplained post-commit residue before persisting `final_commit_sha`; otherwise return to `closing`. Never include unrelated changes and do not push. If VCS is unavailable or there is genuinely no task diff relative to baseline, persist only typed `no_commit_outcome: no-vcs|no-diff` with evidence; no Git tree is required for this route.
5. After a verified commit receipt or typed no-commit outcome, keep status non-done and set `finalize_stage: 'present'`.
6. Open the spec in the user's editor so they can click through the Suggested Review Order:
   - Resolve two absolute paths: (1) the repository root (`git rev-parse --show-toplevel` — returns the worktree root when in a worktree, project root otherwise; if this fails, fall back to the current working directory), (2) `{spec_file}`. Run `code -r "{absolute-root}" "{absolute-spec-file}"` — the root first so VS Code opens in the right context, then the spec file. Always double-quote paths to handle spaces and special characters.
   - If `code` is not available (command fails), skip gracefully and tell the user the spec file path instead.
7. Prepare the summary for the user, including the verified commit hash or typed no-commit outcome. Persist the exact summary in an ignored immutable `handoff_artifact` and store its SHA-256. Any file paths shown in conversation/terminal output must use CWD-relative format (no leading `/`) with `:line` notation (e.g., `src/path/file.ts:42`). Include:
   - A note that the spec is open in their editor (or the file path if it couldn't be opened). Mention that `{spec_file}` now contains a Suggested Review Order.
   - A note to summarize whether any notes were added in `## Implementation Notes`; this does not replace verification or QA evidence.
   - **Navigation tip:** "Ctrl+click (Cmd+click on macOS) the links in the Suggested Review Order to jump to each stop."
   - Offer to push and/or create a pull request.
8. After the handoff artifact and editor-open attempt are recorded, set `{spec_file}` status to `done`, `finalize_stage: 'complete'`, and `handoff_delivery: 'replayable'`. Compute `verification_digest`, then compute `terminal_control_digest` using the exact `workflow.md` GanttBB terminal receipt v1 serialization. Then deliver the prepared summary. Because the chat transport offers no transactional send receipt, terminal resume uses at-least-once semantics: verify and replay the immutable handoff when delivery is uncertain/requested. Never auto-push.

Workflow complete.
