import { setupLedger } from "./fixture";
import { test, expect, type Page } from "@playwright/test";

async function openLedger(page: Page, path = "/overview") {
  await setupLedger(page);
  await page.goto(path);
  await expect(page.locator(".shell")).toBeVisible();
}

test("landing and auth screens are reachable", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByText("Every rupee")).toBeVisible();
  await expect(
    page.getByRole("link", { name: "Create account" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: /^Log in$/ })).toBeVisible();
  await expect(page.getByRole("link", { name: /demo/i })).toHaveCount(0);
  await page.goto("/demo/people");
  await expect(page).toHaveURL("/");

  await page.goto("/login");
  await expect(
    page.getByRole("heading", { name: "Welcome back" }),
  ).toBeVisible();
  await expect(page.getByLabel("Username")).toBeVisible();
  await expect(page.getByLabel("Password")).toBeVisible();
  await page.getByRole("button", { name: "Show characters" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "text");
  await page.getByRole("button", { name: "Hide characters" }).click();
  await expect(page.getByLabel("Password")).toHaveAttribute("type", "password");

  await page.goto("/register");
  await expect(
    page.getByRole("heading", { name: "Create an account" }),
  ).toBeVisible();

  await page.getByLabel("Name", { exact: true }).fill("Sara Ali");
  await page.getByLabel("Username", { exact: true }).fill("Sara_01");
  await expect(page.getByText("Your ID is sara_01@yarapay")).toBeVisible();
  await page.goto("/recover");
  await expect(page).toHaveURL(/\/login$/);
});

test("home shows two balance cards and people balances only", async ({
  page,
}) => {
  await openLedger(page);
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  const summary = page.locator(".summary");
  await expect(summary.getByText("You owe", { exact: true })).toBeVisible();
  await expect(summary.getByText("Owed to you", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "People balances" }),
  ).toBeVisible();
  await expect(page.locator(".summary .metric")).toHaveCount(2);
  await expect(page.getByText("Recent transactions")).toHaveCount(0);
  await expect(page.locator(".difference")).toHaveCount(0);
  await expect(page.getByText("Sara Khan")).toBeVisible();
  await expect(page.getByText("Ali Raza")).toBeVisible();
});

test("navigation swaps pages smoothly and slides the glass indicator", async ({
  page,
}) => {
  await openLedger(page);
  await page.evaluate(() => {
    (window as unknown as { __hisabMarker?: string }).__hisabMarker = "kept";
  });
  const nav =
    (page.viewportSize()?.width ?? 1280) <= 780
      ? page.locator("nav.bottom")
      : page.locator("header nav");
  const before = await nav
    .locator(".slider")
    .evaluate((el) => el.style.transform);
  await nav.locator('a[href="/people"]').click();
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
  // Client-side navigation keeps the window, so the marker survives.
  expect(
    await page.evaluate(
      () => (window as unknown as { __hisabMarker?: string }).__hisabMarker,
    ),
  ).toBe("kept");
  const pill = nav.locator(".slider");
  await expect
    .poll(() => pill.evaluate((el) => el.style.transform))
    .not.toEqual(before);
  await expect.poll(() => pill.evaluate((el) => el.style.opacity)).toBe("1");
});

