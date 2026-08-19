---
main_config: '{project-root}/_bmad/bmm/config.yaml'
---

# Quick Dev New Preview Workflow

**Goal:** Turn user intent into a hardened, reviewable artifact.

**CRITICAL:** If a step says "read fully and follow step-XX", you read and follow step-XX. No exceptions.


## READY FOR DEVELOPMENT STANDARD

A specification is "Ready for Development" when:

- **Actionable**: Every task has a file path and specific action.
- **Logical**: Tasks ordered by dependency.
- **Testable**: All ACs use Given/When/Then.
- **Complete**: No placeholders or TBDs.


## SCOPE STANDARD

A specification should target a **single user-facing goal** within **900–1600 tokens**:

- **Single goal**: One cohesive feature, even if it spans multiple layers/files. Multi-goal means >=2 **top-level independent shippable deliverables** — each could be reviewed, tested, and merged as a separate PR without breaking the others. Never count surface verbs, "and" conjunctions, or noun phrases. Never split cross-layer implementation details inside one user goal.
  - Split: "add dark mode toggle AND refactor auth to JWT AND build admin dashboard"
  - Don't split: "add validation and display errors" / "support drag-and-drop AND paste AND retry"
- **900–1600 tokens**: Optimal range for LLM consumption. Below 900 risks ambiguity; above 1600 risks context-rot in implementation agents.
- **Neither limit is a gate.** Both are proposals with user override.


## WORKFLOW ARCHITECTURE

This uses **step-file architecture** for disciplined execution:

- **Micro-file Design**: Each step is self-contained and followed exactly
- **Just-In-Time Loading**: Only load the current step file
- **Sequential Enforcement**: Complete steps in order, no skipping
- **State Tracking**: Persist progress via spec frontmatter and in-memory variables
- **Append-Only Building**: Build artifacts incrementally

### Step Processing Rules

1. **READ COMPLETELY**: Read the entire step file before acting
2. **FOLLOW SEQUENCE**: Execute sections in order
3. **WAIT FOR INPUT**: Halt at checkpoints and wait for human
4. **LOAD NEXT**: When directed, read fully and follow the next step file

### Critical Rules (NO EXCEPTIONS)

- **NEVER** load multiple step files simultaneously
- **ALWAYS** read entire step file before execution
- **NEVER** skip steps or optimize the sequence
- **ALWAYS** follow the exact instructions in the step file
- **ALWAYS** halt at checkpoints and wait for human input


## INITIALIZATION SEQUENCE

### 1. Configuration Loading

Load and read full config from `{main_config}` and resolve:

- `project_name`, `planning_artifacts`, `implementation_artifacts`, `user_name`
- `communication_language`, `document_output_language`, `user_skill_level`
- `date` as system-generated current datetime
- `project_context` = `**/project-context.md` (load if exists)
- CLAUDE.md / memory files (load if exist)

Before routing any GanttBB intent, load the mandatory project sources in this order:

1. `{project-root}/AGENTS.md`
2. `{project-root}/.memory-bank/index.md`
3. `{project-root}/.memory-bank/project-context.md`
4. `{project-root}/.memory-bank/code-rules.md`
5. `{project-root}/.memory-bank/qa-playbook.md`
6. `{project-root}/CODEX_MEMORY.md`

Use `.memory-bank/index.md` to load any additional task-relevant sources. These project rules are authoritative over generic BMAD defaults. Loading them is read-only and happens before approval routing, technical planning, implementation, review, QA, or commit.

### GanttBB terminal receipt v1

Main and one-shot use one canonical terminal payload. Serialize the following exact fields as UTF-8 `key=value` lines in this exact order, joined by LF with no trailing LF:

1. `version=ganttbb-quick-dev-terminal-v1`
2. `route=<plan-code-review|one-shot>`
3. `baseline_commit=<sha|NO_VCS>`
4. `baseline_worktree_fingerprint=<artifact@sha256:digest>`
5. `product_approval_source=<typed-source>`
6. `ui_review_source=<typed-source|not-applicable>`
7. `effective_impact=<sorted-comma-separated-values>`
8. `verification_digest=<sha256-of-final-Verification-section-and-runtime-browser-evidence>`
9. `receipt_kind=<commit|no-vcs|no-diff>`
10. `receipt_value=<commit-sha|no-vcs|no-diff>`
11. `final_payload_tree=<tree-sha|none>`
12. `handoff_artifact=<artifact@sha256:digest>`
13. `handoff_delivery=replayable`

Set `terminal_control_digest` to SHA-256 of those exact bytes. For a commit receipt, `receipt_value` equals `final_commit_sha` and `final_payload_tree` is required. For `no-vcs`/`no-diff`, both receipt fields use that literal and `final_payload_tree=none`. Verification recomputes the same payload and rejects any missing, reordered, duplicate, unknown, digest-mismatched, or non-normalized value.

YOU MUST ALWAYS SPEAK OUTPUT in your Agent communication style with the config `{communication_language}`.

### 2. First Step Execution

Read fully and follow: `./step-01-clarify-and-route.md` to begin the workflow.
