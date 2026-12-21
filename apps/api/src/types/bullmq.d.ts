declare module "bullmq" {
  export interface QueueOptions {
    connection: { url: string };
  }
  export interface JobsOptions {
    jobId?: string;
    removeOnComplete?: boolean | number;
    removeOnFail?: boolean | number;
    attempts?: number;
    backoff?: { type: string; delay: number };
  }
  export class Queue<T = unknown> {
    constructor(name: string, options: QueueOptions);
    add(name: string, data: T, opts?: JobsOptions): Promise<unknown>;
    close(): Promise<void>;
  }
}