test("Profile owns contact creation, QR and requests; People manages ledgers", async ({
  page,
}) => {
  await openLedger(page, "/profile");
  await expect(page.getByRole("button", { name: /Show my QR/ })).toBeVisible();
  await expect(page.getByRole("button", { name: /Scan QR/ })).toBeVisible();
  await expect(page.locator(".connections")).toBeVisible();
  await page.getByRole("button", { name: "Add contact" }).click();
  const dialog = page.getByRole("dialog", { name: "Add contact" });
  await dialog.getByLabel("Name").fill("Test Friend");
  await dialog.getByLabel("Phone").fill("03001234567");
  await dialog.getByRole("button", { name: "Save contact" }).click();
  await expect(dialog).toBeHidden();
  await page.locator("nav:visible a[href='/people']").click();
  await expect(
    page.locator(".people-actions,.connections,.launch"),
  ).toHaveCount(0);
  await page.getByLabel("Search").fill("Test");
  await expect(page.getByText("Sara Khan")).toHaveCount(0);
  await page.getByText("Test Friend").click();
  const remove = page.getByRole("button", { name: "Delete contact" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await remove.click();
  await expect(page).toHaveURL(/\/people$/);
  await expect(page.getByText("Test Friend")).toHaveCount(0);
});

test("private ledger history survives archive and restore", async ({
  page,
}) => {
  await openLedger(page, "/people/2");
  await expect(
    page.getByRole("button", { name: "Delete contact" }),
  ).toHaveCount(0);
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Archive contact" }).click();
  await expect(page).toHaveURL(/\/people$/);
  await page.getByLabel("Filter", { exact: true }).selectOption("archived");
  await page.getByText("Maham Shah").click();
  await page.getByRole("button", { name: "Restore contact" }).click();
  await expect(
    page.getByRole("button", { name: "Archive contact" }),
  ).toBeVisible();
});

test("friend ledger shows bilateral cards, request and payment flows", async ({
  page,
}) => {
  await openLedger(page, "/people/0");
  await expect(page.getByRole("heading", { name: "Sara Khan" })).toBeVisible();
  const summary = page.locator(".summary.bilateral");
  await expect(summary.getByText("You owe", { exact: true })).toBeVisible();
  await expect(summary.getByText("You request", { exact: true })).toBeVisible();
  await expect(summary.getByText("They owe", { exact: true })).toBeVisible();
  await expect(summary).toContainText("Rs. 4,500");
  await expect(page.getByText("Owes you")).not.toHaveCount(0);

  // Tap the centre card to send a request with a preset message.
  await summary.locator(".card-action").click();
  const request = page.getByRole("dialog", { name: "Request money" });
  await expect(request).toBeVisible();
  await expect(request.getByLabel("Request amount")).toHaveValue("4500.00");
  await request.getByRole("button", { name: "Urgent" }).click();
  await request.getByRole("button", { name: "Send request" }).click();
  await expect(page.locator(".toast")).toContainText("Request sent");
  await expect(request).toBeHidden();

  // Paying a friend who you owe records the payment and clears the balance.
  await page.goto("/people/1");
  await expect(page.getByRole("heading", { name: "Ali Raza" })).toBeVisible();
  const aliSummary = page.locator(".summary.bilateral");
  await expect(aliSummary).toContainText("Rs. 5,000");
  await expect(aliSummary.getByText("You pay", { exact: true })).toBeVisible();
  await aliSummary.locator(".card-action").click();
  const payment = page.getByRole("dialog", { name: "Record payment" });
  await expect(payment).toBeVisible();
  await payment.getByLabel("Destination bank or payment method").fill("HBL");
  await payment.getByLabel("Message (optional)").fill("Cleared today");
  await payment.getByRole("button", { name: "Confirm money sent" }).click();
  await expect(page.locator(".toast")).toContainText(
    "Payment recorded and friend notified",
  );
  await expect(payment).toBeHidden();
  await expect(aliSummary.getByText("Settled", { exact: true })).toBeVisible();
  await expect(aliSummary.getByText("All clear")).toBeVisible();
});

test("transactions: create, edit, swipe to archive and delete", async ({
  page,
}) => {
  await openLedger(page, "/people/0");
  await expect(page.locator(".summary.bilateral")).toContainText("Rs. 4,500");

  await page.getByRole("button", { name: "Add transaction" }).first().click();
  let dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel(/Amount/).fill("500");
  await dialog.getByLabel("Description").fill("Test loan");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".summary.bilateral")).toContainText("Rs. 5,000");
  await expect(page.getByText("Test loan")).toBeVisible();

  // Edit needs confirmation because it changes balances.
  await page.getByRole("button", { name: /Test loan/ }).click();
  dialog = page.getByRole("dialog", { name: "Edit transaction" });
  await dialog.getByLabel(/Amount/).fill("600");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await dialog.getByRole("button", { name: "Confirm" }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator(".summary.bilateral")).toContainText("Rs. 5,100");

  // Swipe left (right-to-left) marks paid and archives automatically.
  const row = page.locator(".activity-row", { hasText: "Test loan" });
  const box = (await row.boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width - 36, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width - 170, y, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".toast")).toContainText("Paid and archived");
  await expect(page.getByText("Test loan")).toHaveCount(0);
  await expect(page.locator(".summary.bilateral")).toContainText("Rs. 4,500");

  // Archived list still keeps the row and its generated repayment.
  await page.getByRole("button", { name: /Archive \(/ }).click();
  await expect(
    page.getByRole("button", { name: /^Test loan You sent/ }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: /^Paid · Test loan/ }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Show active/ }).click();

  // Create another entry, then swipe right to confirm deletion.
  await page.getByRole("button", { name: "Add transaction" }).first().click();
  dialog = page.getByRole("dialog", { name: "Add transaction" });
  await dialog.getByLabel(/Amount/).fill("75");
  await dialog.getByLabel("Description").fill("Mistake entry");
  await dialog.getByRole("button", { name: "Save transaction" }).click();
  await expect(page.getByText("Mistake entry")).toBeVisible();
  const mistake = page.locator(".activity-row", { hasText: "Mistake entry" });
  const mbox = (await mistake.boundingBox())!;
  page.once("dialog", (confirm) => void confirm.accept());
  await page.mouse.move(mbox.x + 36, mbox.y + mbox.height / 2);
  await page.mouse.down();
  await page.mouse.move(mbox.x + 170, mbox.y + mbox.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(page.locator(".toast")).toContainText("Entry deleted");
  await expect(page.getByText("Mistake entry")).toHaveCount(0);
  await expect(page.locator(".summary.bilateral")).toContainText("Rs. 4,500");
});

