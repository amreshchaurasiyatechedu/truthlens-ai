import { expect, test } from "@playwright/test";

test("home page shows evidence-first investigation and provider setup state", async ({ page }) => {
  await page.addInitScript(() => {
    window.localStorage.setItem("truthlens-theme", "light");
  });
  await page.route("**/api/auth/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ authenticated: false }),
  }));
  await page.route("**/api/health", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ status: "ok", providers: { factCheck: false, webSearch: false, ai: false, database: false } }),
  }));
  await page.goto("/");
  await expect(page.getByRole("heading", { name: /see beyond/i })).toBeVisible();
  await expect(page.getByLabel("Claim to verify")).toBeVisible();
  await expect(page.getByRole("button", { name: /verify claim/i })).toBeVisible();
  await expect(page.getByText(/add GOOGLE_FACT_CHECK_API_KEY or WEB_SEARCH_API_KEY/i)).toBeVisible();
  await expect(page.getByText("DEMO · NOT LIVE EVIDENCE")).toBeVisible();
  await expect(page.getByRole("link", { name: "Create account" }).first()).toHaveAttribute("href", "/auth?mode=register");
  await expect(page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Sign in" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Switch to dark mode" })).toHaveCount(1);
  await page.getByRole("button", { name: "Switch to dark mode" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  await expect(page.getByRole("button", { name: "Switch to light mode" })).toHaveCount(1);
  const noticeContrast = await page.getByText(/add GOOGLE_FACT_CHECK_API_KEY or WEB_SEARCH_API_KEY/i).evaluate((notice) => {
    const parseColor = (value: string) => value.match(/[\d.]+/g)?.slice(0, 3).map(Number) ?? [];
    const luminance = (color: number[]) => color.map((component) => {
      const channel = component / 255;
      return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
    }).reduce((sum, component, index) => sum + component * [0.2126, 0.7152, 0.0722][index], 0);
    const foreground = luminance(parseColor(getComputedStyle(notice).color));
    const background = luminance(parseColor(getComputedStyle(notice).backgroundColor));
    return (Math.max(foreground, background) + 0.05) / (Math.min(foreground, background) + 0.05);
  });
  expect(noticeContrast).toBeGreaterThanOrEqual(4.5);
});

test("article URL mode accepts HTTP(S) and submits URLs for safe server retrieval", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: false, webSearch: false, ai: false, database: false } }) }));
  const submittedClaims: string[] = [];
  await page.route("**/api/analyze", async (route) => {
    const requestBody = route.request().postDataJSON() as { claim?: string };
    if (requestBody.claim) submittedClaims.push(requestBody.claim);
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({ error: "This page could not be retrieved safely or is unavailable. Paste the relevant article text to continue." }),
    });
  });
  await page.goto("/");

  await page.getByLabel("Claim to verify").fill("A specific test claim");
  await page.getByRole("button", { name: /verify claim/i }).click();
  await expect.poll(() => submittedClaims).toContain("A specific test claim");

  await page.getByRole("button", { name: "Article URL" }).click();
  await expect(page.getByLabel("Article URL")).toBeVisible();
  await expect(page.getByText(/retrieved with SSRF protections/i)).toBeVisible();
  await page.getByLabel("Article URL").fill("http://example.com/story");
  await page.getByRole("button", { name: /verify claim/i }).click();
  await expect.poll(() => submittedClaims).toContain("http://example.com/story");
  await expect(page.locator("p.form-error")).toContainText("Paste the relevant article text to continue.");

  await page.getByLabel("Article URL").fill("https://example.com/story");
  await page.getByRole("button", { name: /verify claim/i }).click();
  await expect.poll(() => submittedClaims).toContain("https://example.com/story");

  await page.getByRole("button", { name: "Image" }).click();
  await expect(page.getByText(/sign in required/i)).toBeVisible();
  await expect(page.getByRole("checkbox")).toHaveCount(2);
  await page.locator('input[type="file"]').setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) });
  await page.getByRole("checkbox").first().check();
  await expect(page.getByRole("button", { name: /inspect image/i })).toBeDisabled();
  await expect(page.locator(".image-signin-link")).toHaveAttribute("href", "/auth");
});

