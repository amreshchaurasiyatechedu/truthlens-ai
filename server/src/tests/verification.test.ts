import { describe, expect, it } from "vitest";
import { deflateSync } from "node:zlib";
import type { EvidenceSource } from "../evidence/types.js";
import { validateAssistantAnswer, type AssistantSource } from "../ai/report-assistant.js";
import { historyQuerySchema, historySaveBodySchema, reportQuestionSchema } from "../validators/api.js";
import { deduplicateSources, evaluateEvidenceStrength, evaluateSourceCoverage, overallAssessment, validateClaimAssessments } from "../verification/report.js";
import { extractArticle, isPublicAddress, validatePublicArticleUrl } from "../articles/fetch.js";
import { assertImageIntegrity, inspectImage } from "../claims/image.js";

const sources: EvidenceSource[] = [
  { provider: "Search", publisher: "Publisher One", title: "Evidence", url: "https://news.example/story?utm_source=test#top", rating: null, excerpt: "An excerpt", publishedAt: "2025-02-01" },
  { provider: "Fact check", publisher: "Publisher Two", title: "Review", url: "https://fact.example/review", rating: "False", excerpt: "A review excerpt", publishedAt: null },
];

function createPngImage(): Buffer {
  const chunk = (type: string, data: Buffer) => {
    const typeBytes = Buffer.from(type, "ascii");
    const crcInput = Buffer.concat([typeBytes, data]);
    let crc = 0xffffffff;
    for (const byte of crcInput) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
    }
    const output = Buffer.alloc(12 + data.length);
    output.writeUInt32BE(data.length, 0);
    typeBytes.copy(output, 4);
    data.copy(output, 8);
    output.writeUInt32BE((crc ^ 0xffffffff) >>> 0, 8 + data.length);
    return output;
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(1, 0);
  header.writeUInt32BE(1, 4);
  header.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header),
    chunk("IDAT", deflateSync(Buffer.from([0, 0, 0, 0, 255]))),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

