# Memory Bank Index

Purpose: keep long-lived, reusable project knowledge outside agent-specific files and prompt context.

This memory bank is the **shared knowledge layer** for all AI agents working on this project (Codex via `AGENTS.md`, Claude Code via `CLAUDE.md`, Cursor via `.cursorrules`). All agents read from here; updates must be compatible with all consumers.

`product-charter.md` is the canonical product mission, JTBD, scope, and success definition for GanttBB. Starter/rule-share automation may compare reusable governance rules, but must preserve this project-specific charter.

`connection-access-policy.md` is the canonical structured-access routing policy: local/connector/API channels precede browser and Computer Use, while GanttBB runtime stays behind project-native adapters.

`server-storage-policy.md` owns the approved per-application two-backup rotation, current/previous version retention, 1 GB cache budget, 10 GB disk reserve and server-only schedules/journaling. Safety cases live in `eval-specs/server-storage-policy.md`.

`ui-design-code.md` is the canonical visual design-code memory for GanttBB frontend surfaces: Business Booster logo treatment, compact work-tool shell, segmented controls, KPI chips, tables, Gantt, workload heatmap, and section-level styling.

`feature-handoff-standard.md` is the GanttBB-only standard used by the explicit-only `$gantt-feature-handoff` skill. Its owner-approved quality reference is `Docs/examples/feature-handoff/ganttbb-planning-pm-guide-2026-09-08.html`: ordered actions, annotated real screens, plain-language methods, primary data and a verified exit condition at each step. It requires text first and PDF only after owner approval; it must not run automatically after features or be promoted to global user memory or other repositories.

`superpowers-routing.md` is the canonical routing memory for using process skills in GanttBB. It defines which Superpowers process skill to use per task type and how to adapt selected Matt Pocock skills ideas without importing a second workflow, while preserving `AGENTS.md`, `.memory-bank/*`, task conveyor, QA playbook, and deploy conveyor as the project source of truth.

`codex-operating-playbook.md` is the canonical adaptation of OpenAI's Codex operating practices for GanttBB. It defines Ask/recon mode, issue-style Goal Seeds, task-queue follow-ups, environment hardening, browser surface routing, test coverage scouting, performance routing, and Best-of-N usage without duplicating QA/smoke gates.

`bug-report-format.md` is the canonical intake format for colleague bug reports. It keeps report facts separate from reporter hypotheses so bugfix work starts from reproducible evidence rather than opinion.

`plans/_feature_template.md` is the canonical feature-level product-plan contract: charter, problem, JTBD, hypothesis, feature Job Stories/capabilities, scenarios, scope, risks, acceptance criteria, metrics and one product approval before agent-owned task orchestration.