test("displays extracted article metadata in its evidence report", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: true, webSearch: false, ai: false, database: false } }) }));
  await page.route("**/api/analyze", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      query: "https://example.org/article",
      article: {
        url: "https://example.org/article",
        title: "Retrieved article headline",
        publisher: "Example News",
        description: "Provider metadata description.",
        publishedAt: "2026-10-10T00:00:00.000Z",
        retrievedAt: "2026-10-15T00:00:00.000Z",
      },
      provider: [],
      checkedAt: "2026-10-15T00:00:00.000Z",
      sources: [],
      claims: [],
      claimAssessments: [],
      searchQueries: [],
      sourceCoverage: { sourceCount: 0, distinctPublisherCount: 0, excerptCount: 0, datedSourceCount: 0, newestPublishedAt: null },
      assessment: "inconclusive",
      evidenceStrength: { level: "low", relevantSourceCount: 0, excerptBackedSourceCount: 0, distinctSourceIdentities: 0, conflicting: false, recency: "not-applicable", explanation: "Low: there are no claim-specific evidence assessments to evaluate." },
      explanation: null,
      evidenceCounts: { supporting: 0, contradicting: 0, other: 0 },
      assessmentStatus: "not-configured",
    }),
  }));
  await page.goto("/");
  await page.getByRole("button", { name: "Article URL" }).click();
  await page.getByLabel("Article URL").fill("https://example.org/article");
  await page.getByRole("button", { name: /verify claim/i }).click();
  await expect(page.getByRole("heading", { name: "Retrieved article headline" })).toBeVisible();
  await expect(page.getByText("Provider metadata description.")).toBeVisible();
  await expect(page.getByText(/Publication date: 10\/10\/2026/)).toBeVisible();
  await expect(page.getByText(/article itself is not presented as independent corroborating evidence/i)).toBeVisible();
});

test("shows local image checks and states when advanced forensics is unavailable", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, email: "reader@example.com" }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: false, webSearch: false, ai: false, imageReverseSearch: false, imageForensics: false, database: true } }) }));
  await page.route("**/api/extract-image", async (route) => {
    const body = route.request().postDataJSON() as { transcriptionConsented?: boolean; externalAnalysisConsented?: boolean };
    expect(body.transcriptionConsented).toBe(false);
    expect(body.externalAnalysisConsented).toBe(false);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        text: "",
        inspection: {
          format: "PNG",
          width: 640,
          height: 480,
          fileSizeBytes: 1024,
          metadata: { capturedAt: null, cameraMake: null, cameraModel: null, software: null },
          checks: [
            { name: "File signature", status: "passed", details: "The file signature matches PNG." },
            { name: "Container integrity", status: "passed", details: "Required markers are present." },
            { name: "Dimensions and pixel limit", status: "passed", details: "640 × 480 pixels." },
            { name: "Embedded metadata", status: "info", details: "No supported camera or capture metadata was found." },
            { name: "Reverse-image search", status: "not-configured", details: "Reverse-image search is not configured." },
            { name: "Synthetic-media / image-forensics detection", status: "not-configured", details: "Advanced synthetic-media/image-forensics detection is unavailable because no provider is configured." },
          ],
        },
        transcription: { status: "not-requested", message: "OCR was not requested." },
        reverseSearch: { status: "not-configured", results: [], message: "Reverse-image search is not configured." },
        forensics: { status: "not-configured", finding: null, details: null, message: "Advanced synthetic-media/image-forensics detection is unavailable because no provider is configured." },
        retention: "Image bytes were processed in memory for this request and are not stored by TruthLens.",
        authenticityNotice: "Metadata and automated checks cannot establish image authenticity.",
      }),
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Image" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) });
  await page.getByRole("button", { name: "Inspect image" }).click();
  await expect(page.getByRole("heading", { name: "Image checks actually run" })).toBeVisible();
  await expect(page.getByText(/Advanced synthetic-media\/image-forensics detection is unavailable because no provider is configured/i).first()).toBeVisible();
  await expect(page.getByText(/Metadata and automated checks cannot establish image authenticity/i)).toBeVisible();
  await expect(page.locator(".image-results").getByText(/processed in memory.*not stored/i)).toBeVisible();
});

