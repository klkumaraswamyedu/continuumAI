import type { PrismaClient } from "@prisma/client";
import { chunkMessages } from "./chunker.js";
import {
  cosineSimilarity,
  GeminiEmbeddingProvider,
  keywordOverlapScore,
  LocalHashEmbeddingProvider,
  ResilientEmbeddingProvider,
  type EmbeddingProvider
} from "./embeddings.js";
import { extractFactsFromMessage } from "./fact-extractor.js";
import type { AppConfig } from "../../config/env.js";

export interface RetrievedChunk {
  id: string;
  topic: string;
  content: string;
  startSequence: number;
  endSequence: number;
  semanticScore: number;
  keywordScore: number;
  combinedScore: number;
}

export interface RetrievedContext {
  sessionState: {
    activeTask: string;
    summary: string;
    version: number;
  } | null;
  activeFacts: Array<{
    id: string;
    key: string;
    value: string;
    sourceSequence: number | null;
  }>;
  chunks: RetrievedChunk[];
  formattedContext: string;
}

export function createDefaultEmbeddingProvider(appConfig: AppConfig): EmbeddingProvider {
  const local = new LocalHashEmbeddingProvider(64);
  if (appConfig.geminiApiKey) {
    const gemini = new GeminiEmbeddingProvider({
      apiKey: appConfig.geminiApiKey,
      model: appConfig.geminiEmbeddingModel
    });
    return new ResilientEmbeddingProvider(gemini, local);
  }
  return local;
}

export class MemoryService {
  private readonly prisma: PrismaClient;
  private readonly embeddings: EmbeddingProvider;

  constructor(prisma: PrismaClient, embeddings?: EmbeddingProvider) {
    this.prisma = prisma;
    this.embeddings = embeddings ?? new LocalHashEmbeddingProvider(64);
  }

  async rebuildConversationMemory(conversationId: string): Promise<{
    chunksCreated: number;
    factsRecorded: number;
    embeddingModel: string;
  }> {
    const messages = await this.prisma.message.findMany({
      where: { conversationId },
      orderBy: { sequence: "asc" },
      select: { sequence: true, role: true, content: true }
    });

    const chunks = chunkMessages(messages);
    const embeddedChunks = await Promise.all(
      chunks.map(async (chunk) => ({
        ...chunk,
        vector: await this.embeddings.embed(chunk.content)
      }))
    );

    const factsToApply: Array<{ key: string; value: string; sourceSequence: number }> = [];
    for (const msg of messages) {
      if (msg.role !== "user") continue;
      for (const fact of extractFactsFromMessage(msg.content)) {
        factsToApply.push({ ...fact, sourceSequence: msg.sequence });
      }
    }

    const latestUserMessage = [...messages].reverse().find((m) => m.role === "user");
    const activeTask = latestUserMessage ? latestUserMessage.content.slice(0, 240) : "";
    const summary =
      chunks.length > 0
        ? `Indexed ${messages.length} messages across ${chunks.length} memory chunk(s).`
        : "No messages indexed yet.";

    await this.prisma.$transaction(async (tx) => {
      await tx.memoryChunk.deleteMany({ where: { conversationId } });
      await tx.memoryFact.deleteMany({ where: { conversationId } });

      if (embeddedChunks.length > 0) {
        await tx.memoryChunk.createMany({
          data: embeddedChunks.map((chunk) => ({
            conversationId,
            topic: chunk.topic,
            content: chunk.content,
            startSequence: chunk.startSequence,
            endSequence: chunk.endSequence,
            embeddingModel: this.embeddings.model,
            embedding: chunk.vector
          }))
        });
      }

      // Preserve decision history by superseding previous active values for the same key.
      for (const fact of factsToApply) {
        await tx.memoryFact.updateMany({
          where: { conversationId, key: fact.key, status: "active" },
          data: { status: "superseded" }
        });
        await tx.memoryFact.create({
          data: {
            conversationId,
            key: fact.key,
            value: fact.value,
            status: "active",
            sourceSequence: fact.sourceSequence
          }
        });
      }

      await tx.sessionState.upsert({
        where: { conversationId },
        create: {
          conversationId,
          activeTask,
          summary,
          version: 1
        },
        update: {
          activeTask,
          summary,
          version: { increment: 1 }
        }
      });
    });

    return {
      chunksCreated: embeddedChunks.length,
      factsRecorded: factsToApply.length,
      embeddingModel: this.embeddings.model
    };
  }

