import "dotenv/config";
import { z } from "zod";

const httpsUrl = z.string().url().refine((value) => {
  const url = new URL(value);
  return url.protocol === "https:" && !url.username && !url.password;
}, "Provider endpoints must use HTTPS and must not contain URL credentials.");

const optionalHttpsUrl = z.preprocess(
  (value) => typeof value === "string" && value.trim() === "" ? undefined : value,
  httpsUrl.optional(),
);

const envSchema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  CLIENT_ORIGIN: z.string().url().default("http://localhost:5173"),
  MONGODB_URI: z.string().min(1).default("mongodb://127.0.0.1:27017/truthlens"),
  SESSION_SECRET: z.string().min(32).default("local-development-session-secret-change-me"),
  COOKIE_SECURE: z.enum(["true", "false"]).default("false"),
  GOOGLE_FACT_CHECK_API_KEY: z.string().optional(),
  WEB_SEARCH_API_URL: httpsUrl.default("https://api.tavily.com/search"),
  WEB_SEARCH_API_KEY: z.string().optional(),
  LLM_API_URL: httpsUrl.default("https://api.openai.com/v1/chat/completions"),
  LLM_API_KEY: z.string().optional(),
  LLM_MODEL: z.string().default("gpt-4o-mini"),
  LLM_MAX_COMPLETION_TOKENS: z.coerce.number().int().min(256).max(4000).default(2500),
  LLM_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(20000),
  PROVIDER_REQUEST_TIMEOUT_MS: z.coerce.number().int().min(1000).max(60000).default(12000),
  PROVIDER_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(2),
  MAX_ANALYSIS_QUERIES: z.coerce.number().int().min(1).max(8).default(8),
  MAX_EVIDENCE_SOURCES: z.coerce.number().int().min(1).max(60).default(40),
  ANALYSIS_RATE_LIMIT: z.coerce.number().int().min(1).max(60).default(6),
  IMAGE_REVERSE_SEARCH_URL: optionalHttpsUrl,
  IMAGE_REVERSE_SEARCH_API_KEY: z.string().optional(),
  IMAGE_FORENSICS_URL: optionalHttpsUrl,
  IMAGE_FORENSICS_API_KEY: z.string().optional(),
  MAX_IMAGE_BYTES: z.coerce.number().int().positive().max(10_000_000).default(4_194_304),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
});

export const config = envSchema.superRefine((value, context) => {
  if (value.NODE_ENV === "production" && value.SESSION_SECRET === "local-development-session-secret-change-me") {
    context.addIssue({ code: "custom", path: ["SESSION_SECRET"], message: "SESSION_SECRET must be explicitly configured in production." });
  }
  if (value.NODE_ENV === "production" && value.COOKIE_SECURE !== "true") {
    context.addIssue({ code: "custom", path: ["COOKIE_SECURE"], message: "COOKIE_SECURE must be true in production." });
  }
}).parse(process.env);