test("keeps OCR optional and lets the user review its draft before verification", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, email: "reader@example.com" }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: false, webSearch: false, ai: true, imageReverseSearch: true, imageForensics: true, database: true } }) }));
  await page.route("**/api/extract-image", async (route) => {
    const body = route.request().postDataJSON() as { transcriptionConsented?: boolean; externalAnalysisConsented?: boolean };
    expect(body.transcriptionConsented).toBe(true);
    expect(body.externalAnalysisConsented).toBe(false);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        text: "A visible claim found in the image.",
        inspection: {
          format: "PNG",
          width: 1,
          height: 1,
          fileSizeBytes: 68,
          metadata: { capturedAt: null, cameraMake: null, cameraModel: null, software: null },
          checks: [
            { name: "File signature", status: "passed", details: "The file signature matches PNG." },
            { name: "Container integrity", status: "passed", details: "Required markers are present." },
            { name: "Dimensions and pixel limit", status: "passed", details: "1 × 1 pixels." },
            { name: "Embedded metadata", status: "info", details: "No supported metadata was found." },
            { name: "Reverse-image search", status: "not-requested", details: "Consent was not given." },
            { name: "Image forensics", status: "not-requested", details: "Consent was not given." },
          ],
        },
        transcription: { status: "completed", message: "Review OCR before use." },
        reverseSearch: { status: "not-requested", results: [], message: "Not run." },
        forensics: { status: "not-requested", finding: null, details: null, message: "Not run." },
        retention: "Image bytes were processed in memory and are not stored.",
        authenticityNotice: "Automated checks cannot establish image authenticity.",
      }),
    });
  });
  await page.goto("/");
  await page.getByRole("button", { name: "Image" }).click();
  await page.locator('input[type="file"]').setInputFiles({ name: "sample.png", mimeType: "image/png", buffer: Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]) });
  await page.getByRole("checkbox", { name: /send image to the configured LLM/i }).check();
  await page.getByRole("button", { name: "Inspect image" }).click();
  await expect(page.getByText(/OCR text is ready in the Text claim tab/i)).toBeVisible();
  await expect(page.getByText(/consent was not given/i).first()).toBeVisible();
  await page.getByRole("button", { name: /review extracted text before searching/i }).click();
  await expect(page.getByLabel("Claim to verify")).toHaveValue("A visible claim found in the image.");
  await expect(page.getByRole("button", { name: "Verify Claim" })).toBeVisible();
});

