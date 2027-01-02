import { setupLedger } from "./fixture";
import { test, expect } from "@playwright/test";

test("install guide, security headers and standalone mode", async ({
  page,
}) => {
  const response = await page.goto("/");
  expect(response?.headers()["x-frame-options"]).toBe("DENY");
  expect(response?.headers()["content-security-policy"]).toContain(
    "frame-ancestors 'none'",
  );
  const install = page.getByRole("button", { name: "Install YaraPay" });
  await install.click();
  await expect(page.getByRole("dialog")).toContainText("Home Screen");
  await page.addInitScript(() =>
    Object.defineProperty(navigator, "standalone", { value: true }),
  );
  await page.reload();
  await expect(page.getByText("Every rupee")).toBeVisible();
  await expect(install).toBeHidden();
});

test("compact portrait and landscape ledger fits the viewport", async ({
  page,
}) => {
  await setupLedger(page);
  for (const [width, height] of [
    [320, 568],
    [844, 390],
  ]) {
    await page.setViewportSize({ width, height });
    await page.goto("/people/0");
    await expect(page.locator(".summary.bilateral")).toBeVisible();
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      ),
    ).toBeLessThanOrEqual(1);
  }
});

test("first visit caches ledger and posts offline draft once after review", async ({
  page,
  context,
}) => {
  const owner = "159567fb-cacb-4147-b218-e07c223f7865",
    id = "ee8eaa67-1803-456a-9795-4f42fbb7b839";
  const user = { id: owner, email: "test@accounts.hisab.invalid" };
  await page.addInitScript(
    (user) =>
      localStorage.setItem(
        "sb-hisab-test-auth-token",
        JSON.stringify({
          access_token: "mock",
          refresh_token: "mock",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          user,
        }),
      ),
    user,
  );
  const transactions: unknown[] = [];
  // Mock only the Supabase transport. Browser route interception can miss
  // requests when WebKit restores a service-worker controlled document.
  await page.exposeFunction(
    "mockLedger",
    (path: string, method: string, body: string) => {
      if (path === "/auth/v1/user") return { json: user };
      if (path === "/rest/v1/transactions" && method === "POST") {
        transactions.push({
          ...JSON.parse(body),
          created_at: new Date().toISOString(),
        });
        return { status: 201, json: null };
      }
      const rows = path.endsWith("/profiles")
        ? [{ owner_id: owner, name: "Test", theme: "light", currency: "PKR" }]
        : path.endsWith("/contacts")
          ? [{ id, name: "Test friend", archived: false }]
          : path.endsWith("/transactions")
            ? transactions
            : [];
      return {
        json: rows,
        headers: {
          "content-range": rows.length ? "0-0/1" : "*/0",
          "access-control-expose-headers": "content-range",
        },
      };
    },
  );
  await page.addInitScript(() => {
    const original = window.fetch.bind(window);
    window.fetch = async (input, init) => {
      const req = new Request(input, init);
      const url = new URL(req.url);
      if (url.origin !== "https://hisab-test.supabase.co")
        return original(input, init);
      if (!navigator.onLine) throw new TypeError("Failed to fetch");
      const mock = (
        window as unknown as {
          mockLedger: (
            path: string,
            method: string,
            body: string,
          ) => Promise<ResponseInit & { json: unknown }>;
        }
      ).mockLedger;
      const result = await mock(url.pathname, req.method, await req.text());
      return new Response(JSON.stringify(result.json), result);
    };
  });
  await page.goto("/people/" + id);
  await expect(page.locator(".summary.bilateral")).toBeVisible();
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator(".offline-banner")).toContainText("saved ledger");
  await page.getByRole("button", { name: "Add transaction" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel(/Amount/).fill("750");
  await dialog.getByLabel("Description").fill("Offline lunch");
  await dialog.getByText("Save offline draft").click();
  await expect(page.locator(".draft-panel")).toContainText("Offline lunch");
  await page.reload();
  const post = page.getByRole("button", { name: "Post entry" });
  await expect(post).toBeDisabled();
  await context.setOffline(false);
  await expect.poll(() => page.evaluate(() => navigator.onLine)).toBe(true);
  await expect(post).toBeEnabled();
  expect(transactions).toHaveLength(0);
  await post.click();
  await expect(page.locator(".summary.bilateral")).toContainText("750");
  await expect(post).toHaveCount(0);
  expect(transactions).toHaveLength(1);
});

test("new accounts have aligned mobile actions and a clear navigation bar", async ({
  page,
}, testInfo) => {
  await setupLedger(page, true);
  for (const width of [428, 320]) {
    await page.setViewportSize({ width, height: 926 });
    for (const route of ["overview", "people", "transactions", "profile"]) {
      await page.goto("/" + route);
      await expect(page.locator(".shell")).toBeVisible();
      await page.evaluate(() => {
        const frame = document.createElement("iframe");
        frame.id = "nl-badge-frame";
        frame.style.cssText =
          "position:fixed;bottom:0;right:0;width:202px;height:64px";
        document.body.append(frame);
      });
      const nav = await page.locator(".bottom").boundingBox();
      expect(nav!.y + nav!.height).toBeLessThanOrEqual(862);
      expect(
        await page.evaluate(
          () => document.documentElement.scrollWidth - innerWidth,
        ),
      ).toBeLessThanOrEqual(1);
      if (route === "transactions") {
        await expect(page.locator(".intro .actions button")).toHaveCount(1);
        await expect(page.locator(".intro .actions button")).toHaveText(
          "Add contact",
        );
      }
      const controls = page.locator(
        ".profile-actions button,.profile-actions label,.people-actions button,.qr-options button,.intro .actions button",
      );
      for (const control of await controls.all()) {
        expect((await control.boundingBox())!.height).toBeCloseTo(44, 0);
      }
      if (width === 428 && testInfo.project.name === "iphone")
        await page.screenshot({
          path: testInfo.outputPath(route + ".png"),
          scale: "css",
        });
    }
  }
});

test("tabs and friend ledgers switch without requesting server pages", async ({
  page,
}) => {
  await setupLedger(page);
  const requests: string[] = [];
  page.on("request", (req) => {
    if (
      req.resourceType() === "document" ||
      new URL(req.url()).searchParams.has("_rsc")
    )
      requests.push(req.url());
  });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/overview");
  await expect(page.locator(".page-overview")).toBeVisible();
  for (const route of ["transactions", "profile", "people"]) {
    await page.locator('nav.bottom a[href="/' + route + '"]').click();
    await expect(page.locator(".page-" + route)).toBeVisible();
  }
  await page.locator('a[href="/people/0"]').first().click();
  await expect(page.locator(".summary.bilateral")).toBeVisible();
  await page.goBack();
  await expect(
    page.getByRole("heading", { name: "People", exact: true }),
  ).toBeVisible();
  await page.goForward();
  await expect(page.locator(".summary.bilateral")).toBeVisible();
  expect(requests).toHaveLength(1);
});
