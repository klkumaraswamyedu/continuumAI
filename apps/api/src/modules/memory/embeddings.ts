export interface EmbeddingProvider {
  readonly model: string;
  readonly dimensions: number;
  embed(text: string): Promise<number[]>;
}

/**
 * Deterministic local embedding provider using hashed token frequencies.
 * Used as a zero-dependency fallback when external embedding credentials are not configured.
 */
export class LocalHashEmbeddingProvider implements EmbeddingProvider {
  public readonly model = "local-hash-64";
  public readonly dimensions: number;

  constructor(dimensions = 64) {
    this.dimensions = dimensions;
  }

  async embed(text: string): Promise<number[]> {
    const vector = new Array<number>(this.dimensions).fill(0);
    const tokens = tokenize(text);

    for (const token of tokens) {
      const idx = fnv1aHash(token) % this.dimensions;
      vector[idx] = (vector[idx] ?? 0) + 1;
    }

    return normalizeVector(vector);
  }
}

export interface GeminiEmbeddingProviderOptions {
  apiKey: string;
  model?: string;
  baseUrl?: string;
  fetchFn?: typeof fetch;
}

export class GeminiEmbeddingProvider implements EmbeddingProvider {
  public readonly model: string;
  public readonly dimensions = 768;
  private readonly apiKey: string;
  private readonly baseUrl: string;
  private readonly fetchFn: typeof fetch;

  constructor(options: GeminiEmbeddingProviderOptions) {
    this.apiKey = options.apiKey;
    this.model = options.model ?? "text-embedding-004";
    this.baseUrl = (options.baseUrl ?? "https://generativelanguage.googleapis.com/v1beta").replace(/\/+$/, "");
    this.fetchFn = options.fetchFn ?? fetch;
  }

  async embed(text: string): Promise<number[]> {
    const url = `${this.baseUrl}/models/${encodeURIComponent(this.model)}:embedContent`;
    const response = await this.fetchFn(url, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-goog-api-key": this.apiKey
      },
      body: JSON.stringify({
        content: {
          parts: [{ text }]
        }
      })
    });

    if (!response.ok) {
      throw new Error(`Gemini embedding request failed with HTTP ${response.status}`);
    }

    const data = (await response.json()) as { embedding?: { values?: number[] } };
    const values = data.embedding?.values;
    if (!Array.isArray(values) || values.length === 0) {
      throw new Error("Gemini embedding response did not include vector values");
    }

    return values;
  }
}

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .split(/\s+/)
    .filter((token) => token.length >= 2);
}

export function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let i = 0; i < len; i += 1) {
    const x = a[i] ?? 0;
    const y = b[i] ?? 0;
    dot += x * y;
    normA += x * x;
    normB += y * y;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  return denom === 0 ? 0 : dot / denom;
}

export function keywordOverlapScore(query: string, content: string): number {
  const queryTokens = new Set(tokenize(query));
  if (queryTokens.size === 0) return 0;

  const contentTokens = new Set(tokenize(content));
  let matches = 0;
  for (const token of queryTokens) {
    if (contentTokens.has(token)) {
      matches += 1;
    }
  }
  return matches / queryTokens.size;
}

function normalizeVector(vector: number[]): number[] {
  let sumSq = 0;
  for (const v of vector) {
    sumSq += v * v;
  }
  const norm = Math.sqrt(sumSq);
  if (norm === 0) return vector;
  return vector.map((v) => Number((v / norm).toFixed(6)));
}

/**
 * Tries a primary embedding provider (e.g., Gemini) and transparently falls back
 * to a local deterministic embedding provider if the external endpoint returns 404/error.
 */
export class ResilientEmbeddingProvider implements EmbeddingProvider {
  private readonly primary: EmbeddingProvider;
  private readonly fallback: EmbeddingProvider;
  private useFallback = false;

  constructor(primary: EmbeddingProvider, fallback: EmbeddingProvider = new LocalHashEmbeddingProvider(64)) {
    this.primary = primary;
    this.fallback = fallback;
  }

  get model(): string {
    return this.useFallback ? this.fallback.model : this.primary.model;
  }

  get dimensions(): number {
    return this.useFallback ? this.fallback.dimensions : this.primary.dimensions;
  }

  async embed(text: string): Promise<number[]> {
    if (!this.useFallback) {
      try {
        return await this.primary.embed(text);
      } catch {
        this.useFallback = true;
      }
    }
    return this.fallback.embed(text);
  }
}

function fnv1aHash(str: string): number {
  let hash = 2166136261;
  for (let i = 0; i < str.length; i += 1) {
    hash ^= str.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}
