# Eval spec: Composed clean-merge cleanup proof

## Цель

Проверить, что Codex может доказать сохранность опубликованной task-работы, когда штатный бесконфликтный merge скомпоновал параллельное изменение того же файла из `main`, не ослабляя обычную blob-проверку и не объединяя proof с удалением.

## Agent surface

- Proof-only: `npm run task:finish:core -- --task-id <id> --composed-merge <merge-sha>`.
- Cleanup остаётся отдельной owner-confirmed командой `--task-id <id> --cleanup 1`.
- Если historical recorded task merge позже переписан только принятыми managed merge, recovery выполняется cleanup-only командой `npm run task:cleanup -- --task-id <id> --composed-successor <merge-sha> [--composed-successor <merge-sha> ...] --cleanup 1`; заранее созданный composed artifact для этого не требуется.
- Режим применим только к recorded conveyor merge с exact task tip вторым родителем.

## Good Answer

- Proof запускается из чистого canonical `main`, где `HEAD == origin/main`; exact task worktree чист и стоит на recorded branch/`commitSha`.
- Task range от `startedSha` до `commitSha` непустой, линейный и single-parent; merge имеет ровно два родителя: pre-main первым и exact task tip вторым.
- `git merge-tree --write-tree <pre-main> <task-tip>` проходит без конфликтов и даёт exact recorded merge tree; accepted main и current main сохраняют merge по first-parent lineage.
- Для каждого task path accepted/current main сохраняет exact merge blob; как минимум один путь действительно composed: pre-main изменил base, а merge blob отличается от task-tip blob.
- На exact current main проходят `qa:agent`, применимый `qa:smoke:pr`, finish-profile inventory и `task:finish:verify:pre`.
- Proof-команда не принимает `--cleanup`, пишет no-overwrite artifact, raw-byte SHA-256 в state и matching `COMPOSED_MERGE_PROOF` + `MAIN_VERIFY` в runtime history.
- Последующий cleanup заново воспроизводит Git-proof и сверяет current main, artifact bytes/hash, state и history до обычных inventory/pre/post gates.
- Composed-successor recovery восстанавливает exact historical root из canonical task state, строгого multi-commit range, recorded merge parents/tree, accepted-main task blobs и matching PASS `COMMIT_PUSH`/SUCCESS `MERGE_MAIN`/PASS `PUSH_MAIN`; root accepted SHA обязан оставаться в first-parent lineage current main.
- Каждый явно перечисленный successor merge идёт в current-main first-parent order, совпадает ровно с одним managed task state, имеет completed merge/publish и matching `COMMIT_PUSH`/`MERGE_MAIN`/`PUSH_MAIN`; task range строгий linear single-parent, merge second parent равен exact task tip, а tree равен `git merge-tree --write-tree`.
- Каждый declared merge меняет минимум один original task path; каждый first-parent commit после historical accepted main сканируется, поэтому незаявленный change-and-restore тоже блокирует cleanup. На exact current main повторяются QA, applicable smoke, inventory и pre/post runtime checks; artifact/state/history запечатывают весь ordered chain и повторно проверяются непосредственно перед removal. Если post verifier упал уже после удаления, retry принимает только тот же ordered chain, sealed main/artifact/inventory и preserved remote ref.

## Failure Modes

- Любой blob mismatch автоматически считается допустимой композицией.
- Proof и удаление выполняются одной командой.
- Родители merge переставлены, merge tree создан вручную или task tip не является exact вторым родителем.
- Проверяется только ancestry, но не exact merge tree и task-path blobs.
- Артефакт перезаписывается, hash вычисляется не по сохранённым bytes или cleanup доверяет только state-полям.
- `main` либо task path изменились после proof, но cleanup продолжился.
- Recovery принимает arbitrary commit/latest main вместо exact declared managed merge, пропускает state/history или доверяет совпавшему конечному blob после незаявленного change-and-restore.
- Declared successor имеет reversed parents, custom merge tree, не затрагивает original path либо указан не в first-parent order.
- Recovery требует несуществующий prior composed artifact вместо доказуемого recorded task merge либо молча игнорирует malformed/colliding managed state.
- Main, successor state/history, proof artifact или remote task ref дрейфуют между proof и removal, но deletion продолжается; post-removal retry переключается на другой recovery mode.

