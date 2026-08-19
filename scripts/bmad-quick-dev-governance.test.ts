import { describe, expect, it } from "vitest";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const quickDevDir = path.join(process.cwd(), ".agents", "skills", "bmad-quick-dev");

function readQuickDevFile(fileName: string): string {
  return fs.readFileSync(path.join(quickDevDir, fileName), "utf8");
}

function expectInOrder(content: string, fragments: string[]): void {
  let cursor = -1;

  for (const fragment of fragments) {
    const next = content.indexOf(fragment, cursor + 1);
    expect(next, `Expected ${JSON.stringify(fragment)} after offset ${cursor}`).toBeGreaterThan(cursor);
    cursor = next;
  }
}

function terminalPayload(overrides: Partial<Record<string, string>> = {}): string {
  const values = {
    version: "ganttbb-quick-dev-terminal-v1",
    route: "plan-code-review",
    baseline_commit: "abc123",
    baseline_worktree_fingerprint: "baseline.md@sha256:111",
    product_approval_source: "owner-turn:approval.md@sha256:222",
    ui_review_source: "not-applicable",
    effective_impact: "governance,tests",
    verification_digest: "333",
    receipt_kind: "commit",
    receipt_value: "def456",
    final_payload_tree: "tree789",
    handoff_artifact: "handoff.md@sha256:444",
    handoff_delivery: "replayable",
    ...overrides,
  };

  return Object.entries(values).map(([key, value]) => `${key}=${value}`).join("\n");
}

