import { z } from "zod";
import { config } from "../config/index.js";
import type { ImageCheck } from "../claims/image.js";
import { logError } from "../utils/logger.js";
import { requestProviderJson } from "./provider-http.js";

export type ImageProviderStatus = "not-requested" | "not-configured" | "completed" | "unavailable";

export type ImageReverseSearchResult = {
  status: ImageProviderStatus;
  results: Array<{ title: string; url: string; matchType: string | null }>;
  message: string;
};

export type ImageForensicsResult = {
  status: ImageProviderStatus;
  finding: "flagged" | "not-flagged" | "inconclusive" | null;
  details: string | null;
  message: string;
};

const reverseResponseSchema = z.object({
  results: z.array(z.object({
    title: z.string().trim().min(1).max(500),
    url: z.string().url().max(2048),
    matchType: z.string().trim().max(100).nullable().optional(),
  }).strict()).max(30),
}).strict();

const forensicsResponseSchema = z.object({
  finding: z.enum(["flagged", "not-flagged", "inconclusive"]),
  details: z.string().trim().min(1).max(1500),
}).strict();

async function providerJson(url: string, key: string | undefined, image: string, label: string): Promise<unknown> {
  const endpoint = new URL(url);
  if (endpoint.protocol !== "https:" || endpoint.username || endpoint.password) {
    throw new Error(`${label} endpoint must be HTTPS and contain no credentials.`);
  }
  return requestProviderJson(endpoint, {
    method: "POST",
    redirect: "error",
    headers: {
      "Content-Type": "application/json",
      ...(key ? { Authorization: `Bearer ${key}` } : {}),
    },
    body: JSON.stringify({ image }),
  }, { name: label, timeoutMs: 15_000, maxResponseBytes: 256_000 });
}

export async function runImageReverseSearch(image: string, consented: boolean): Promise<ImageReverseSearchResult> {
  if (!config.IMAGE_REVERSE_SEARCH_URL) return { status: "not-configured", results: [], message: "Reverse-image search is not configured." };
  if (!consented) return { status: "not-requested", results: [], message: "Not run: the user did not consent to send this image to an external reverse-image-search service." };
  try {
    const data = reverseResponseSchema.parse(await providerJson(config.IMAGE_REVERSE_SEARCH_URL, config.IMAGE_REVERSE_SEARCH_API_KEY, image, "Reverse-image-search provider"));
    const results = data.results.flatMap((result) => {
      try {
        const url = new URL(result.url);
        if (url.protocol !== "https:" || url.username || url.password) return [];
        return [{ title: result.title, url: url.toString(), matchType: result.matchType ?? null }];
      } catch {
        return [];
      }
    });
    return {
      status: "completed",
      results,
      message: results.length ? `${results.length} provider-returned image match${results.length === 1 ? "" : "es"}. Matches are leads to inspect, not proof of origin.` : "The configured provider returned no usable matches. No match does not establish image originality.",
    };
  } catch (error) {
    logError("image-reverse-search", error);
    return { status: "unavailable", results: [], message: "Reverse-image search was requested but the configured provider returned an error or invalid response." };
  }
}

export async function runImageForensics(image: string, consented: boolean): Promise<ImageForensicsResult> {
  if (!config.IMAGE_FORENSICS_URL) return { status: "not-configured", finding: null, details: null, message: "Advanced synthetic-media/image-forensics detection is unavailable because no provider is configured." };
  if (!consented) return { status: "not-requested", finding: null, details: null, message: "Not run: the user did not consent to send this image to an external forensic service." };
  try {
    const data = forensicsResponseSchema.parse(await providerJson(config.IMAGE_FORENSICS_URL, config.IMAGE_FORENSICS_API_KEY, image, "Image-forensics provider"));
    return {
      status: "completed",
      finding: data.finding,
      details: data.details,
      message: "Provider result only. This detector may be wrong and cannot reliably identify every AI-generated or manipulated image.",
    };
  } catch (error) {
    logError("image-forensics", error);
    return {
      status: "unavailable",
      finding: null,
      details: null,
      message: "Image-forensics detection was requested but the configured provider returned an error or invalid response.",
    };
  }
}

export function imageProviderCheck(status: ImageProviderStatus, name: string, message: string): ImageCheck {
  return {
    name,
    status: status === "completed" ? "completed" : status,
    details: message,
  };
}
