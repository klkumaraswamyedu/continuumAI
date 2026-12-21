import { describe, expect, it } from "vitest";
import { chunkMessages, inferTopic } from "../src/modules/memory/chunker.js";
import {
  cosineSimilarity,
  keywordOverlapScore,
  LocalHashEmbeddingProvider
} from "../src/modules/memory/embeddings.js";
import { extractFactsFromMessage } from "../src/modules/memory/fact-extractor.js";

describe("memory chunker", () => {
  it("groups ordered messages into sequence-bounded chunks and infers topics", () => {
    const chunks = chunkMessages(
      [
        { sequence: 1, role: "user", content: "We chose PostgreSQL with Prisma." },
        { sequence: 2, role: "assistant", content: "Great choice for relational integrity." },
        { sequence: 3, role: "user", content: "Add Redis and BullMQ for background jobs." }
      ],
      65
    );

    expect(chunks.length).toBeGreaterThanOrEqual(2);
    expect(chunks[0]!.startSequence).toBe(1);
    expect(chunks[0]!.topic).toBe("database");
    expect(chunks[chunks.length - 1]!.endSequence).toBe(3);
  });

  it("infers general topic when no keywords match", () => {
    expect(inferTopic("Hello there, how are you?")).toBe("general");
  });
});

describe("LocalHashEmbeddingProvider & similarity", () => {
  it("produces higher cosine similarity for related text", async () => {
    const provider = new LocalHashEmbeddingProvider(64);
    const v1 = await provider.embed("PostgreSQL database schema with Prisma ORM");
    const v2 = await provider.embed("PostgreSQL relational database schema");
    const v3 = await provider.embed("Weather forecast sunshine clouds tomorrow");

    expect(v1).toHaveLength(64);
    expect(cosineSimilarity(v1, v2)).toBeGreaterThan(cosineSimilarity(v1, v3));
  });

  it("computes keyword overlap ratio", () => {
    expect(keywordOverlapScore("postgres prisma", "We chose Postgres with Prisma")).toBe(1);
    expect(keywordOverlapScore("kubernetes helm", "We chose Postgres")).toBe(0);
  });
});

describe("extractFactsFromMessage", () => {
  it("extracts architecture decisions when decision cues are present", () => {
    const facts = extractFactsFromMessage("We switched to PostgreSQL and Express using Prisma.");
    expect(facts).toEqual(
      expect.arrayContaining([
        { key: "database", value: "PostgreSQL" },
        { key: "backend_framework", value: "Express" },
        { key: "orm", value: "Prisma" }
      ])
    );
  });

  it("returns empty array without decision cues", () => {
    expect(extractFactsFromMessage("What is PostgreSQL?")).toEqual([]);
  });

  it("extracts user profile facts like name and height", () => {
    const facts = extractFactsFromMessage("Hyy my name is Kumaraswamy and I am 6.3 feet tall");
    expect(facts).toEqual(
      expect.arrayContaining([
        { key: "user_name", value: "Kumaraswamy" },
        { key: "user_height", value: "6.3 feet" }
      ])
    );
  });
});