`eval-specs/` stores evaluation specs for AI/agent behavior changes that need golden prompts, failure modes, comparison method, and pass thresholds.
`nightly-local-automation.md` describes the pinned local Nightly runner, exact snapshot evidence, missed-run reporting and activation draft; `eval-specs/nightly-local-automation.md` guards the scheduled-agent behavior and staged GitHub fallback transition.
`eval-specs/confirmation-boundaries.md` проверяет сохранение прямого разрешения и исходного текста, самостоятельную подготовку, analysis-only и exact operator limits; manual rubric не заменяет agent trials.
`eval-specs/bug-report-format.md` checks that bugfix intake uses the canonical colleague bug report format, separates facts from hypotheses, and does not reintroduce removed required fields.
`eval-specs/codex-operating-playbook.md` checks that OpenAI Codex practices are applied as a thin operating layer, not as a competing source of truth for QA, preview, conveyor, or data safety.
`eval-specs/codegraph-routing.md` checks that CodeGraph is used as an optional read-only structural recon accelerator and never replaces GanttBB deterministic QA, browser oracle, or owner-approved global MCP configuration.
`eval-specs/browser-surface-routing.md` checks that Codex separates invisible browser QA from owner-visible delivery, shows local previews in the in-app browser, shows external pages in Chrome, and never treats `queued` or `visible:false` as successful delivery.
`eval-specs/implementation-notes.md` checks that BMAD Quick Dev keeps decision notes inside the active spec file and does not create a parallel progress/QA journal.
`eval-specs/bmad-quick-dev-ganttbb-integration.md` checks that BMAD Quick Dev honors recorded product/UI approval boundaries, keeps both review routes intact, and requires impact-aware deterministic/runtime evidence before `done` or commit.
`eval-specs/product-feature-planning.md` checks the two-level `feature product plan -> one-Job-Story task plans` model, the single product approval boundary, autonomous technical execution, and final reconciliation against the main plan.
`eval-specs/triz-toolkit-layering.md` checks that TRIZ keeps the current GanttBB trigger/reporting layer and uses `research/triz/unified-practical-toolkit.md` as route/quality/deep-reference layer.
`eval-specs/complexity-optimizer-routing.md` checks that `$complexity-optimizer` is invoked only for performance/scale/hot-path requests, stays report-first by default, and never replaces QA.
`eval-specs/release-rollback.md` checks that deploy, rollback, migration and retention agent responses preserve sealed-before-mutation, stopped-writer, exact-confirmation, no-broad-delete and authoritative-read-back invariants.
`eval-specs/gantt-local-deploy-skill.md` checks that every GanttBB deploy request defaults to local build without Actions/Artifacts or a token-echo pause while preserving exact source, manifest-bound token, rollback, manual migration, architecture, digest and authoritative read-back gates.
`eval-specs/interface-skills-routing.md` checks the approval routes in `AGENTS.md` and `ui-design-code.md`: UI/UX, visual, control and behavior changes use a task-scoped interactive review; copy-only replacements in the same place with unchanged action meaning, behavior and layout use exact text approval in chat without a mockup. Mixed scope is classified per decision, prior exact approval is reused, and QA/browser gates remain mandatory; project-local `better-*` skills remain advisory.
`eval-specs/feature-handoff-standard.md` checks that PM handoffs are manual-only, start with an approved text version, and create a runtime-grounded PDF only after explicit owner confirmation.
`eval-specs/matt-pocock-skills-routing.md` checks that Matt Pocock skills are used only as a thin adapter layer and never replace the GanttBB conveyor, QA, Plan-mode, BMAD, Superpowers, TRIZ, or memory-bank rules.
`eval-specs/project-skill-optimizer.md` checks that SkillOpt-style project skill optimization remains project-specific, validation-gated, and never auto-applies generated `best_skill.md` into GanttBB rules.
`eval-specs/skill-cleaner-routing.md` checks that local skill audits and trust cards stay advisory, privacy-safe, and never become automatic delete/install/governance decisions.
`eval-specs/finish-generated-dependency-artifacts.md` checks that finish/publish conveyors normalize QA-generated dependency artifacts without hiding real task changes.
`eval-specs/worktree-finish-safety.md` checks snapshot-bound QA reuse, task-worktree conflict resolution, strict merge evidence, generated-artifact blocking, and finish-profile pre/post cleanup proof.
`eval-specs/publication-qa-reuse.md` checks dependency drift preflight, exact-input task/main checkpoint reuse, final-SHA verification, private-input blocking and direct operational artifacts.
`eval-specs/worktree-cleanup-owner-choice.md` checks that cleanup decisions are never inferred, and that an explicit later delete reopens `kept` only through repository-owned append-only evidence.
`eval-specs/post-commit-conveyor-residue.md` checks that late operational residue is recovered after task commit without hiding ordinary changes or bypassing standard finish/publish gates.
`eval-specs/successor-aware-worktree-cleanup.md` checks the explicit, fail-closed cleanup path for published tasks whose shared files were later changed by an accepted successor.
`eval-specs/composed-clean-merge-cleanup.md` checks the proof-only recovery path for a recorded clean conveyor merge that composed concurrent pre-main edits without changing the task's calculation or product behavior.
`subagent-workflow.md` is the canonical Adaptive Subagent Workflow; `eval-specs/adaptive-subagent-workflow.md` checks trusted delegation authorization, Triviality/Eligibility gates, isolated read-only context, pre/post Git/runtime fingerprint including task-relevant ignored state, provider-neutral roles, ownership and live-action boundaries.

## Retrieval Rules

Для cleanup через `processCleanup.command` читать `process-cleanup.md` и `eval-specs/process-cleanup.md`: внешний runner, exact readiness, SQLite, native pre/post и read-back снаружи source; без inventory чатов.

1. Always read this file first.
2. Load only the files needed for the current task (usually 1-3 files).
3. Prefer targeted reads over loading the whole memory bank.
4. Keep `CODEX_MEMORY.md` for short-lived operational notes; store stable knowledge here.

## Routing Matrix

Для связанных исправлений после публикации и выбора текущего цикла обязательно прочитать `workspace-cycles.md`; agent rubric находится в `eval-specs/workspace-cycles.md`. Старый taskId не разрешает менять или удалять папку нового цикла.

