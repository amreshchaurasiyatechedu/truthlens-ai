import { config } from "../config/index.js";
import { logError } from "../utils/logger.js";
import type { z } from "zod";

export class ProviderRequestError extends Error {
  constructor(
    public readonly provider: string,
    public readonly kind: "rate-limited" | "http" | "network" | "timeout" | "invalid-response",
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = "ProviderRequestError";
  }
}

export function parseProviderJson<T>(value: unknown, schema: z.ZodType<T>, provider: string): T {
  const parsed = schema.safeParse(value);
  if (parsed.success) return parsed.data;
  const error = new ProviderRequestError(provider, "invalid-response", "Provider returned an unexpected response shape.");
  logError(`provider-${provider}`, error);
  throw error;
}

type ProviderRequestOptions = {
  name: string;
  timeoutMs?: number;
  maxResponseBytes?: number;
  retries?: number;
};

function retryDelay(response: Response | undefined, attempt: number): number {
  const retryAfter = response?.headers.get("retry-after");
  const retrySeconds = retryAfter ? Number(retryAfter) : NaN;
  if (Number.isFinite(retrySeconds) && retrySeconds >= 0) return Math.min(retrySeconds * 1000, 1000);
  return Math.min(200 * 2 ** attempt, 1000);
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readBoundedJson(response: Response, maxBytes: number, provider: string): Promise<unknown> {
  const contentLength = Number(response.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > maxBytes) {
    throw new ProviderRequestError(provider, "invalid-response", "Provider response exceeded its size limit.");
  }
  if (!response.body) throw new ProviderRequestError(provider, "invalid-response", "Provider returned an empty response.");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > maxBytes) {
        await reader.cancel();
        throw new ProviderRequestError(provider, "invalid-response", "Provider response exceeded its size limit.");
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  try {
    return JSON.parse(Buffer.concat(chunks.map((chunk) => Buffer.from(chunk))).toString("utf8")) as unknown;
  } catch {
    throw new ProviderRequestError(provider, "invalid-response", "Provider returned malformed JSON.");
  }
}

export async function requestProviderJson(
  url: string | URL,
  init: RequestInit,
  options: ProviderRequestOptions,
): Promise<unknown> {
  const attempts = (options.retries ?? config.PROVIDER_MAX_RETRIES) + 1;
  const maxResponseBytes = options.maxResponseBytes ?? 1_000_000;
  let lastError: ProviderRequestError | undefined;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    let response: Response | undefined;
    try {
      response = await fetch(url, {
        ...init,
        redirect: "error",
        signal: AbortSignal.timeout(options.timeoutMs ?? config.PROVIDER_REQUEST_TIMEOUT_MS),
      });
      if (response.ok) return await readBoundedJson(response, maxResponseBytes, options.name);
      const retryable = response.status === 429 || response.status >= 500;
      lastError = new ProviderRequestError(
        options.name,
        response.status === 429 ? "rate-limited" : "http",
        "Provider returned an unsuccessful response.",
        response.status,
      );
      if (!retryable || attempt + 1 >= attempts) break;
      await response.body?.cancel();
    } catch (error) {
      if (error instanceof ProviderRequestError) {
        lastError = error;
        if (error.kind === "invalid-response" || attempt + 1 >= attempts) break;
      } else {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        lastError = new ProviderRequestError(
          options.name,
          timedOut ? "timeout" : "network",
          timedOut ? "Provider request timed out." : "Provider network request failed.",
        );
        if (attempt + 1 >= attempts) break;
      }
    }
    await wait(retryDelay(response, attempt));
  }

  const failure = lastError ?? new ProviderRequestError(options.name, "network", "Provider request failed.");
  logError(`provider-${options.name}`, failure);
  throw failure;
}
