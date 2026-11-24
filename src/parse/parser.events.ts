import { z } from 'zod'
import { defineEvent } from '../common/messaging/event.js'
import { applyFormSchema } from '../vacancy/apply-form.js'
import { vacancySchema } from '../vacancy/vacancy-format.js'

/** The producer name of this service's events: exchange `tailor-parser.events`. */
export const PARSER_PRODUCER = 'tailor-parser'

/** The producer whose `raw.created` this service consumes (tailor-api-sources). */
export const SOURCES_PRODUCER = 'tailor-sources'

/** The contract of tailor-api-sources: a raw item has a text to parse. */
export const rawCreatedV1 = defineEvent(
    'sources.raw.created.v1',
    SOURCES_PRODUCER,
    z.object({
        rawId: z.uuid(),
        revision: z.number().int().min(1),
        sourceId: z.uuid(),
        sourceKind: z.string(),
        addedBy: z.uuid().nullable(),
        textSha256: z.string(),
    }),
)

/**
 * Public contract: a raw item was parsed. The vacancy in the single format
 * travels whole (the catalog stores it), with the apply form apart and what
 * the quote check dropped.
 */
export const vacancyParsedV1 = defineEvent(
    'parser.vacancy.parsed.v1',
    PARSER_PRODUCER,
    z.object({
        parseId: z.uuid(),
        rawId: z.uuid(),
        rawRevision: z.number().int().min(1),
        source: z.object({
            sourceId: z.uuid(),
            sourceKind: z.string(),
            /** The person who added the raw item; null when a source found it on its own. */
            addedBy: z.uuid().nullable(),
            url: z.string().nullable(),
            urlKey: z.string().nullable(),
        }),
        versions: z.object({
            format: z.number().int(),
            prompt: z.number().int(),
            model: z.string(),
        }),
        vacancy: vacancySchema,
        applyForm: applyFormSchema.nullable(),
        quoteCheck: z.object({
            total: z.number().int(),
            kept: z.number().int(),
            dropped: z.array(
                z.object({
                    id: z.string(),
                    text: z.string(),
                    quote: z.string(),
                }),
            ),
        }),
    }),
)
