import type { User } from "@prisma/client";

export interface ApiKeyContext {
  id: string;
  userId: string;
  projectId: string | null;
}

declare global {
  namespace Express {
    interface Request {
      currentUser: Pick<User, "id" | "email" | "name"> | null;
      apiKey: ApiKeyContext | null;
    }
  }
}

export {};
