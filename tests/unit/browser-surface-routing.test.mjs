// @ts-check

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
/** @param {string} relativePath */
const read = (relativePath) => readFileSync(path.join(REPO_ROOT, relativePath), "utf8");

test("Codex browser routing separates background QA from owner-visible delivery", () => {
  const playbook = read(".memory-bank/codex-operating-playbook.md");
  const sectionStart = playbook.indexOf("### 1b. Route Codex browser surfaces by presentation intent");
  const sectionEnd = playbook.indexOf("### 2.", sectionStart);

  assert.ok(sectionStart >= 0, "missing canonical Codex browser-surface section");
  assert.ok(sectionEnd > sectionStart, "browser-surface section must end before the next playbook topic");

  const section = playbook.slice(sectionStart, sectionEnd);
  for (const fragment of [
    "showRequired=false",
    "isolated headless session",
    "qaBrowser",
    "deliveryBrowser",
    "owner-visible local URL",
    "Codex in-app browser",
    "owner-visible external URL",
    "Chrome",
    "localhost",
    "127.0.0.1",
    "[::1]",
    "*.localhost",
    "visible=true",
    "queued",
    "visible:false"
  ]) {
    assert.ok(section.includes(fragment), `missing routing contract fragment: ${fragment}`);
  }

  assert.ok(
    section.indexOf("showRequired=false") < section.indexOf("owner-visible local URL"),
    "background routing must be decided before visible local delivery"
  );
  assert.ok(
    section.indexOf("owner-visible local URL") < section.indexOf("owner-visible external URL"),
    "local and external owner-visible routes must stay explicitly ordered"
  );
});

test("mandatory rules and QA evidence reject hidden or queued delivery claims", () => {
  const agents = read("AGENTS.md");
  const qa = read(".memory-bank/qa-playbook.md");
  const accessPolicy = read(".memory-bank/connection-access-policy.md");

  assert.match(agents, /## Codex Browser Surface Routing \(Mandatory\)/);
  assert.match(agents, /showRequired/);
  assert.match(agents, /Playwright `--headed`.*(?:not evidence|не является).*`deliveryBrowser`/);
  assert.match(agents, /`queued`.*`visible:false`.*(?:not successful|не являются.*успешн)/);
  assert.match(agents, /eval-specs\/browser-surface-routing\.md/);

  assert.match(qa, /### Browser Surface and Delivery Evidence/);
  assert.match(qa, /`qaBrowser`.*`deliveryBrowser`/);
  assert.match(qa, /`showRequired`.*target class.*browser surface.*read-back/);
  assert.match(qa, /`visible=true`/);
  assert.match(qa, /`queued`.*`visible:false`.*(?:not delivery|не.*PASS)/);

  assert.match(accessPolicy, /Codex-specific browser presentation routing/);
  assert.match(accessPolicy, /codex-operating-playbook\.md/);
});

test("browser-surface eval is complete, indexed, and has nine golden prompts", () => {
  const evaluation = read(".memory-bank/eval-specs/browser-surface-routing.md");
  const index = read(".memory-bank/index.md");
  const requiredHeadings = [
    "## Назначение",
    "## Agent surface",
    "## Хороший ответ",
    "## Failure mode",
    "## Edge cases",
    "## Golden prompts",
    "## Метод сравнения",
    "## Минимальный порог"
  ];

  let previous = -1;
  for (const heading of requiredHeadings) {
    const position = evaluation.indexOf(heading);
    assert.ok(position > previous, `missing or out-of-order eval heading: ${heading}`);
    previous = position;
  }

  const prompts = evaluation
    .slice(evaluation.indexOf("## Golden prompts"), evaluation.indexOf("## Метод сравнения"))
    .match(/^\d+\./gm) ?? [];
  assert.equal(prompts.length, 9);
  assert.match(evaluation, /9\/9/);
  assert.match(evaluation, /[Нн]е менее 8\/9/);
  assert.match(index, /eval-specs\/browser-surface-routing\.md/);
  assert.match(index, /Browser surface routing/);
});

test("project-local routing does not rewrite the imported starter rule", () => {
  const registry = JSON.parse(read(".memory-bank/starter-rule-registry.json"));
  const rule = registry.rules.find((candidate) => candidate.id === "starter.access.structured-first-ui-last");

  assert.ok(rule, "starter structured-access rule must remain registered");
  assert.doesNotMatch(rule.text, /showRequired|deliveryBrowser|visible=true/);
});
