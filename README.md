# AI Ticket Summarizer — QA showcase

A small AI app, built to show how to test one end to end. A support agent pastes a ticket and gets back structured JSON:

```
POST /api/summarize   { "ticketText": "..." }
→ 200 { "summary": "...", "category": "bug", "priority": "urgent", "language": "en" }
```

- **category**: `billing` · `bug` · `feature_request` · `account` · `other`
- **priority**: `low` · `medium` · `high` · `urgent`
- **language**: ISO 639-1 code (`en`, `he`, `ru`, …)

The contract is one Zod schema in [`app/schema.ts`](app/schema.ts), shared by the app and the tests.

## Run it

```bash
npm install
cp .env.example .env
npm run dev          # http://localhost:3000, mock mode
```

## Mock mode vs real mode

| `LLM_MODE` | What answers | Used by |
|---|---|---|
| `mock` (default) | Fixed answers from [`app/fixtures/tickets.json`](app/fixtures/tickets.json) (6 tickets: one per category + one urgent). Any other text gets a deterministic fallback. | UI and API tests: fast, free, deterministic |
| `real` | Claude via the Anthropic SDK with structured outputs (`LLM_MODEL`, default `claude-haiku-5-5`) | The eval suite only |

Mock mode also has two triggers so API tests can reach the failure paths: a ticket containing `[mock:timeout]` hangs until the timeout fires (→ 504), and `[mock:error]` makes the model fail (→ 502).

## Error responses

All errors are `{ "error": { "code", "message" } }`.

| Case | Status | Code |
|---|---|---|
| Empty or whitespace-only ticket | 400 | `EMPTY_INPUT` |
| Ticket over 5,000 characters | 400 | `INPUT_TOO_LONG` |
| `ticketText` not a string, or malformed JSON | 400 | `INVALID_INPUT` |
| Content-Type not `application/json` | 415 | `UNSUPPORTED_MEDIA_TYPE` |
| Model slower than `LLM_TIMEOUT_MS` | 504 | `LLM_TIMEOUT` |
| Model error, refusal or output that fails the schema | 502 | `LLM_ERROR` |
| Unknown route | 404 | `NOT_FOUND` |

`GET /health` returns `{ "status": "ok", "llmMode": "mock" }` (for the Kubernetes readiness probe later).

## Project status

- [x] Week 1, days 1–2: the app
- [ ] Week 1: Playwright UI + API suites
- [ ] Week 2: LLM evals, Docker, GitHub Actions
- [ ] Week 3: pytest port, Kubernetes (kind), polish