test("dashboard shows stored metrics, filters history, explores evidence, and manages report retention", async ({ page }) => {
  const records = [
    { _id: "507f1f77bcf86cd799439011", query: "Civic battery claims", assessment: "mixed", evidenceCounts: { supporting: 1, contradicting: 1, other: 0 }, createdAt: "2026-10-14T10:00:00.000Z", isSaved: true },
    { _id: "507f1f77bcf86cd799439012", query: "Old weather claim", assessment: "inconclusive", evidenceCounts: { supporting: 0, contradicting: 0, other: 1 }, createdAt: "2026-08-01T10:00:00.000Z", isSaved: false },
  ];
  let lastFilters = new URLSearchParams();
  let deleted = false;
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, email: "reader@example.com" }) }));
  await page.route("**/api/history?**", async (route) => {
    lastFilters = new URL(route.request().url()).searchParams;
    const filtered = records.filter((record) =>
      (!lastFilters.get("q") || record.query.toLowerCase().includes(lastFilters.get("q")!.toLowerCase()))
      && (lastFilters.get("verdict") === null || lastFilters.get("verdict") === "all" || record.assessment === lastFilters.get("verdict"))
      && (lastFilters.get("saved") === null || lastFilters.get("saved") === "all" || (lastFilters.get("saved") === "saved" ? record.isSaved : !record.isSaved))
      && (!lastFilters.get("from") || record.createdAt.slice(0, 10) >= lastFilters.get("from")!)
      && (!lastFilters.get("to") || record.createdAt.slice(0, 10) <= lastFilters.get("to")!),
    );
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        analyses: filtered,
        total: filtered.length,
        page: Number(lastFilters.get("page") ?? 1),
        limit: 20,
        recent: records.slice(0, 2),
        overview: { totalReports: 3, savedReports: records.filter((item) => item.isSaved).length, verdictDistribution: { supported: 1, contradicted: 0, mixed: 1, inconclusive: 1 } },
      }),
    });
  });
  await page.route("**/api/history/507f1f77bcf86cd799439011", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      _id: "507f1f77bcf86cd799439011",
      isSaved: true,
      query: "Civic battery claims",
      provider: ["Web search"],
      checkedAt: "2026-10-14T10:00:00.000Z",
      sources: [{ provider: "Web search", publisher: "Example Civic Lab", title: "Battery research record", url: "https://example.org/battery", rating: null, excerpt: "A provider-returned excerpt about battery performance.", publishedAt: "2026-09-01" }],
      claims: ["Battery claim"],
      claimAssessments: [{ claim: "Battery claim", searchQueries: ["battery"], assessment: "mixed", explanation: "Retrieved evidence points in different directions.", evidenceBalance: { supporting: 1, contradicting: 1, other: 0 }, consistency: "conflicting", evidenceStrength: { level: "moderate", relevantSourceCount: 1, excerptBackedSourceCount: 1, distinctSourceIdentities: 1, conflicting: true, recency: "current-evidence-available", explanation: "Moderate." }, sourceAssessments: [{ url: "https://example.org/battery", position: "supporting", relevance: "relevant", whyItMatters: "The excerpt provides related evidence." }] }],
      searchQueries: ["battery"],
      sourceCoverage: { sourceCount: 1, distinctPublisherCount: 1, excerptCount: 1, datedSourceCount: 1, newestPublishedAt: "2026-09-01" },
      assessment: "mixed",
      evidenceStrength: { level: "moderate", relevantSourceCount: 1, excerptBackedSourceCount: 1, distinctSourceIdentities: 1, conflicting: true, recency: "current-evidence-available", explanation: "Moderate strength." },
      explanation: "Some records support parts of this claim while other evidence conflicts.",
      evidenceCounts: { supporting: 1, contradicting: 1, other: 0 },
      assessmentStatus: "ai-assisted",
    }),
  }));
  await page.route("**/api/history/507f1f77bcf86cd799439011/saved", async (route) => {
    const payload = route.request().postDataJSON() as { isSaved: boolean };
    records[0].isSaved = payload.isSaved;
    await route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ id: records[0]._id, isSaved: records[0].isSaved }) });
  });
  await page.route("**/api/history/507f1f77bcf86cd799439011", async (route) => {
    if (route.request().method() === "DELETE") {
      deleted = true;
      records.splice(0, 1);
      await route.fulfill({ status: 204, body: "" });
      return;
    }
    await route.fallback();
  });

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Verification dashboard" })).toBeVisible();
  await expect(page.getByText("Total verification reports")).toBeVisible();
  await expect(page.locator(".dashboard-metric-card").first()).toContainText("3");
  await expect(page.getByText("Verdict distribution")).toBeVisible();
  const civicRow = page.getByRole("article").filter({ hasText: "Civic battery claims" });
  await civicRow.getByRole("button", { name: "Unsave report" }).click();
  await expect(civicRow.getByRole("button", { name: "Save report", exact: true })).toBeVisible();
  await civicRow.getByRole("button", { name: "Save report", exact: true }).click();
  await expect(civicRow.getByRole("button", { name: "Unsave report" })).toBeVisible();
  await page.getByLabel("Search reports").fill("civic");
  await page.getByLabel("From date").fill("2026-10-01");
  await page.getByLabel("To date").fill("2026-10-15");
  await page.getByLabel("Filter by verdict").selectOption("mixed");
  await page.getByLabel("Filter by saved status").selectOption("saved");
  await page.getByRole("button", { name: "Apply filters" }).click();
  await expect.poll(() => lastFilters.get("q")).toBe("civic");
  await expect.poll(() => lastFilters.get("verdict")).toBe("mixed");
  await expect.poll(() => lastFilters.get("from")).toBe("2026-10-01");
  await expect(page.getByText("Civic battery claims").first()).toBeVisible();
  await page.getByRole("button", { name: "View report" }).click();
  await expect(page.getByRole("heading", { name: "Evidence explorer" })).toBeVisible();
  await expect(page.getByText("Battery research record")).toBeVisible();
  await expect(page.getByText("A provider-returned excerpt about battery performance.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Open original source" })).toHaveAttribute("href", "https://example.org/battery");
  await expect(page.getByRole("link", { name: "Export PDF" })).toHaveAttribute("href", "/api/history/507f1f77bcf86cd799439011/report.pdf");
  await page.evaluate(() => { window.print = () => undefined; });
  await page.getByRole("button", { name: "Print report" }).click();

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete report" }).click();
  await expect.poll(() => deleted).toBe(true);
  await expect(page.getByText("No reports match these filters")).toBeVisible();
});

