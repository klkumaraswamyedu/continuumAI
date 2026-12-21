import "dotenv/config";
import { buildApp } from "./app.js";
import { config } from "./config/env.js";
import { prisma } from "./plugins/prisma.js";
import { createJobProducer } from "./infrastructure/queue/bullmq-producer.js";

const jobProducer = await createJobProducer(config.redisUrl);
const app = buildApp({ jobProducer });

const server = app.listen(config.port, config.host, () => {
  const configured = [
    config.geminiApiKey ? "gemini" : null,
    config.groqApiKey ? "groq" : null
  ].filter(Boolean);

  console.log(`Continuum AI Express API listening on http://${config.host}:${config.port}`);
  if (configured.length === 0) {
    console.warn(
      "[Continuum AI] No LLM providers configured. Add GEMINI_API_KEY and/or GROQ_API_KEY to apps/api/.env and restart the server."
    );
  } else {
    console.log(`[Continuum AI] Configured providers: ${configured.join(", ")}`);
  }
});

server.on("error", async (error) => {
  console.error("Server failed to start:", error);
  await jobProducer.close();
  await prisma.$disconnect();
  process.exit(1);
});

const shutdown = async () => {
  server.close(async () => {
    await jobProducer.close();
    await prisma.$disconnect();
    process.exit(0);
  });
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
