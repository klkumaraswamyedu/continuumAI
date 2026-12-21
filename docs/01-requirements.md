# 01 — Product Requirements

## 1. Product overview

Continuum AI is a provider-independent LLM gateway. Applications integrate with Continuum rather than coupling themselves directly to one model provider. Continuum will eventually manage provider selection, request execution, conversation persistence, usage tracking, provider failures, context reconstruction and memory.

**Core principle:** the application owns the conversation; LLM providers are interchangeable execution engines.

## 2. Goals for Milestone 1

Establish the backend foundation and the data ownership model. The milestone is complete when a user can register, log in, create and validate API keys, create projects, and manage conversations belonging to those projects.

### In scope (P0)

- TypeScript and Fastify API setup.
- PostgreSQL database connection through Prisma.
- User registration and login.
- Password hashing; plaintext passwords are never stored.
- API key generation, one-time secret display, hashed storage and validation.
- Project create/read/update/delete operations.
- Conversation create/read/update/delete operations.
- Ownership checks so one user cannot access another user's resources.
- Consistent JSON error responses and basic health endpoint.

### Out of scope for this milestone

- Gemini/Claude provider adapters and LLM completion endpoints.
- Automatic provider routing, retry, circuit breaker and failover.
- Streaming responses.
- Embeddings, pgvector, RAG and semantic memory.
- Redis, BullMQ and background workers.
- React dashboard, Kubernetes and production deployment.

These are deliberately deferred so the synchronous backend and its data model are reliable first.

## 3. Actors

| Actor | Description |
|---|---|
| User | Registers, authenticates, creates API keys and manages projects/conversations. |
| Client application | Uses a Continuum API key to authenticate application-level requests. |
| Continuum API | Validates identity, enforces ownership and persists resources. |

## 4. Functional requirements

### Authentication
- FR-01: A user can register with name, email and password.
- FR-02: Email addresses must be unique.
- FR-03: Passwords must be hashed before persistence.
- FR-04: A registered user can log in with email and password.
- FR-05: Successful login returns a signed access token.
- FR-06: Protected routes reject missing, invalid or expired access tokens.

### API keys
- FR-07: An authenticated user can create a named API key.
- FR-08: The full secret is displayed only at creation time.
- FR-09: Only a cryptographic hash and a non-secret prefix are persisted.
- FR-10: An authenticated user can list key metadata and revoke a key.
- FR-11: A client can present an API key using the `x-api-key` header.
- FR-12: Revoked or unknown keys must fail validation.

### Projects
- FR-13: An authenticated user can create a project.
- FR-14: A user can list and retrieve only their own projects.
- FR-15: A user can update and delete only their own projects.

### Conversations
- FR-16: A conversation belongs to one project.
- FR-17: A user can create a conversation inside their own project.
- FR-18: A user can list, retrieve, update and delete conversations in their own projects.
- FR-19: A conversation must not be accessible through another user's project or account.

## 5. Non-functional requirements

- Security: hash passwords and API keys; do not log secrets; use environment variables for credentials.
- Data integrity: use foreign keys, unique constraints and database transactions where multiple writes form one operation.
- Maintainability: organize code by business module and keep HTTP handlers separate from database access where practical.
- Reliability: return predictable errors; do not expose stack traces or database internals to clients.
- Performance: index lookup and relationship columns used by common queries.
- Portability: use environment-based configuration and Docker Compose for local PostgreSQL.
- Testability: design modules so authentication, ownership and CRUD behavior can be tested independently.

## 6. Acceptance criteria

- Registration succeeds once for a unique email and rejects duplicate email.
- Login succeeds for the correct password and fails for an incorrect password.
- Passwords are not stored as plaintext.
- API key secret appears once at creation; the database stores only its hash.
- Valid API key passes validation; invalid/revoked key fails.
- A user can perform CRUD on their own projects and conversations.
- A user receives a not-found response when attempting to access another user's resource.
- Prisma migrations can create the schema on a clean PostgreSQL database.
- API starts and responds successfully at `GET /health`.

## 7. Later requirements

The later gateway milestones add provider abstraction, request orchestration, Gemini and Claude adapters, routing, reliability controls, usage/token tracking, context reconstruction, semantic retrieval, structured memory, observability and background jobs.