test("split bill divides equally, validates total and records shares", async ({
  page,
}) => {
  await openLedger(page, "/expenses");
  await page.getByRole("button", { name: "Split bill" }).first().click();
  const dialog = page.getByRole("dialog", { name: "Split a bill" });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel(/Bill total/).fill("2400");
  for (const name of ["Sara Khan", "Ali Raza", "Maham Shah"])
    await dialog.locator(".participant-list button", { hasText: name }).click();
  await expect(dialog.getByText("Participants · 4")).toBeVisible();
  await expect(
    dialog.locator(".participant", { hasText: "Sara Khan" }),
  ).toContainText("Rs. 600");
  await dialog.getByLabel("Description").fill("Team lunch");
  await dialog.getByRole("button", { name: "Save split" }).click();
  await expect(dialog).toBeHidden();
  await expect(
    page.locator(".panel", { hasText: "Shared bills" }),
  ).toContainText("Team lunch");
  await expect(
    page.locator(".panel", { hasText: "Shared bills" }),
  ).toContainText("Rs. 2,400");

  // Sara owed Rs. 4,500 before; the Rs. 600 share raises it to Rs. 5,100.
  await page.goto("/people/0");
  await expect(page.locator(".summary.bilateral")).toContainText("Rs. 5,100");
});

