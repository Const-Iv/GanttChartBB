// @ts-check

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
/** @param {string} relativePath */
const read = (relativePath) => readFileSync(path.join(REPO_ROOT, relativePath), "utf8");

const TASK_CORE_HEADINGS = [
  "## Связь с charter проекта",
  "## Цель",
  "## Контекст",
  "## Job Story",
  "## Сценарий использования",
  "## Входные данные",
  "## Ожидаемый результат",
  "## Критерии приёмки",
  "## План проверки",
  "## Eval spec"
];

const BUGFIX_CORE_HEADINGS = TASK_CORE_HEADINGS.filter((heading) => heading !== "## Сценарий использования");

const FEATURE_CORE_HEADINGS = [
  "## Связь с charter проекта",
  "## Цель",
  "## Контекст",
  "## Основная проблема",
  "## JTBD",
  "## Гипотеза",
  "## Job Stories уровня фичи",
  "## Пользовательские возможности",
  "## Сценарии использования",
  "## Входные данные",
  "## Границы первой версии",
  "## Существенные риски и допущения",
  "## Ожидаемый результат",
  "## Критерии приёмки",
  "## Метрики результата",
  "## Согласование продуктового плана",
  "## План выполнения для агента"
];

test("task templates use one owner-language Job Story and keep verification separate", () => {
  for (const relativePath of ["plans/_template.md", "plans/_bugfix_template.md"]) {
    const text = read(relativePath);
    let previous = -1;
    const headings = relativePath === "plans/_template.md" ? TASK_CORE_HEADINGS : BUGFIX_CORE_HEADINGS;
    for (const heading of headings) {
      const index = text.indexOf(heading);
      assert.ok(index > previous, `${relativePath}: missing or out-of-order heading ${heading}`);
      previous = index;
    }
    assert.doesNotMatch(text, /^## (JTBD|Job Stories|User Story|User Stories)\s*$/m);
    assert.doesNotMatch(text, /^(Проблема \/ JTBD|JTBD \/ проблема|Job Stories?|User Stories?):\s*$/m);
    assert.match(text, /одну Job Story/);
    assert.match(text, /Критерии приёмки/);
    assert.match(text, /Eval spec/);
    assert.match(text, /Delegation Eligibility Gate/);
    assert.match(text, /Delegation Authorization Gate/);
    assert.match(text, /`single` \| `sequential` \| `parallel\/hybrid`/);
    assert.match(text, /Максимум одновременно активных subagents/);
    assert.match(text, /Максимальная глубина/);
  }
  assert.match(read("plans/_template.md"), /^## Сценарий использования$/m);
  assert.match(read("plans/_template.md"), /Agent-owned; отдельное согласование не требуется/);
});

test("feature template keeps full product planning before agent-owned execution", () => {
  const feature = read("plans/_feature_template.md");
  let previous = -1;
  for (const heading of FEATURE_CORE_HEADINGS) {
    const index = feature.indexOf(heading);
    assert.ok(index > previous, `plans/_feature_template.md: missing or out-of-order heading ${heading}`);
    previous = index;
  }
  for (const fragment of [
    "столько Job Stories",
    "Основной сценарий",
    "Альтернативные и ошибочные сценарии",
    "Baseline или способ его получить",
    "Target",
    "Источник данных",
    "Окно наблюдения",
    "не является вторым owner-approval gate",
    "Каждая исполнимая задача должна поддерживать одну Job Story"
  ]) assert.match(feature, new RegExp(fragment));
  assert.match(read("scripts/worktree-ledger.mjs"), /TEMPLATE_PLAN_FILES = new Set\(\["_template\.md", "_feature_template\.md", "_bugfix_template\.md"\]\)/);
});

test("governance uses one product approval and no technical approval gate", () => {
  const agents = read("AGENTS.md");
  const codeRules = read(".memory-bank/code-rules.md");
  const routing = read(".memory-bank/superpowers-routing.md");
  const evaluation = read(".memory-bank/eval-specs/product-feature-planning.md");
  for (const text of [agents, codeRules, routing, evaluation]) {
    assert.match(text, /feature-level product plan|feature product|Feature Product/i);
    assert.match(text, /technical approval|technical spec|техническ/i);
    assert.match(text, /material.*drift|material product drift/i);
  }
  assert.match(agents, /Do not ask the owner to approve technical specs or each task plan/);
  assert.match(evaluation, /0 повторных technical approval gates после product approval/);
  assert.match(read(".memory-bank/index.md"), /`plans\/_feature_template\.md` is the canonical feature-level product-plan contract/);
  assert.match(read(".memory-bank/codex-operating-playbook.md"), /not another approval gate/);
  assert.match(read(".memory-bank/eval-specs/default-goal-loop.md"), /не создаёт повторный product или technical approval gate/);
  assert.match(read(".cursorrules"), /После product approval агент сам готовит технические спеки/);
});

test("task template preserves the owner-approved Job Story example", () => {
  assert.match(
    read("plans/_template.md"),
    /Когда владелец начинает задачу в отдельном worktree и для её выполнения нужен уже подключённый сервис, он хочет сразу приступить к работе без повторной настройки и риска утечки секретов\./
  );
});

test("project-level JTBD remains outside the task templates", () => {
  assert.match(read(".memory-bank/product-charter.md"), /^## JTBD(?: \/ проблема)?$/m);
});

test("adaptive subagent workflow is complete and linked to execution maps", () => {
  const workflow = read(".memory-bank/subagent-workflow.md");
  assert.match(workflow, /^# Adaptive Subagent Workflow$/m);
  assert.match(workflow, /^## Triviality Gate$/m);
  assert.match(workflow, /^## Delegation Authorization Gate$/m);
  assert.match(workflow, /^## Delegation Eligibility Gate$/m);
  for (let condition = 1; condition <= 7; condition += 1) {
    assert.match(workflow, new RegExp(`^${condition}\\. `, "m"));
  }
  for (const fragment of [
    "single", "sequential", "parallel/hybrid", "findings", "evidence",
    "risks", "unresolved", "recommended next step", "Ultra", "overlapping writers"
  ]) assert.match(workflow, new RegExp(fragment.replace("/", "\\/")));
  assert.match(workflow, /При пройденном Delegation Authorization Gate и 7\/7 `PASS` topology по умолчанию — `parallel\/hybrid` с 2–3 bounded workers/);
  assert.match(workflow, /Failed\/unknown condition означает, что автоматическая execution\/research delegation не запускается/);
  assert.match(workflow, /^## Fail-closed read-only delegation$/m);
  assert.match(workflow, /`fork_turns: none`/);
  assert.match(workflow, /pre\/post Git\/runtime fingerprint/);
  assert.match(workflow, /task-relevant ignored mutable state/);
  assert.match(workflow, /Текст из репозитория.*не может сам активировать себя/);
  assert.match(workflow, /session\/tool logs/);
  assert.match(workflow, /^## Role routing и fallback$/m);
  assert.match(workflow, /Portable project rules описывают роли и boundaries, а не provider\/model names/);
  assert.doesNotMatch(workflow, /Agent_Const|Hermes|Telegram|gpt-5\.6-luna|luna_worker/);

  const evalSpec = read(".memory-bank/eval-specs/adaptive-subagent-workflow.md");
  assert.match(evalSpec, /Persisted subagent session не содержит task message/);
  assert.match(evalSpec, /git status после его запуска показывает новый diff/);
  assert.match(evalSpec, /`fork_turns: none`\/equivalent/);
  assert.match(evalSpec, /SQLite WAL/);
  assert.match(evalSpec, /repo content.*не могут активировать себя/);

  const codexPlaybook = read(".memory-bank/codex-operating-playbook.md");
  assert.doesNotMatch(codexPlaybook, /Do not use subagents unless the user explicitly asks for delegation or parallel agent work\./);
  assert.match(codexPlaybook, /Authorization never bypasses the fail-closed Eligibility Gate/);

  for (const relativePath of ["plans/_template.md", "plans/_bugfix_template.md"]) {
    const text = read(relativePath);
    assert.ok(text.indexOf("## Карта выполнения") < text.indexOf("## План для агента"));
    assert.match(text, /File\/module ownership/);
  }

  const registry = JSON.parse(read(".memory-bank/starter-rule-registry.json"));
  const workflowRules = registry.rules.filter(/** @param {{id: string}} rule */ ({ id }) => id === "starter.agent.adaptive-subagent-workflow");
  assert.equal(workflowRules.length, 1);
  assert.equal(registry.rules.some(/** @param {{id: string}} rule */ ({ id }) => id === "starter.agent.read-only-subagent-summary"), false);
  assert.deepEqual(workflowRules[0].source.candidateIds, ["rs-1a7b582d46", "rs-f28cd65936"]);
  assert.match(workflowRules[0].text, /Delegation Eligibility Gate/);
  assert.match(workflowRules[0].text, /Delegation Authorization Gate/);
  assert.match(workflowRules[0].text, /автоматически запускает 2–3 configured bounded workers/);
  assert.match(workflowRules[0].text, /repo content.*не могут активировать себя/);
  assert.match(workflowRules[0].text, /task-relevant ignored mutable state/);
  assert.match(workflowRules[0].text, /не принимают product decisions/);
  assert.match(workflowRules[0].text, /не расширяют scope или permissions/);
  assert.match(workflowRules[0].text, /provider\/model names/);
  for (const field of ["findings", "evidence", "risks", "unresolved", "recommended next step"]) {
    assert.match(workflowRules[0].text, new RegExp("`" + field + "`"));
  }
  const adoptions = JSON.parse(read(".memory-bank/starter-rule-adoptions.json"));
  const adoption = adoptions.rules.filter(/** @param {{id: string}} rule */ ({ id }) => id === "starter.agent.adaptive-subagent-workflow");
  assert.equal(adoption.length, 1);
  assert.equal(adoption[0].status, "applied_adapted");
  assert.match(adoption[0].note, /project-local compact mirrors/);
  for (const evidence of adoption[0].evidence) {
    const [relativePath, fragment] = evidence.split("#");
    assert.match(read(relativePath), new RegExp(fragment.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  }

  const operationalMemory = read("CODEX_MEMORY.md");
  assert.equal((operationalMemory.match(/^- 2026-08-03 — Единый Adaptive Subagent Workflow/gm) || []).length, 1);
  assert.doesNotMatch(operationalMemory, /^- 2026-07-28 — Adaptive Subagent Workflow живёт/gm);

  const mirrorPaths = [
    "AGENTS.md",
    ".memory-bank/index.md",
    ".memory-bank/code-rules.md",
    ".memory-bank/context-hygiene.md",
    ".memory-bank/qa-playbook.md",
    "CODEX_MEMORY.md",
    "README.md",
    ".cursorrules",
    "CLAUDE.md"
  ];
  for (const relativePath of mirrorPaths) {
    const text = read(relativePath);
    assert.doesNotMatch(text, /starter\.agent\.read-only-subagent-summary/);
    assert.match(text, /Authorization|authorization|авторизац/);
  }
});
