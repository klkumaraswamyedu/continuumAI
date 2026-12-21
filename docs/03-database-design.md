# 03 — Database Design

## 1. Database choice

Use PostgreSQL as the source of truth and Prisma for schema management, migrations and typed database access. Add the pgvector extension later when semantic memory is implemented; it is not required for Milestone 1.

## 2. Milestone 1 entities

- **User**: account identity and password hash.
- **ApiKey**: hashed application credential owned by a user.
- **Project**: workspace/container owned by a user.
- **Conversation**: discussion/session belonging to a project.
- **Message**: future conversation content; included in the schema now so the model can grow without changing the ownership structure.

## 3. Entity relationship diagram

```mermaid
erDiagram
    USER ||--o{ API_KEY : owns
    USER ||--o{ PROJECT : owns
    PROJECT ||--o{ CONVERSATION : contains
    CONVERSATION ||--o{ MESSAGE : contains

    USER {
      string id PK
      string email UK
      string passwordHash
      string name
      datetime createdAt
      datetime updatedAt
    }
    API_KEY {
      string id PK
      string userId FK
      string name
      string keyHash UK
      string prefix
      datetime lastUsedAt
      datetime revokedAt
      datetime createdAt
    }
    PROJECT {
      string id PK
      string userId FK
      string name
      string description
      datetime createdAt
      datetime updatedAt
    }
    CONVERSATION {
      string id PK
      string projectId FK
      string title
      string status
      int version
      datetime createdAt
      datetime updatedAt
    }
    MESSAGE {
      string id PK
      string conversationId FK
      int sequence
      string role
      text content
      datetime createdAt
    }
```

## 4. Relationship and integrity rules

- One user can own many API keys.
- One user can own many projects.
- One project can contain many conversations.
- One conversation can contain many messages.
- Deleting a user cascades to their API keys and projects.
- Deleting a project cascades to its conversations.
- Deleting a conversation cascades to its messages.
- A message sequence number is unique within its conversation.
- A conversation version field is reserved for optimistic concurrency control in a later step.

## 5. Indexes and constraints

| Table | Constraint/index | Reason |
|---|---|---|
| User | Unique email | Prevent duplicate accounts; fast login lookup |
| ApiKey | Unique keyHash | Fast credential validation; prevent duplicate hashes |
| ApiKey | userId index | List a user's keys |
| Project | userId index | List projects owned by a user |
| Conversation | projectId index | List conversations in a project |
| Message | Unique (conversationId, sequence) | Stable message order |
| Message | conversationId index | Load conversation history |

## 6. Security and data handling

- Store password hashes, never plaintext passwords.
- Store API key hashes, never the raw API key.
- Return an API key secret only once at creation.
- Keep database credentials in environment variables.
- Avoid returning internal hashes in API responses.
- Apply user ownership filters to project and conversation queries.
- Consider key expiration, rotation and audit history before production.

## 7. Future database extensions

The full gateway may add provider configurations, requests, usage records, memory chunks, embeddings, structured memory facts and session state. Keep PostgreSQL as the source of truth. Vector search will be an additional retrieval mechanism, not the canonical store for conversation history.
