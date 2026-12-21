import "dotenv/config";
import { Worker, type Job } from "bullmq";

export interface MemoryJobPayload {
  conversationId: string;
  reason: "message_persisted" | "manual_rebuild";
}

export const MEMORY_QUEUE_NAME = "continuum-memory";

const redisUrl = process.env.REDIS_URL ?? "redis://localhost:6379";
const apiInternalUrl = (process.env.API_INTERNAL_URL ?? "http://localhost:3000").replace(/\/+$/, "");
const workerToken = process.env.WORKER_AUTH_TOKEN;

async function processMemoryJob(job: Job<MemoryJobPayload>): Promise<void> {
  const { conversationId, reason } = job.data;
  console.log(
    JSON.stringify({
      event: "worker.memory_job.started",
      jobId: job.id,
      conversationId,
      reason,
      attempt: job.attemptsMade + 1
    })
  );

  // Trigger API memory rebuild when a service token is configured.
  // In single-repo deployments sharing Prisma client directly, this can also call MemoryService.
  if (workerToken) {
    const response = await fetch(
      `${apiInternalUrl}/api/v1/conversations/${encodeURIComponent(conversationId)}/rebuild-memory`,
      {
        method: "POST",
        headers: {
          authorization: `Bearer ${workerToken}`
        }
      }
    );

    if (!response.ok) {
      throw new Error(`Memory rebuild API call failed with HTTP ${response.status}`);
    }
  }

  console.log(
    JSON.stringify({
      event: "worker.memory_job.completed",
      jobId: job.id,
      conversationId,
      reason
    })
  );
}

const worker = new Worker<MemoryJobPayload>(MEMORY_QUEUE_NAME, processMemoryJob, {
  connection: { url: redisUrl },
  concurrency: Number(process.env.WORKER_CONCURRENCY ?? 4)
});

worker.on("failed", (job, err) => {
  console.error(
    JSON.stringify({
      event: "worker.memory_job.failed",
      jobId: job?.id,
      conversationId: job?.data?.conversationId,
      error: err.message
    })
  );
});

const shutdown = async () => {
  await worker.close();
  process.exit(0);
};

process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);

console.log(`Continuum AI worker listening on queue '${MEMORY_QUEUE_NAME}' (${redisUrl})`);