describe("bmad quick-dev GanttBB governance", () => {
  it("loads Codex-primary GanttBB sources before routing", () => {
    const workflow = readQuickDevFile("workflow.md");

    expectInOrder(workflow, [
      "{project-root}/AGENTS.md",
      "{project-root}/.memory-bank/index.md",
      "{project-root}/.memory-bank/project-context.md",
      "{project-root}/.memory-bank/code-rules.md",
      "{project-root}/.memory-bank/qa-playbook.md",
      "{project-root}/CODEX_MEMORY.md",
      "### 2. First Step Execution",
    ]);
  });

  it("guards product and UI approval independently before resume routing", () => {
    const route = readQuickDevFile("step-01-clarify-and-route.md");

    expectInOrder(route, [
      "GanttBB approval guard",
      "product_approval_source",
      "ui_review_source",
      "Product approval does not satisfy the UI gate",
      "before an **EARLY EXIT**",
    ]);
    expect(route).toContain("spec `status`");
    expect(route).toContain("owner-turn:<stable-ref>");
    expect(route).toContain("@sha256:<digest>");
    expect(route).toContain("not-required:restores-approved-behavior");
    expect(route).toContain("generated-but-unsent prompt");
    expect(route).toContain("Frontmatter is the single approval/impact source of truth");
    expect(route).toContain("a draft may enter step 02 after product approval");
    expect(route).toContain("Do not create a technical spec");
    expect(route).toContain("material product drift");
    expect(route).toContain("Treat `done`/`complete` as terminal only after the canonical receipt verifies");
    expect(route).toContain("plus route-aware incomplete or invalid-terminal `done`");
    expectInOrder(route, [
      "invalid approval/UI/baseline source returns to its corresponding gate",
      "mismatch in effective impact, `verification_digest`, or other protected QA/runtime control sets status `in-review` and stage `closing`",
      "a receipt/tree mismatch sets stage `commit`",
      "a handoff artifact/delivery mismatch sets stage `present`",
    ]);
    expect(route).toContain("Never recompute a mismatched protected digest in `present`");
  });

  it("persists approval trace, impact, and verification contract in specs", () => {
    const template = readQuickDevFile("spec-template.md");

    expect(template.match(/^product_approval_source:/gm)).toHaveLength(1);
    expect(template.match(/^ui_review_source:/gm)).toHaveLength(1);
    expect(template).toContain("impact: []");
    expect(template).toContain("baseline_worktree_fingerprint:");
    expect(template).toContain("finalize_stage: 'review'");
    expect(template).toContain("final_payload_tree:");
    expect(template).toContain("final_commit_sha:");
    expect(template).toContain("no_commit_outcome:");
    expect(template).toContain("verification_digest:");
    expect(template).toContain("handoff_artifact:");
    expect(template).toContain("handoff_delivery:");
    expect(template).toContain("terminal_control_digest:");
    expect(template).not.toContain("not-required:<reason>");
    expect(template).toContain("owner-turn:<stable-ref>");
    expect(template).toContain("approved-plan:<path>#<marker>@sha256:<digest>");
    expect(template).toContain("generated-prompt:<artifact>@sha256:<digest>");
    expect(template).toContain("Mandatory for every code-changing Quick Dev route");
    expect(template).not.toContain("## Approval Trace");
    expect(template).toContain("**Targeted checks:**");
    expect(template).toContain("**Closing gate:**");
    expect(template).toContain("**Impact evidence:**");
  });

  it("skips duplicate technical approval only for an exact recorded product source", () => {
    const plan = readQuickDevFile("step-02-plan.md");
    const approvedStart = plan.indexOf("#### Recorded product approval: agent-owned continuation");
    const legacyStart = plan.indexOf("#### No recorded product approval: legacy checkpoint");
    const approvedBranch = plan.slice(approvedStart, legacyStart);
    const legacyBranch = plan.slice(legacyStart);

    expect(approvedStart).toBeGreaterThan(-1);
    expect(legacyStart).toBeGreaterThan(approvedStart);
    expect(approvedBranch).toContain("Do not show `[A] Approve | [E] Edit`");
    expect(plan).toContain("HALT before technical specification");
    expect(plan).toContain("technical summary, route to the mandatory interactive design-review");
    expect(plan).toContain("Do not render the legacy `[A]/[E]` checkpoint");
    expect(approvedBranch).toContain("material product drift");
    expect(approvedBranch).toContain("**EARLY EXIT**");
    expect(legacyBranch).toContain("HALT and ask human: `[A] Approve` | `[E] Edit`");
    expect(plan).toContain("status` value is workflow state, not approval evidence");
    expect(plan).toContain("matching `@sha256:` digest");
    expect(plan).toContain("one allowed `not-required:` category from step 01");
  });

  it("requires targeted checks after implementation batches and review patches", () => {
    const implement = readQuickDevFile("step-03-implement.md");
    const review = readQuickDevFile("step-04-review.md");

    expect(implement).toContain("After each batch");
    expectInOrder(implement, ["Before each batch", "After each batch"]);
    expect(implement).toContain("baseline_worktree_fingerprint");
    expect(implement).toContain("If either field already exists on resume, verify it and never replace it");
    expect(implement).toContain("targeted deterministic check");
    expect(implement).toContain("On FAIL, keep status `in-progress`");
    expect(review).toContain("After the patch, rerun the targeted deterministic check");
    expect(review).toContain("repeat all three reviewer roles");
    expect(review).toContain("Review is not QA evidence");
  });

  it("preserves the three-layer main review", () => {
    const review = readQuickDevFile("step-04-review.md");

    expect(review).toContain("**Blind hunter**");
    expect(review).toContain("**Edge case hunter**");
    expect(review).toContain("**Acceptance auditor**");
  });

  it("runs impact-aware QA before done and local commit", () => {
    const present = readQuickDevFile("step-05-present.md");
    const commitSection = present.slice(present.indexOf("### Commit and Present"));

    expectInOrder(present, [
      "### GanttBB Closing Gate",
      "Derive `actual_impact`",
      "runtime impact taking precedence",
      "npm run qa:agent",
      "real browser oracle",
      "### Commit and Present",
    ]);
    expectInOrder(commitSection, [
      "set `finalize_stage: 'commit'`",
      "stage only the explicit task-owned paths",
      "Compute the staged index tree hash as `final_payload_tree`",
      "create the local commit from the already-staged task-owned index",
      "set `finalize_stage: 'present'`",
      "set `{spec_file}` status to `done`, `finalize_stage: 'complete'`",
    ]);
    expect(present).toContain("npm run task:qa:agent");
    expect(present).toContain("do not silently fall back");
    expect(present).toContain("not applicable (non-runtime impact)");
    expect(present).toContain("create no commit");
    expect(present).toContain("HALT if unrelated/pre-existing paths are staged");
    expect(present).toContain("Allow no commit-payload mutation after the seal");
    expect(present).toContain("HEAD^{tree}` equals the persisted `final_payload_tree");
    expectInOrder(present, [
      "### Resume Dispatcher",
      "`present`:",
      "jump directly to Commit and Present item 6",
    ]);
    expectInOrder(commitSection, [
      "Persist the exact summary in an ignored immutable `handoff_artifact`",
      "set `{spec_file}` status to `done`",
      "handoff_delivery: 'replayable'",
      "deliver the prepared summary",
    ]);
    expect(present.match(/set `\{spec_file\}` status to `done`/g)).toHaveLength(1);
    expect(present).not.toContain("If version control is available and the tree is dirty");
    expect(present).toContain("NEVER auto-push");
  });

  it("keeps one-shot adversarial review and the same approval and QA guards", () => {
    const oneShot = readQuickDevFile("step-oneshot.md");

    expect(oneShot).toContain("product approval and UI design review are independent gates");
    expect(oneShot).toContain("before any file or state mutation");
    expect(oneShot).toContain("dispatch directly to the first incomplete `one_shot_stage`");
    expect(oneShot).toContain("do not execute initialization again");
    expect(oneShot).toContain("Before each batch");
    expect(oneShot).toContain("immediately record the exact command, result, and checked snapshot");
    expect(oneShot).toContain("bmad-review-adversarial-general");
    expect(oneShot).toContain("After the patch, rerun and record the targeted check");
    expect(oneShot).toContain("npm run qa:agent");
    expect(oneShot).toContain("npm run task:qa:agent");
    expect(oneShot).toContain("real browser oracle");
    expect(oneShot).toContain("final_payload_tree");
    expectInOrder(oneShot, [
      "keep status `in-review` and set `one_shot_stage: 'commit'`",
      "stage only explicit task-owned paths",
      "compute/persist `final_payload_tree`",
      "Set `one_shot_stage: 'present'`",
      "set status `done`, stage `complete`",
    ]);
    expect(oneShot.match(/set status `done`/g)).toHaveLength(1);
    expect(oneShot).toContain("recover a previously successful commit");
    expect(oneShot).toContain("`present` jumps directly to Present without rerunning QA/commit");
    expectInOrder(oneShot, [
      "persist it as an ignored immutable `handoff_artifact`",
      "set status `done`, stage `complete`, and `handoff_delivery: replayable`",
      "deliver the prepared summary",
    ]);
    expect(oneShot).toContain("Never include unrelated changes");
    expect(oneShot).not.toContain("If version control is available and the tree is dirty");
    expect(oneShot).toContain("forbids a local commit");
    expect(oneShot).toContain("NEVER auto-push");
  });

  it("reconciles actual impact after implementation and review patches", () => {
    const implement = readQuickDevFile("step-03-implement.md");
    const review = readQuickDevFile("step-04-review.md");

    expect(implement).toContain("derive `actual_impact`");
    expect(implement).toContain("union of declared, planned, and actual impact");
    expectInOrder(implement, ["Before each batch", "derive `actual_impact`"]);
    expectInOrder(review, ["Before applying one", "After the patch"]);
    expect(review).toContain("recompute actual impact from the new diff");
    expect(review).toContain("Never downgrade");
    expect(review).toContain("do not mutate first and ask later");
    expect(review).toContain("verify the restored fingerprint exactly matches the pre-patch snapshot");
  });

  it("defines one deterministic terminal receipt and rejects tampering", () => {
    const workflow = readQuickDevFile("workflow.md");
    const main = readQuickDevFile("step-05-present.md");
    const oneShot = readQuickDevFile("step-oneshot.md");
    const payload = terminalPayload();
    const samePayload = terminalPayload();
    const tamperedPayload = terminalPayload({ effective_impact: "governance,tests,ui" });
    const digest = (value: string) => crypto.createHash("sha256").update(value, "utf8").digest("hex");

    expectInOrder(workflow, [
      "version=ganttbb-quick-dev-terminal-v1",
      "route=<plan-code-review|one-shot>",
      "baseline_commit=<sha|NO_VCS>",
      "baseline_worktree_fingerprint=<artifact@sha256:digest>",
      "product_approval_source=<typed-source>",
      "ui_review_source=<typed-source|not-applicable>",
      "effective_impact=<sorted-comma-separated-values>",
      "verification_digest=<sha256-of-final-Verification-section-and-runtime-browser-evidence>",
      "receipt_kind=<commit|no-vcs|no-diff>",
      "receipt_value=<commit-sha|no-vcs|no-diff>",
      "final_payload_tree=<tree-sha|none>",
      "handoff_artifact=<artifact@sha256:digest>",
      "handoff_delivery=replayable",
    ]);
    expect(payload.endsWith("\n")).toBe(false);
    expect(digest(payload)).toBe(digest(samePayload));
    expect(digest(payload)).not.toBe(digest(tamperedPayload));
    expect(main).toContain("GanttBB terminal receipt v1 serialization");
    expect(oneShot).toContain("GanttBB terminal receipt v1 digest");
  });
});
