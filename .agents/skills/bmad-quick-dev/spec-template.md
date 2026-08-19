---
title: '{title}'
type: 'feature' # feature | bugfix | refactor | chore
created: '{date}'
status: 'draft' # draft | ready-for-dev | in-progress | in-review | done
product_approval_source: '' # owner-turn:<stable-ref>@sha256:<digest> | approved-plan:<path>#<marker>@sha256:<digest> | generated-prompt:<artifact>@sha256:<digest> | not-required:restores-approved-behavior | not-required:internal-non-behavioral | not-required:docs-only
ui_review_source: 'not-applicable' # generated-prompt:<artifact>@sha256:<digest> | owner-opt-out:<stable-ref>@sha256:<digest> | not-applicable
impact: [] # declared minimum; closing gate unions it with actual diff impact: governance | docs | scripts | tests | core | ui | api | backend | runtime
baseline_worktree_fingerprint: '' # <manifest-artifact>@sha256:<digest>; pre-mutation status + task-relevant tracked/untracked/ignored path digests
finalize_stage: 'review' # review | closing | commit | present | complete; terminal requires verified receipt/outcome and completed handoff
final_payload_tree: '' # sealed staged tree hash for commit recovery; excludes ignored BMAD control artifacts
final_commit_sha: '' # verified commit whose tree equals final_payload_tree
no_commit_outcome: '' # only no-vcs | no-diff, with evidence
verification_digest: '' # sha256 of final Verification section plus required runtime/browser evidence
handoff_artifact: '' # <ignored-summary-artifact>@sha256:<digest>; immutable prepared user summary
handoff_delivery: '' # replayable; at-least-once delivery, replay on uncertain resume
terminal_control_digest: '' # sha256 of workflow.md GanttBB terminal receipt v1 exact UTF-8 LF payload
context: [] # optional: `{project-root}/`-prefixed paths to project-wide standards/docs the implementation agent should load. Keep short — only what isn't already distilled into the spec body.
---

<!-- Target: 900–1300 tokens. Above 1600 = high risk of context rot.
     Never over-specify "how" — use boundaries + examples instead.
     Cohesive cross-layer stories (DB+BE+UI) stay in ONE file.
     IMPORTANT: Remove all HTML comments when filling this template. -->

<frozen-after-approval reason="human-owned intent — do not modify unless human renegotiates">

## Intent

<!-- What is broken or missing, and why it matters. Then the high-level approach — the "what", not the "how". -->

**Problem:** ONE_TO_TWO_SENTENCES

**Approach:** ONE_TO_TWO_SENTENCES

## Boundaries & Constraints

<!-- Three tiers: Always = invariant rules. Ask First = human-gated decisions. Never = out of scope + forbidden approaches. -->

**Always:** INVARIANT_RULES

**Ask First:** DECISIONS_REQUIRING_HUMAN_APPROVAL
<!-- Agent: if any of these trigger during execution, HALT and ask the user before proceeding. -->

**Never:** NON_GOALS_AND_FORBIDDEN_APPROACHES

## I/O & Edge-Case Matrix

<!-- If no meaningful I/O scenarios exist, DELETE THIS ENTIRE SECTION. Do not write "N/A" or "None". -->

| Scenario | Input / State | Expected Output / Behavior | Error Handling |
|----------|--------------|---------------------------|----------------|
| HAPPY_PATH | INPUT | OUTCOME | N/A |
| ERROR_CASE | INPUT | OUTCOME | ERROR_HANDLING |

</frozen-after-approval>

## Code Map

<!-- Agent-populated during planning. Annotated paths prevent blind codebase searching. -->

- `FILE` -- ROLE_OR_RELEVANCE
- `FILE` -- ROLE_OR_RELEVANCE

## Tasks & Acceptance

<!-- Tasks: backtick-quoted file path -- action -- rationale. Prefer one task per file; group tightly-coupled changes when splitting would be artificial. -->
<!-- If an I/O Matrix is present, include a task to unit-test its edge cases. -->
<!-- AC covers system-level behaviors not captured by the I/O Matrix. Do not duplicate I/O scenarios here. -->

**Execution:**
- [ ] `FILE` -- ACTION -- RATIONALE

**Acceptance Criteria:**
- Given PRECONDITION, when ACTION, then EXPECTED_RESULT

## Spec Change Log

<!-- Append-only. Populated by step-04 during review loops. Do not modify or delete existing entries.
     Each entry records: what finding triggered the change, what was amended, what known-bad state
     the amendment avoids, and any KEEP instructions (what worked well and must survive re-derivation).
     Empty until the first bad_spec loopback. -->

## Implementation Notes

<!-- Append-only. Populated during implementation only for decisions outside the frozen spec:
     underspecified choices, necessary deviations, tradeoffs, follow-up risks, or compatibility constraints.
     Do not log routine progress, completed tasks, QA output, or restatements of the spec.
     Empty until the first non-trivial implementation decision. -->

## Design Notes

<!-- If the approach is straightforward, DELETE THIS ENTIRE SECTION. Do not write "N/A" or "None". -->
<!-- Design rationale and golden examples only when non-obvious. Keep examples to 5–10 lines. -->

DESIGN_RATIONALE_AND_EXAMPLES

## Verification

<!-- Mandatory for every code-changing Quick Dev route. Delete only when the workflow produces no code/config/governance mutation. -->
<!-- How the agent confirms its own work. Prefer CLI commands. When no narrow CLI check applies, use the smallest broader deterministic check before the closing gate. -->

**Targeted checks:**
- `COMMAND` -- expected: SUCCESS_CRITERIA after each logical change batch

**Closing gate:**
- `npm run qa:agent` or applicable `npm run task:qa:agent` wrapper -- expected: full deterministic PASS before `done` or commit

**Impact evidence:**
- Reconcile declared `impact` with the final diff and use their union; never downgrade actual impact.
- `ui` -- real browser oracle plus applicable task-scoped preview
- `api` / `backend` / `runtime` -- applicable task-scoped runtime/route evidence
- `governance` / `docs` / `scripts` / `tests` only -- explicitly record preview/browser as not applicable; do not start them for ceremony

**Manual checks (if no CLI):**
- WHAT_TO_INSPECT_AND_EXPECTED_STATE
