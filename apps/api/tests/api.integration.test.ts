import "dotenv/config";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { Express } from "express";
import request from "supertest";
import { buildApp } from "../src/app.js";
import { prisma } from "../src/plugins/prisma.js";
import { ProviderRegistry } from "../src/modules/providers/registry.js";
import {
  LLMProviderError,
  type LLMGenerateRequest,
  type LLMGenerateResponse,
  type LLMModelInfo,
  type LLMProvider,
  type ProviderId
} from "../src/modules/providers/types.js";

class MockProvider implements LLMProvider {
  public readonly id: ProviderId;
  public readonly displayName: string;
  public readonly defaultModel: string;
  public readonly capabilities = {
    supportsSystemInstruction: true,
    supportsTemperature: true,
    supportsStreaming: false
  };
  public calls: LLMGenerateRequest[] = [];
  private handler: (req: LLMGenerateRequest) => Promise<LLMGenerateResponse>;

  constructor(
    id: ProviderId,
    defaultModel: string,
    handler: (req: LLMGenerateRequest) => Promise<LLMGenerateResponse>
  ) {
    this.id = id;
    this.displayName = id === "gemini" ? "Mock Gemini" : "Mock Groq";
    this.defaultModel = defaultModel;
    this.handler = handler;
  }

  isConfigured(): boolean {
    return true;
  }

  listModels(): LLMModelInfo[] {
    return [
      {
        id: this.defaultModel,
        provider: this.id,
        displayName: this.defaultModel,
        supportsSystemInstruction: true,
        supportsTemperature: true,
        maxOutputTokens: 4096
      }
    ];
  }

  setHandler(handler: (req: LLMGenerateRequest) => Promise<LLMGenerateResponse>) {
    this.handler = handler;
  }

  async generate(req: LLMGenerateRequest): Promise<LLMGenerateResponse> {
    this.calls.push(req);
    return this.handler(req);
  }
}

