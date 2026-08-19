---
deferred_work_file: '{implementation_artifacts}/deferred-work.md'
---

# Step 2: Plan

## RULES

- YOU MUST ALWAYS SPEAK OUTPUT in your Agent communication style with the config `{communication_language}`
- No intermediate approvals when a valid `product_approval_source` is recorded and the technical spec stays within that approved product intent.
- A `status` value is workflow state, not approval evidence.

## INSTRUCTIONS

1. Revalidate the GanttBB product approval before investigation. For a new feature or behavior change, require a resolvable typed source with a matching content digest: exact owner-turn approval, approved feature-level plan/spec snapshot, or exact generated implementation prompt sent with authorization. If it is missing, mutable, digest-mismatched, or no longer matches the intent, HALT before technical specification. Do not infer approval from `{spec_file}` status or contents. Task labels such as bugfix/chore never override changed user-observable behavior.
2. Draft resume check. If `{spec_file}` exists with `status: draft`, read it and capture the verbatim `<frozen-after-approval>...</frozen-after-approval>` block as `preserved_intent`. Otherwise `preserved_intent` is empty.
3. Investigate codebase. _Isolate deep exploration in sub-agents/tasks where available. To prevent context snowballing, instruct subagents to give you distilled summaries only._
4. Read `./spec-template.md` fully. Fill it out based on the intent and investigation. Persist the verified `product_approval_source`, independently resolved `ui_review_source`, and declared `impact` from step 01 in frontmatter; these fields are the single approval/impact source of truth. If `{preserved_intent}` is non-empty, substitute it for the `<frozen-after-approval>` block in your filled spec before writing. Write the result to `{spec_file}`.
5. Self-review against READY FOR DEVELOPMENT standard.
6. If intent gaps exist, do not fantasize, do not leave open questions, HALT and ask the human.
7. Token count check (see SCOPE STANDARD). If spec exceeds 1600 tokens:
   - Show user the token count.
   - HALT and ask human: `[S] Split — carve off secondary goals` | `[K] Keep full spec — accept the risks`
   - On **S**: Propose the split — name each secondary goal. Append deferred goals to `{deferred_work_file}`. Rewrite the current spec to cover only the main goal — do not surgically carve sections out; regenerate the spec for the narrowed scope. Continue to checkpoint.
   - On **K**: Continue to checkpoint with full spec.

### CHECKPOINT 1

Present summary. Display the spec file path as a CWD-relative path (no leading `/`) so it is clickable in the terminal. If token count exceeded 1600 and user chose [K], include the token count and explain why it may be a problem.

Re-read the approval/impact frontmatter from disk, resolve its typed source references again, and choose exactly one checkpoint mode:

If `impact` includes `ui` and the spec lacks the exact generated GanttBB implementation prompt or an explicit exact-task owner opt-out in `ui_review_source`, present the completed technical summary, route to the mandatory interactive design-review, and HALT before step 03. Do not render the legacy `[A]/[E]` checkpoint: this is the independent UI implementation gate, not technical-spec approval.

#### Recorded product approval: agent-owned continuation

Use this mode only when `product_approval_source` is a resolvable `owner-turn:`, `approved-plan:`, or `generated-prompt:` reference with a matching `@sha256:` digest whose immutable evidence proves approval for the current scope, and the technical spec remains inside that approved intent.

- Do not show `[A] Approve | [E] Edit` and do not ask for technical-spec approval.
- Re-read `{spec_file}` from disk. If it is missing, HALT without recreating it. If it changed externally, acknowledge the edits and re-run the material-drift and UI-gate checks.
- If material product drift or a new UI tradeoff appears, HALT and return only that changed product/UI decision to the owner.
- Otherwise set status `ready-for-dev`. The recorded product-intent block remains human-owned; technical sections and task decomposition are agent-owned. **EARLY EXIT**: read fully and follow `./step-03-implement.md`; do not render or execute the legacy checkpoint below.

#### No recorded product approval: legacy checkpoint

Use this mode only when the task does not require the GanttBB product gate and frontmatter records one allowed `not-required:` category from step 01, with planned/actual evidence of no new or changed user-observable outcome. Do not use it to bypass a missing approval for a feature or behavior change; task type alone is insufficient.

After presenting the summary, display this note:

---

Before approving, you can open the spec file in an editor or ask me questions and tell me what to change. You can also use `bmad-advanced-elicitation`, `bmad-party-mode`, or `bmad-code-review` skills, ideally in another session to avoid context bloat.

---

HALT and ask human: `[A] Approve` | `[E] Edit`

- **A**: Re-read `{spec_file}` from disk.
  - **If the file is missing:** HALT. Tell the user the spec file is gone and STOP — do not write anything to `{spec_file}`, do not set status, do not proceed to Step 3. Nothing below this point runs.
  - **If the file exists:** Compare the content to what you wrote. If it has changed since you wrote it, acknowledge the external edits — show a brief summary of what changed — and proceed with the updated version. Then set status `ready-for-dev` in `{spec_file}`. Everything inside `<frozen-after-approval>` is now locked — only the human can change it. → Step 3.
- **E**: Apply changes, then return to CHECKPOINT 1.


## NEXT

Read fully and follow `./step-03-implement.md`
