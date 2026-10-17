import { lookup } from "node:dns/promises";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { isIP } from "node:net";
import ipaddr from "ipaddr.js";
import { HttpError } from "../middleware/index.js";

const MAX_RESPONSE_BYTES = 1_000_000;
const MAX_REDIRECTS = 4;
const REQUEST_TIMEOUT_MS = 8_000;
const DNS_TIMEOUT_MS = 3_000;
const TOTAL_TIMEOUT_MS = 20_000;
const MAX_ARTICLE_TEXT = 12_000;

export type ArticleMetadata = {
  url: string;
  title: string;
  publisher: string | null;
  description: string | null;
  publishedAt: string | null;
  retrievedAt: string;
};

export type RetrievedArticle = {
  metadata: ArticleMetadata;
  text: string;
};

type ResolvedAddress = { address: string; family: number };
type DownloadResult = { status: number; headers: Record<string, string | string[] | undefined>; body: Buffer; redirect?: string };

export function validatePublicArticleUrl(value: string): URL {
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new HttpError(400, "Enter a valid public HTTP or HTTPS article URL. Paste the relevant text if the page is inaccessible.");
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "").toLowerCase();
  if (
    !["http:", "https:"].includes(url.protocol) ||
    url.username ||
    url.password ||
    url.href.length > 2048 ||
    (url.protocol === "http:" && url.port && url.port !== "80") ||
    (url.protocol === "https:" && url.port && url.port !== "443") ||
    !hostname ||
    hostname === "localhost" ||
    (isIP(hostname) !== 0 && !isPublicAddress(hostname)) ||
    hostname.endsWith(".localhost") ||
    hostname.endsWith(".local") ||
    hostname.endsWith(".internal") ||
    hostname.endsWith(".test") ||
    (!isIP(hostname) && !hostname.includes("."))
  ) {
    throw new HttpError(400, "Only public HTTP/HTTPS article URLs on standard web ports are allowed. Paste the relevant text if the page is inaccessible.");
  }
  url.hash = "";
  return url;
}

export function isPublicAddress(value: string): boolean {
  if (!isIP(value)) return false;
  try {
    let address = ipaddr.parse(value);
    if (address instanceof ipaddr.IPv6 && address.isIPv4MappedAddress()) {
      address = address.toIPv4Address();
    }
    return address.range() === "unicast";
  } catch {
    return false;
  }
}

async function resolvePublicAddresses(hostname: string, deadlineAt: number): Promise<ResolvedAddress[]> {
  try {
    const timeRemaining = deadlineAt - Date.now();
    if (timeRemaining <= 0) throw new Error("Article retrieval timed out.");
    let dnsTimer: NodeJS.Timeout | undefined;
    const resolution = isIP(hostname)
      ? Promise.resolve([{ address: hostname, family: isIP(hostname) }])
      : Promise.race([
        lookup(hostname, { all: true, verbatim: true }),
        new Promise<never>((_resolve, reject) => {
          dnsTimer = setTimeout(() => reject(new Error("DNS resolution timed out.")), Math.min(DNS_TIMEOUT_MS, timeRemaining));
        }),
      ]).finally(() => {
        if (dnsTimer) clearTimeout(dnsTimer);
      });
    const values = await resolution;
    if (values.length === 0 || values.some(({ address }) => !isPublicAddress(address))) {
      throw new Error("The host resolves to a prohibited address.");
    }
    return values;
  } catch {
    throw new HttpError(422, "This page could not be retrieved safely or is unavailable. Paste the relevant article text to continue.");
  }
}