test("notifications explain the breakdown and can settle a request", async ({
  page,
}) => {
  await openLedger(page, "/notifications");
  await expect(
    page.getByRole("heading", { name: "Notifications" }),
  ).toBeVisible();
  await page.locator(".row", { hasText: "Ali Raza requested payment" }).click();
  const dialog = page.getByRole("dialog", { name: "Notification details" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText("You owed");
  await expect(dialog).toContainText("Rs. 5,000");
  await expect(dialog).toContainText("Due from you");
  await expect(dialog).toContainText("Requested · Rs. 5,000");
  await expect(dialog).toContainText("I need it today.");
  await dialog
    .getByRole("button", { name: "Record full or partial payment" })
    .click();
  const payment = page.getByRole("dialog", { name: "Record payment" });
  await expect(payment).toBeVisible();
  await payment.getByLabel("Destination bank or payment method").fill("Meezan");
  await payment.getByRole("button", { name: "Confirm money sent" }).click();
  await expect(payment).toBeHidden();
  await page.goto("/people/1");
  await expect(page.locator(".summary.bilateral")).toContainText("Rs. 0");
  await expect(
    page.locator(".summary.bilateral").getByText("Settled", { exact: true }),
  ).toBeVisible();
});

test("app settings: theme, about and no shared expenses section", async ({
  page,
}) => {
  await openLedger(page, "/settings");
  await expect(
    page.getByRole("heading", { name: "App settings" }),
  ).toBeVisible();
  await expect(page.getByText("Shared expenses")).toHaveCount(0);
  await expect(page.getByText("Theme", { exact: true })).toBeVisible();
  await expect(page.getByText("Font", { exact: true })).toHaveCount(0);

  const shell = page.locator(".shell");
  await page.getByRole("button", { name: "Dark" }).click();
  await expect(shell).toHaveAttribute("data-theme", "dark");

  await page.getByRole("button", { name: "Light" }).click();
  await expect(shell).toHaveAttribute("data-theme", "light");

  await page.locator(".about summary").click();
  await expect(page.getByText("Every rupee accounted for.")).toBeVisible();
  await expect(page.getByText(/Green means you’re owed money/)).toBeVisible();
});

test("narrow phone screens do not overflow horizontally", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await setupLedger(page);
  const pages = [
    "/overview",
    "/people",
    "/people/0",
    "/transactions",
    "/expenses",
    "/notifications",
    "/profile",
    "/settings",
  ];
  for (const path of pages) {
    await page.goto(path);
    await expect(page.locator(".shell")).toBeVisible();
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(overflow, `${path} overflows by ${overflow}px`).toBeLessThanOrEqual(
      1,
    );
  }
});

test("installed PWA shell and saved ledger stay usable offline", async ({
  page,
  context,
}) => {
  await openLedger(page);
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => true));
  // Reload once online under the active worker so the shell and its chunks
  // pass through the cache handler.
  await page.reload();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => !!navigator.serviceWorker.controller))
    .toBe(true);
  await page.waitForLoadState("networkidle");

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Overview" })).toBeVisible();
  await expect(page.locator(".offline-banner")).toContainText(/offline/i);
  await expect(page.getByText("Sara Khan")).toBeVisible();

  // Navigating within the cached shell still works while offline.
  await page.locator('a[href="/people"]:visible').first().click();
  await expect(page.getByRole("heading", { name: "People" })).toBeVisible();
  await expect(page.locator(".offline-banner")).toBeVisible();

  await context.setOffline(false);
  await expect(page.locator(".offline-banner")).toBeHidden();
});

test("device privacy and motion persist while balance visibility stays reversible", async ({
  page,
}) => {
  await openLedger(page, "/settings");
  await page.getByRole("switch", { name: "Reduce motion" }).click();
  await page.getByRole("switch", { name: "Hide balances on launch" }).click();
  await page.goto("/overview");
  await expect(page.locator(".shell")).toHaveAttribute(
    "data-motion",
    "reduced",
  );
  await expect(page.locator(".metric strong").first()).toHaveText("••••");
  await page.locator(".tools button").click();
  await expect(page.locator(".metric strong").first()).not.toHaveText("••••");
});

test("people search survives opening a friend without filtering their ledger", async ({
  page,
}) => {
  await openLedger(page, "/people");
  await expect(page.locator(".summary")).toHaveCount(0);
  await page.getByLabel("Search", { exact: true }).fill("Sara");
  await page
    .getByRole("link", { name: /Sara Khan/ })
    .first()
    .click();
  await expect(page.getByLabel("Search", { exact: true })).toHaveValue("");
  await page.locator(".back-link").click();
  await expect(page.getByLabel("Search", { exact: true })).toHaveValue("Sara");
});