describe("evidence verification", () => {
  it("deduplicates canonical URLs and retains the richest normalized record", () => {
    const results = deduplicateSources([
      { ...sources[0], title: "Web search result", excerpt: null, publisher: null, url: "https://news.example/story/" },
      sources[0],
    ]);
    expect(results).toHaveLength(1);
    expect(results[0].title).toBe("Evidence");
    expect(results[0].url).toBe("https://news.example/story");
  });

  describe("saved report assistant citations", () => {
    const reportSources: AssistantSource[] = [{
      id: "S1",
      title: "Retrieved report",
      publisher: "Example Publisher",
      provider: "Web search",
      url: "https://example.org/source",
      rating: null,
      excerpt: "A provider-returned excerpt.",
      publishedAt: null,
    }];

    it("accepts structured answers and deduplicates citations tied to report sources", () => {
      expect(validateAssistantAnswer({
        facts: [{ statement: "The report includes this excerpt.", citationIds: ["S1", "S1"] }],
        interpretation: "It is relevant to the question.",
        uncertainty: ["The excerpt does not establish the full context."],
        citationIds: ["S1", "S1"],
      }, reportSources)).toEqual({
        facts: [{ statement: "The report includes this excerpt.", citationIds: ["S1"] }],
        interpretation: "It is relevant to the question.",
        uncertainty: ["The excerpt does not establish the full context."],
        citationIds: ["S1"],
      });
    });

    it("validates dashboard history filters, pagination, and save controls", () => {
      expect(historyQuerySchema.parse({ page: "2", limit: "50", verdict: "mixed", saved: "unsaved", from: "2026-01-01", to: "2026-10-15" })).toMatchObject({
        page: 2,
        limit: 50,
        verdict: "mixed",
        saved: "unsaved",
      });
      expect(() => historyQuerySchema.parse({ limit: "51" })).toThrow();
      expect(() => historyQuerySchema.parse({ from: "2026-02-30" })).toThrow();
      expect(() => historyQuerySchema.parse({ from: "2026-10-16", to: "2026-10-15" })).toThrow();
      expect(() => historySaveBodySchema.parse({ isSaved: "false" })).toThrow();
    });

    it("rejects unknown evidence IDs and malformed assistant output", () => {
      expect(() => validateAssistantAnswer({
        facts: [{ statement: "Unsupported source.", citationIds: ["S2"] }],
        interpretation: "An interpretation.",
        uncertainty: [],
        citationIds: [],
      }, reportSources)).toThrow(/citation that is not in this report/i);
      expect(() => validateAssistantAnswer({
        facts: [],
        interpretation: "",
        uncertainty: [],
        citationIds: [],
      }, reportSources)).toThrow(/invalid structured output/i);
    });

    it("trims and bounds report questions before assistant processing", () => {
      expect(reportQuestionSchema.parse({ question: "  Why this result?  " }).question).toBe("Why this result?");
      expect(() => reportQuestionSchema.parse({ question: "ok" })).toThrow();
      expect(() => reportQuestionSchema.parse({ question: "x".repeat(1001) })).toThrow();
    });
  });

  it("rejects citations not present in retrieved evidence and downgrades ungrounded verdicts", () => {
    const plan = { claims: [{ text: "The claim", searchQueries: ["The claim evidence"] }] };
    const results = validateClaimAssessments(plan, {
      claimAssessments: [{
        claimIndex: 0,
        verdict: "supported",
        explanation: "The evidence supports this.",
        sourceAssessments: [
          { url: "https://invented.example/source", position: "supporting", relevance: "relevant", whyItMatters: "Invented." },
          { url: sources[0].url, position: "other", relevance: "irrelevant", whyItMatters: "Context only." },
        ],
      }],
      overallExplanation: "Summary",
    }, sources, "2026-10-15T00:00:00.000Z");
    expect(results[0].assessment).toBe("inconclusive");
    expect(results[0].sourceAssessments).toEqual([{ url: sources[0].url, position: "other", relevance: "irrelevant", whyItMatters: "Context only." }]);
  });

  it("accepts only relevant, retrieved support and reports mixed source signals", () => {
    const plan = { claims: [{ text: "The claim", searchQueries: ["query"] }] };
    const result = validateClaimAssessments(plan, {
      claimAssessments: [{
        claimIndex: 0,
        verdict: "mixed",
        explanation: "Records conflict.",
        sourceAssessments: [
          { url: sources[0].url, position: "supporting", relevance: "relevant", whyItMatters: "Excerpt relates." },
          { url: sources[1].url, position: "contradicting", relevance: "relevant", whyItMatters: "Rating conflicts." },
        ],
      }],
      overallExplanation: "Conflicting evidence.",
    }, sources, "2026-10-15T00:00:00.000Z")[0];
    expect(result.assessment).toBe("mixed");
    expect(result.consistency).toBe("conflicting");
    expect(result.evidenceBalance).toEqual({ supporting: 1, contradicting: 1, other: 0 });
  });

  it("keeps an overall verdict inconclusive when any submitted claim is unresolved", () => {
    const assessments: Array<"supported" | "inconclusive"> = ["supported", "inconclusive"];
    expect(overallAssessment(assessments.map((assessment) => ({ assessment })))).toBe("inconclusive");
  });

  it("reports source diversity and recency only from available metadata", () => {
    expect(evaluateSourceCoverage(sources)).toEqual({
      sourceCount: 2,
      distinctPublisherCount: 2,
      excerptCount: 2,
      datedSourceCount: 1,
      newestPublishedAt: new Date("2025-02-01").toISOString(),
    });
  });

  it("allows only HTTP(S) public hosts on standard web ports", () => {
      expect(validatePublicArticleUrl("http://example.com/story").protocol).toBe("http:");
      expect(validatePublicArticleUrl("https://example.com/story").protocol).toBe("https:");
      for (const value of [
        "file://example.com/article",
        "http://localhost/article",
        "http://service.internal/article",
        "http://127.0.0.1/article",
        "http://[::1]/article",
        "https://user:password@example.com/article",
        "https://example.com:8443/article",
      ]) {
        expect(() => validatePublicArticleUrl(value)).toThrow();
      }
      for (const address of ["127.0.0.1", "10.0.0.1", "172.16.0.1", "192.168.1.1", "169.254.169.254", "::1", "fc00::1", "fe80::1", "::ffff:127.0.0.1"]) {
        expect(isPublicAddress(address)).toBe(false);
      }
      expect(isPublicAddress("8.8.8.8")).toBe(true);
  });

  it("extracts article text and available title, description, and publication date without executing markup", () => {
      const article = extractArticle(
        `<html><head><meta property="og:title" content="A &amp; B"><meta property="og:site_name" content="Example News"><meta name="description" content="Article summary"><meta property="article:published_time" content="2026-10-01T12:00:00Z"></head><body><nav>Navigation</nav><article><h1>Headline</h1><p>One &amp; two is readable article text that is long enough to verify safely.</p><script>ignore this content</script></article></body></html>`,
        "text/html",
        new URL("https://example.com/story"),
      );
      expect(article.title).toBe("A & B");
      expect(article.publisher).toBe("Example News");
      expect(article.description).toBe("Article summary");
      expect(article.publishedAt).toBe("2026-10-01T12:00:00.000Z");
      expect(article.text).toContain("One & two is readable article text");
      expect(article.text).not.toContain("Navigation");
      expect(article.text).not.toContain("ignore this content");
  });

  it("reports failed signatures and truncated image containers as integrity failures", () => {
    const invalid = inspectImage("image/png", Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]));
    expect(invalid.checks.find((check) => check.name === "Container integrity")?.status).toBe("failed");
    expect(invalid.checks.find((check) => check.name === "Dimensions and pixel limit")?.status).toBe("unavailable");
    expect(() => assertImageIntegrity(invalid)).toThrow(/failed local integrity/i);

    const mismatch = inspectImage("image/jpeg", Buffer.from("not a jpeg"));
    expect(mismatch.checks.find((check) => check.name === "File signature")?.status).toBe("failed");
    expect(() => assertImageIntegrity(mismatch)).toThrow(/failed local integrity/i);
  });

  it("accepts structurally readable PNG, JPEG, and WebP images and rejects oversized dimensions", () => {
    const png = createPngImage();
    const jpeg = Buffer.from("ffd8ffc0000b080001000101011100ffda0008010100003f000000ffd9", "hex");
    const webp = Buffer.alloc(30);
    webp.write("RIFF", 0, "ascii");
    webp.writeUInt32LE(webp.length - 8, 4);
    webp.write("WEBPVP8 ", 8, "ascii");
    webp.writeUInt32LE(10, 16);
    webp.set([0x9d, 0x01, 0x2a], 23);
    webp.writeUInt16LE(1, 26);
    webp.writeUInt16LE(1, 28);

    for (const [mime, bytes, format] of [
      ["image/png", png, "PNG"],
      ["image/jpeg", jpeg, "JPEG"],
      ["image/webp", webp, "WebP"],
    ] as const) {
      const inspection = inspectImage(mime, bytes);
      expect(inspection.format).toBe(format);
      expect(inspection.width).toBe(1);
      expect(inspection.height).toBe(1);
      expect(inspection.checks.find((check) => check.name === "Container integrity")?.status, format).toBe("passed");
      expect(inspection.checks.find((check) => check.name === "Dimensions and pixel limit")?.status).toBe("passed");
      expect(() => assertImageIntegrity(inspection)).not.toThrow();
    }

    const exifTiff = Buffer.alloc(26);
    exifTiff.write("II", 0, "ascii");
    exifTiff.writeUInt16LE(42, 2);
    exifTiff.writeUInt32LE(8, 4);
    exifTiff.writeUInt16LE(1, 8);
    exifTiff.writeUInt16LE(0x010f, 10);
    exifTiff.writeUInt16LE(2, 12);
    exifTiff.writeUInt32LE(4, 14);
    exifTiff.write("Acme", 18, "ascii");
    const exifPayload = Buffer.concat([Buffer.from([69, 120, 105, 102, 0, 0]), exifTiff]);
    const exifSegment = Buffer.alloc(4 + exifPayload.length);
    exifSegment.set([0xff, 0xe1], 0);
    exifSegment.writeUInt16BE(exifPayload.length + 2, 2);
    exifPayload.copy(exifSegment, 4);
    const jpegWithExif = Buffer.concat([jpeg.subarray(0, 2), exifSegment, jpeg.subarray(2)]);
    expect(inspectImage("image/jpeg", jpegWithExif).metadata.cameraMake).toBe("Acme");

    const brokenPng = Buffer.from(png);
    brokenPng[brokenPng.length - 8] ^= 1;
    expect(inspectImage("image/png", brokenPng).checks.find((check) => check.name === "Container integrity")?.status).toBe("failed");

    const webpHeaderOnly = Buffer.alloc(30);
    webpHeaderOnly.write("RIFF", 0, "ascii");
    webpHeaderOnly.writeUInt32LE(webpHeaderOnly.length - 8, 4);
    webpHeaderOnly.write("WEBPVP8X", 8, "ascii");
    webpHeaderOnly.writeUInt32LE(10, 16);
    expect(inspectImage("image/webp", webpHeaderOnly).checks.find((check) => check.name === "Container integrity")?.status).toBe("failed");

    const oversizedJpeg = Buffer.from("ffd8ffc0000b080fa0138801011100ffda0008010100003f000000ffd9", "hex");
    const oversizedInspection = inspectImage("image/jpeg", oversizedJpeg);
    expect(oversizedInspection.width).toBe(5000);
    expect(oversizedInspection.height).toBe(4000);
    expect(oversizedInspection.checks.find((check) => check.name === "Dimensions and pixel limit")?.status).toBe("failed");
    expect(() => assertImageIntegrity(oversizedInspection)).toThrow(/failed local integrity/i);
  });

  it("assigns strength using relevant excerpts, corroboration, consistency, and applicable recency", () => {
    const assessment = (url: string, position: "supporting" | "contradicting" = "supporting") => ({
      url,
      position,
      relevance: "relevant" as const,
      whyItMatters: "A retrieved excerpt is relevant.",
    });
    const threeSources: EvidenceSource[] = [
      { ...sources[0], url: "https://one.example/story", publisher: "Publisher One", publishedAt: "2026-06-01" },
      { ...sources[0], url: "https://two.example/story", publisher: "Publisher Two", publishedAt: "2026-07-01" },
      { ...sources[0], url: "https://three.example/story", publisher: "Publisher Three", publishedAt: "2026-08-01" },
    ];
    const checkedAt = "2026-10-15T00:00:00.000Z";
    const strong = evaluateEvidenceStrength(
      "The historical event occurred.",
      threeSources.map((source) => assessment(source.url)),
      threeSources,
      checkedAt,
    );
    expect(strong.level).toBe("strong");
    expect(strong.distinctSourceIdentities).toBe(3);
    expect(strong.recency).toBe("not-applicable");

    expect(evaluateEvidenceStrength(
      "The claim.",
      [assessment(sources[0].url)],
      sources,
      checkedAt,
    ).level).toBe("moderate");
    expect(evaluateEvidenceStrength(
      "The claim.",
      [...threeSources.map((source) => assessment(source.url)), assessment(sources[1].url, "contradicting")],
      [...threeSources, sources[1]],
      checkedAt,
    ).level).toBe("moderate");
    const timeSensitive = evaluateEvidenceStrength(
      "The service is currently available.",
      threeSources.map((source) => assessment(source.url)),
      threeSources.map((source) => ({ ...source, publishedAt: null })),
      checkedAt,
    );
    expect(timeSensitive.level).toBe("moderate");
    expect(timeSensitive.recency).toBe("stale-or-unknown");
    expect(evaluateEvidenceStrength(
      "The claim.",
      [assessment(sources[1].url)],
      [{ ...sources[1], excerpt: null, rating: "True" }],
      checkedAt,
    ).level).toBe("low");
  });
});