| Task Type | Required Reads | Optional Reads | Output Expectation |
| --- | --- | --- | --- |
| New feature (UI) | `product-charter.md`, `project-context.md`, `code-rules.md`, `eval-specs/product-feature-planning.md` | `architecture-map.md`, `qa-playbook.md`, `eval-specs/interface-skills-routing.md` | Approve the feature-level product plan first; then run interactive UI design-review where applicable and autonomously implement with browser evidence; do not create a PM handoff unless the owner explicitly invokes `$gantt-feature-handoff` |
| New feature (backend/API) | `product-charter.md`, `project-context.md`, `architecture-map.md`, `code-rules.md`, `eval-specs/product-feature-planning.md` | `qa-playbook.md` | Approve the feature-level product plan first; then autonomously produce contract-safe task slices and endpoint verification; do not create a PM handoff unless the owner explicitly invokes `$gantt-feature-handoff` |
| Manual PM handoff | `feature-handoff-standard.md`, `templates/ganttbb-feature-pm-handoff-template.md`, `eval-specs/feature-handoff-standard.md` | `product-charter.md`, `ui-design-code.md`, `qa-playbook.md` | On explicit `$gantt-feature-handoff`, write the full PM explanation first; create and visually verify the PDF only after owner approval of that text |
| Product scope or governance baseline | `product-charter.md`, `project-context.md`, `code-rules.md` | `qa-playbook.md` | Preserve GanttBB product rules while comparing only reusable starter governance; include eval evidence for agent/process behavior changes |
| Nontrivial plan / agent workflow | `product-charter.md`, `subagent-workflow.md`, `code-rules.md`, `qa-playbook.md` | `eval-specs/adaptive-subagent-workflow.md` | Execution map with trusted Authorization, Triviality/Eligibility gates, bounded routing, full mutable-state fingerprint, provider-neutral roles, ownership, sync points and deterministic evidence |
| Browser surface routing in Codex | `connection-access-policy.md`, `codex-operating-playbook.md`, `qa-playbook.md`, `eval-specs/browser-surface-routing.md` | `project-context.md` | Decide `showRequired` first; keep background work invisible by default, show local pages in Codex and external pages in Chrome, and require authoritative delivery read-back |
| OpenAI Codex operating practice import | `codex-operating-playbook.md`, `code-rules.md`, `qa-playbook.md`, `superpowers-routing.md` | `product-charter.md`, `project-context.md` | Adapt OpenAI practices into existing GanttBB source ownership; do not create duplicate QA/smoke/conveyor rules |
| CodeGraph / structural code graph routing | `codex-operating-playbook.md`, `code-rules.md`, `eval-specs/codegraph-routing.md` | `architecture-map.md`, `qa-playbook.md` | Use CodeGraph as local read-only map for recon; keep `.codegraph/` ignored and do not replace deterministic checks or browser evidence |
| Superpowers plugin routing or agent process choice | `superpowers-routing.md`, `code-rules.md`, `qa-playbook.md` | `project-context.md`, `product-charter.md` | Use Superpowers as a process layer without bypassing local conveyor, QA, eval, safety, or Plan-mode rules |
| Performance/complexity audit | `project-context.md`, `architecture-map.md`, `code-rules.md`, `eval-specs/complexity-optimizer-routing.md` | `superpowers-routing.md`, `qa-playbook.md` | Use `$complexity-optimizer` report-first for perf/scale/hot-path requests; no code changes without explicit implementation request |
| BMAD Quick Dev implementation-note behavior | `project-context.md`, `superpowers-routing.md`, `eval-specs/implementation-notes.md` | `code-rules.md`, `qa-playbook.md` | Keep non-trivial implementation decisions in the active spec artifact without duplicating QA/task history |
| Goal Seed or `/goal` task handoff behavior | `project-context.md`, `code-rules.md`, `qa-playbook.md`, `eval-specs/goal-seed.md` | `superpowers-routing.md`, `product-charter.md` | New task chats receive a self-sufficient Goal Seed without bypassing conveyor, QA, safety, or eval rules |
| SkillOpt-style project skill optimization | `codex-operating-playbook.md`, `code-rules.md`, `eval-specs/project-skill-optimizer.md` | `product-charter.md`, `project-context.md` | Optimize project-specific skill artifacts through local datasets and validation gates; do not auto-apply `best_skill.md` to governance rules |
| Skill audit / trust-card review | `superpowers-routing.md`, `eval-specs/skill-cleaner-routing.md`, `.agent-optimization/README.md` | `code-rules.md`, `project-context.md` | Use advisory audit and trust cards for review; do not auto-delete skills or promote skills into governance |
| Bugfix | `bug-report-format.md`, `architecture-map.md`, `code-rules.md`, `qa-playbook.md` | `project-context.md` | Root-cause-driven fix with regression checks; planning mode optional |
| CI/test failure | `qa-playbook.md`, `code-rules.md` | `architecture-map.md` | Minimal fix and passing verification |
| Conveyor finish/publish behavior | `qa-playbook.md`, `eval-specs/worktree-finish-safety.md`, `eval-specs/finish-generated-dependency-artifacts.md`, `eval-specs/post-commit-conveyor-residue.md` | `project-context.md` | Preserve snapshot-bound QA, resolve conflicts in task worktree, prove main parity/cleanup, recover late operational residue, and keep generated artifacts out of commits |
| Successor-aware worktree cleanup | `qa-playbook.md`, `code-rules.md`, `eval-specs/successor-aware-worktree-cleanup.md` | `project-context.md` | Require explicit task/successor lineage, current-main acceptance, local-only preservation and pre/post cleanup proof |
| Composed clean-merge cleanup proof | `qa-playbook.md`, `eval-specs/composed-clean-merge-cleanup.md`, `eval-specs/worktree-finish-safety.md` | `project-context.md` | Keep cleanup fail-closed while proving the exact Git-generated composed merge in a separate non-deleting step |
| Refactor | `architecture-map.md`, `code-rules.md` | `qa-playbook.md` | Plan in `Plan` mode; otherwise no-behavior-regression implementation with unchanged contracts |
| Deploy/runtime issue | `project-context.md`, `qa-playbook.md` | `architecture-map.md`, `eval-specs/gantt-local-deploy-skill.md` | Environment and healthcheck verification; every deploy request defaults to `$gantt-local-deploy` and local build without Actions/Artifacts |