function download(url: URL, addresses: ResolvedAddress[], deadlineAt: number): Promise<DownloadResult> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let deadline: NodeJS.Timeout | undefined;
    const rejectOnce = (error: Error) => {
      if (settled) return;
      settled = true;
      if (deadline) clearTimeout(deadline);
      reject(error);
    };
    const pinnedLookup = (
      _hostname: string,
      options: { all?: boolean } | number,
      callback: (error: NodeJS.ErrnoException | null, address: string | ResolvedAddress[], family?: number) => void,
    ) => {
      if (typeof options === "object" && options.all) callback(null, addresses);
      else callback(null, addresses[0].address, addresses[0].family);
    };
    const transport = url.protocol === "https:" ? httpsRequest : httpRequest;
    const timeRemaining = deadlineAt - Date.now();
    if (timeRemaining <= 0) {
      rejectOnce(new HttpError(422, "This page took too long to respond. Paste the relevant article text to continue."));
      return;
    }
    const request = transport(url, {
      method: "GET",
      lookup: pinnedLookup,
      headers: {
        Accept: "text/html,application/xhtml+xml,text/plain;q=0.8",
        "Accept-Encoding": "identity",
        "User-Agent": "TruthLensAI/1.0 (public article text extraction)",
      },
    }, (response) => {
      const status = response.statusCode ?? 0;
      const headers = response.headers;
      const location = headers.location;
      if (status >= 300 && status < 400 && typeof location === "string") {
        response.resume();
        settled = true;
        if (deadline) clearTimeout(deadline);
        resolve({ status, headers, body: Buffer.alloc(0), redirect: location });
        return;
      }
      if (status < 200 || status >= 300) {
        response.resume();
        rejectOnce(new HttpError(422, "This page could not be retrieved safely or is unavailable. Paste the relevant article text to continue."));
        return;
      }
      const contentType = headers["content-type"]?.toString().split(";")[0].trim().toLowerCase();
      if (!contentType || !["text/html", "application/xhtml+xml", "text/plain"].includes(contentType)) {
        response.resume();
        rejectOnce(new HttpError(422, "This URL does not provide a supported article page. Paste the relevant article text to continue."));
        return;
      }
      const contentLength = Number(headers["content-length"]);
      if (Number.isFinite(contentLength) && contentLength > MAX_RESPONSE_BYTES) {
        response.destroy();
        rejectOnce(new HttpError(422, "This article is larger than the safe retrieval limit. Paste the relevant article text to continue."));
        return;
      }
      const chunks: Buffer[] = [];
      let bytesRead = 0;
      response.on("data", (chunk: Buffer | string) => {
        const buffer = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        bytesRead += buffer.length;
        if (bytesRead > MAX_RESPONSE_BYTES) {
          response.destroy();
          request.destroy();
          rejectOnce(new HttpError(422, "This article is larger than the safe retrieval limit. Paste the relevant article text to continue."));
          return;
        }
        chunks.push(buffer);
      });
      response.on("end", () => {
        if (settled) return;
        settled = true;
        if (deadline) clearTimeout(deadline);
        resolve({ status, headers, body: Buffer.concat(chunks), });
      });
      response.on("error", rejectOnce);
    });
    deadline = setTimeout(() => {
      request.destroy();
      rejectOnce(new HttpError(422, "This page took too long to respond. Paste the relevant article text to continue."));
    }, Math.min(REQUEST_TIMEOUT_MS, timeRemaining));
    request.on("error", () => {
      if (!settled) rejectOnce(new HttpError(422, "This page could not be retrieved safely or is unavailable. Paste the relevant article text to continue."));
    });
    request.end();
  });
}

function decodeEntities(value: string): string {
  const named: Record<string, string> = { amp: "&", apos: "'", gt: ">", lt: "<", nbsp: " ", quot: '"' };
  return value.replace(/&(#(?:x[\da-f]+|\d+)|[a-z]+);/gi, (entity, code: string) => {
    if (code.startsWith("#")) {
      const codePoint = Number.parseInt(code.slice(code[1]?.toLowerCase() === "x" ? 2 : 1), code[1]?.toLowerCase() === "x" ? 16 : 10);
      return Number.isInteger(codePoint) && codePoint >= 0 && codePoint <= 0x10ffff
        ? String.fromCodePoint(codePoint)
        : entity;
    }
    return named[code.toLowerCase()] ?? entity;
  });
}

