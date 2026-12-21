import { NoopJobProducer, type BackgroundJobProducer, type MemoryJobPayload } from "./producer.js";

export const MEMORY_QUEUE_NAME = "continuum-memory";

/**
 * Creates a Redis/BullMQ producer when REDIS_URL is set, or falls back to a safe no-op producer.
 * Uses dynamic import so environments without Redis/BullMQ still boot cleanly.
 */
export async function createJobProducer(redisUrl?: string): Promise<BackgroundJobProducer> {
  if (!redisUrl) {
    return new NoopJobProducer();
  }

  try {
    const { Queue } = await import("bullmq");
    const queue = new Queue<MemoryJobPayload>(MEMORY_QUEUE_NAME, {
      connection: { url: redisUrl }
    });

    return {
      async enqueueMemoryRebuild(payload: MemoryJobPayload): Promise<void> {
        await queue.add("rebuild-memory", payload, {
          jobId: `memory:${payload.conversationId}`,
          removeOnComplete: 100,
          removeOnFail: 200,
          attempts: 3,
          backoff: { type: "exponential", delay: 1000 }
        });
      },
      async close(): Promise<void> {
        await queue.close();
      }
    };
  } catch (error) {
    console.warn("Redis/BullMQ producer unavailable, falling back to no-op producer:", error);
    return new NoopJobProducer();
  }
}
