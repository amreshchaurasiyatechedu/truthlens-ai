import { expect, test } from "@playwright/test";

test("detects face regions locally without sending the image to the API", async ({ page }) => {
  const apiRequests: string[] = [];
  await page.addInitScript(() => {
    Object.defineProperty(window, "FaceDetector", {
      configurable: true,
      value: class {
        async detect() {
          return [{ boundingBox: { x: 0, y: 0, width: 1, height: 1 } }];
        }
      },
    });
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    apiRequests.push(path);
    if (path === "/api/health") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "ok",
          maxImageBytes: 4 * 1024 * 1024,
          providers: { factCheck: false, webSearch: false, ai: false, imageReverseSearch: false, imageForensics: false, database: true },
        }),
      });
      return;
    }
    if (path === "/api/auth/me") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "Unexpected API request." }) });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Image" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/eN8AAAAASUVORK5CYII=", "base64"),
  });
  await page.getByRole("button", { name: /Detect possible faces/ }).click();

  await expect(page.getByText(/marked 1 possible face/i)).toBeVisible();
  await expect(page.locator(".face-detection-box")).toBeVisible();
  expect(apiRequests).not.toContain("/api/extract-image");
});

test("uses the bundled local model when the experimental browser API is unavailable", async ({ page }) => {
  test.setTimeout(90_000);
  const apiRequests: string[] = [];
  const externalRequests: string[] = [];
  const assetResponses: string[] = [];
  const failedRequests: string[] = [];
  page.on("response", (response) => {
    if (response.url().includes("/mediapipe/")) assetResponses.push(`${response.status()} ${response.url()}`);
  });
  page.on("requestfailed", (request) => {
    if (request.url().includes("/mediapipe/")) failedRequests.push(`${request.url()} ${request.failure()?.errorText ?? ""}`);
  });
  await page.addInitScript(() => {
    Object.defineProperty(window, "FaceDetector", { configurable: true, value: undefined });
  });
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (url.origin !== "http://127.0.0.1:5173" && /mediapipe|storage\.googleapis\.com|jsdelivr\.net/i.test(`${url.hostname}${url.pathname}`)) {
      externalRequests.push(request.url());
    }
  });
  await page.route("**/api/**", async (route) => {
    const path = new URL(route.request().url()).pathname;
    apiRequests.push(path);
    if (path === "/api/health") {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          status: "ok",
          maxImageBytes: 4 * 1024 * 1024,
          providers: { factCheck: false, webSearch: false, ai: false, imageReverseSearch: false, imageForensics: false, database: true },
        }),
      });
      return;
    }
    if (path === "/api/auth/me") {
      await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) });
      return;
    }
    await route.fulfill({ status: 404, contentType: "application/json", body: JSON.stringify({ error: "Unexpected API request." }) });
  });

  await page.goto("/");
  await page.getByRole("button", { name: "Image" }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: "sample.png",
    mimeType: "image/png",
    buffer: Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/eN8AAAAASUVORK5CYII=", "base64"),
  });
  await page.getByRole("button", { name: /Detect possible faces locally/ }).click();

  const status = page.getByRole("status").filter({ hasText: /No faces were detected|marked \d+ possible face|Local face detection could not initialize/ });
  await expect(status).toBeVisible({ timeout: 30_000 });
  await expect(status, JSON.stringify({ assetResponses, failedRequests })).toContainText(/No faces were detected by the locally loaded MediaPipe model|the locally loaded MediaPipe model marked \d+ possible faces?/);
  await expect(page.locator(".face-detection-box")).toHaveCount(0);
  expect(apiRequests).not.toContain("/api/extract-image");
  expect(externalRequests).toEqual([]);
});
