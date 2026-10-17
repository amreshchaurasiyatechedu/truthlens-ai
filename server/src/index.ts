import mongoose from "mongoose";
import { createApp } from "./app.js";
import { config } from "./config/index.js";
import { logError } from "./utils/logger.js";

async function start(): Promise<void> {
  await mongoose.connect(config.MONGODB_URI, { serverSelectionTimeoutMS: 10_000 });
  const app = createApp();
  const server = app.listen(config.PORT, () => {
    console.info(`TruthLens API listening on port ${config.PORT}`);
    console.info(`Fact-check provider: ${Boolean(config.GOOGLE_FACT_CHECK_API_KEY)}`);
    console.info(`Web-search provider: ${Boolean(config.WEB_SEARCH_API_KEY)}`);
    console.info(`LLM provider: ${Boolean(config.LLM_API_KEY)}`);
  });

  const shutdown = () => {
    server.close(() => {
      void mongoose.disconnect().finally(() => process.exit(0));
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

void start().catch((error: unknown) => {
  logError("startup", error);
  console.error("Verify MongoDB connectivity and environment configuration.");
  process.exitCode = 1;
});
