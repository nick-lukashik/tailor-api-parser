import { Inject, Injectable, Logger, type OnApplicationBootstrap, type OnModuleInit } from '@nestjs/common'
import type { Counter } from '@prometheus-io/client'
import { sql } from 'drizzle-orm'
import { fromDrizzle, type JobWithMetadata, PgBoss } from 'pg-boss'
import { z } from 'zod'
import { extractApplyForm } from '../apply/extract.js'
import { DB } from '../common/database/database.js'
import { PG_BOSS } from '../common/jobs/jobs.module.js'
import { enqueueEvent } from '../common/messaging/outbox.js'
import { OutboxRelay } from '../common/messaging/outbox-relay.js'
import { Metrics } from '../common/metrics/metrics.js'
import type { Db, ParseRow, Tx } from '../db/types.js'
import { DictionaryService } from '../dictionary/dictionary.service.js'
import { LlmGatewayClient } from '../llm/llm-gateway.client.js'
import { classifyJobError, LlmCallError, readCompletion } from '../llm/llm-gateway.js'
import { type RawItem, SourcesClient, SourcesError } from '../sources-client/sources.client.js'
import { type ModelVacancy, modelVacancySchema } from '../vacancy/vacancy-format.js'
import { PARSE_SYSTEM_PROMPT, parseUserMessage } from './parse.prompt.js'
import { vacancyParsedV1 } from './parser.events.js'
import { ParsesRepository } from './parses.repository.js'
import { toVacancy } from './postprocess.js'

export const PARSE_QUEUE = 'parser.parse'

/** Parses a pod runs at once; each mostly waits for the gateway. */
export const PARSE_CONCURRENCY = 6

/** How often a waiting parse asks the gateway about its job. */
const POLL_MS = 2_000

/**
 * How long one run of the job waits for the model before it lets the queue
 * start it again (it then picks up the same gateway job): below the queue's
 * expiry, so the wait ends in an orderly retry, not a kill.
 */
const WAIT_MS = 9 * 60_000
const EXPIRE_SECONDS = 10 * 60
/** Up to about 50 minutes of waiting in all: the gateway allows a call 16, plus its queue. */
const RETRY_LIMIT = 5

const payloadSchema = z.object({
    parseId: z.uuid(),
})

type Outcome = 'parsed' | 'reused' | 'failed' | 'retry' | 'skipped'

/** Thrown to hand the job back to the queue: the parse stays `running`. */
class Retry extends Error {
    constructor(readonly code: string) {
        super(code)
        this.name = 'Retry'
    }
}

const sleep = (ms: number, signal: AbortSignal) =>
    new Promise<void>(resolve => {
        const timer = setTimeout(resolve, ms)
        signal.addEventListener(
            'abort',
            () => {
                clearTimeout(timer)
                resolve()
            },
            {
                once: true,
            },
        )
    })

/**
 * `parser.parse { parseId }`: one parse from the raw text to the vacancy.
 * The raw item is asked from tailor-api-sources. One model call through the
 * gateway's jobs, with the JSON Schema of `modelVacancySchema` (or none, when
 * the same text was already parsed by the same prompt, format and model).
 * Then code: the quote check, the dictionary, `aiRequirements`, the apply
 * form. The result and `parser.vacancy.parsed.v1` are stored in one
 * transaction. A failure that a later try can fix goes back to the queue; any
 * other, and the last try, leaves the parse `failed` with a short code.
 */
@Injectable()
export class ParseJob implements OnModuleInit, OnApplicationBootstrap {
    private readonly logger = new Logger(ParseJob.name)
    private readonly outcomes: Counter<'outcome'>

    constructor(
        @Inject(PG_BOSS) private readonly boss: PgBoss,
        @Inject(DB) private readonly db: Db,
        private readonly repository: ParsesRepository,
        private readonly sources: SourcesClient,
        private readonly llm: LlmGatewayClient,
        private readonly dictionary: DictionaryService,
        private readonly relay: OutboxRelay,
        metrics: Metrics,
    ) {
        this.outcomes = metrics.counter({
            name: 'parser_parses_total',
            help: 'Parses by outcome: parsed (a model call), reused (an earlier answer), failed, retry, skipped.',
            labelNames: [
                'outcome',
            ],
        })
    }

    async onModuleInit() {
        await this.boss.createQueue(PARSE_QUEUE, {
            retryLimit: RETRY_LIMIT,
            retryDelay: 5,
            retryBackoff: true,
            retryDelayMax: 60,
            expireInSeconds: EXPIRE_SECONDS,
        })
    }

    async onApplicationBootstrap() {
        await this.boss.work(
            PARSE_QUEUE,
            {
                pollingIntervalSeconds: 1,
                localConcurrency: PARSE_CONCURRENCY,
                includeMetadata: true,
            },
            async ([job]) => {
                if (!job) return
                try {
                    this.outcomes.inc({
                        outcome: await this.run(job),
                    })
                } catch (error) {
                    this.outcomes.inc({
                        outcome: 'retry',
                    })
                    throw error
                }
            },
        )
    }

    /** Queues a parse, committed or rolled back with `tx`. */
    async request(tx: Tx, parseId: string) {
        await this.boss.send(
            PARSE_QUEUE,
            {
                parseId,
            },
            {
                db: fromDrizzle(tx, sql),
            },
        )
    }

