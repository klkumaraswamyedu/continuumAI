export interface ExtractedFact {
  key: string;
  value: string;
}

const TECHNOLOGY_RULES: Array<{ key: string; values: Array<{ label: string; pattern: RegExp }> }> = [
  {
    key: "database",
    values: [
      { label: "PostgreSQL", pattern: /\b(postgresql|postgres)\b/i },
      { label: "MongoDB", pattern: /\bmongodb\b/i },
      { label: "MySQL", pattern: /\bmysql\b/i },
      { label: "SQLite", pattern: /\bsqlite\b/i }
    ]
  },
  {
    key: "backend_framework",
    values: [
      { label: "Express", pattern: /\bexpress(\.js)?\b/i },
      { label: "Fastify", pattern: /\bfastify\b/i },
      { label: "NestJS", pattern: /\bnestjs\b/i }
    ]
  },
  {
    key: "cache",
    values: [
      { label: "Redis", pattern: /\bredis\b/i },
      { label: "Memcached", pattern: /\bmemcached\b/i }
    ]
  },
  {
    key: "queue",
    values: [
      { label: "BullMQ", pattern: /\bbullmq\b/i },
      { label: "RabbitMQ", pattern: /\brabbitmq\b/i },
      { label: "Kafka", pattern: /\bkafka\b/i }
    ]
  },
  {
    key: "vector_store",
    values: [
      { label: "pgvector", pattern: /\bpgvector\b/i },
      { label: "Pinecone", pattern: /\bpinecone\b/i },
      { label: "Qdrant", pattern: /\bqdrant\b/i }
    ]
  },
  {
    key: "orm",
    values: [
      { label: "Prisma", pattern: /\bprisma\b/i },
      { label: "Drizzle", pattern: /\bdrizzle\b/i },
      { label: "TypeORM", pattern: /\btypeorm\b/i }
    ]
  }
];

const DECISION_CUE = /\b(chose|choose|using|use|switched to|switch to|migrated to|decided on|selected|stick with|adopt)\b/i;

/**
 * Deterministic structured fact extractor for user decisions.
 * Keeps decision history versionable (old facts are marked superseded instead of overwritten).
 */
export function extractFactsFromMessage(content: string): ExtractedFact[] {
  if (!DECISION_CUE.test(content)) {
    return [];
  }

  const facts: ExtractedFact[] = [];
  for (const rule of TECHNOLOGY_RULES) {
    for (const candidate of rule.values) {
      if (candidate.pattern.test(content)) {
        facts.push({ key: rule.key, value: candidate.label });
      }
    }
  }

  return facts;
}
