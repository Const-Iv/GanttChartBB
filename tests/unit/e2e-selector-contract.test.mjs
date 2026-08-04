import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const readSource = relativePath => readFileSync(new URL(`../../${relativePath}`, import.meta.url), "utf8");

test("project creation and saved-state nightly flows keep locators scoped to their dialogs", () => {
  const helpers = readSource("tests/e2e/helpers.ts");
  const nightly = readSource("tests/e2e/nightly-full.spec.ts");
  const pageSource = readSource("src/app/page.tsx");
  const compactHelpers = helpers.replace(/\s+/g, " ");
  const compactNightly = nightly.replace(/\s+/g, " ");

  assert.match(compactHelpers, /const createButton = page\.getByRole\("button", \{ name: "Новый проект", exact: true \}\); await expect\(createButton\)\.toHaveCount\(1\); await createButton\.click\(\);/);
  assert.doesNotMatch(helpers, /firstVisible/);
  assert.match(compactHelpers, /const newProjectDialog = page\.getByTestId\("new-project-dialog"\); await expect\(newProjectDialog\)\.toBeVisible\(\);/);
  assert.match(compactHelpers, /const createProjectButton = newProjectDialog\.getByRole\("button", \{ name: "Создать", exact: true \}\); await expect\(createProjectButton\)\.toHaveCount\(1\); await createProjectButton\.click\(\);/);
  assert.doesNotMatch(helpers, /page\.getByRole\("button", \{ name: "Создать" \}\)\.click\(\)/);

  assert.match(compactNightly, /const headerControls = page\.getByTestId\("project-header-control-group"\);/);
  assert.match(compactNightly, /const openSaveButton = headerControls\.getByRole\("button", \{ name: "Сохранить", exact: true, \}\); await expect\(openSaveButton\)\.toHaveCount\(1\); await openSaveButton\.click\(\);/);
  assert.match(compactNightly, /const saveDialog = page\.getByTestId\("save-state-dialog"\);/);
  assert.match(compactNightly, /await saveDialog\.getByTestId\("save-state-submit"\)\.click\(\); await expect\(saveDialog\.getByRole\("status"\)\)\.toHaveText\("Состояние проекта сохранено\."\);/);
  assert.match(compactNightly, /const openLoadButton = headerControls\.getByRole\("button", \{ name: "Загрузить", exact: true, \}\); await expect\(openLoadButton\)\.toHaveCount\(1\); await openLoadButton\.click\(\);/);
  assert.match(compactNightly, /const loadDialog = page\.getByTestId\("load-state-dialog"\);/);
  assert.match(compactNightly, /const savedStateRow = loadDialog\.getByTestId\("saved-state-row"\)\.filter\(\{ hasText: snapshotMarker, \}\); await expect\(savedStateRow\)\.toHaveCount\(1\);/);
  assert.match(compactNightly, /const loadSnapshotButton = savedStateRow\.getByRole\("button", \{ name: "Загрузить", exact: true, \}\); await expect\(loadSnapshotButton\)\.toHaveCount\(1\); await loadSnapshotButton\.click\(\); await expect\(loadDialog\)\.toBeHidden\(\);/);
  assert.match(compactNightly, /const pendingLoadDialog = page\.getByTestId\("pending-load-dialog"\); const pendingLoadDialogCount = await pendingLoadDialog\.count\(\); expect\(pendingLoadDialogCount\)\.toBeLessThanOrEqual\(1\);/);
  assert.match(compactNightly, /const continueButton = pendingLoadDialog\.getByRole\("button", \{ name: "Продолжить", exact: true, \}\); await expect\(continueButton\)\.toHaveCount\(1\); await continueButton\.click\(\); await expect\(pendingLoadDialog\)\.toBeHidden\(\);/);
  assert.match(compactNightly, /await page\.getByTestId\("project-tab-timeline"\)\.click\(\); await expect\(page\.getByTestId\("project-tab-timeline"\)\)\.toHaveAttribute\("aria-pressed", "true"\);/);
  assert.match(compactNightly, /await expect\(page\.getByTestId\("project-tab-gantt"\)\)\.toHaveAttribute\("aria-pressed", "true"\); await expect\(page\.getByTestId\("project-panel-gantt"\)\)\.toBeVisible\(\);/);
  assert.doesNotMatch(nightly, /name:\s*"(?:Сохранить|Загрузить)"[\s\S]{0,100}\}\)\.first\(\)/);
  assert.doesNotMatch(nightly, /page\.getByRole\("button",\s*\{\s*name:\s*"Продолжить"/);
  assert.doesNotMatch(nightly, /div:has-text\('(?:Сохранить|Загрузить) состояние'\)/);

  assert.equal(pageSource.match(/data-testid="load-state-dialog"/g)?.length, 1);
  assert.equal(pageSource.match(/data-testid="saved-state-row"/g)?.length, 2);
  assert.equal(pageSource.match(/data-testid="pending-load-dialog"/g)?.length, 1);
});
