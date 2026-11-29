import { Inject, Injectable } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
import { z } from 'zod'
import { sourcesConfig } from '../config/config.js'
import type { components } from '../contracts/sources.js'

/** One request to tailor-api-sources. */
export const SOURCES_TIMEOUT_MS = 8_000

/**
 * The fields of `GET /api/v1/internal/raw/:id` the parser reads, checked at
 * run time; the type is tailor-api-sources' own (`contracts/sources.openapi.json`).
 */
const rawItemSchema = z.looseObject({
    id: z.uuid(),
    revision: z.number().int(),
    url: z.string().nullable(),
    urlKey: z.string().nullable(),
    state: z.string(),
    text: z.string(),
    textSha256: z.string().nullable(),
    documents: z.array(
        z.object({
            kind: z.string(),
            url: z.string(),
            format: z.enum([
                'json',
                'html',
            ]),
            body: z.string(),
            truncated: z.boolean(),
        }),
    ),
})
export type RawItem = components['schemas']['RawItemFull']

/** tailor-api-sources could not give the raw item. `retryable`: it was down or slow, not a refusal. */
export class SourcesError extends Error {
    constructor(
        readonly code: string,
        readonly retryable: boolean,
    ) {
        super(`tailor-api-sources: ${code}`)
        this.name = 'SourcesError'
    }
}

/** Raw items are owned by tailor-api-sources and asked from it over HTTP, with its service token. */
@Injectable()
export class SourcesClient {
    constructor(@Inject(sourcesConfig.KEY) private readonly config: ConfigType<typeof sourcesConfig>) {}

    async raw(rawId: string, signal?: AbortSignal): Promise<RawItem> {
        const deadline = AbortSignal.timeout(SOURCES_TIMEOUT_MS)
        let response: Response
        let body: unknown
        try {
            response = await fetch(`${this.config.url}/api/v1/internal/raw/${encodeURIComponent(rawId)}`, {
                headers: {
                    authorization: `Bearer ${this.config.token}`,
                    accept: 'application/json',
                },
                signal: signal
                    ? AbortSignal.any([
                          deadline,
                          signal,
                      ])
                    : deadline,
            })
            body = await response.json().catch(() => undefined)
        } catch {
            throw new SourcesError(deadline.aborted ? 'sources_timeout' : 'sources_unreachable', true)
        }
        if (response.status === 404) throw new SourcesError('raw_not_found', false)
        if (!response.ok) throw new SourcesError(`sources_http_${response.status}`, response.status >= 500)
        if (!rawItemSchema.safeParse(body).success) throw new SourcesError('sources_bad_response', false)
        return body as RawItem
    }

    /** For readiness: sources answers its liveness probe. */
    async ping(): Promise<void> {
        const response = await fetch(`${this.config.url}/health/live`, {
            signal: AbortSignal.timeout(2_000),
        })
        if (!response.ok) throw new Error(`status ${response.status}`)
    }
}