test("profile edit prevents mismatched passwords and saves the name", async ({
  page,
}) => {
  await openLedger(page, "/profile");
  await page.getByRole("button", { name: "Edit profile" }).click();
  const editor = page.getByRole("dialog", { name: "Edit profile" });
  await editor.getByLabel("Name", { exact: true }).fill("Edited Name");
  await editor
    .getByLabel("New password", { exact: true })
    .fill("test-password");
  await editor.getByLabel("Confirm new password").fill("mismatch");
  await editor.getByRole("button", { name: "Save profile" }).click();
  await expect(editor).toContainText("passwords don’t match");
  await editor.getByLabel("New password", { exact: true }).fill("");
  await editor.getByRole("button", { name: "Save profile" }).click();
  await expect(page.locator(".profile-card")).toContainText("Edited Name");
});

test("profile photo upload, removal and cancellation", async ({ page }) => {
  await openLedger(page, "/profile");
  await page
    .locator('.profile-actions input[type="file"]')
    .setInputFiles("public/icon-192.png");
  const remove = page.getByRole("button", { name: "Remove photo" });
  await expect(remove).toBeVisible();
  page.once("dialog", (dialog) => dialog.dismiss());
  await remove.click();
  await expect(remove).toBeVisible();
  page.once("dialog", (dialog) => dialog.accept());
  await remove.click();
  await expect(remove).toHaveCount(0);
});

test("sign out confirms and ends only the current session", async ({
  page,
}) => {
  await openLedger(page, "/settings");
  const signOut = page.getByRole("button", { name: "Sign out" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await signOut.click();
  await expect(page).toHaveURL(/\/settings$/);
  page.once("dialog", (dialog) => dialog.accept());
  await signOut.click();
  await expect(page).toHaveURL(/\/login$/);
});

test("friend ledger opens a two-person split", async ({ page }) => {
  await openLedger(page, "/people/0");
  await page.getByRole("button", { name: "Split bill", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "Split a bill" });
  await dialog.getByLabel(/Bill total/).fill("2400");
  await expect(dialog.getByText("Participants · 2")).toBeVisible();
  await expect(
    dialog.locator(".participant", { hasText: "Sara Khan" }),
  ).toContainText("Rs. 1,200");
});

test("download individual hisab with filtered entries", async ({ page }) => {
  await openLedger(page, "/people/0");
  await page.getByLabel("Search", { exact: true }).fill("nomatch");
  const download = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download Hisab PDF" }).click();
  const file = await download;
  expect(file.suggestedFilename()).toBe("YaraPay-Sara-Khan-hisab.pdf");
  expect(await file.failure()).toBeNull();
});

test("archived users must restore before reading a ledger", async ({
  page,
}) => {
  await page.addInitScript(() =>
    localStorage.setItem(
      "yarapay-alert-choice:159567fb-cacb-4147-b218-e07c223f7865",
      "1",
    ),
  );
  await setupLedger(page, false, {
    status: "pending",
    tour_pending: false,
    purge_after: new Date(Date.now() + 86400000).toISOString(),
  });
  await page.goto("/overview");
  await expect(page.locator(".shell")).toHaveCount(0);
  await page.getByText("Keep my account").click();
  await expect(page.locator(".shell")).toBeVisible();
});
test("new account walkthrough and deletion confirmation", async ({ page }) => {
  await setupLedger(page, false, {
    status: "active",
    tour_pending: true,
    purge_after: null,
  });
  await page.goto("/overview");
  await page.getByText("Next", { exact: true }).click();
  await page.getByText("Next", { exact: true }).click();
  await page
    .getByText(/Maybe later|Open YaraPay/)
    .first()
    .click();
  await expect(page.locator(".shell")).toBeVisible();
  await page.goto("/settings");
  await page.getByText("Delete account", { exact: true }).click();
  await expect(page.getByText("Schedule deletion")).toBeDisabled();
  await page.getByLabel("Type DELETE").fill("DELETE");
  await page.getByText("Schedule deletion").click();
  await expect(page).toHaveURL(/login/);
});
test("admin API rejects unauthenticated reads and changes", async ({
  request,
}) => {
  for (const method of ["GET", "POST"])
    expect((await request.fetch("/api/yara-admin", { method })).status()).toBe(
      403,
    );
});

test("administrator can inspect account information and suspend with confirmation", async ({
  page,
}) => {
  await setupLedger(page);
  let status = "active";
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
  await page.route("**/api/yara-admin", (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({
        operation: "suspend",
        target: id,
      });
      status = "suspended";
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json: {
        users: [
          {
            id,
            login: "example@yarapay",
            name: "Example User",
            status,
            contacts: 4,
            entries: 8,
            bills: 2,
            devices: 1,
            joined: new Date().toISOString(),
          },
        ],
        events: [],
        protectedIds: [],
      },
    });
  });
  await page.goto("/yara-admin");
  await expect(page.getByText("Registered accounts")).toBeVisible();
  await page.getByText("Accounts", { exact: true }).click();
  await page.getByText("Example User").click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "suspend" }).click();
  await expect(page.getByText("suspended", { exact: true })).toBeVisible();
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  ).toBe(true);
});

