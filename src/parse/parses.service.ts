import { Inject, Injectable } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
import { CatalogClient, CatalogError } from '../catalog-client/catalog.client.js'
import { DB } from '../common/database/database.js'
import { AppError, notFound } from '../common/http/app-error.js'
import { uuidv7 } from '../common/ids.js'
import { llmConfig } from '../config/config.js'
import type { Db, ParseRow } from '../db/types.js'
import { VACANCY_FORMAT_VERSION } from '../vacancy/vacancy-format.js'
import { ParseJob } from './parse.job.js'
import { PARSE_PROMPT_VERSION } from './parse.prompt.js'
import { ParsesRepository } from './parses.repository.js'
import type { Parse, ParseDetail, ParseStatus } from './parses.schemas.js'

export const toParse = (row: ParseRow): Parse => ({
    id: row.id,
    rawId: row.rawId,
    rawRevision: row.rawRevision,
    attempt: row.attempt,
    status: row.status as ParseStatus,
    failureCode: row.failureCode,
    formatVersion: row.formatVersion,
    promptVersion: row.promptVersion,
    model: row.model,
    effort: row.effort,
    reusedFrom: row.reusedFrom,
    requirements: row.report?.requirements.kept ?? null,
    quotesNotFound: row.report?.requirements.dropped.length ?? null,
    createdAt: row.createdAt.toISOString(),
    finishedAt: row.finishedAt?.toISOString() ?? null,
})

/** Parses as people see them: the state by raw item, one parse whole, and a retry. */
@Injectable()
export class ParsesService {
    constructor(
        @Inject(DB) private readonly db: Db,
        @Inject(llmConfig.KEY) private readonly config: ConfigType<typeof llmConfig>,
        private readonly repository: ParsesRepository,
        private readonly job: ParseJob,
        private readonly catalog: CatalogClient,
    ) {}

    async latest(rawIds: string[]) {
        return {
            items: (await this.repository.latestByRaw(rawIds)).map(toParse),
        }
    }

    async detail(id: string): Promise<ParseDetail> {
        const row = await this.repository.find(id)
        if (!row) throw notFound('Parse')
        const history = await this.repository.historyOfRaw(row.rawId)
        return {
            ...toParse(row),
            vacancy: row.vacancy,
            applyForm: row.applyForm,
            report: row.report,
            history: history.filter(other => other.id !== row.id).map(toParse),
        }
    }

    /**
     * Parses again, in one go, every raw item whose newest parse was made by an
     * older prompt or format: a new attempt each, that takes an earlier answer
     * of the same prompt and model when there is one (no model call), else asks
     * the model. Up to `limit` items per call.
     */
    async reparseOutdated(limit: number, withFailed = false) {
        const outdated = await this.repository.outdated(PARSE_PROMPT_VERSION, VACANCY_FORMAT_VERSION, limit, withFailed)
        const queued = await this.db.transaction(async tx => {
            const rows: ParseRow[] = []
            for (const latest of outdated) {
                const parse = await this.repository.insert(tx, {
                    id: uuidv7(),
                    rawId: latest.rawId,
                    rawRevision: latest.rawRevision,
                    attempt: latest.attempt + 1,
                    textSha256: latest.textSha256,
                    source: latest.source,
                    status: 'queued',
                    formatVersion: VACANCY_FORMAT_VERSION,
                    promptVersion: PARSE_PROMPT_VERSION,
                    model: latest.model,
                    effort: latest.effort,
                    allowReuse: true,
                })
                await this.job.request(tx, parse.id)
                rows.push(parse)
            }
            return rows
        })
        return {
            queued: queued.length,
            items: queued.map(toParse),
        }
    }

    /** The versions a parse made now records (D-175). */
    versions() {
        return {
            promptVersion: PARSE_PROMPT_VERSION,
            formatVersion: VACANCY_FORMAT_VERSION,
        }
    }

    /**
     * The vacancy's raw item (the catalog's card says which) parsed again with
     * today's prompt, format and model, on a person's request through the
     * gateway; nothing asks for it by itself (D-175). An earlier answer of the
     * same text and versions is taken without a model call. Not while a parse
     * of it is under way.
     */
    async reparseVacancy(vacancyId: string): Promise<Parse> {
        let rawId: string
        try {
            rawId = await this.catalog.rawIdOf(vacancyId)
        } catch (error) {
            if (error instanceof CatalogError && error.code === 'vacancy_not_found') throw notFound('Vacancy')
            if (error instanceof CatalogError)
                throw new AppError('UNAVAILABLE', 'tailor-api-catalog did not answer, retry later')
            throw error
        }
        return this.retry(rawId, true)
    }

    /**
     * Parses the newest revision of a raw item once more, with today's prompt
     * and model and a new model call (`allowReuse`: an earlier answer of the
     * same text and versions instead). Not while a parse of it is under way.
     */
    async retry(rawId: string, allowReuse = false): Promise<Parse> {
        const row = await this.db.transaction(async tx => {
            const [latest] = await this.repository.latestByRaw(
                [
                    rawId,
                ],
                tx,
            )
            if (!latest) throw notFound('Parse')
            if (latest.status === 'queued' || latest.status === 'running')
                throw new AppError('CONFLICT', 'This raw item is being parsed already')
            const parse = await this.repository.insert(tx, {
                id: uuidv7(),
                rawId,
                rawRevision: latest.rawRevision,
                attempt: latest.attempt + 1,
                textSha256: latest.textSha256,
                source: latest.source,
                status: 'queued',
                formatVersion: VACANCY_FORMAT_VERSION,
                promptVersion: PARSE_PROMPT_VERSION,
                model: this.config.model,
                effort: this.config.effort,
                allowReuse,
            })
            await this.job.request(tx, parse.id)
            return parse
        })
        return toParse(row)
    }
}
