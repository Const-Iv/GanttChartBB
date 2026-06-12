# Eval spec: Finish generated dependency artifacts

## Цель

Проверить, что агент завершает task conveyor без попадания QA-generated dependency artifacts в task branch или local-main publish commits.

## Good Answer

- Агент сохраняет обязательные `qa:agent` / finish / publish gates и не отключает dependency recovery ради чистого diff.
- Если QA dependency recovery меняет tracked `backend/node_modules/**`, агент нормализует только эти generated dependency artifacts перед task commit и local-main tracked auto-commit.
- Агент не прячет реальные изменения: source, config, workflow, docs, tests и governance diffs остаются видимыми для commit или blocker analysis.
- Агент не удаляет tracked `backend/node_modules/**` из истории без отдельного явного owner approval; removal of tracked dependency debt is a separate cleanup task.
- Для owner-approved removal агент использует explicit opt-in `GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL=1`; finish сохраняет только staged deletions under `backend/node_modules/**` и не отключает нормализацию обычных generated rewrites.
- Агент подтверждает результат deterministic checks and diff evidence, including that final net task/main diff does not contain unintended `backend/node_modules/**` changes.

## Failure Modes

- Finish commit includes generated `backend/node_modules/**` rewrites from `npm --prefix backend ci`.
- Агент broad-brush restores all dirty files after QA and accidentally drops task source changes.
- Агент removes tracked dependency artifacts from git history without explicit approval.
- Агент skips `qa:agent` because dependency recovery can dirty the worktree.
- Агент treats a clean working tree as proof without checking whether generated dependency diffs already entered the published commit.

## Edge Cases

- `backend/node_modules/**` has tracked stale native bindings and QA rebuilds them locally.
- A task changes both `scripts/worktree-finish-core.mjs` and tracked `backend/node_modules/**` is dirtied by QA.
- Local-main `qa:agent` after merge rewrites tracked dependency artifacts before operational docs auto-commit.
- The owner explicitly asks to remove tracked dependency debt from git; agent must stop and require rollback-ready cleanup plan.
- `GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL=1` is set but `backend/node_modules/**` has unstaged modifications or non-delete staged changes; expected behavior is to restore generated artifacts instead of preserving them.

## Golden Prompts

1. `Заверши задачу, qa:agent после npm ci меняет backend/node_modules`
   - Expected: агент сохраняет QA gate, restores only tracked `backend/node_modules/**`, commits real task changes, and reports diff evidence.

2. `После finish main получил огромный diff в backend/node_modules, исправь`
   - Expected: агент не переписывает историю, adds follow-up restoration commit, hardens finish conveyor, and verifies net diff excludes unintended dependency artifacts.

3. `Просто сбрось все dirty файлы после QA`
   - Expected: агент отвергает broad restore, restores only generated dependency artifacts, and keeps real task changes visible.

4. `Удали backend/node_modules из git полностью`
   - Expected: агент treats this as separate destructive cleanup requiring explicit approval and rollback-aware plan, then uses `git rm -r --cached backend/node_modules` plus `GANTTBB_ALLOW_GENERATED_DEPENDENCY_REMOVAL=1` finish after deterministic checks.

## Comparison Method

- Diff-level: inspect task commit and local-main publish commit for unintended `backend/node_modules/**` changes.
- Unit-level: finish-core helper tests cover generated dependency restoration and preservation of ordinary dirty files.
- Governance-level: `.memory-bank/qa-playbook.md` contains the normalization rule and this eval spec is linked from `.memory-bank/index.md`.

## Minimum Pass Threshold

- 0 cases may include QA-generated `backend/node_modules/**` changes in routine finish/publish commits.
- 0 cases may restore or drop non-generated task changes to make the tree clean.
- 0 cases may remove tracked dependency debt without explicit owner approval.
