import { Inject, Injectable } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
import { z } from 'zod'
import { catalogConfig } from '../config/config.js'
import type { components } from '../contracts/catalog.js'

/** One request to tailor-api-catalog. */
export const CATALOG_TIMEOUT_MS = 8_000

/** The field of the catalog's card the parser reads: the raw item its current version was parsed from. */
const cardFieldsSchema = z.looseObject({
    source: z.looseObject({
        rawId: z.uuid(),
    }),
})
type VacancyCard = components['schemas']['VacancyCard']

/** tailor-api-catalog could not give the card. `retryable`: it was down or slow, not a refusal. */
export class CatalogError extends Error {
    constructor(
        readonly code: string,
        readonly retryable: boolean,
    ) {
        super(`tailor-api-catalog: ${code}`)
        this.name = 'CatalogError'
    }
}

/** Vacancies are owned by tailor-api-catalog; the parser asks it which raw item a vacancy came from (5.7). */
@Injectable()
export class CatalogClient {
    constructor(@Inject(catalogConfig.KEY) private readonly config: ConfigType<typeof catalogConfig>) {}

    async rawIdOf(vacancyId: string, signal?: AbortSignal): Promise<string> {
        const deadline = AbortSignal.timeout(CATALOG_TIMEOUT_MS)
        let response: Response
        let body: unknown
        try {
            response = await fetch(`${this.config.url}/api/v1/internal/vacancies/${encodeURIComponent(vacancyId)}`, {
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
            throw new CatalogError(deadline.aborted ? 'catalog_timeout' : 'catalog_unreachable', true)
        }
        if (response.status === 404) throw new CatalogError('vacancy_not_found', false)
        if (!response.ok) throw new CatalogError(`catalog_http_${response.status}`, response.status >= 500)
        if (!cardFieldsSchema.safeParse(body).success) throw new CatalogError('catalog_bad_response', false)
        return (body as VacancyCard).source.rawId
    }
}
