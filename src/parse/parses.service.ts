import { Inject, Injectable } from '@nestjs/common'
import type { ConfigType } from '@nestjs/config'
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

    /**
     * Parses the newest revision of a raw item once more, with today's prompt
     * and model and a new model call. Not while a parse of it is under way.
     */
    async retry(rawId: string): Promise<Parse> {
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
                allowReuse: false,
            })
            await this.job.request(tx, parse.id)
            return parse
        })
        return toParse(row)
    }
}
