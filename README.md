# Continuum AI — Provider-Independent LLM Gateway

**Core principle:** The application owns the conversation. LLM providers are interchangeable execution engines.

Continuum AI is built as a **modular monolith** using **Express + TypeScript + PostgreSQL + Prisma**, with an optional **Redis + BullMQ background worker** and a **React + Vite developer dashboard**.

## Architecture Overview

```
apps/
  api/        Express REST API gateway (auth, routing, reliability, memory, usage, metrics)
  worker/     BullMQ background worker (async memory rebuild & embedding jobs)
  dashboard/  React + TypeScript + Vite developer infrastructure dashboard
docker/       Prometheus scrape config
docs/         Requirements, system architecture, database design
.github/      GitHub Actions CI workflow
```

## Status by Phase

| Phase | Features | Status |
|---|---|---|
| **1 — Foundation** | Express + TypeScript, Zod validation, typed `AppError`, PostgreSQL + Prisma, JWT auth, scoped/expiring API keys, Projects, Conversations, ordered Messages | Implemented & Tested |
| **2 — Providers** | `LLMProvider` interface, `GeminiProvider`, `GroqProvider`, `ProviderRegistry`, `GET /providers`, `GET /models`, cost estimator | Implemented & Tested |
| **3 — Orchestration** | `ProviderRouter`, `RequestOrchestrator` (`POST /chat/completions`), `Idempotency-Key` replay, optimistic locking (`Conversation.version`), `GET /usage`, `GET /requests`, `GET /requests/:id` | Implemented & Tested |
| **4 — Reliability** | Exponential backoff + jitter (`retryWithBackoff`), `CircuitBreaker` (`CLOSED`/`OPEN`/`HALF_OPEN`), `GET /providers/health`, sliding-window `InMemoryRateLimiter` + headers | Implemented & Unit-Tested |
| **5 — Memory & RAG** | `MemoryChunk`, `MemoryFact` (active/superseded history), `SessionState`, `LocalHashEmbeddingProvider` + `GeminiEmbeddingProvider`, chunker, fact extractor, hybrid retrieval (cosine + keyword + recency), Memory APIs | Implemented & Unit-Tested |
| **6 — Background Worker** | Optional Redis + BullMQ producer in `apps/api` (no-op fallback when `REDIS_URL` is unset), standalone `apps/worker` app | Implemented (needs Redis to run live) |
| **7 — Dashboard** | React + Vite dark-mode infrastructure dashboard (`apps/dashboard`): Overview, Projects & Chats, Memory Inspector, API Keys, Providers & Health | Implemented (needs `npm install` in `apps/dashboard`) |
| **8 — Observability & DevOps** | Prometheus `/metrics` endpoint, `X-Request-Id` + structured tracing (`OTEL_ENABLED`), Dockerfiles, `docker-compose.yml` (`pgvector/pgvector:pg16`, Redis, Prometheus, Grafana), GitHub Actions CI | Implemented |

## Quick Start

### 1. Start PostgreSQL (+ optional Redis)
```bash
docker compose up -d postgres redis
```
To run the full containerized stack including API & worker:
```bash
docker compose --profile full --profile observability up --build
```

### 2. Configure & start the Express API
```bash
cd apps/api
cp .env.example .env
npm install
npx prisma generate
npx prisma migrate dev
npm run dev
```
Optional provider keys in `apps/api/.env`:
- `GEMINI_API_KEY` (default model: `gemini-2.5-flash`)
- `GROQ_API_KEY` (default model: `llama-3.3-70b-versatile`)
- `REDIS_URL` (e.g. `redis://localhost:6379`)
- `OTEL_ENABLED` (`"true"` to emit structured trace spans)

### 3. Start the Background Worker (optional, requires Redis)
```bash
cd apps/worker
npm install
npm run dev
```

### 4. Start the React Dashboard
```bash
cd apps/dashboard
npm install
npm run dev
```
Open `http://localhost:5173`.

### 5. Run Verification
```bash
cd apps/api
npm run typecheck
npm run build
npm test
```

## API Endpoints

| Group | Method | Path | Auth |
|---|---|---|---|
| Health | GET | `/health` | Public |
| Metrics | GET | `/metrics` | Public (Prometheus format) |
| Auth | POST | `/api/v1/auth/register` | Public |
| Auth | POST | `/api/v1/auth/login` | Public |
| API Keys | POST / GET | `/api/v1/api-keys` | JWT |
| API Keys | DELETE | `/api/v1/api-keys/:id` | JWT |
| API Keys | GET | `/api/v1/api-keys/validate` | `x-api-key` |
| Projects | POST / GET | `/api/v1/projects` | JWT |
| Projects | GET / PATCH / DELETE | `/api/v1/projects/:id` | JWT |
| Conversations | POST / GET | `/api/v1/projects/:projectId/conversations` | JWT |
| Conversations | GET / PATCH / DELETE | `/api/v1/conversations/:id` | JWT |
| Messages | GET | `/api/v1/conversations/:id/messages` | JWT |
| Providers | GET | `/api/v1/providers` | Public |
| Provider Health | GET | `/api/v1/providers/health` | Public |
| Models | GET | `/api/v1/models` | Public |
| Gateway | POST | `/api/v1/chat/completions` | `x-api-key` or JWT (rate-limited) |
| Requests | GET | `/api/v1/requests` | JWT |
| Requests | GET | `/api/v1/requests/:id` | JWT |
| Usage | GET | `/api/v1/usage` | JWT |
| Memory | GET | `/api/v1/conversations/:id/memory` | JWT |
| Memory | POST | `/api/v1/conversations/:id/retrieve` | JWT |
| Memory | POST | `/api/v1/conversations/:id/rebuild-memory` | JWT |
| Memory | GET | `/api/v1/conversations/:id/state` | JWT |

## Design Documents
- [01 — Product Requirements](docs/01-requirements.md)
- [02 — System Architecture](docs/02-system-architecture.md)
- [03 — Database Design](docs/03-database-design.md)
