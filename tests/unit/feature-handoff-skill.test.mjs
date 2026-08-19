import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";

const root = process.cwd();
const read = (relativePath) =>
  fs.readFileSync(path.join(root, relativePath), "utf8");

test("feature handoff skill is explicit-only and keeps the text approval gate", () => {
  const skill = read(".agents/skills/gantt-feature-handoff/SKILL.md");
  const metadata = read(
    ".agents/skills/gantt-feature-handoff/agents/openai.yaml",
  );

  assert.match(skill, /name: gantt-feature-handoff/);
  assert.doesNotMatch(skill, /\[TODO:/);
  assert.match(skill, /только при явном вызове/);
  assert.match(skill, /Не создавай PDF[^\n]+на этом этапе/);
  assert.match(skill, /PDF разрешён только после явного сообщения владельца/);
  assert.match(metadata, /allow_implicit_invocation: false/);
});

test("new feature workflow no longer creates a PM handoff automatically", () => {
  const standard = read(".memory-bank/feature-handoff-standard.md");
  const index = read(".memory-bank/index.md");

  assert.match(standard, /создаётся только после явного вызова/);
  assert.match(standard, /не считается незакрытым пунктом `Definition of Done`/);
  assert.doesNotMatch(
    standard,
    /PM-хэндофф входит в `Definition of Done`/,
  );

  const uiFeatureRow = index
    .split("\n")
    .find((line) => line.startsWith("| New feature (UI)"));
  const apiFeatureRow = index
    .split("\n")
    .find((line) => line.startsWith("| New feature (backend/API)"));

  assert.ok(uiFeatureRow);
  assert.ok(apiFeatureRow);
  assert.doesNotMatch(uiFeatureRow, /feature-handoff-standard\.md/);
  assert.doesNotMatch(apiFeatureRow, /feature-handoff-standard\.md/);
  assert.match(uiFeatureRow, /explicitly invokes `\$gantt-feature-handoff`/);
  assert.match(apiFeatureRow, /explicitly invokes `\$gantt-feature-handoff`/);
});

test("manual handoff template preserves text before PDF", () => {
  const template = read(
    ".memory-bank/templates/ganttbb-feature-pm-handoff-template.md",
  );
  const textStage = template.indexOf("## Этап 1. Текст в чате");
  const pdfStage = template.indexOf("## Этап 2. PDF после одобрения");

  assert.ok(textStage >= 0);
  assert.ok(pdfStage > textStage);
  assert.match(template, /Все важные тезисы одобренного текста присутствуют в PDF/);
  assert.match(template, /не перекрывают текст, кнопки, цифры и строки интерфейса/);
});