test("renders separately validated findings for each extracted claim", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: true, webSearch: false, ai: true, database: false } }) }));
  await page.route("**/api/analyze", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      query: "A long article with two checkable claims.",
      provider: ["Web search"],
      checkedAt: "2026-10-15T00:00:00.000Z",
      sources: [
        { provider: "Web search", publisher: "Example Publisher", title: "Retrieved source excerpt", url: "https://example.org/source", rating: null, excerpt: "A provider-returned excerpt.", publishedAt: "2026-01-14" },
        { provider: "Web search", publisher: null, title: "Result without metadata", url: "https://context.example/result", rating: null, excerpt: null, publishedAt: null },
      ],
      claims: ["The first claim", "The second claim"],
      claimAssessments: [
        { claim: "The first claim", searchQueries: ["first claim facts"], assessment: "supported", explanation: "One retrieved source was marked relevant and supporting.", evidenceBalance: { supporting: 1, contradicting: 0, other: 0 }, consistency: "consistent", evidenceStrength: { level: "moderate", relevantSourceCount: 1, excerptBackedSourceCount: 1, distinctSourceIdentities: 1, conflicting: false, recency: "not-applicable", explanation: "Moderate under the published qualitative rubric." }, sourceAssessments: [{ url: "https://example.org/source", position: "supporting", relevance: "relevant", whyItMatters: "The provider-returned excerpt is relevant to this claim." }] },
        { claim: "The second claim", searchQueries: ["second claim facts"], assessment: "inconclusive", explanation: "Available evidence is not enough.", evidenceBalance: { supporting: 0, contradicting: 0, other: 0 }, consistency: "insufficient", evidenceStrength: { level: "low", relevantSourceCount: 0, excerptBackedSourceCount: 0, distinctSourceIdentities: 0, conflicting: false, recency: "not-applicable", explanation: "Low under the published qualitative rubric." }, sourceAssessments: [] },
      ],
      searchQueries: ["first claim facts", "second claim facts"],
      sourceCoverage: { sourceCount: 1, distinctPublisherCount: 1, excerptCount: 1, datedSourceCount: 0, newestPublishedAt: null },
      assessment: "inconclusive",
      evidenceStrength: { level: "low", relevantSourceCount: 0, excerptBackedSourceCount: 0, distinctSourceIdentities: 0, conflicting: false, recency: "not-applicable", explanation: "Low overall under the weakest-claim rule." },
      explanation: "One claim has evidence; the other remains unresolved.",
      evidenceCounts: { supporting: 1, contradicting: 0, other: 0 },
      assessmentStatus: "ai-assisted",
    }),
  }));
  await page.goto("/");
  await page.getByLabel("Claim to verify").fill("A long article with two checkable claims.");
  await page.getByRole("button", { name: "Verify Claim" }).click();
  await expect(page.getByRole("heading", { name: "Claim-by-claim findings" })).toBeVisible();
  await expect(page.getByText("Evidence strength: Moderate")).toBeVisible();
  await expect(page.getByText("Evidence strength: Low").first()).toBeVisible();
  await expect(page.getByText("How evidence strength is determined")).toBeVisible();
  await expect(page.getByText("Supported", { exact: true })).toBeVisible();
  await expect(page.getByText("Insufficient Evidence", { exact: true }).first()).toBeVisible();
  await expect(page.getByRole("link", { name: "Example Publisher" })).toHaveAttribute("href", "https://example.org/source");
  await expect(page.getByText(/distinct publishers/)).toBeVisible();
  await expect(page.getByText("A provider-returned excerpt.", { exact: true })).toBeVisible();
  await expect(page.getByText("2026-01-14", { exact: true })).toBeVisible();
  await expect(page.getByText(/AI-generated explanation, not source text/)).toBeVisible();
  await expect(page.getByText(/not an independently checked quotation/i).first()).toBeVisible();
  await expect(page.getByText("No excerpt was returned. The linked page was not fetched or read by TruthLens.")).toBeVisible();
  await expect(page.getByText(/No publication or review date was included/)).toBeVisible();
  await expect(page.getByRole("link", { name: "Open original source" }).first()).toHaveAttribute("href", "https://example.org/source");
  await expect(page.getByText("Save this report to your account to ask follow-up questions grounded in its retrieved evidence.")).toBeVisible();
});