describe("Continuum AI API integration (Express)", () => {
  const unique = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const emailA = `int-a-${unique}@example.com`;
  const emailB = `int-b-${unique}@example.com`;
  const password = "strong-test-password-123";

  let app: Express;
  let mockGemini: MockProvider;
  let mockGroq: MockProvider;
  let tokenA = "";
  let tokenB = "";
  let apiKeyA = "";
  let apiKeyAId = "";
  let projectIdA = "";
  let conversationIdA = "";

  beforeAll(() => {
    mockGemini = new MockProvider("gemini", "gemini-2.5-flash", async () => ({
      provider: "gemini",
      model: "gemini-2.5-flash",
      content: "Hello from mock Gemini",
      finishReason: "STOP",
      usage: { inputTokens: 10, outputTokens: 5, totalTokens: 15 },
      latencyMs: 12
    }));

    mockGroq = new MockProvider("groq", "llama-3.3-70b-versatile", async () => ({
      provider: "groq",
      model: "llama-3.3-70b-versatile",
      content: "Hello from mock Groq fallback",
      finishReason: "stop",
      usage: { inputTokens: 20, outputTokens: 7, totalTokens: 27 },
      latencyMs: 18
    }));

    const registry = new ProviderRegistry([mockGemini, mockGroq]);
    app = buildApp({ registry, logger: false });
  });

  afterAll(async () => {
    await prisma.user.deleteMany({
      where: { email: { in: [emailA, emailB] } }
    });
    await prisma.$disconnect();
  });

  it("serves /health with configured providers", async () => {
    const res = await request(app).get("/health");
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      status: "ok",
      service: "continuum-api",
      framework: "express",
      providersConfigured: ["gemini", "groq"]
    });
  });

  it("registers and logs in two users without returning passwordHash", async () => {
    const regA = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "User A", email: emailA, password });
    expect(regA.status).toBe(201);
    expect(regA.body.user.passwordHash).toBeUndefined();

    const regB = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "User B", email: emailB, password });
    expect(regB.status).toBe(201);

    const dup = await request(app)
      .post("/api/v1/auth/register")
      .send({ name: "User A Dup", email: emailA, password });
    expect(dup.status).toBe(409);

    const loginA = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: emailA, password });
    expect(loginA.status).toBe(200);
    tokenA = loginA.body.token;

    const loginB = await request(app)
      .post("/api/v1/auth/login")
      .send({ email: emailB, password });
    expect(loginB.status).toBe(200);
    tokenB = loginB.body.token;
  });

  it("creates projects and conversations at /api/v1/conversations/:id and enforces isolation", async () => {
    const projectRes = await request(app)
      .post("/api/v1/projects")
      .set("authorization", `Bearer ${tokenA}`)
      .send({ name: "Gateway Project", description: "Integration test project" });
    expect(projectRes.status).toBe(201);
    projectIdA = projectRes.body.project.id;

    const convRes = await request(app)
      .post(`/api/v1/projects/${projectIdA}/conversations`)
      .set("authorization", `Bearer ${tokenA}`)
      .send({ title: "Architecture Discussion" });
    expect(convRes.status).toBe(201);
    conversationIdA = convRes.body.conversation.id;

    const getOwn = await request(app)
      .get(`/api/v1/conversations/${conversationIdA}`)
      .set("authorization", `Bearer ${tokenA}`);
    expect(getOwn.status).toBe(200);
    expect(getOwn.body.conversation.id).toBe(conversationIdA);

    const getOther = await request(app)
      .get(`/api/v1/conversations/${conversationIdA}`)
      .set("authorization", `Bearer ${tokenB}`);
    expect(getOther.status).toBe(404);
  });

  it("creates, validates, and supports project-scoped API keys", async () => {
    const keyRes = await request(app)
      .post("/api/v1/api-keys")
      .set("authorization", `Bearer ${tokenA}`)
      .send({ name: "Test App Key", projectId: projectIdA });
    expect(keyRes.status).toBe(201);
    apiKeyA = keyRes.body.apiKey;
    apiKeyAId = keyRes.body.metadata.id;
    expect(apiKeyA.startsWith("cont_")).toBe(true);

    const validateRes = await request(app)
      .get("/api/v1/api-keys/validate")
      .set("x-api-key", apiKeyA);
    expect(validateRes.status).toBe(200);
    expect(validateRes.body.valid).toBe(true);
    expect(validateRes.body.projectId).toBe(projectIdA);
  });

  it("executes chat completion through Gemini and persists messages + usage", async () => {
    const res = await request(app)
      .post("/api/v1/chat/completions")
      .set("x-api-key", apiKeyA)
      .set("idempotency-key", `idem-${unique}-1`)
      .send({
        conversationId: conversationIdA,
        message: "We chose PostgreSQL.",
        systemPrompt: "Be a concise architect."
      });

    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("gemini");
    expect(res.body.message.content).toBe("Hello from mock Gemini");
    expect(res.body.fallbackUsed).toBe(false);
    expect(res.body.replayed).toBe(false);
    expect(res.body.usage.totalTokens).toBe(15);

    const callCountBefore = mockGemini.calls.length;
    const replayRes = await request(app)
      .post("/api/v1/chat/completions")
      .set("x-api-key", apiKeyA)
      .set("idempotency-key", `idem-${unique}-1`)
      .send({
        conversationId: conversationIdA,
        message: "We chose PostgreSQL."
      });
    expect(replayRes.status).toBe(200);
    expect(replayRes.headers["x-idempotency-replayed"]).toBe("true");
    expect(replayRes.body.replayed).toBe(true);
    expect(replayRes.body.id).toBe(res.body.id);
    expect(mockGemini.calls.length).toBe(callCountBefore);
  });

  it("automatically falls back from Gemini 429 to Groq and preserves history", async () => {
    mockGemini.setHandler(async () => {
      throw new LLMProviderError({
        provider: "gemini",
        code: "PROVIDER_RATE_LIMITED",
        message: "Quota exhausted",
        statusCode: 429,
        retryable: true,
        fallbackAllowed: true
      });
    });

    const res = await request(app)
      .post("/api/v1/chat/completions")
      .set("x-api-key", apiKeyA)
      .send({
        conversationId: conversationIdA,
        message: "Which database did we choose?"
      });

    expect(res.status).toBe(200);
    expect(res.body.provider).toBe("groq");
    expect(res.body.fallbackUsed).toBe(true);
    expect(res.body.attemptCount).toBe(2);
    expect(res.body.message.content).toBe("Hello from mock Groq fallback");

    const lastGroqCall = mockGroq.calls[mockGroq.calls.length - 1]!;
    expect(lastGroqCall.messages.map((m) => m.role)).toEqual([
      "system",
      "user",
      "assistant",
      "user"
    ]);
    expect(lastGroqCall.messages[0]!.content).toContain("[Continuum Gateway Identity]");
    expect(lastGroqCall.messages[0]!.content).toContain('provider "groq"');
    expect(lastGroqCall.messages[1]!.content).toBe("We chose PostgreSQL.");

    const msgRes = await request(app)
      .get(`/api/v1/conversations/${conversationIdA}/messages`)
      .set("authorization", `Bearer ${tokenA}`);
    expect(msgRes.status).toBe(200);
    const msgs = msgRes.body.messages;
    expect(msgs).toHaveLength(4);
    expect(msgs.map((m: { sequence: number }) => m.sequence)).toEqual([1, 2, 3, 4]);
    expect(msgs[1].provider).toBe("gemini");
    expect(msgs[3].provider).toBe("groq");
  });

  it("reports aggregated usage metrics via GET /api/v1/usage", async () => {
    const res = await request(app)
      .get("/api/v1/usage")
      .set("authorization", `Bearer ${tokenA}`);
    expect(res.status).toBe(200);
    expect(res.body.summary.totalRequests).toBe(2);
    expect(res.body.summary.fallbackEvents).toBe(1);
    expect(res.body.summary.totalTokens).toBe(42);
    expect(res.body.byProvider).toHaveLength(2);
  });

  it("revokes API key and rejects subsequent validation", async () => {
    const del = await request(app)
      .delete(`/api/v1/api-keys/${apiKeyAId}`)
      .set("authorization", `Bearer ${tokenA}`);
    expect(del.status).toBe(204);

    const check = await request(app)
      .get("/api/v1/api-keys/validate")
      .set("x-api-key", apiKeyA);
    expect(check.status).toBe(401);
  });
});
