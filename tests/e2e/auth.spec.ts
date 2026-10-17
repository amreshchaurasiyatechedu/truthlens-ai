import { expect, test } from "@playwright/test";

test("registers, signs out, and logs in through the account workflow", async ({ page }) => {
  let signedIn = false;
  const authPayloads: Array<{ name?: string; email?: string; password?: string }> = [];
  await page.route("**/api/auth/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ authenticated: signedIn, ...(signedIn ? { email: "reader@example.test" } : {}) }),
  }));
  await page.route("**/api/auth/register", async (route) => {
    authPayloads.push(route.request().postDataJSON() as (typeof authPayloads)[number]);
    signedIn = true;
    await route.fulfill({ status: 201, contentType: "application/json", body: JSON.stringify({ authenticated: true, email: "reader@example.test" }) });
  });
  await page.route("**/api/auth/login", async (route) => {
    authPayloads.push(route.request().postDataJSON() as (typeof authPayloads)[number]);
    signedIn = true;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, email: "reader@example.test" }) });
  });
  await page.route("**/api/auth/logout", async (route) => {
    signedIn = false;
    await route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/api/history**", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      analyses: [],
      total: 0,
      page: 1,
      limit: 20,
      recent: [],
      overview: { totalReports: 0, savedReports: 0, verdictDistribution: { supported: 0, contradicted: 0, mixed: 0, inconclusive: 0 } },
    }),
  }));

  await page.goto("/auth?mode=register");
  await page.getByLabel("Name").fill("Test Reader");
  await page.getByLabel("Email").fill("reader@example.test");
  await page.getByLabel("Password").fill("a-long-test-password");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL("/dashboard");
  expect(authPayloads[0]).toEqual({ name: "Test Reader", email: "reader@example.test", password: "a-long-test-password" });

  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/auth");
  await page.getByLabel("Email").fill("reader@example.test");
  await page.getByLabel("Password").fill("a-long-test-password");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL("/dashboard");
  expect(authPayloads[1]).toEqual({ email: "reader@example.test", password: "a-long-test-password" });
});

test("sign out clears authentication and returns to the sign-in form", async ({ page }) => {
  let signedIn = true;
  await page.route("**/api/auth/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ authenticated: signedIn, ...(signedIn ? { email: "owner@example.com" } : {}) }),
  }));
  await page.route("**/api/history**", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ analyses: [] }) }));
  await page.route("**/api/auth/logout", async (route) => {
    signedIn = false;
    await route.fulfill({ status: 204, body: "" });
  });
  await page.goto("/dashboard");
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL("/auth");
  await expect(page.getByRole("heading", { name: "Welcome back" })).toBeVisible();
});

test("account settings update credentials and confirm permanent account deletion", async ({ page }) => {
  let profilePayload: { email?: string; currentPassword?: string; newPassword?: string } | undefined;
  let deletionPayload: { password?: string; confirmation?: string } | undefined;
  await page.route("**/api/auth/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ authenticated: true, email: "owner@example.com" }),
  }));
  await page.route("**/api/history**", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ analyses: [] }),
  }));
  await page.route("**/api/auth/profile", async (route) => {
    profilePayload = route.request().postDataJSON() as typeof profilePayload;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, email: "updated@example.com" }) });
  });
  await page.route("**/api/auth/account", async (route) => {
    deletionPayload = route.request().postDataJSON() as typeof deletionPayload;
    await route.fulfill({ status: 204, body: "" });
  });

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Account settings" })).toBeVisible();
  await page.getByLabel("Email address").fill("updated@example.com");
  await page.getByLabel("Current password").first().fill("correct-horse-password");
  await page.getByLabel("New password").fill("new-secure-password");
  await page.getByRole("button", { name: "Save profile" }).click();
  await expect.poll(() => profilePayload?.email).toBe("updated@example.com");
  expect(profilePayload?.newPassword).toBe("new-secure-password");

  await page.getByLabel("Current password").last().fill("new-secure-password");
  await page.getByLabel("Type DELETE to confirm").fill("DELETE");
  await page.getByRole("button", { name: "Delete account permanently" }).click();
  await expect.poll(() => deletionPayload?.confirmation).toBe("DELETE");
  expect(deletionPayload?.password).toBe("new-secure-password");
  await expect(page).toHaveURL("/");
});