test("touch drag across the centre button switches tabs in both directions", async ({
  page,
  context,
}, info) => {
  test.skip(info.project.name !== "mobile");
  await openLedger(page);
  const nav = page.locator("nav.bottom");
  await expect(page.locator("#launch")).toBeHidden();
  const point = async (path: string) => {
    const box = (await nav.locator('a[href="/' + path + '"]').boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  };
  const client = await context.newCDPSession(page);
  async function drag(a: string, b: string) {
    const from = await point(a),
      to = await point(b);
    for (let i = 0; i <= 8; i++)
      await client.send("Input.dispatchTouchEvent", {
        type: i ? "touchMove" : "touchStart",
        touchPoints: [{ x: from.x + ((to.x - from.x) * i) / 8, y: from.y }],
      });
    await client.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await expect(page).toHaveURL(new RegExp("/" + b + "$"));
    await expect(nav.locator('[aria-current="page"]')).toHaveAttribute(
      "href",
      "/" + b,
    );
  }
  await drag("overview", "transactions");
  await drag("transactions", "people");
  await expect(page.locator("dialog[open]")).toHaveCount(0);
});

test("immediate removal requires exact account confirmation and appears in audit log", async ({
  page,
}) => {
  await setupLedger(page);
  const id = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
    login = "example@yarapay";
  let removed = false;
  await page.route("**/api/yara-admin", (route) => {
    if (route.request().method() === "POST") {
      expect(route.request().postDataJSON()).toEqual({
        operation: "remove",
        target: id,
        confirmation: login,
      });
      removed = true;
      return route.fulfill({ json: { ok: true } });
    }
    return route.fulfill({
      json: {
        users: removed
          ? []
          : [
              {
                id,
                login,
                name: "Temporary User",
                status: "pending",
                contacts: 0,
                entries: 0,
                bills: 0,
                devices: 0,
                joined: new Date().toISOString(),
              },
            ],
        events: removed
          ? [
              {
                id: 1,
                subject: id,
                actor: "admin",
                action: "remove",
                created_at: new Date().toISOString(),
              },
            ]
          : [],
        protectedIds: [],
      },
    });
  });
  await page.goto("/yara-admin");
  await page.getByText("Accounts", { exact: true }).click();
  await page.getByText("Temporary User").click();
  await page.getByText("Delete immediately").click();
  const submit = page.getByText("Permanently delete account", { exact: true });
  const field = page.getByLabel(/Type example/);
  await field.fill("wrong");
  await expect(submit).toBeDisabled();
  await field.fill(login);
  await submit.click();
  await expect(page.getByText("Account permanently deleted.")).toBeVisible();
  await page.getByText("Audit log", { exact: true }).click();
  await expect(page.getByText("Delete permanently · " + id)).toBeVisible();
});
