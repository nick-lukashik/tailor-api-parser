# tailor-api-parser

A service of Tailor (a CV per vacancy) that does one thing: it turns a **raw vacancy** of `tailor-api-sources` into the **single vacancy format** (version 4: D-132, with D-140's two spellings of a skill, D-145's `oneOf` groups of alternatives and D-164's families of technologies), **once**, without any person or profile. One model call through the platform's model gateway with a JSON Schema, then code: every requirement's quote is checked against the raw text, `aiRequirements` is counted, each skill keeps the posting's spelling and gets the dictionary's name and kind, the apply form is read from what the link's reader received. The result is announced with `parser.vacancy.parsed.v1`; `tailor-api-catalog` stores it.

The base of vacancies, matching against a profile and CV generation are not here. Built from [`nest-starter`](https://github.com/nick-lukashik/nest-starter) (`.template-version`) with RabbitMQ (outbox, inbox, consumer) and pg-boss from [`nest-example`](https://github.com/nick-lukashik/nest-example).

## Getting started

```sh
pnpm install
pnpm infra:up        # Postgres :5432 and RabbitMQ :5672 (app/app)
pnpm env:local       # .env from .env.example: port 4003, sources on :4002, the model gateway on :4200
pnpm db:migrate      # build + migrations (the seed of the dictionary) + the pg-boss schema
pnpm dev
pnpm verify          # lint + typecheck + build + test (Docker, or TEST_DATABASE_URL and TEST_RABBITMQ_URL)
pnpm openapi:write   # openapi.json from the code (the contract consumers copy); a test fails while it is stale
```

## Environment

| Variable                                                                                                | Default                                             | What                                                                                                  |
| ------------------------------------------------------------------------------------------------------- | --------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `DATABASE_URL`, `RABBITMQ_URL`                                                                          | none (secrets)                                      | this service's Postgres, the platform's RabbitMQ                                                      |
| `SOURCES_URL`                                                                                           | `http://tailor-api-sources.prod.svc`                | where the raw item of an event is asked                                                               |
| `SOURCES_TOKEN`                                                                                         | none (secret)                                       | the `INTERNAL_API_TOKEN` of tailor-api-sources                                                        |
| `CATALOG_URL`, `CATALOG_TOKEN`                                                                          | `http://tailor-api-catalog.prod.svc`, none (secret) | which raw item a vacancy came from (its reparse), with the `INTERNAL_API_TOKEN` of tailor-api-catalog |
| `INTERNAL_API_TOKEN`                                                                                    | none (secret)                                       | the token tailor-api-generator and tailor-api-catalog call `/api/v1/internal/*` with                  |
| `LLM_GATEWAY_URL`                                                                                       | `http://llm-gateway.prod.svc`                       | the model gateway                                                                                     |
| `LLM_GATEWAY_KEY`                                                                                       | none (secret)                                       | this service's client key in the gateway                                                              |
| `LLM_PARSE_MODEL`, `LLM_PARSE_EFFORT`                                                                   | `claude-sonnet-5-5`, `low`                          | the model that parses and its reasoning effort (`GET /api/v1/models` of the gateway)                  |
| `ACCESS_MODE`, `ID_JWKS_URL`, `TOKEN_ISSUER`, `TOKEN_AUDIENCE`                                          | `token`, the platform's                             | as in tailor-api-profile                                                                              |
| `NODE_ENV`, `PORT`, `LOG_LEVEL`, `APP_VERSION`, `METRICS_PORT`, `TRUST_PROXY_HOPS`, `SHUTDOWN_DELAY_MS` | as in nest-starter                                  | `PORT` 4003 locally                                                                                   |

## How a vacancy is parsed

1. `sources.raw.created.v1` (queue `tailor-api-parser.raw-created`) → a `queued` parse of that revision and its pg-boss job, with the inbox row, in one transaction.
2. The job `parser.parse` (6 at once per pod) asks sources for the raw item (`GET /api/v1/internal/raw/:id`). A text that changed since the event fails the parse as `superseded`: the newer revision has its own.
3. A finished parse of the same text by the same prompt and model is taken (`reusedFrom`), with no model call: the code of step 4 runs again on its answer, so a newer format needs no new call. Otherwise one call: `POST /api/v1/jobs` of the gateway (a chat completion with `response_format: json_schema` of `modelVacancySchema`, `metadata.purpose: vacancy-parse`), then `GET /api/v1/jobs/:id` every 2 s for up to 9 minutes per run of the job; the gateway job id is stored, so a restart picks up the same call. The model's answer is checked against the schema (`llm_invalid_output` otherwise, not retried).
4. Code (`src/parse/postprocess.ts`): a requirement whose `quote` is not in the raw text is dropped (case, spacing, quote marks, dashes and bullets do not matter; letters and digits do); ids are made unique; a skill keeps its spelling as `name` and gets the dictionary's term as `canonical` and its `kind` (`technology` or `keyword`, D-136), and spellings of one term are merged into the first one; skills the model gave one `oneOf` label are alternatives (a label of one skill is dropped, D-145) (D-140: the card shows the posting's words, search, filters and matching use `canonical`); the requirements' technologies stay as written; a skill gets the `family` of its term and a requirement the families of its technologies (`families: [{ technology, family }]`, D-164); `primaryTech` gets the dictionary's spelling; tags are lowercased and deduplicated; `aiRequirements` is true when a kept requirement has the category `AI` (D-137); the prompt gives `AI` to every requirement about AI, LLMs, agents or models, a light one such as "understand new model capabilities" too, and never to the use of AI coding tools (D-143, prompt version 3).
5. The apply form (`src/apply/extract.ts`) is read from the reader's documents, apart from the vacancy: Greenhouse's questions, Lever's `/apply` page, Workable's form, a page's own form with a file field; Ashby has a form whose questions its public API does not give (a form without fields); a pasted text has none.
6. The result and `parser.vacancy.parsed.v1` commit in one transaction.

Timeouts, an unreachable gateway or sources, 429 and 5xx go back to the queue (5 retries with backoff); anything else, and the last try, leaves the parse `failed` with a short code (`llm_provider_timeout`, `llm_invalid_output`, `raw_not_found`, `superseded`, …) that the person sees and can retry.

The prompt (`src/parse/parse.prompt.ts`, `PARSE_PROMPT_VERSION` 2) is the one of experiment 1 (the old parser's rules, the requirement rules of the old CV analysis without the bank) plus the kind of a skill and an example that fills every field. A change of wording or schema bumps the version; vacancies are then parsed again in batches (not built yet).

## API

People's routes need the `tailor` role. The web reaches them through `tailor-api-gateway`.

| Method and path                                                    | Response                                                                                                                                                                                                        |
| ------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/parses?rawIds=a,b`                                    | the newest parse of each raw item, without results: status, failure code, attempt, requirements kept, quotes not found                                                                                          |
| `GET /api/v1/parses/:id`                                           | one parse: the vacancy in the single format, the apply form, the report of the code checks, the earlier parses of the same raw item                                                                             |
| `POST /api/v1/parses/retry` `{ rawId }`                            | 202: the newest text parsed once more with today's prompt and model and a new model call; 409 while a parse is under way, 404 for a raw item never seen                                                         |
| `POST /api/v1/parses/reparse-outdated` `{ limit?, failed? }`       | 202: every raw item whose newest succeeded parse (and failed one, with `failed: true`) is of an older prompt or format is parsed again (the earlier answer is reused where it fits); `{ queued, items }`        |
| `GET /api/v1/dictionary/skills`                                    | every term with the spellings that point at it                                                                                                                                                                  |
| `GET /api/v1/internal/skill-families` (service token)              | every family of technologies with the names of its terms, `{ families: [{ id, terms }] }`, for tailor-api-generator (D-164)                                                                                     |
| `GET /api/v1/internal/versions` (service token)                    | `{ promptVersion, formatVersion }` a parse made now records; an older one is stale (D-175), for tailor-api-catalog                                                                                              |
| `POST /api/v1/internal/vacancies/:id/reparse` (service token)      | the vacancy's raw item (the catalog's card names it) parsed again with the current prompt and format, on a person's request through the gateway; 409 while one is under way. Nothing reparses by itself (D-175) |
| `PUT /api/v1/dictionary/skills` `{ name, kind, aliases, family? }` | adds or changes a term; vacancies keep their spelling until parsed again                                                                                                                                        |
| `GET /api/v1/me`, `GET /health/live`, `GET /health/ready`          | ready: 503 without Postgres; RabbitMQ and sources reported, not required                                                                                                                                        |

## Events

| Type                       | Direction                                   | Payload                                                                                                                                                                                    |
| -------------------------- | ------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `sources.raw.created.v1`   | consumed (exchange `tailor-sources.events`) | `{ rawId, revision, sourceId, sourceKind, addedBy, textSha256 }`                                                                                                                           |
| `parser.vacancy.parsed.v1` | published (exchange `tailor-parser.events`) | `{ parseId, rawId, rawRevision, source: { sourceId, sourceKind, addedBy, url, urlKey }, versions: { format, prompt, model }, vacancy, applyForm, quoteCheck: { total, kept, dropped[] } }` |

The vacancy travels whole because the catalog stores it; the format is `src/vacancy/vacancy-format.ts` (a copy lives in the catalog and the gateway: keep them equal).

## Database

| Table             | What                                                                                                                                                                                                                                                                                                                                                                                                                        |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parses`          | one parse of one revision of a raw item, never rewritten once finished: attempt, status, failure code, format and prompt versions, model and effort, the gateway's job id, `reused_from`, the model's answer as it came, the vacancy, the apply form, the report, tokens                                                                                                                                                    |
| `skill_terms`     | the dictionary: one row per spelling key (lowercase letters, digits, `+`, `#`) → the name a card shows, its kind and its `family` (D-164: technologies doing the same job, `message-broker`, `frontend-framework`, …). Seeded by `drizzle/0001_seed_skills.sql` (from `src/dictionary/seed.ts`) and `0004_seed_skill_families.sql` (from `src/dictionary/families.ts`, 29 families); fixes of the seed are later migrations |
| `outbox`, `inbox` | the platform's event tables                                                                                                                                                                                                                                                                                                                                                                                                 |

## Time budgets

A dependency that hangs fails the request fast instead of filling the pool (service contract, "Time budgets"):

| Budget                                | Value                               | Where                                                                                               | When exceeded                                                                                           |
| ------------------------------------- | ----------------------------------- | --------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Whole request                         | 10 s                                | `RequestTimeoutInterceptor` via `RouteBudgetInterceptor` (`src/request-budget.ts`)                  | 504 `TIMEOUT`; `http_server_request_timeouts_total`                                                     |
| SQL statement                         | 5 s                                 | `statement_timeout`, a startup parameter of every pool connection (`DATABASE_TIMEOUTS`)             | 503 `UNAVAILABLE`                                                                                       |
| Waiting for a lock                    | 2 s                                 | `lock_timeout` (row and table locks, e.g. a migration's `ALTER TABLE`)                              | 503 `UNAVAILABLE`                                                                                       |
| Transaction idle without a statement  | 10 s                                | `idle_in_transaction_session_timeout`: the server ends a leaked transaction                         | the connection is closed and replaced                                                                   |
| Waiting for a pool connection         | 2 s                                 | `connectionTimeoutMillis`; the pool is bounded by `DATABASE_POOL_MAX` (10)                          | 503 `UNAVAILABLE` ("Database is busy")                                                                  |
| One request to the gateway or sources | 8 s                                 | `LLM_REQUEST_TIMEOUT_MS`, `SOURCES_TIMEOUT_MS`                                                      | the job goes back to the queue                                                                          |
| Waiting for the model                 | 9 min per run of the job, 5 retries | `WAIT_MS` (`src/parse/parse.job.ts`); the gateway allows a call 16 min                              | the parse fails `llm_timeout` after the last                                                            |
| Request body                          | 1 MiB                               | the JSON and urlencoded body parsers (`BODY_LIMIT` in `src/app.setup.ts`), also chunked             | 413 `PAYLOAD_TOO_LARGE`                                                                                 |
| Migration waiting for a lock          | 1 s per run, up to 10 runs          | `lock_timeout` of the migration connection (`MIGRATION_LOCKS` in `src/common/database/database.ts`) | the run is rolled back and repeated after 1–10 s; after about 1 min the Job fails and the rollout stops |

503s from Postgres are logged with the reason only (never the SQL) and counted in `http_server_database_failures_total{reason}`; `db_pool_connections{state=total|idle|waiting}` shows the pool. Postgres also has a 6 s client reply deadline: a connection whose server never replies is closed and removed from the pool.

## Migrations

`node dist/db/migrate.js` runs in the migrate Job before the new pods, while the old pods keep serving. So:

- **Compatible with the running code.** The old version runs during the Job, during the rollout and after a rollback. Add first (a column, a table, an index), switch the code in the next release, remove the old in the release after that. Never rename or drop in the same release that stops using it.
- **Forward only.** There are no down migrations; a rollback in gitops brings back the old image, which works with the new schema because of the rule above.
- **Short locks.** A DDL statement waiting for a lock holds up every later query on that table. The migration connection waits at most 1 s, below the app's 2 s, so the app's queries get through; the run (one transaction for every pending migration) is then rolled back and repeated, up to 10 times (`MIGRATION_LOCKS`, each retry logged). Once a statement holds its lock, it holds it until the end: a rewrite of a big table or an index on it is planned on its own, not mixed into a feature migration.
- **Data in batches.** Backfilling existing rows is a job, in batches, not an `UPDATE` of the whole table in the migration.

## Docker

```sh
# @nick-lukashik/auth needs the GitHub Packages token: the user-level ~/.npmrc as the secret `npmrc`
docker build --secret id=npmrc,src=$HOME/.npmrc --build-arg APP_VERSION=$(git rev-parse HEAD) -t tailor-api-parser .
docker run --rm --read-only --tmpfs /tmp --cap-drop ALL --security-opt no-new-privileges \
  --user 10001:10001 -p 4000:3000 -p 9464:9464 -e DATABASE_URL=... -e RABBITMQ_URL=... -e SOURCES_TOKEN=... -e LLM_GATEWAY_KEY=... tailor-api-parser
```

Base `node:26.13.1-trixie-slim`, stages `deps` → `build` and `prod-deps` → `runtime`, `APP_VERSION` the only build arg, uid `10001`, read-only root filesystem with `/tmp` writable, `PORT` 3000 in the image, metrics on 9464, `node dist/main.js` as PID 1 with the 25 s shutdown deadline of `main.ts`; as in `nest-starter`.

## CI

`.github/workflows/ci.yml` calls the org reusable workflows from `nick-lukashik/.github` by the moving major tag `@v1`, never `@master`:

- job `ci`: `build.yml@v1.1.0` with `kind: api`, `services: postgres,rabbitmq` and `github-packages: true` (the token for `@nick-lukashik/auth`, passed to the image build as the secret `npmrc`). It exports the service containers as `TEST_DATABASE_URL` and `TEST_RABBITMQ_URL`, runs `pnpm verify` and builds the image with `APP_VERSION=<full SHA>`; on `master` it pushes the image to GHCR and outputs its digest. A change to docs only skips all of it. The required check is `ci / verify`.
- job `deploy`: on `master`, when an image was pushed: `deploy-pr.yml@v1` opens the gitops PR with the new digest. Secrets are passed explicitly, never `secrets: inherit`.

`test/global-setup.ts` uses `TEST_DATABASE_URL` and `TEST_RABBITMQ_URL` when both are set, else starts Postgres and RabbitMQ in Testcontainers. Plain `DATABASE_URL` and `RABBITMQ_URL` are never used, because the tests truncate tables and purge queues.

## Deploy

As every api of the platform ([service runtime contract](https://github.com/nick-lukashik/.github/blob/master/docs/service-contract.md), kind **api**): `apps/tailor-api-parser/prod` in gitops with `components/service`, `components/api` and `components/internal`: no route. Two pods (`maxReplicas: 2`, D-128).

- Image: `build.yml@v1.1.0` with `github-packages: true` (`@nick-lukashik/auth`), `ghcr.io/nick-lukashik/tailor-api-parser`, deployed by digest; the deploy PR updates the digest.
- Callers listed in its folder (NetworkPolicy): `tailor-api-gateway`. It calls `tailor-api-sources`, `llm-gateway` and `id-api` (JWKS): each of those lists it.
- ConfigMap `tailor-api-parser-config`: `LOG_LEVEL`, `DATABASE_POOL_MAX=3` (pg-boss adds 4), `SOURCES_URL`, `LLM_GATEWAY_URL`, `LLM_PARSE_MODEL`, `LLM_PARSE_EFFORT`. Everything else has its production value as the default; `ACCESS_MODE` stays `token`.
- SealedSecret `tailor-api-parser-secrets`: `DATABASE_URL`, `RABBITMQ_URL`, `SOURCES_TOKEN`, `CATALOG_TOKEN`, `INTERNAL_API_TOKEN` (what tailor-api-generator and tailor-api-catalog call `/api/v1/internal/*` with), `LLM_GATEWAY_KEY` (its SHA-256 in `LLM_CLIENTS` of llm-gateway; `scripts/client-key.mjs` there). Sealed by the owner with `scripts/seal-tailor-v1.sh` of infra.
- Data: database and role `tailor_parser`; RabbitMQ user `tailor-api-parser`, exchange `tailor-parser.events`, queue `tailor-api-parser.raw-created`.
- Migrations: the Sync-hook Job `node dist/db/migrate.js` (wave 0) before the Deployment; the rules of a migration are in "Migrations".

Conventions for agents and people: `AGENTS.md`; library rules: `.claude/rules/`.
