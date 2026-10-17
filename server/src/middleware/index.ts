import type { NextFunction, Request, Response } from "express";
import { z } from "zod";
import { logError } from "../utils/logger.js";
import { User } from "../models/User.js";
import { ProviderRequestError } from "../services/provider-http.js";

export class HttpError extends Error {
  constructor(public readonly status: number, message: string) {
    super(message);
    this.name = "HttpError";
  }
}

export function requireUser(req: Request, res: Response, next: NextFunction): void {
  if (!req.session.userId) {
    next(new HttpError(401, "Sign in to access this feature."));
    return;
  }
  void User.findById(req.session.userId).select("sessionVersion").then((user) => {
    if (!user || user.sessionVersion !== req.session.authVersion) {
      req.session.destroy((error) => {
        if (error) {
          next(error);
          return;
        }
        res.clearCookie("truthlens.sid");
        next(new HttpError(401, "Your session has expired. Sign in again."));
      });
      return;
    }
    next();
  }).catch(next);
}

export function validate<T extends z.ZodType>(schema: T, value: unknown): z.infer<T> {
  const parsed = schema.safeParse(value);
  if (!parsed.success) {
    throw new HttpError(400, parsed.error.issues.map((issue) => issue.message).join(" "));
  }
  return parsed.data;
}

export function originGuard(allowedOrigin: string) {
  return (req: Request, _res: Response, next: NextFunction): void => {
    if (["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      next();
      return;
    }
    const origin = req.get("origin");
    if (!origin || origin !== allowedOrigin) {
      next(new HttpError(403, "Request origin is not permitted."));
      return;
    }
    next();
  };
}

export function errorHandler(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (error instanceof HttpError) {
    res.status(error.status).json({ error: error.message });
    return;
  }
  if (error instanceof ProviderRequestError) {
    const rateLimited = error.kind === "rate-limited";
    res.status(rateLimited ? 503 : 502).json({
      error: rateLimited
        ? "The configured evidence provider is rate-limited. Try again later."
        : "A configured evidence provider is unavailable or returned invalid data. Check its server configuration or try again later.",
    });
    return;
  }
  if (error instanceof z.ZodError) {
    res.status(400).json({ error: error.issues.map((issue) => issue.message).join(" ") });
    return;
  }
  if (error instanceof Error && "type" in error && error.type === "entity.too.large") {
    res.status(413).json({ error: "Request body is too large." });
    return;
  }
  if (typeof error === "object" && error !== null && "code" in error && error.code === 11000) {
    res.status(409).json({ error: "An account with that email already exists." });
    return;
  }
  logError("api", error);
  res.status(500).json({ error: "The request could not be completed." });
}
