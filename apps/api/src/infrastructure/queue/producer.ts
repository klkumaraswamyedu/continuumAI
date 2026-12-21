export interface MemoryJobPayload {
  conversationId: string;
  reason: "message_persisted" | "manual_rebuild";
}

export interface BackgroundJobProducer {
  enqueueMemoryRebuild(payload: MemoryJobPayload): Promise<void>;
  close(): Promise<void>;
}

/**
 * No-op producer used when REDIS_URL is not configured or in tests.
 */
export class NoopJobProducer implements BackgroundJobProducer {
  async enqueueMemoryRebuild(_payload: MemoryJobPayload): Promise<void> {
    // Intentionally empty when Redis/BullMQ is disabled.
  }

  async close(): Promise<void> {
    // Nothing to close.
  }
}
