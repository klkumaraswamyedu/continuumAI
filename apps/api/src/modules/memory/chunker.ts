export interface ChunkableMessage {
  sequence: number;
  role: string;
  content: string;
}

export interface ConversationChunk {
  topic: string;
  content: string;
  startSequence: number;
  endSequence: number;
}

const TOPIC_KEYWORDS: Array<{ topic: string; patterns: RegExp }> = [
  { topic: "database", patterns: /\b(postgres|postgresql|mysql|mongodb|prisma|sql|pgvector|database|schema|migration)\b/i },
  { topic: "auth", patterns: /\b(auth|jwt|oauth|password|bcrypt|api key|login|register|token)\b/i },
  { topic: "reliability", patterns: /\b(retry|backoff|circuit breaker|fallback|failover|timeout|rate limit|idempoten)\b/i },
  { topic: "memory", patterns: /\b(rag|embedding|vector|memory|retrieval|chunk|context)\b/i },
  { topic: "infrastructure", patterns: /\b(docker|redis|bullmq|queue|worker|deploy|ci\/cd|kubernetes|prometheus|grafana)\b/i }
];

export function inferTopic(text: string): string {
  for (const candidate of TOPIC_KEYWORDS) {
    if (candidate.patterns.test(text)) {
      return candidate.topic;
    }
  }
  return "general";
}

export function chunkMessages(
  messages: ChunkableMessage[],
  maxChars = 1200
): ConversationChunk[] {
  if (messages.length === 0) return [];

  const chunks: ConversationChunk[] = [];
  let buffer: ChunkableMessage[] = [];
  let currentLength = 0;

  const flush = () => {
    if (buffer.length === 0) return;
    const content = buffer.map((m) => `${m.role}: ${m.content}`).join("\n");
    chunks.push({
      topic: inferTopic(content),
      content,
      startSequence: buffer[0]!.sequence,
      endSequence: buffer[buffer.length - 1]!.sequence
    });
    buffer = [];
    currentLength = 0;
  };

  for (const message of messages) {
    const lineLen = message.role.length + message.content.length + 3;
    if (buffer.length > 0 && currentLength + lineLen > maxChars) {
      flush();
    }
    buffer.push(message);
    currentLength += lineLen;
  }

  flush();
  return chunks;
}
