import { expect, test } from "@playwright/test";

const project = {
  id: "project-test",
  name: "Test Project",
  description: "",
  created_at: "2026-10-07T00:00:00Z",
};
test.beforeEach(async ({ page }) => {
  await page.addInitScript(() =>
    sessionStorage.setItem("scopeguard.token", "e2e-only-token"),
  );
  const projects = [project];
  const repositories: Record<string, unknown>[] = [];
  await page.route("**/api/v1/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    let data: unknown = [];
    if (path.endsWith("/auth/me"))
      data = {
        id: "user-test",
        name: "Test Admin",
        email: "test@example.com",
        role: "admin",
        is_active: true,
      };
    if (path.endsWith("/projects")) {
      if (route.request().method() === "POST") {
        const created = {
          ...project,
          ...route.request().postDataJSON(),
          id: "new-project",
        };
        projects.push(created);
        data = created;
      } else data = projects;
    }
    if (path.endsWith("/repositories")) {
      if (route.request().method() === "POST") {
        const repo = {
          ...route.request().postDataJSON(),
          id: "new-repo",
          provider: "github",
          last_synced_at: null,
          created_at: "2026-10-07T00:00:00Z",
        };
        repositories.push(repo);
        data = repo;
      } else data = repositories;
    }
    if (path.endsWith("/dashboard"))
      data = {
        security_score: null,
        quality_score: null,
        sprint_score: null,
        open_findings: null,
        repositories,
        findings: [],
        sprint_history: [],
      };
    if (path.endsWith("/integrations"))
      data = {
        github_configured: false,
        llm_provider: "mock",
        gemini_configured: false,
        openai_configured: false,
      };
    await route.fulfill({ json: data });
  });
});

test("desktop workspace stays empty and all navigation works", async ({
  page,
}) => {
  await page.route("**/health", (route) =>
    route.fulfill({ json: { status: "ok", service: "scopeguard-api" } }),
  );
  await page.route("**/health/ready", (route) =>
    route.fulfill({ json: { status: "ready", database: "connected" } }),
  );
  await page.goto("/");
  await expect(
    page.getByRole("heading", { name: "Genel bakış" }),
  ).toBeVisible();
  await expect(page.getByText("Sistem bağlantısı hazır")).toBeVisible();
  await expect(page.getByLabel("Henüz hesaplanmadı")).toHaveCount(4);
  const paths = [
    ["/depolar", "Depolar"],
    ["/pull-requestler", "Pull Request’ler"],
    ["/issues", "Issues"],
    ["/sprint-analizi", "Sprint Analizi"],
    ["/bulgular", "Bulgular"],
    ["/raporlar", "Raporlar"],
    ["/ayarlar", "Ayarlar"],
  ];
  for (const [path, title] of paths) {
    await page
      .locator("nav, .sidebar-bottom")
      .getByRole("link", { name: title, exact: true })
      .click();
    await expect(page).toHaveURL(new RegExp(`${path}$`));
    await expect(
      page.getByRole("heading", { level: 1, name: title }),
    ).toBeVisible();
  }
});

test("mobile menu opens, supports Escape and closes after navigation", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await expect(page.getByRole("button", { name: "Menüyü aç" })).toBeVisible();
  await page.getByRole("button", { name: "Menüyü aç" }).click();
  await expect(page.locator("#sidebar")).toHaveClass(/sidebar-open/);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("button", { name: "Menüyü aç" })).toBeFocused();
  await page.getByRole("button", { name: "Menüyü aç" }).click();
  await page
    .locator("nav")
    .getByRole("link", { name: "Depolar", exact: true })
    .click();
  await expect(
    page.getByRole("heading", { level: 1, name: "Depolar" }),
  ).toBeVisible();
  await expect(page.locator("#sidebar")).not.toHaveClass(/sidebar-open/);
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBe(true);
});

test("database outage is visible and retry recovers", async ({ page }) => {
  let ready = false;
  await page.route("**/health", (route) =>
    route.fulfill({ json: { status: "ok", service: "scopeguard-api" } }),
  );
  await page.route("**/health/ready", (route) =>
    route.fulfill({
      status: ready ? 200 : 503,
      json: ready
        ? { status: "ready", database: "connected" }
        : { status: "unavailable", database: "unavailable" },
    }),
  );
  await page.goto("/ayarlar");
  await expect(
    page.getByText("Veritabanına erişilemiyor").first(),
  ).toBeVisible();
  ready = true;
  await page.getByRole("button", { name: "Bağlantıyı kontrol et" }).click();
  await expect(page.getByText("Sistem bağlantısı hazır").first()).toBeVisible();
});

test("project and repository forms submit and update their lists", async ({
  page,
}) => {
  await page.goto("/projeler");
  await page.getByRole("button", { name: "Proje oluştur" }).click();
  await page.getByLabel("Proje adı").fill("Browser Project");
  await page.getByLabel("Açıklama").fill("Created through the real form");
  await page.getByRole("button", { name: "Kaydet", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Browser Project" }),
  ).toBeVisible();
  await page
    .locator("nav")
    .getByRole("link", { name: "Depolar", exact: true })
    .click();
  await page.getByRole("button", { name: "Depo ekle" }).click();
  await page.getByLabel("Depo sahibi").fill("test-owner");
  await page.getByLabel("Depo adı").fill("working-api");
  await page.getByRole("button", { name: "Depoyu ekle" }).click();
  await expect(
    page.getByRole("heading", { name: "working-api" }),
  ).toBeVisible();
});
