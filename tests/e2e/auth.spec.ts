import { expect, test } from "@playwright/test";

import { cleanupQaWorkspace, createQaWorkspaceViaApi } from "./helpers";

const resolveQaCredentials = () => {
  const username = process.env.QA_AUTH_USERNAME?.trim();
  const password = process.env.QA_AUTH_PASSWORD;
  if (!username || !password) {
    throw new Error("QA auth credentials are missing.");
  }
  return { username, password };
};

test("Password gate: reject -> login -> reload -> data -> logout", async ({ page, request }) => {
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

  const qaWorkspace = await createQaWorkspaceViaApi(request);
  try {
    await page.reload({ waitUntil: "domcontentloaded" });
    const projectLink = page.locator(
      `a[href="/gant/p/${encodeURIComponent(qaWorkspace.projectId ?? "")}/"]`,
    );
    await expect(projectLink).toBeVisible();
    await projectLink.click();
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    await expect(page.getByTestId("auth-logout")).toHaveCount(0);

    await page.getByTestId("project-header-projects-link").click();
    await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();
    await expect(page.getByTestId("auth-logout")).toBeVisible();

    await page.goto(`/gant/?projectId=${encodeURIComponent(qaWorkspace.projectId ?? "")}`, {
      waitUntil: "domcontentloaded",
    });
    await expect(page.getByTestId("project-app-ready")).toBeVisible();
    await expect(page.getByTestId("auth-logout")).toHaveCount(0);

    await page.goto("/gant/?new=1&name=Auth+visibility", { waitUntil: "domcontentloaded" });
    await expect(page.getByTestId("project-header-projects-link")).toBeVisible();
    await expect(page.getByTestId("auth-logout")).toHaveCount(0);

    await page.goto("/gant/workload/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Загрузка сотрудников" })).toBeVisible();
    await expect(page.getByTestId("auth-logout")).toHaveCount(0);

    await page.goto("/gant/design-review/system/", { waitUntil: "domcontentloaded" });
    await expect(
      page.getByRole("heading", { name: "Системный дизайн GanttBB после реализации 8 точечных улучшений" }),
    ).toBeVisible();
    await expect(page.getByTestId("auth-logout")).toHaveCount(0);

    await page.goto("/gant/", { waitUntil: "domcontentloaded" });
    await expect(page.getByRole("heading", { name: "Проекты", exact: true })).toBeVisible();
    const narrowLogout = page.getByTestId("auth-logout");
    await expect(narrowLogout).toBeVisible();

    await page.setViewportSize({ width: 390, height: 844 });
    await expect(narrowLogout).toBeVisible();
    const narrowLayout = await page.evaluate(() => {
      const logout = document.querySelector<HTMLElement>('[data-testid="auth-logout"]');
      const rect = logout?.getBoundingClientRect();
      return {
        pageOverflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
        logoutRight: rect?.right ?? Number.POSITIVE_INFINITY,
      };
    });
    expect(narrowLayout.pageOverflow).toBe(0);
    expect(narrowLayout.logoutRight).toBeLessThanOrEqual(390);
    await page.setViewportSize({ width: 1280, height: 720 });
  } finally {
    await cleanupQaWorkspace(page, qaWorkspace);
  }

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

  const logout = page.getByTestId("auth-logout");
  await logout.focus();
  await expect(logout).toBeFocused();
  await page.keyboard.press("Enter");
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
