import { expect, test } from "@playwright/test";

const resolveQaCredentials = () => {
  const username = process.env.QA_AUTH_USERNAME?.trim();
  const password = process.env.QA_AUTH_PASSWORD;
  if (!username || !password) {
    throw new Error("QA auth credentials are missing.");
  }
  return { username, password };
};

test("Password gate: reject -> login -> reload -> data -> logout", async ({ page }) => {
  const consoleErrors: string[] = [];
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  await page.goto("/gant/", { waitUntil: "domcontentloaded" });
  const loginScreen = page.getByTestId("auth-login-screen");
  await expect(loginScreen).toBeVisible();
  await expect(page.getByRole("heading", { name: "Вход в GanttBB" })).toBeVisible();

  const { username, password } = resolveQaCredentials();
  await page.getByLabel("Логин").fill(username);
  await page.getByLabel("Пароль").fill("invalid-password");
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByTestId("auth-error")).toHaveText("Неверный логин или пароль.");
  await expect(loginScreen).toBeVisible();

  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();
  await expect(page.getByTestId("auth-logout")).toBeVisible();

  await page.reload({ waitUntil: "domcontentloaded" });
  await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();
  await expect(loginScreen).toHaveCount(0);

  const secondPage = await page.context().newPage();
  await secondPage.goto("/gant/", { waitUntil: "domcontentloaded" });
  await expect(secondPage.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();

  const backendOrigin = process.env.QA_BACKEND_ORIGIN;
  if (!backendOrigin) throw new Error("QA_BACKEND_ORIGIN is missing.");
  const authorizedStatus = await page.evaluate(async (origin) => {
    const response = await fetch(`${origin}/api/projects`, { credentials: "include" });
    return response.status;
  }, backendOrigin);
  expect(authorizedStatus).toBe(200);

  await page.getByTestId("auth-logout").click();
  await expect(loginScreen).toBeVisible();
  await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toHaveCount(0);
  await expect(secondPage.getByTestId("auth-login-screen")).toBeVisible();
  await expect(secondPage.getByRole("heading", { name: "Проекты", exact: true })).toHaveCount(0);
  await secondPage.close();
  const unauthorizedStatus = await page.evaluate(async (origin) => {
    const response = await fetch(`${origin}/gant/api/projects`, { credentials: "include" });
    return response.status;
  }, backendOrigin);
  expect(unauthorizedStatus).toBe(401);
  const unexpectedConsoleErrors = consoleErrors.filter(
    (message) => !message.includes("status of 401 (Unauthorized)"),
  );
  expect(unexpectedConsoleErrors).toEqual([]);
});
