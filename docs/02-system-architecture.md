# 02 — System Architecture

## 1. Architecture decision

Use a **modular monolith** for the first implementation, with a separate background worker introduced when asynchronous jobs are needed. Do not begin with microservices.

A modular monolith is one deployable API application whose code is separated into business modules with clear responsibilities. This keeps local development and transactions straightforward while preserving boundaries that can be separated later if justified.

## 2. Milestone 1 logical architecture

```mermaid
flowchart TB
    CLIENT[Developer client / API consumer]
    API[Fastify REST API]
    AUTH[Authentication and API-key validation]
    USERS[Users module]
    PROJECTS[Projects module]
    CONVS[Conversations module]
    PRISMA[Prisma data-access layer]
    DB[(PostgreSQL)]

    CLIENT --> API
    API --> AUTH
    AUTH --> USERS
    AUTH --> PROJECTS
    AUTH --> CONVS
    USERS --> PRISMA
    PROJECTS --> PRISMA
    CONVS --> PRISMA
    PRISMA --> DB
```

## 3. Target architecture

```mermaid
flowchart TB
    CLIENT[React dashboard / External applications]
    API[Fastify API Gateway]
    AUTH[Authentication, API keys, validation, rate limiting]

    subgraph CORE[Core backend — software engineering]
      REQUEST[Request manager]
      CONV[Conversation manager]
      PROVIDER[Provider manager and adapters]
      ROUTE[Routing engine]
      REL[Reliability manager]
      USAGE[Usage and cost manager]
    end

    subgraph AI[AI specialization]
      CONTEXT[Context reconstruction]
      RETRIEVE[Hybrid retrieval]
      MEMORY[Semantic memory and embeddings]
    end

    DB[(PostgreSQL + pgvector)]
    REDIS[(Redis)]
    WORKER[BullMQ background worker]
    LLM[Gemini / Claude / later providers]
    OBS[OpenTelemetry / Prometheus / Grafana]

    CLIENT --> API --> AUTH --> REQUEST
    REQUEST --> CONV
    REQUEST --> CONTEXT --> RETRIEVE --> MEMORY
    MEMORY --> DB
    CONV --> DB
    REQUEST --> ROUTE --> REL --> PROVIDER --> LLM
    REQUEST --> USAGE --> DB
    REQUEST --> REDIS --> WORKER
    WORKER --> MEMORY
    CORE --> OBS
    AI --> OBS
```

The target diagram shows logical responsibilities. It does not mean each box must be a separate service.

## 4. Backend module responsibilities

| Module | Responsibility | Milestone |
|---|---|---|
| auth | Registration, login, access-token verification | 1 |
| users | User profile and identity data | 1 |
| api-keys | Generate, list, revoke and validate keys | 1 |
| projects | Project ownership and CRUD | 1 |
| conversations | Conversation lifecycle and project association | 1 |
| messages | Persist user/assistant messages | Later in gateway MVP |
| providers | Common provider contract and provider adapters | Later |
| routing | Select provider/model | Later |
| requests | Orchestrate a complete LLM request | Later |
| reliability | Retry, timeout, circuit breaker and fallback | Later |
| usage | Token and cost records | Later |
| memory | Facts, chunks, embeddings and context reconstruction | Later |

## 5. Authentication flows

### User registration and login

1. Client submits registration details.
2. API validates required fields.
3. Password is hashed.
4. User record is inserted into PostgreSQL.
5. Login verifies the password hash.
6. API signs an access token.
7. Client sends `Authorization: Bearer <token>` on protected routes.

### API key creation and validation

1. Authenticated user requests a key.
2. API generates a high-entropy random secret.
3. API computes a SHA-256 hash and stores the hash plus a short prefix and name.
4. Full secret is returned once; it cannot be recovered from the database.
5. Client sends the key in `x-api-key`.
6. API hashes the presented secret and looks up the hash.
7. A matching, non-revoked key authenticates the client.

JWTs are used for user-facing management routes in this starter. API keys are intended for application-to-gateway authentication. Keep these two credential purposes distinct.

## 6. Request flow for protected CRUD routes

```mermaid
sequenceDiagram
    participant C as Client
    participant F as Fastify
    participant A as Auth middleware
    participant M as Feature module
    participant P as Prisma
    participant D as PostgreSQL

    C->>F: HTTP request + Bearer token
    F->>A: Verify token
    A-->>F: Authenticated user ID
    F->>M: Route handler
    M->>P: Query constrained by user ownership
    P->>D: SQL query
    D-->>P: Row(s)
    P-->>M: Result
    M-->>C: JSON response
```

## 7. Important engineering rules

- Enforce ownership in database queries, not only in the frontend.
- Never return password hashes or API key hashes.
- Never log passwords, JWTs or API key secrets.
- Keep route handlers small; move business rules into services as the application grows.
- Use Prisma transactions when a business operation requires multiple related writes.
- Return generic authentication errors; do not reveal whether an email exists during login.
- Add rate limiting, refresh-token/session design, email verification and security headers before production.
- Keep provider-specific request/response formats out of the future public API contract.