## Update Policy

- Add coding constraints to `code-rules.md`.
- Add product mission, JTBD, scope, and product invariants to `product-charter.md`.
- Add stable architecture decisions and dependency notes to `architecture-map.md`.
- Add repeatable QA procedures to `qa-playbook.md`.
- Add stack/env/operational context to `project-context.md`.
- Add Project Intake and `Eval spec` requirements to task/spec docs, not to the product charter body, unless the project itself is being bootstrapped.
- Add AI/agent behavior eval specs to `eval-specs/` and keep them linked from the relevant governance/rule change.
- Add feature-level product plans from `plans/_feature_template.md`; derive executable one-Job-Story task plans from `plans/_template.md` only after product approval.
- Keep entries concise, deduplicated, and enforceable.

## Shared Starter Baseline Rules

- `starter.project-intake.hypothesis-decisions-not-approved`: Пока проект находится на этапе проверки гипотезы, нельзя считать утверждёнными архитектуру, технологии, способ запуска, коммерческую модель, зоны ответственности и важные продуктовые возможности. Эти решения становятся правилами проекта только после явного согласования в Project Intake, product charter или roadmap.
- `starter.project-intake.unknown-root-technology-echo-test`: Если новый downstream-продукт, product spec или capability зависит от неизвестной корневой технологии, интеграции, provider, runtime, agent surface, bot/channel, worker или внешнего API, feature/refactor/behavior-change реализация в этой зоне начинается только после изолированного echo-test evidence или зафиксированного blocker.
- `starter.project-intake.full-gate-before-feature-work`: Новый downstream-проект сначала проходит Project Intake Gate: миссия, видение, цель, целевая аудитория, `JTBD`, продуктовые ограничения, сценарии использования, метрики успеха, границы core/adapters/profiles, stack/runtime choices, echo-testing для unknown root technology, integration/review path, QA/release choices, agent/eval ownership, source-of-truth files, rules/memory ownership и applicable capability decisions должны быть заполнены и явно согласованы owner'ом до первой feature/refactor/behavior-change реализации в соответствующей зоне.
- `starter.project-intake.integration-review-path`: Integration / review path в Project Intake фиксирует, как изменения попадают в основной проект: managed task conveyor, Pull Request review или hybrid. Pull Request review является явным owner/team choice для risky, broad, external-review или team-review работы и не должен обходить deterministic QA, source-of-truth governance, task finish и merge gates.

## Shared Starter Baseline Rules — synced 2026-05-18

- `starter.product-charter.project-identity-unique`: Product charter каждого проекта уникален: mission, vision, goal, target audience, `JTBD`, product constraints and success criteria нельзя импортировать, шарить или подменять из другого проекта. `starter-rule-import` и `starter-rule-share` могут переносить только отдельные approved reusable governance blocks; если такой блок должен жить в product charter, он добавляется как отдельный project-local block/guard и формулируется для конкретного проекта без замены charter identity.
