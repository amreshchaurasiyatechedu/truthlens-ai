import cors from "cors";
import express from "express";
import session from "express-session";
import MongoStore from "connect-mongo";
import helmet from "helmet";
import rateLimit from "express-rate-limit";
import { config } from "./config/index.js";
import { errorHandler, originGuard } from "./middleware/index.js";
import { routes } from "./routes/index.js";

export function createApp() {
  const app = express();
  app.disable("x-powered-by");
  if (config.NODE_ENV === "production") app.set("trust proxy", 1);
  app.use(helmet({
    crossOriginResourcePolicy: { policy: "same-site" },
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
        fontSrc: ["'self'", "https://fonts.gstatic.com"],
        imgSrc: ["'self'", "data:", "blob:"],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        frameAncestors: ["'none'"],
      },
    },
  }));
  app.use(cors({ origin: config.CLIENT_ORIGIN, credentials: true, methods: ["GET", "POST", "PATCH", "DELETE"] }));
  app.use(express.json({ limit: `${Math.ceil(config.MAX_IMAGE_BYTES * 1.4 / 1_000_000)}mb` }));
  app.use(session({
    name: "truthlens.sid",
    secret: config.SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    store: config.NODE_ENV === "test"
      ? undefined
      : MongoStore.create({ mongoUrl: config.MONGODB_URI, collectionName: "sessions", ttl: 60 * 60 * 24 * 7 }),
    cookie: {
      httpOnly: true,
      secure: config.COOKIE_SECURE === "true",
      sameSite: config.COOKIE_SECURE === "true" ? "none" : "lax",
      maxAge: 1000 * 60 * 60 * 24 * 7,
    },
  }));
  app.use("/api", originGuard(config.CLIENT_ORIGIN));
  app.use("/api", rateLimit({
    windowMs: 60_000,
    limit: 30,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Too many requests. Please wait a minute and try again." },
  }));
  const analysisLimiter = rateLimit({
    windowMs: 60_000,
    limit: config.ANALYSIS_RATE_LIMIT,
    standardHeaders: "draft-8",
    legacyHeaders: false,
    message: { error: "Verification request limit reached. Wait before submitting another analysis." },
  });
  app.post("/api/analyze", analysisLimiter);
  app.post("/api/verifications", analysisLimiter);
  app.use("/api", routes);
  app.use((_req, res) => res.status(404).json({ error: "Not found." }));
  app.use(errorHandler);
  return app;
}