test("asks a saved report question and links citations to retrieved evidence", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: true, email: "reader@example.com" }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: true, webSearch: false, ai: true, database: true } }) }));
  await page.route("**/api/analyze", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({
      id: "507f1f77bcf86cd799439011",
      query: "A detailed report claim.",
      provider: ["Web search"],
      checkedAt: "2026-10-15T00:00:00.000Z",
      sources: [{ provider: "Web search", publisher: "Example Publisher", title: "Retrieved evidence", url: "https://example.org/source", rating: null, excerpt: "A provider-returned excerpt.", publishedAt: null }],
      claims: ["A detailed report claim."],
      claimAssessments: [{ claim: "A detailed report claim.", searchQueries: ["report claim evidence"], assessment: "inconclusive", explanation: "Evidence is limited.", evidenceBalance: { supporting: 0, contradicting: 0, other: 1 }, consistency: "insufficient", evidenceStrength: { level: "low", relevantSourceCount: 0, excerptBackedSourceCount: 0, distinctSourceIdentities: 0, conflicting: false, recency: "not-applicable", explanation: "Low under the published qualitative rubric." }, sourceAssessments: [] }],
      searchQueries: ["report claim evidence"],
      sourceCoverage: { sourceCount: 1, distinctPublisherCount: 1, excerptCount: 1, datedSourceCount: 0, newestPublishedAt: null },
      assessment: "inconclusive",
      evidenceStrength: { level: "low", relevantSourceCount: 0, excerptBackedSourceCount: 0, distinctSourceIdentities: 0, conflicting: false, recency: "not-applicable", explanation: "Low overall under the weakest-claim rule." },
      explanation: "Evidence is limited.",
      evidenceCounts: { supporting: 0, contradicting: 0, other: 1 },
      assessmentStatus: "ai-assisted",
    }),
  }));
  const submittedQuestions: string[] = [];
  await page.route("**/api/history/*/assistant", async (route) => {
    submittedQuestions.push((route.request().postDataJSON() as { question: string }).question);
    await route.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify({
        facts: [{ statement: "The report contains a provider-returned excerpt.", citationIds: ["S1"] }],
        interpretation: "The available excerpt alone does not settle the claim.",
        uncertainty: ["The original source context should be reviewed."],
        citationIds: ["S1"],
        citations: [{ id: "S1", title: "Retrieved evidence", publisher: "Example Publisher", provider: "Web search", url: "https://example.org/source", rating: null, excerpt: "A provider-returned excerpt.", publishedAt: null }],
      }),
    });
  });

  await page.goto("/");
  await page.getByLabel("Claim to verify").fill("A detailed report claim.");
  await page.getByRole("button", { name: "Verify Claim" }).click();
  await page.getByLabel("Ask a question about this report").fill("What does the evidence say?");
  await page.getByRole("button", { name: "Ask assistant" }).click();
  await expect(page.getByText("The report contains a provider-returned excerpt.")).toBeVisible();
  await expect(page.getByText("The available excerpt alone does not settle the claim.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Evidence S1: Retrieved evidence" })).toHaveAttribute("href", "#evidence-S1");
  await expect(page.locator("#evidence-S1")).toContainText("Retrieved evidence");
  expect(submittedQuestions).toEqual(["What does the evidence say?"]);
});

