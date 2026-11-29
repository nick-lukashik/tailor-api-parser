# AGENTS.md

`tailor-api-parser`: the service of Tailor that turns a raw vacancy into the single vacancy format once, without any profile: one model call through the model gateway, then the code checks (quotes, `aiRequirements`, the dictionary, the apply form), and `parser.vacancy.parsed.v1`. Sources, the base of vacancies, matching and generation belong to other services. The human-facing description is `README.md`.

## Commands

- `pnpm install`: dependencies (Node 26, pnpm 12; versions pinned exactly). `@nick-lukashik/auth` comes from GitHub Packages (`.npmrc` names the scope only; the token is user-level).
- `pnpm infra:up` / `pnpm infra:down` / `pnpm infra:reset`: Postgres 18 and RabbitMQ 4 from `compose.yaml`.
- `pnpm env:local`: `.env` from `.env.example`; `pnpm db:migrate`: build, migrations and the pg-boss schema; `pnpm dev`: build, `tsc --watch` and `node --watch`.
- `pnpm verify`: lint + typecheck + build + test. It must be green before you hand work over; report the command and its actual result.
- `pnpm test:unit` (no Docker), `pnpm test:int` (Postgres and RabbitMQ in Testcontainers, or the ones at `TEST_DATABASE_URL` and `TEST_RABBITMQ_URL`; tables are truncated and the consumer's queues purged). Tests only through `vitest run`, never watch.
- `pnpm db:generate --name <what_it_changes>`: an SQL migration from `src/db/schema.ts`; read the generated SQL.
- `pnpm messaging:replay-dlq <queue> [--limit N]`: dead letters back to their queue.
- `pnpm openapi:write`: writes `openapi.json` (the contract other services copy) from the code, with no database or broker; a unit test fails while the committed file differs (D-180). Run it after any change to a route or a schema of the API.
- `pnpm format`: Biome with fixes.

## Structure

- `src/main.ts`: entry point; `src/app.module.ts`: module wiring; `src/app.setup.ts`: HTTP setup (shared with the tests).
- `src/config/`: the Zod env schema (`env.ts`) and the `registerAs` groups (`config.ts`). Nothing else reads `process.env`.
- `src/common/`: infrastructure without business logic, from `nest-example`: `http`, `database`, `health`, `metrics`, `logging`, `openapi`, `context`, `messaging` (outbox, inbox, relay, consumers), `jobs` (pg-boss). `ids.ts`: UUID v7 made in code, so nothing needs PostgreSQL 18. Change shared code in `nest-example` first, then copy it here.
- `src/request-budget.ts`, `src/access/`: copied from `tailor-api-profile` (the per-route budget; `@TailorAccess()`, the open mode, `GET /me`).
- `src/db/`: Drizzle schema, types, `migrate.ts`; `drizzle/`: SQL migrations and `meta/` (generated).
- `src/vacancy/`: the contract. `vacancy-format.ts` (`modelVacancySchema`: what the model fills; `vacancySchema`: the format v4 (skills carry `name` as written, `canonical`, the `oneOf` group and the `family`; requirements the `families` of their technologies) with `formatVersion`, `promptVersion`, `aiRequirements`), `apply-form.ts`. Consumers read it from `openapi.json` (`pnpm contracts:pull` on their side), never as a copy.
- `src/parse/`: `parse.prompt.ts` (the prompt and its version), `postprocess.ts` (the code checks, pure), `raw-created.consumer.ts`, `parse.job.ts`, `parses.repository.ts`, `parses.service.ts`, `parses.controller.ts` (parses and the dictionary), `parser.events.ts`.
- `src/apply/`: `extract.ts` (the apply form from the reader's documents), `html.ts` (form fields of plain HTML).
- `src/dictionary/`: `seed.ts` (frozen with `0001_seed_skills`), `seed-sql.ts`, `families.ts` and `families-sql.ts` (frozen with `0004_seed_skill_families`, D-164), `dictionary.ts` (lookup), `dictionary.service.ts` (cached 60 s per pod).
- `src/llm/`: the gateway's jobs client and the reading of its answers and errors. `src/sources-client/`: `GET /internal/raw/:id` of sources; `src/catalog-client/`: which raw item a vacancy came from. Both typed by the upstreams' `contracts/*.openapi.json` (`pnpm contracts:pull`), checked at run time only for the fields read.
- `test/`: integration tests; `stand-ins.ts` (sources and the gateway's jobs), `fixtures/` (an invented posting and a model answer), `bus.ts`.

## Conventions

- Code style is Biome's (`biome.json`): 4 spaces, single quotes, no `;`, lines up to 120 characters, objects and arrays always expanded, operators at the start of a wrapped line, `type` over `interface`, `string[]`, kebab-case file names. Run `pnpm format` after edits.
- ESM: relative imports end in `.js`. Injectable classes are imported as values, not `import type` (DI reads `emitDecoratorMetadata`). Non-classes go through a `Symbol` token (`DB`, `PG_POOL`).
- Controllers are thin: the schema on the parameter (`@Body({ schema })`, `@Query({ schema })`), a service call. SQL lives only in `*.repository.ts`.
- The contract is described by Zod schemas in `<feature>.schemas.ts` with `.meta({ id })`; OpenAPI (`/openapi.json`) is built from them. Responses through `@ApiOkResponse({ standardSchema })`, errors through `@ApiErrors(...)`.
- Events: declared with `defineEvent` next to their feature, published only with `enqueueEvent(tx, event)` in the transaction of the change, then `relay.kick()`. A consumer's effect and its inbox row commit together (`processOnce`); slow work is a pg-boss job sent from that transaction. An event carries ids and versions, or the document a consumer must store; anything else is asked over HTTP from its owner.
- Degradation: readiness requires Postgres only; RabbitMQ is degradable (the outbox keeps events while it is down).
- The parser never sees a person: no profile, no case bank, no name in a prompt. A vacancy is parsed once per text; the generator takes it as is (D-132).
- The model's answer is stored as it came (`answer`) next to what code made of it (`vacancy`, `report`), so a code change can be re-run without a model call.
- Every change of the prompt or of `modelVacancySchema` bumps `PARSE_PROMPT_VERSION`; a change of a field's meaning bumps `VACANCY_FORMAT_VERSION`.
- Prompts, answers and the gateway key are never logged; logs carry ids, counts and short codes.
- Migrations: compatible with the code that is running (add → switch → remove, over separate releases), forward only, no long-locking DDL mixed into a feature migration, backfills as batched jobs ("Migrations" in `README.md`).
- A new environment variable: `src/config/env.ts` → a group in `src/config/config.ts` → `.env.example`. Secrets have no `.default()`.
- Logs: pino JSON, only `Logger` from `@nestjs/common`; the object first, a constant message. Secrets, tokens and personal data are never logged.
- English everywhere: code, comments (short and rare) and docs.
- No secrets, real IPs or e-mail addresses in files (examples use `example.com`).

## Library rules

Short rules for each library, checked against the installed versions. Read the relevant file before changing code in that area.

- `.claude/rules/nestjs.md`: NestJS 12, @nestjs/config, terminus, swagger (NestJS llms.txt).
- `.claude/rules/rabbitmq.md` and `.claude/rules/pg-boss.md`: the capabilities copied from nest-example (amqplib, pg-boss 12).
- `.claude/rules/zod.md`: Zod 4 (Zod llms.txt).
- `.claude/rules/drizzle.md`: Drizzle ORM 0.45 and drizzle-kit 0.31 (Drizzle llms.txt).
- `.claude/rules/pino.md`: pino 10 and nestjs-pino 5 (docs summary).
- `.claude/rules/prometheus.md`: @prometheus-io/client (docs summary).
- `.claude/rules/vitest.md`: Vitest 5 (Vitest llms.txt and its guide for AI agents).
- `.claude/rules/testcontainers.md`: Testcontainers for Node 12 (docs summary).
- `.claude/rules/biome.md`: Biome 2 (docs summary).