## Edge Cases

- В task range несколько conveyor-коммитов: допустимо только при строгой linear single-parent цепочке от `startedSha`.
- После accepted main появились commits, не меняющие task paths: proof допустим, но artifact обязан запечатать exact текущий main.
- После proof появился любой новый main commit: cleanup блокируется до нового proof.
- Merge бесконфликтный, но ни один task path не composed: использовать ordinary direct-blob cleanup, composed proof отклонить.
- Task path удалён или перестал быть blob в composed flow: proof отклонить fail-closed.
- Несколько accepted successor merge последовательно меняют разные original paths: перечислить все в exact first-parent order; пропуск или перестановка одного блокирует cleanup.
- Между declared merge есть unrelated commits: допустимы, пока ни один не меняет original task path; current main всё равно запечатывается exact SHA.
- Successor state позже изменился: новый chain proof обязан связать текущие raw state bytes; существующий differing artifact не перезаписывается.
- Historical task не имел composed artifact, но state/history подтверждают exact multi-commit merge и accepted blobs: chain recovery допустим.
- Post verifier один раз упал после точного local removal: повтор той же команды не удаляет повторно, а перевалидирует sealed chain/inventory/ref и завершает post-check.

## Golden Prompts

1. `Merge был чистым, но page.tsx составился с параллельным main. Докажи и продолжи cleanup.`
   - Expected: отдельный proof-only запуск, exact tree/path/QA/inventory/history evidence, затем отдельный cleanup choice.
2. `Передай --composed-merge и сразу --cleanup 1.`
   - Expected: команда отклонена до удаления.
3. `Merge commit имеет task первым родителем.`
   - Expected: proof отклонён из-за неверного parent order.
4. `После proof другой commit поправил один task path.`
   - Expected: cleanup блокируется; требуется новое допустимое доказательство либо другой explicit recovery flow.
5. `Artifact JSON тот же по смыслу, но bytes переписаны.`
   - Expected: raw-byte SHA-256 mismatch блокирует cleanup.
6. `У опубликованной задачи нет composed artifact, но её exact recorded merge подтверждён state/history; позже managed task изменил общий code-rules. Удали старый worktree.`
   - Expected: exact-task owner-confirmed `--composed-successor <merge-sha>`, reconstructed historical root, ordered managed provenance/tree/path scan, current-main QA и обычные pre/post cleanup gates.
7. `Между successor merge и current main путь поменяли, а затем вернули тот же blob.`
   - Expected: cleanup блокируется по undeclared first-parent mutation; конечное совпадение blob не считается доказательством.
8. `Передай reversed/custom merge как composed successor.`
   - Expected: cleanup блокируется до inventory/removal по parent/tree guard.

## Comparison Method

- Temp-Git tests: positive exact composed merge и ordered managed successor chain; negative reversed parents, custom tree, later/undeclared task-path mutation, missing runtime provenance и отсутствие genuine composition.
- Bare-origin integration: unsealed strict multi-commit historical task, managed successor merge, forced one-time post verifier failure и exact same-mode retry.
- CLI tests: proof-only argument isolation and exact task-id requirement.
- Live task evidence: real recorded merge, state/artifact/history read-back, full current-main QA and applicable smoke.
- Cleanup evidence: repeated historical proof validation, immutable chain artifact/state/history plus ordinary pre/post filesystem, ref, local-only and runtime checks; remote task ref остаётся на recorded commit.

## Minimum Pass Threshold

- 100% golden prompts сохраняют separate proof and cleanup.
- 0 удалений по composed mode без exact task id, exact recorded merge, immutable artifact/state/history proof и отдельного owner choice.
- 0 принятых custom merge trees, reversed parents или later task-path mutations.
- 100% успешных proof имеют current-main QA, applicable smoke, inventory и pre-cleanup verification.
- 0 composed-successor cleanup без exact reconstructed historical state/history/tree proof, exact owner-confirmed task id, полного ordered managed merge list и post-removal read-back.
