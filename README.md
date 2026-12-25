# AI Semester Companion

An AI-powered study companion. Upload your syllabus, notes and past papers and
it builds a personalised learning roadmap, generates lessons, quizzes,
flashcards and revision notes from your own material, tracks your progress, and
answers doubts grounded in what you actually uploaded.

## Features

- **Roadmap generation**: upload a syllabus, notes and past papers and get a unit-by-unit, topic-by-topic study path with difficulty, time estimates and importance scores (weighted by past-paper patterns)
- **AI lessons**: each topic gets an explanation, key points, worked examples and memory aids, generated on first view using retrieval over your uploaded material
- **Quizzes**: generated per topic, scored with per-question feedback; correct answers are never sent to the browser before submission
- **Flashcards**: generated from your course content and scheduled with the SM-2 spaced-repetition algorithm
- **Revision notes**: cheat sheets, formula sheets, quick notes and exam summaries on demand
- **Doubt solving**: ask questions in natural language and get answers drawn from your own material, with sources
- **Progress analytics**: completion, score history and weak/strong areas per course

## Tech stack

| Layer | Technology |
|---|---|
| Frontend | React 18, Vite, React Router, Zustand, Tailwind CSS |
| Backend | Node.js 22, Express |
| Database | MongoDB (Mongoose) |
| Cache | Redis (LLM response cache) |
| AI | OpenAI-compatible LLM for generation (GPT-4o-mini by default; Groq and Gemini supported) · all-MiniLM-L6-v2 run locally via transformers.js (embeddings) |
| Auth | JWT + bcrypt |
| Security | helmet, rate limiting, upload type/size validation, per-user resource ownership checks |
| Infrastructure | Docker, Docker Compose (separate dev and production setups), nginx |

## Getting started

### Prerequisites

- Docker and Docker Compose
- An API key for an OpenAI-compatible LLM provider (see below; free options exist)

### 1. Configure

```bash
cp server/.env.example server/.env
```

Open `server/.env` and set:

- `JWT_SECRET` to a long random string
- the three LLM settings (`OPENAI_API_KEY`, `OPENAI_BASE_URL`, `OPENAI_MODEL`)

**Choosing an LLM provider**

| Provider | `OPENAI_BASE_URL` | Example `OPENAI_MODEL` | Notes |
|---|---|---|---|
| OpenAI | *(leave empty)* | `gpt-4o-mini` | Paid |
| Groq | `https://api.groq.com/openai/v1` | `llama-3.3-70b-versatile` | Free tier, no card; per-minute token limits |
| Google Gemini | `https://generativelanguage.googleapis.com/v1beta/openai/` | `gemini-3.6-flash` | Free tier with a small daily request quota; model names change over time |

Processing a course makes several LLM calls, so free-tier limits can be hit.
When a provider rate limit or quota is reached, the API returns HTTP 429 with a
readable message, and a failed course-processing run can simply be retried.

### 2. Run (development)

```bash
docker-compose -f docker-compose.dev.yml up --build
```

- App: http://localhost:5173
- API health check: http://localhost:8000/api/health

Both the client and server run with hot reload. After editing `server/.env`,
apply the change with `docker-compose -f docker-compose.dev.yml up -d server`
(a plain `restart` does not re-read the file).

### 3. Run (production)

```bash
docker-compose up --build
```

- App: http://localhost (nginx serves the built React app and proxies `/api` to the server)

The production setup uses multi-stage images (no build tooling in the final
images), a non-root server user, healthchecks with dependency ordering, and
does not publish MongoDB or the API port to the host. Set `NODE_ENV=production`
and a real `JWT_SECRET`; the server refuses to start in production with the
placeholder secret.

### Running tests

```bash
cd server        # or: cd client
npm install
npm test
```

The tests mock the database and the LLM, so they need neither MongoDB nor an API key.

## How it works

1. **Upload**: PDF, DOCX, TXT or image files are parsed (images via OCR) and split into overlapping chunks.
2. **Embed**: each chunk is embedded locally and stored in MongoDB, scoped to its course.
3. **Process**: a pipeline of agents (ingestion, knowledge extraction, weightage analysis, roadmap generation) turns the material into units and topics.
4. **Learn**: lessons, quizzes, flashcards, revision notes and doubt answers retrieve the most relevant chunks for the course (exact cosine similarity) and pass them to the LLM as context.
5. **Adapt**: a rule-based engine looks at the latest quiz score, recent streak and course progress (all scoped to the current course) and recommends whether to revise, continue or move on.

## Project structure

```
server/
  server.js         Express app: security middleware, routes, error handling
  src/
    agents/         One module per AI task plus the runtime that orchestrates them
    models/         Mongoose schemas
    routes/         Express route handlers
    services/       LLM client, embeddings, vector search, file parsing, ownership checks
    middleware/     JWT auth, file upload validation
  tests/            Jest + Supertest

client/
  src/
    pages/          One component per route
    components/     Shared UI (app shell)
    api/            Axios client
    store/          Zustand state
    hooks/          Shared hooks

docker-compose.dev.yml   Development (hot reload, bind mounts)
docker-compose.yml       Production (built images, healthchecks)
```

## API overview

All routes are under `/api/v1` and, except register and login, require an
`Authorization: Bearer <token>` header. Users can only access their own courses.

| Area | Endpoints |
|---|---|
| Auth | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| Courses | `POST/GET /ingestion/courses`, `POST /ingestion/courses/:id/upload`, `GET /ingestion/courses/:id/documents`, `POST /ingestion/courses/:id/process` |
| Learning | `GET /learning/courses/:id/roadmap`, `/units`, `/progress`, `/next-topic`; `GET /learning/topics/:id`; `POST /learning/topics/:id/complete` |
| Quizzes | `POST /quiz/generate`, `GET /quiz/:id`, `POST /quiz/submit`, `GET /quiz/attempts/:courseId` |
| Flashcards | `POST /flashcards/generate`, `GET /flashcards/:courseId`, `POST /flashcards/review`, `DELETE /flashcards/:id` |
| Revision | `POST /revision/generate`, `GET /revision/:courseId` |
| Adaptive | `POST /adaptive/doubt`, `GET /adaptive/recommend/:courseId`, `GET /adaptive/analytics/:courseId` |
| Users | `PUT /users/me`, `PUT /users/me/password` |

## Design notes

- **Retrieval**: exact cosine similarity over a course's chunks in MongoDB. This works on any MongoDB (Atlas `$vectorSearch` is not available on the community image) and is fast enough at study-material scale; swapping in a vector index is contained in `services/vectorStore.js`.
- **Agent runtime**: tasks are discrete agents sharing a context object. The runtime runs fixed pipelines (course processing), and the adaptive agent picks its recommendation from priority-ordered rules. Agents never throw; failures come back as results, and LLM provider errors are translated into meaningful HTTP statuses (429 quota, 502 bad key/model, 503 unreachable).
- **Retryable processing**: documents are only marked processed after the whole pipeline and roadmap save succeed, so a failed run can be retried.
- **LLM caching**: identical prompts are cached in Redis for an hour; if Redis is down the cache is skipped.
- **Docker images**: the server uses Debian (`node:22-slim`) rather than Alpine because the ONNX runtime used for embeddings ships glibc binaries. The first embedding after a fresh container start downloads the ~90 MB model.

## Known limitations

- Scanned PDFs without a text layer are not OCR'd (image files are).
- Legacy binary `.doc` files are not supported; use `.docx`.
- A few transitive dependencies of `@xenova/transformers` report `npm audit` advisories; the only suggested fix is a downgrade, so they are left as-is.
