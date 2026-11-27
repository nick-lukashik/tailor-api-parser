import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { uuidv7 } from '../src/common/ids.js'
import { rawCreatedV1 } from '../src/parse/parser.events.js'
import { modelAnswer, POSTING, rawItem, sha256 } from './fixtures/vacancy.js'
import { greenhouseJob } from './fixtures/vacancy-sites.js'
import { eventually, OWNER, startApp, type TestApp } from './harness.js'

describe('raw items into vacancies', () => {
    let t: TestApp

    beforeAll(async () => {
        t = await startApp()
    })
    afterAll(async () => {
        await t?.close()
    })
    beforeEach(() => {
        t.llm.reset()
    })

    /** A raw item at the stand-in for sources and its `raw.created` event on the bus. */
    const announce = async (raw = rawItem(uuidv7())) => {
        t.sources.put(raw)
        const event = rawCreatedV1.create({
            aggregateId: raw.id,
            payload: {
                rawId: raw.id,
                revision: raw.revision,
                sourceId: '019a5f00-0000-7000-8000-0000000000c1',
                sourceKind: 'manual',
                addedBy: OWNER,
                textSha256: raw.textSha256 ?? '',
            },
        })
        await t.bus.publish(event)
        return {
            raw,
            event,
        }
    }
    const latest = async (rawId: string) => {
        const res = await (await t.as()).get(`/api/v1/parses?rawIds=${rawId}`)
        expect(res.status).toBe(200)
        return res.body.items[0] as
            | {
                  id: string
                  status: string
                  failureCode: string | null
                  attempt: number
                  reusedFrom: string | null
                  requirements: number | null
                  quotesNotFound: number | null
              }
            | undefined
    }
    const finished = (rawId: string, attempt = 1) =>
        eventually(async () => {
            const parse = await latest(rawId)
            return parse
                && parse.attempt === attempt
                && [
                    'succeeded',
                    'failed',
                ].includes(parse.status)
                ? parse
                : undefined
        })

    it('parses a raw item with one model call, checks it by code and announces the vacancy', async () => {
        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        const { raw } = await announce(
            rawItem(uuidv7(), {
                url: 'https://boards.greenhouse.io/examplelabs/jobs/4012345',
                urlKey: 'https://boards.greenhouse.io/examplelabs/jobs/4012345',
                documents: [
                    {
                        kind: 'greenhouse.job',
                        url: 'https://boards-api.greenhouse.io/v1/boards/examplelabs/jobs/4012345?questions=true',
                        format: 'json',
                        body: JSON.stringify(greenhouseJob),
                        truncated: false,
                    },
                ],
            }),
        )
        const parse = await finished(raw.id)
        expect(parse).toMatchObject({
            status: 'succeeded',
            failureCode: null,
            reusedFrom: null,
            requirements: 4,
            quotesNotFound: 1,
        })

        // One call: the prompt, the posting as data, the JSON Schema of the answer.
        expect(t.llm.requests).toHaveLength(1)
        const [request] = t.llm.requests
        expect(request?.model).toBe('test-model')
        expect(request?.reasoning_effort).toBe('low')
        expect(request?.messages[0]?.content).toContain('deterministic vacancy-data extractor')
        expect(request?.messages[1]?.content).toContain(`<vacancy>\n${POSTING}\n</vacancy>`)
        expect(request?.messages[1]?.content).toContain(
            '<link>https://boards.greenhouse.io/examplelabs/jobs/4012345</link>',
        )
        expect(request?.response_format.json_schema.schema).toMatchObject({
            type: 'object',
            additionalProperties: false,
        })
        expect(request?.metadata).toEqual({
            purpose: 'vacancy-parse',
        })

        const detail = (await (await t.as()).get(`/api/v1/parses/${parse.id}`)).body
        const { vacancy, report, applyForm } = detail
        expect(vacancy).toMatchObject({
            formatVersion: 4,
            promptVersion: 4,
            title: 'Senior Full-Stack Engineer',
            role: 'fullstack',
            primaryTech: 'TypeScript',
            aiRole: false,
            aiRequirements: true,
            tags: [
                'logistics',
                'b2b',
            ],
        })
        expect(vacancy.requirementItems.map((item: { id: string }) => item.id)).toEqual([
            'R1',
            'R2',
            'R3',
            'R4',
        ])
        // Requirements keep the technologies as the posting wrote them.
        expect(vacancy.requirementItems[0].technologies).toEqual([
            'Node.js',
            'Postgres',
        ])
        expect(vacancy.requirementItems[3].technologies).toEqual([
            'K8s',
        ])
        // The families of the dictionary (D-164): Postgres is a relational database, K8s an orchestrator.
        expect(vacancy.requirementItems[0].families).toEqual([
            {
                technology: 'Postgres',
                family: 'relational-db',
            },
        ])
        expect(vacancy.requirementItems[3].families).toEqual([
            {
                technology: 'K8s',
                family: 'container-orchestration',
            },
        ])
        expect(vacancy.skills).toEqual([
            {
                name: 'Node.js',
                canonical: 'Node.js',
                required: true,
                kind: 'technology',
                oneOf: null,
                family: null,
            },
            {
                name: 'Postgres',
                canonical: 'PostgreSQL',
                required: true,
                kind: 'technology',
                oneOf: null,
                family: 'relational-db',
            },
            {
                name: 'TypeScript',
                canonical: 'TypeScript',
                required: true,
                kind: 'technology',
                oneOf: null,
                family: null,
            },
            {
                name: 'LLM',
                canonical: 'LLM',
                required: true,
                kind: 'keyword',
                oneOf: null,
                family: null,
            },
            {
                name: 'K8s',
                canonical: 'Kubernetes',
                required: false,
                kind: 'technology',
                oneOf: null,
                family: 'container-orchestration',
            },
            {
                name: 'Dispatch tooling',
                canonical: 'Dispatch tooling',
                required: false,
                kind: 'keyword',
                oneOf: null,
                family: null,
            },
        ])
        expect(report.requirements).toEqual({
            total: 5,
            kept: 4,
            dropped: [
                {
                    id: 'R5',
                    text: 'A degree in computer science',
                    quote: 'A degree in computer science is required',
                },
            ],
        })
        expect(report.skills).toMatchObject({
            total: 7,
            kept: 6,
            merged: [
                'postgresql',
            ],
            rekinded: [
                {
                    name: 'LLM',
                    from: 'technology',
                    to: 'keyword',
                },
            ],
        })
        expect(applyForm.source).toBe('greenhouse')
        expect(applyForm.url).toBe('https://boards.greenhouse.io/examplelabs/jobs/4012345')
        expect(applyForm.fields.length).toBeGreaterThan(4)

        const event = await t.events.next(candidate => candidate.aggregateId === raw.id)
        expect(event).toMatchObject({
            type: 'parser.vacancy.parsed.v1',
            producer: 'tailor-parser',
            payload: {
                parseId: parse.id,
                rawId: raw.id,
                rawRevision: 1,
                source: {
                    sourceKind: 'manual',
                    addedBy: OWNER,
                    urlKey: 'https://boards.greenhouse.io/examplelabs/jobs/4012345',
                },
                versions: {
                    format: 4,
                    prompt: 4,
                    model: 'test-model',
                },
                vacancy: {
                    aiRequirements: true,
                },
                applyForm: {
                    source: 'greenhouse',
                },
                quoteCheck: {
                    total: 5,
                    kept: 4,
                },
            },
        })
    })

    it('takes the answer of an earlier parse of the same text instead of a second model call', async () => {
        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        const text = `${POSTING}\nPosted again.`
        const first = await announce(
            rawItem(uuidv7(), {
                text,
            }),
        )
        const original = await finished(first.raw.id)
        expect(original.status).toBe('succeeded')
        expect(t.llm.requests).toHaveLength(1)

        const second = await announce(
            rawItem(uuidv7(), {
                text,
            }),
        )
        const reused = await finished(second.raw.id)
        expect(reused).toMatchObject({
            status: 'succeeded',
            reusedFrom: original.id,
        })
        expect(t.llm.requests).toHaveLength(1)
        // The relay publishes after the commit: wait for the event, then check it came once.
        await t.events.next(event => event.aggregateId === second.raw.id)
        expect(t.events.seen().filter(event => event.aggregateId === second.raw.id)).toHaveLength(1)
    })

    it('handles a redelivered event once', async () => {
        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        const { raw, event } = await announce(
            rawItem(uuidv7(), {
                text: `${POSTING}\nDelivered twice.`,
            }),
        )
        await t.bus.publish(event)
        await finished(raw.id)
        const rows = await t.db.execute(sql`select id from parses where raw_id = ${raw.id}`)
        expect(rows.rows).toHaveLength(1)
    })

    it('leaves a parse failed with the code of the gateway, and parses again on retry', async () => {
        t.llm.answer(() => ({
            error: {
                code: 'invalid_output',
                retryable: false,
            },
        }))
        const { raw } = await announce(
            rawItem(uuidv7(), {
                text: `${POSTING}\nThe model fails on this one.`,
            }),
        )
        const failed = await finished(raw.id)
        expect(failed).toMatchObject({
            status: 'failed',
            failureCode: 'llm_invalid_output',
        })
        expect(t.events.seen().filter(event => event.aggregateId === raw.id)).toEqual([])

        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        const retried = await (await t.as()).post('/api/v1/parses/retry').send({
            rawId: raw.id,
        })
        expect(retried.status).toBe(202)
        expect(retried.body).toMatchObject({
            attempt: 2,
            status: 'queued',
        })
        expect(await finished(raw.id, 2)).toMatchObject({
            status: 'succeeded',
        })
        const detail = (await (await t.as()).get(`/api/v1/parses/${retried.body.id}`)).body
        expect(
            detail.history.map((entry: { attempt: number; status: string }) => [
                entry.attempt,
                entry.status,
            ]),
        ).toEqual([
            [
                1,
                'failed',
            ],
        ])
    })

    it('fails on an answer that is not the schema, without asking again', async () => {
        t.llm.answer(() => ({
            output: {
                ...modelAnswer(),
                role: 'wizard',
            },
        }))
        const { raw } = await announce(
            rawItem(uuidv7(), {
                text: `${POSTING}\nOff the schema.`,
            }),
        )
        expect(await finished(raw.id)).toMatchObject({
            status: 'failed',
            failureCode: 'llm_invalid_output',
        })
        expect(t.llm.requests).toHaveLength(1)
    })

    it('fails a parse whose raw item is gone or has a newer text', async () => {
        const gone = uuidv7()
        await t.bus.publish(
            rawCreatedV1.create({
                aggregateId: gone,
                payload: {
                    rawId: gone,
                    revision: 1,
                    sourceId: '019a5f00-0000-7000-8000-0000000000c1',
                    sourceKind: 'manual',
                    addedBy: null,
                    textSha256: sha256('a text sources no longer has'),
                },
            }),
        )
        expect(await finished(gone)).toMatchObject({
            status: 'failed',
            failureCode: 'raw_not_found',
        })

        const stale = rawItem(uuidv7(), {
            text: `${POSTING}\nNewer.`,
            revision: 2,
        })
        t.sources.put(stale)
        await t.bus.publish(
            rawCreatedV1.create({
                aggregateId: stale.id,
                payload: {
                    rawId: stale.id,
                    revision: 1,
                    sourceId: '019a5f00-0000-7000-8000-0000000000c1',
                    sourceKind: 'manual',
                    addedBy: null,
                    textSha256: sha256('the older text'),
                },
            }),
        )
        expect(await finished(stale.id)).toMatchObject({
            status: 'failed',
            failureCode: 'superseded',
        })
        expect(t.llm.requests).toHaveLength(0)
    })

    it('refuses a retry while a parse is under way and of a raw item it never saw', async () => {
        const { raw } = await announce(
            rawItem(uuidv7(), {
                text: `${POSTING}\nStill thinking.`,
            }),
        )
        await eventually(async () => ((await latest(raw.id))?.status === 'running' ? true : undefined))
        const busy = await (await t.as()).post('/api/v1/parses/retry').send({
            rawId: raw.id,
        })
        expect(busy.status).toBe(409)
        const unknown = await (await t.as()).post('/api/v1/parses/retry').send({
            rawId: uuidv7(),
        })
        expect(unknown.status).toBe(404)
        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        await finished(raw.id)
    })

    it('names and kinds skills by the dictionary a person changed, on the next parse', async () => {
        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        const before = await (await t.as()).get('/api/v1/dictionary/skills')
        expect(before.body.items).toContainEqual({
            name: 'PostgreSQL',
            kind: 'technology',
            family: 'relational-db',
            keys: expect.arrayContaining([
                'postgres',
                'postgresql',
            ]),
        })
        const put = await (await t.as()).put('/api/v1/dictionary/skills').send({
            name: 'Dispatch tooling',
            kind: 'technology',
            aliases: [
                'dispatch tools',
            ],
        })
        expect(put.status).toBe(200)
        expect(put.body.keys).toEqual([
            'dispatchtooling',
            'dispatchtools',
        ])
        const { raw } = await announce(
            rawItem(uuidv7(), {
                text: `${POSTING}\nAfter the dictionary changed.`,
            }),
        )
        const parse = await finished(raw.id)
        const { vacancy } = (await (await t.as()).get(`/api/v1/parses/${parse.id}`)).body
        expect(vacancy.skills.at(-1)).toEqual({
            name: 'Dispatch tooling',
            canonical: 'Dispatch tooling',
            required: false,
            kind: 'technology',
            oneOf: null,
            family: null,
        })
        await t.db.execute(sql`delete from skill_terms where name = 'Dispatch tooling'`)
    })

    it('parses again what an older format made, taking the earlier answer without a model call', async () => {
        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        const { raw } = await announce(
            rawItem(uuidv7(), {
                text: `${POSTING}\nMade by format 1.`,
            }),
        )
        const first = await finished(raw.id)
        await t.db.execute(sql`update parses set format_version = 1 where id = ${first.id}`)
        const calls = t.llm.requests.length
        const res = await (await t.as()).post('/api/v1/parses/reparse-outdated').send({})
        expect(res.status).toBe(202)
        expect(res.body.queued).toBeGreaterThanOrEqual(1)
        const again = await finished(raw.id, 2)
        expect(again).toMatchObject({
            status: 'succeeded',
            reusedFrom: first.id,
        })
        expect(t.llm.requests.length).toBe(calls)
        expect((await (await t.as()).post('/api/v1/parses/reparse-outdated').send({})).body.queued).toBe(0)
    })

    it('gives the families of technologies to other services, with the service token only', async () => {
        expect((await t.http().get('/api/v1/internal/skill-families')).status).toBe(401)
        expect((await (await t.as()).get('/api/v1/internal/skill-families')).status).toBe(401)
        const res = await t.internal().get('/api/v1/internal/skill-families')
        expect(res.status).toBe(200)
        expect(res.body.families.length).toBeGreaterThanOrEqual(15)
        const family = (id: string) =>
            res.body.families.find((item: { id: string }) => item.id === id)?.terms as string[] | undefined
        expect(family('message-broker')).toEqual(
            expect.arrayContaining([
                'Kafka',
                'RabbitMQ',
                'Amazon SQS',
            ]),
        )
        expect(family('frontend-framework')).toEqual(
            expect.arrayContaining([
                'React',
                'Vue',
                'Angular',
            ]),
        )
        expect(family('python-web-framework')).toEqual(
            expect.arrayContaining([
                'Django',
                'FastAPI',
                'Flask',
            ]),
        )
    })

    it('says its versions, and parses a vacancy again on request only, through the catalog’s raw item (D-175)', async () => {
        expect((await t.http().get('/api/v1/internal/versions')).status).toBe(401)
        const versions = await t.internal().get('/api/v1/internal/versions')
        expect(versions.body).toEqual({
            promptVersion: 4,
            formatVersion: 4,
        })
        t.llm.answer(() => ({
            output: modelAnswer(),
        }))
        const { raw } = await announce(
            rawItem(uuidv7(), {
                text: `${POSTING}\nParsed again on request.`,
            }),
        )
        const first = await finished(raw.id)
        await t.db.execute(sql`update parses set prompt_version = 3 where id = ${first.id}`)
        const vacancyId = uuidv7()
        t.catalog.put(vacancyId, raw.id)
        const calls = t.llm.requests.length
        const res = await t.internal().post(`/api/v1/internal/vacancies/${vacancyId}/reparse`)
        expect(res.status).toBe(202)
        expect(res.body).toMatchObject({
            rawId: raw.id,
            attempt: 2,
            promptVersion: 4,
            formatVersion: 4,
        })
        // Under way: a second request is refused.
        expect((await t.internal().post(`/api/v1/internal/vacancies/${vacancyId}/reparse`)).status).toBe(409)
        const again = await finished(raw.id, 2)
        expect(again.status).toBe('succeeded')
        // The text was parsed with the same model before, but by prompt 3: the model is asked again.
        expect(t.llm.requests.length).toBe(calls + 1)
        expect((await t.internal().post(`/api/v1/internal/vacancies/${uuidv7()}/reparse`)).status).toBe(404)
    })
})
