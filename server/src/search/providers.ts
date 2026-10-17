import { z } from "zod";
import { config } from "../config/index.js";
import type { EvidenceSource } from "../evidence/types.js";
import { parseProviderJson, ProviderRequestError, requestProviderJson } from "../services/provider-http.js";

const searchResponseSchema = z.object({
  results: z.array(z.object({
    title: z.string().optional(),
    url: z.string().url(),
    content: z.string().optional(),
    published_date: z.string().optional(),
  })).optional(),
});

const factCheckSchema = z.object({
  claims: z.array(z.object({
    text: z.string().optional(),
    claimReview: z.array(z.object({
      publisher: z.object({ name: z.string().optional() }).optional(),
      title: z.string().optional(),
      textualRating: z.string().optional(),
      url: z.string().optional(),
      reviewDate: z.string().optional(),
    })).optional(),
  })).optional(),
});

function safeHttpsUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || url.username || url.password || url.href.length > 2048) return null;
    return url.toString();
  } catch {
    return null;
  }
}

export async function retrieveEvidence(query: string): Promise<EvidenceSource[]> {
  const evidence: EvidenceSource[] = [];
  if (!config.GOOGLE_FACT_CHECK_API_KEY && !config.WEB_SEARCH_API_KEY) {
    throw new ProviderRequestError("search", "http", "Configure a Google Fact Check Tools key or web-search provider to retrieve real evidence.");
  }
  if (config.GOOGLE_FACT_CHECK_API_KEY) {
    const url = new URL("https://factchecktools.googleapis.com/v1alpha1/claims:search");
    url.searchParams.set("query", query);
    url.searchParams.set("pageSize", "10");
    url.searchParams.set("languageCode", "en");
    url.searchParams.set("key", config.GOOGLE_FACT_CHECK_API_KEY);
    const data = parseProviderJson(
      await requestProviderJson(url, { method: "GET" }, { name: "google-fact-check" }),
      factCheckSchema,
      "google-fact-check",
    );
    for (const claim of data.claims ?? []) {
      for (const review of claim.claimReview ?? []) {
        const reviewUrl = safeHttpsUrl(review.url);
        if (!reviewUrl) continue;
        evidence.push({
          provider: "Google Fact Check Tools",
          publisher: review.publisher?.name?.slice(0, 200) ?? null,
          title: review.title?.slice(0, 500) || "Fact-check review",
          url: reviewUrl,
          rating: review.textualRating?.slice(0, 200) ?? null,
          excerpt: claim.text?.slice(0, 2000) ?? null,
          publishedAt: review.reviewDate?.slice(0, 50) ?? null,
        });
      }
    }
  }

  if (config.WEB_SEARCH_API_KEY) {
    const data = parseProviderJson(await requestProviderJson(config.WEB_SEARCH_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: config.WEB_SEARCH_API_KEY, query, max_results: 8, search_depth: "advanced" }),
    }, { name: "web-search" }), searchResponseSchema, "web-search");
    for (const result of data.results ?? []) {
      const resultUrl = safeHttpsUrl(result.url);
      if (!resultUrl) continue;
      evidence.push({
        provider: "Web search",
        publisher: new URL(resultUrl).hostname,
        title: result.title?.slice(0, 500) || "Web search result",
        url: resultUrl,
        rating: null,
        excerpt: result.content?.slice(0, 2000) ?? null,
        publishedAt: result.published_date?.slice(0, 50) ?? null,
      });
    }
  }
  return evidence;
}