  async retrieveContext(
    conversationId: string,
    query: string,
    topK = 5
  ): Promise<RetrievedContext> {
    const [sessionState, activeFacts, storedChunks, queryVector] = await Promise.all([
      this.prisma.sessionState.findUnique({
        where: { conversationId },
        select: { activeTask: true, summary: true, version: true }
      }),
      this.prisma.memoryFact.findMany({
        where: { conversationId, status: "active" },
        orderBy: { updatedAt: "desc" },
        select: { id: true, key: true, value: true, sourceSequence: true }
      }),
      this.prisma.memoryChunk.findMany({
        where: { conversationId },
        orderBy: { endSequence: "desc" },
        take: 100
      }),
      this.embeddings.embed(query)
    ]);

    const maxSequence = storedChunks.reduce((max, c) => Math.max(max, c.endSequence), 1);

    const ranked = storedChunks
      .map((chunk): RetrievedChunk => {
        const dimensionsMatch = chunk.embedding.length === queryVector.length;
        const semanticScore = dimensionsMatch ? cosineSimilarity(queryVector, chunk.embedding) : 0;
        const keywordScore = keywordOverlapScore(query, chunk.content);
        const recencyBoost = (chunk.endSequence / maxSequence) * 0.05;
        const combinedScore = Number(
          (dimensionsMatch
            ? semanticScore * 0.65 + keywordScore * 0.35 + recencyBoost
            : keywordScore * 0.9 + recencyBoost
          ).toFixed(4)
        );
        return {
          id: chunk.id,
          topic: chunk.topic,
          content: chunk.content,
          startSequence: chunk.startSequence,
          endSequence: chunk.endSequence,
          semanticScore: Number(semanticScore.toFixed(4)),
          keywordScore: Number(keywordScore.toFixed(4)),
          combinedScore
        };
      })
      .sort((a, b) => b.combinedScore - a.combinedScore)
      .slice(0, topK);

    const formattedParts: string[] = [];
    if (sessionState?.activeTask) {
      formattedParts.push(`Active task: ${sessionState.activeTask}`);
    }
    if (activeFacts.length > 0) {
      formattedParts.push(
        `Active decisions:\n${activeFacts.map((f) => `- ${f.key}: ${f.value}`).join("\n")}`
      );
    }
    if (ranked.length > 0) {
      formattedParts.push(
        `Relevant history:\n${ranked.map((c) => `[${c.topic} #${c.startSequence}-${c.endSequence}]\n${c.content}`).join("\n---\n")}`
      );
    }

    return {
      sessionState,
      activeFacts,
      chunks: ranked,
      formattedContext: formattedParts.join("\n\n")
    };
  }

  async getMemory(conversationId: string) {
    const [sessionState, facts, chunks] = await Promise.all([
      this.prisma.sessionState.findUnique({ where: { conversationId } }),
      this.prisma.memoryFact.findMany({
        where: { conversationId },
        orderBy: [{ status: "asc" }, { updatedAt: "desc" }]
      }),
      this.prisma.memoryChunk.findMany({
        where: { conversationId },
        orderBy: { startSequence: "asc" },
        select: {
          id: true,
          topic: true,
          content: true,
          startSequence: true,
          endSequence: true,
          embeddingModel: true,
          createdAt: true
        }
      })
    ]);

    return {
      conversationId,
      sessionState,
      activeFacts: facts.filter((f) => f.status === "active"),
      supersededFacts: facts.filter((f) => f.status === "superseded"),
      chunks
    };
  }

  async getSessionState(conversationId: string) {
    return this.prisma.sessionState.findUnique({ where: { conversationId } });
  }
}