function metaContent(html: string, keys: string[]): string | null {
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = tag.match(/\b(?:name|property|itemprop)\s*=\s*["']?([^"'\s/>]+)/i)?.[1]?.toLowerCase();
    const content = tag.match(/\bcontent\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    if (key && keys.includes(key) && content) return decodeEntities(content[1] ?? content[2] ?? content[3] ?? "").trim();
  }
  return null;
}

function plainText(html: string): string {
  const article = html.match(/<article\b[^>]*>([\s\S]*?)<\/article\s*>/i)?.[1]
    ?? html.match(/<main\b[^>]*>([\s\S]*?)<\/main\s*>/i)?.[1]
    ?? html.match(/<body\b[^>]*>([\s\S]*?)<\/body\s*>/i)?.[1]
    ?? html;
  return decodeEntities(article
    .replace(/<(script|style|svg|noscript|template|iframe|form|nav|footer|header)\b[^>]*>[\s\S]*?<\/\1\s*>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/section)\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, " ")
    .replace(/[ \t\f\v]+/g, " ")
    .replace(/\s*\n\s*/g, "\n")
    .replace(/\n{3,}/g, "\n\n"))
    .trim()
    .slice(0, MAX_ARTICLE_TEXT);
}

export function extractArticle(html: string, contentType: string, url: URL): Omit<RetrievedArticle, "metadata"> & { title: string; publisher: string | null; description: string | null; publishedAt: string | null } {
  if (contentType === "text/plain") {
    return { title: `Article at ${url.hostname}`, publisher: null, description: null, publishedAt: null, text: html.slice(0, MAX_ARTICLE_TEXT).trim() };
  }
  const title = metaContent(html, ["og:title", "twitter:title"]) ??
    html.match(/<title\b[^>]*>([\s\S]*?)<\/title\s*>/i)?.[1]?.replace(/<[^>]*>/g, " ").trim() ??
    `Article at ${url.hostname}`;
  const description = metaContent(html, ["description", "og:description", "twitter:description"]);
  const rawDate = metaContent(html, ["article:published_time", "datepublished", "date", "pubdate"]);
  const parsedDate = rawDate ? Date.parse(rawDate) : Number.NaN;
  return {
    title: decodeEntities(title).replace(/\s+/g, " ").slice(0, 500),
    publisher: metaContent(html, ["og:site_name"])?.slice(0, 200) ?? null,
    description: description?.slice(0, 1000) ?? null,
    publishedAt: Number.isFinite(parsedDate) ? new Date(parsedDate).toISOString() : null,
    text: plainText(html),
  };
}

export async function fetchPublicArticle(value: string): Promise<RetrievedArticle> {
  const deadlineAt = Date.now() + TOTAL_TIMEOUT_MS;
  let current = validatePublicArticleUrl(value);
  let response: DownloadResult | undefined;
  for (let redirectCount = 0; redirectCount <= MAX_REDIRECTS; redirectCount += 1) {
    const addresses = await resolvePublicAddresses(current.hostname.replace(/^\[|\]$/g, ""), deadlineAt);
    response = await download(current, addresses, deadlineAt);
    if (!response.redirect) break;
    if (redirectCount === MAX_REDIRECTS) {
      throw new HttpError(422, "This page redirects too many times. Paste the relevant article text to continue.");
    }
    let next: URL;
    try {
      next = new URL(response.redirect, current);
    } catch {
      throw new HttpError(422, "This page has an invalid redirect. Paste the relevant article text to continue.");
    }
    current = validatePublicArticleUrl(next.toString());
  }
  if (!response) throw new HttpError(422, "This page could not be retrieved. Paste the relevant article text to continue.");
  const contentType = response.headers["content-type"]?.toString().split(";")[0].trim().toLowerCase() ?? "";
  const extracted = extractArticle(response.body.toString("utf8"), contentType, current);
  if (extracted.text.length < 80) {
    throw new HttpError(422, "The page did not contain enough readable article text. Paste the relevant article text to continue.");
  }
  return {
    metadata: {
      url: current.toString(),
      title: extracted.title,
      publisher: extracted.publisher,
      description: extracted.description,
      publishedAt: extracted.publishedAt,
      retrievedAt: new Date().toISOString(),
    },
    text: extracted.text,
  };
}
