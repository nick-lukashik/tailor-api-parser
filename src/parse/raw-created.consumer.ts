import { Inject, Injectable, Logger, type OnApplicationBootstrap } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
import { DB } from '../common/database/database.js'
import { uuidv7 } from '../common/ids.js'
import type { Envelope } from '../common/messaging/event.js'
import { processOnce } from '../common/messaging/inbox.js'
import { PermanentError, RabbitMq } from '../common/messaging/rabbitmq.js'
import { defineQueue } from '../common/messaging/topology.js'
import { llmConfig } from '../config/config.js'
import type { Db } from '../db/types.js'
import { VACANCY_FORMAT_VERSION } from '../vacancy/vacancy-format.js'
import { ParseJob } from './parse.job.js'
import { PARSE_PROMPT_VERSION } from './parse.prompt.js'
import { rawCreatedV1, SOURCES_PRODUCER } from './parser.events.js'
import { ParsesRepository } from './parses.repository.js'

/** This service's queue for the raw items of tailor-api-sources. */
export const rawCreatedQueue = defineQueue('tailor-api-parser.raw-created', [
    {
        producer: SOURCES_PRODUCER,
        types: [
            rawCreatedV1.type,
        ],
    },
])

/**
 * `sources.raw.created.v1` → a queued parse of that revision and its job, with
 * the inbox row, in one transaction: a redelivered event changes nothing.
 * The model call itself is the job's work, never the consumer's.
 */
@Injectable()
export class RawCreatedConsumer implements OnApplicationBootstrap {
    private readonly logger = new Logger(RawCreatedConsumer.name)

    constructor(
        @Inject(DB) private readonly db: Db,
        @Inject(llmConfig.KEY) private readonly config: ConfigType<typeof llmConfig>,
        private readonly repository: ParsesRepository,
        private readonly job: ParseJob,
        private readonly rabbit: RabbitMq,
    ) {}

    async onApplicationBootstrap() {
        await this.rabbit.subscribe(rawCreatedQueue, async event => {
            await this.handle(event)
        })
    }

    async handle(envelope: Envelope): Promise<'processed' | 'duplicate'> {
        const parsed = rawCreatedV1.schema.safeParse(envelope)
        if (!parsed.success) throw new PermanentError('invalid payload')
        const { payload, eventId, type } = parsed.data
        const outcome = await processOnce(
            this.db,
            {
                consumer: rawCreatedQueue.name,
                eventId,
                type,
            },
            async tx => {
                const parse = await this.repository.insert(tx, {
                    id: uuidv7(),
                    rawId: payload.rawId,
                    rawRevision: payload.revision,
                    attempt: 1,
                    textSha256: payload.textSha256,
                    source: {
                        sourceId: payload.sourceId,
                        sourceKind: payload.sourceKind,
                        addedBy: payload.addedBy,
                    },
                    status: 'queued',
                    formatVersion: VACANCY_FORMAT_VERSION,
                    promptVersion: PARSE_PROMPT_VERSION,
                    model: this.config.model,
                    effort: this.config.effort,
                })
                await this.job.request(tx, parse.id)
            },
        )
        if (outcome === 'duplicate')
            this.logger.log(
                {
                    eventId,
                },
                'Duplicate event ignored',
            )
        return outcome
    }
}
