import { createHash, randomBytes } from "node:crypto";

export function hashApiKey(rawKey: string): string {
  return createHash("sha256").update(rawKey).digest("hex");
}

export function createApiKey(): { rawKey: string; prefix: string; keyHash: string } {
  const secret = randomBytes(32).toString("base64url");
  const rawKey = `cont_${secret}`;
  return {
    rawKey,
    prefix: rawKey.slice(0, 12),
    keyHash: hashApiKey(rawKey)
  };
}
