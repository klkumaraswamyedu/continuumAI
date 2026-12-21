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
  const facts: ExtractedFact[] = [];

  // Extract explicit user profile facts (e.g., "my name is Kumaraswamy", "I am 6.3 feet tall")
  const nameMatch = content.match(/\bmy name is\s+([A-Za-z][A-Za-z .'-]{0,40})/i);
  if (nameMatch?.[1]) {
    const cleaned = nameMatch[1].replace(/\b(and|but|so|i|who)\b.*$/i, "").trim();
    if (cleaned) {
      facts.push({ key: "user_name", value: cleaned });
    }
  }

  const heightMatch = content.match(/\bi am\s+(\d+(?:\.\d+)?)\s*(feet|foot|ft|cm|meters|m)\s*(tall)?/i);
  if (heightMatch?.[1] && heightMatch[2]) {
    facts.push({ key: "user_height", value: `${heightMatch[1]} ${heightMatch[2].toLowerCase()}` });
  }

  if (!DECISION_CUE.test(content)) {
    return facts;
  }

  for (const rule of TECHNOLOGY_RULES) {
    for (const candidate of rule.values) {
      if (candidate.pattern.test(content)) {
        facts.push({ key: rule.key, value: candidate.label });
      }
    }
  }

  return facts;
}
