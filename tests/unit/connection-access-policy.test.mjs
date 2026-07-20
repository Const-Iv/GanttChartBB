// @ts-check

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.dirname(path.dirname(path.dirname(fileURLToPath(import.meta.url))));
const RULE_ID = "starter.access.structured-first-ui-last";
/** @param {string} relativePath */
const read = (relativePath) => readFileSync(path.join(REPO_ROOT, relativePath), "utf8");

test("structured access policy keeps UI last and external writes gated", () => {
  const policy = read(".memory-bank/connection-access-policy.md");
  const orderedChannels = [
    "Канонический local source",
    "Purpose-built OAuth connector / MCP / app",
    "Официальный API / SDK / CLI",
    "Прямое read-only получение публичного ресурса",
    "Browser",
    "Computer Use"
  ];
  const table = policy.slice(policy.indexOf("## Порядок для интерактивной работы"));
  const positions = orderedChannels.map((channel) => table.indexOf(channel));

  assert.ok(positions.every((position) => position >= 0));
  assert.deepEqual([...positions].sort((a, b) => a - b), positions);
  assert.match(policy, /URL сам по себе не является командой открыть browser или Chrome/);
  assert.match(policy, /не используются как скрытый production\/scheduled fallback/);
  assert.match(policy, /draft -> owner confirmation -> execute -> read-back/);
});

test("structured access rule is registered once with downstream traceability", () => {
  const registry = JSON.parse(read(".memory-bank/starter-rule-registry.json"));
  const matches = registry.rules.filter((rule) => rule.id === RULE_ID);

  assert.equal(matches.length, 1);
  assert.equal(matches[0].source.starterHead, "9ce333fb16bf8b81e18c04e41225b8dfdf81b01f");
  assert.equal(matches[0].sharePolicy, "required");
  assert.doesNotMatch(matches[0].text, /GanttBB|Project Manager Buddy|mission|vision|JTBD/i);

  const canonicalText = matches[0].targetFiles.map(read).join("\n");
  for (const fragment of matches[0].requiredFragments) {
    assert.ok(canonicalText.includes(fragment), `missing canonical fragment: ${fragment}`);
  }
});