    private async run(job: JobWithMetadata<unknown>): Promise<Outcome> {
        const payload = payloadSchema.safeParse(job.data)
        if (!payload.success) return 'skipped'
        const parse = await this.repository.start(payload.data.parseId)
        if (!parse) return 'skipped'
        const lastTry = job.retryCount >= job.retryLimit
        try {
            return await this.parse(parse, job.signal)
        } catch (error) {
            const code =
                error instanceof Retry || error instanceof LlmCallError || error instanceof SourcesError
                    ? error.code
                    : 'internal'
            const retryable =
                error instanceof Retry
                || (error instanceof LlmCallError && error.retryable)
                || (error instanceof SourcesError && error.retryable)
                || code === 'internal'
            if (retryable && !lastTry) {
                this.logger.warn(
                    {
                        parseId: parse.id,
                        code,
                        retryCount: job.retryCount,
                    },
                    'Parse goes back to the queue',
                )
                throw error
            }
            await this.repository.fail(parse.id, code === 'still_running' ? 'llm_timeout' : code)
            this.logger.warn(
                {
                    parseId: parse.id,
                    rawId: parse.rawId,
                    code,
                },
                'Parse failed',
            )
            return 'failed'
        }
    }

    private async parse(parse: ParseRow, signal: AbortSignal): Promise<Outcome> {
        const raw = await this.sources.raw(parse.rawId, signal)
        if (raw.revision !== parse.rawRevision || raw.textSha256 !== parse.textSha256) {
            // The text changed since the event: the newer revision has its own parse.
            await this.repository.fail(parse.id, 'superseded')
            return 'failed'
        }

        const reusable = parse.allowReuse ? await this.repository.findReusable(parse) : undefined
        if (reusable?.answer) {
            await this.finish(parse, raw, {
                answer: reusable.answer,
                reusedFrom: reusable.id,
            })
            return 'reused'
        }

        const completion = await this.answer(parse, raw, signal)
        await this.finish(parse, raw, {
            answer: completion.output,
            promptTokens: completion.promptTokens,
            completionTokens: completion.completionTokens,
        })
        return 'parsed'
    }

    /** The model's answer: a new gateway job, or the one this parse already has. */
    private async answer(parse: ParseRow, raw: RawItem, signal: AbortSignal) {
        let llmJobId = parse.llmJobId
        if (!llmJobId) {
            llmJobId = await this.llm.submit(
                {
                    model: parse.model,
                    reasoningEffort: parse.effort,
                    system: PARSE_SYSTEM_PROMPT,
                    user: parseUserMessage(raw.text, raw.url),
                    schema: modelVacancySchema,
                    schemaName: 'vacancy',
                    purpose: 'vacancy-parse',
                },
                signal,
            )
            await this.repository.setLlmJob(parse.id, llmJobId)
        }
        const deadline = Date.now() + WAIT_MS
        for (;;) {
            let job: Awaited<ReturnType<LlmGatewayClient['job']>>
            try {
                job = await this.llm.job(llmJobId, signal)
            } catch (error) {
                // The gateway forgot the job (its journal was purged): the next try asks again.
                if (error instanceof LlmCallError && error.code === 'llm_job_lost') {
                    await this.repository.setLlmJob(parse.id, null)
                    throw new Retry('llm_job_lost')
                }
                throw error
            }
            if (job.status === 'succeeded') return readCompletion<ModelVacancy>(job.result, modelVacancySchema)
            if (job.status === 'failed') {
                // A failed job is over: a retry needs a new one.
                await this.repository.setLlmJob(parse.id, null)
                throw classifyJobError(job.error)
            }
            if (signal.aborted || Date.now() > deadline) throw new Retry('still_running')
            await sleep(POLL_MS, signal)
        }
    }

    private async finish(
        parse: ParseRow,
        raw: RawItem,
        result: {
            answer: ModelVacancy
            reusedFrom?: string
            promptTokens?: number
            completionTokens?: number
        },
    ) {
        const { vacancy, report } = toVacancy(result.answer, {
            rawText: raw.text,
            promptVersion: parse.promptVersion,
            dictionary: await this.dictionary.dictionary(),
        })
        const applyForm = extractApplyForm(raw.documents, raw.url)
        const saved = await this.db.transaction(async tx => {
            const row = await this.repository.succeed(tx, parse.id, {
                answer: result.answer,
                vacancy,
                applyForm,
                report,
                url: raw.url,
                urlKey: raw.urlKey,
                reusedFrom: result.reusedFrom ?? null,
                promptTokens: result.promptTokens ?? null,
                completionTokens: result.completionTokens ?? null,
            })
            if (!row) return false
            await enqueueEvent(
                tx,
                vacancyParsedV1.create({
                    aggregateId: parse.rawId,
                    payload: {
                        parseId: parse.id,
                        rawId: parse.rawId,
                        rawRevision: parse.rawRevision,
                        source: {
                            ...parse.source,
                            url: raw.url,
                            urlKey: raw.urlKey,
                        },
                        versions: {
                            format: parse.formatVersion,
                            prompt: parse.promptVersion,
                            model: parse.model,
                        },
                        vacancy,
                        applyForm,
                        quoteCheck: report.requirements,
                    },
                }),
            )
            return true
        })
        if (saved) this.relay.kick()
        this.logger.log(
            {
                parseId: parse.id,
                rawId: parse.rawId,
                reused: result.reusedFrom !== undefined,
                requirements: report.requirements.kept,
                dropped: report.requirements.dropped.length,
                skills: report.skills.kept,
                formFields: applyForm?.fields.length ?? null,
            },
            'Vacancy parsed',
        )
    }
}