test("create-account links open the registration form", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: false, webSearch: false, ai: false, database: false } }) }));
  await page.goto("/");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/auth\?mode=register/);
  await expect(page.getByRole("heading", { name: "Create your account" })).toBeVisible();
  await page.getByLabel("Email").fill("invalid-email");
  await page.getByLabel("Password").fill("short");
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page.getByText(/invalid email/i)).toBeVisible();
  await expect(page.getByText("Use at least 10 characters.", { exact: true })).toBeVisible();
});

test("FAQ explains safe article URL retrieval and uncertainty", async ({ page }) => {
  await page.route("**/api/auth/me", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ authenticated: false }) }));
  await page.route("**/api/health", (route) => route.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "ok", providers: { factCheck: false, webSearch: false, ai: false, database: false } }) }));
  await page.goto("/#privacy");
  const urlQuestion = page.getByText("Can I submit an article URL?");
  await urlQuestion.click();
  await expect(page.getByText(/safely retrieves readable public HTTP\/HTTPS article pages/i)).toBeVisible();
  await expect(page.getByText(/does not bypass logins, paywalls, or access controls/i)).toBeVisible();
  const uncertaintyQuestion = page.getByText("What does it mean when no results are found?");
  await uncertaintyQuestion.click();
  await expect(page.getByText(/not proof that the claim is true or false/i)).toBeVisible();
  const imageQuestion = page.getByText("What happens to an image I submit?");
  await imageQuestion.click();
  await expect(page.getByText(/reverse-image search or image-forensics services receive the image only with separate external-analysis consent/i)).toBeVisible();
  await expect(page.getByText(/no detector can reliably identify every AI-generated or manipulated image/i)).toBeVisible();
});

test("mobile navigation opens and navigates to sections", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    window.localStorage.setItem("truthlens-theme", "light");
  });
  await page.route("**/api/auth/me", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ authenticated: false }),
  }));
  await page.route("**/api/health", (route) => route.fulfill({
    status: 200,
    contentType: "application/json",
    body: JSON.stringify({ status: "ok", providers: { factCheck: false, webSearch: false, ai: false, database: false } }),
  }));
  await page.goto("/");
  const menuButton = page.getByRole("button", { name: "Open navigation menu" });
  await menuButton.click();
  await expect(page.getByRole("button", { name: "Close navigation menu" })).toHaveAttribute("aria-expanded", "true");
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("link", { name: "Privacy" }).click();
  await expect(page.locator("#privacy")).toBeInViewport();
  await expect(page.getByRole("button", { name: "Open navigation menu" })).toHaveAttribute("aria-expanded", "false");
});
