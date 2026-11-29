import { Inject, Injectable } from '@nestjs/common'
import { and, desc, eq, inArray, isNotNull, sql } from 'drizzle-orm'
import { DB } from '../common/database/database.js'
import { parses } from '../db/schema.js'
import type { Db, NewParse, ParseRow, Tx } from '../db/types.js'

/** SQL of parse versions. */
@Injectable()
export class ParsesRepository {
    constructor(@Inject(DB) private readonly db: Db) {}

    async insert(tx: Tx, parse: NewParse): Promise<ParseRow> {
        const [row] = await tx.insert(parses).values(parse).returning()
        if (!row) throw new Error('parse was not created')
        return row
    }

    async find(id: string): Promise<ParseRow | undefined> {
        const [row] = await this.db.select().from(parses).where(eq(parses.id, id))
        return row
    }

    /** The newest parse of each raw item: the latest revision, then the latest attempt. */
    async latestByRaw(rawIds: string[], executor: Db | Tx = this.db): Promise<ParseRow[]> {
        if (rawIds.length === 0) return []
        const rows = await executor
            .select()
            .from(parses)
            .where(inArray(parses.rawId, rawIds))
            .orderBy(desc(parses.rawRevision), desc(parses.attempt))
        const seen = new Set<string>()
        return rows.filter(row => {
            if (seen.has(row.rawId)) return false
            seen.add(row.rawId)
            return true
        })
    }

    historyOfRaw(rawId: string): Promise<ParseRow[]> {
        return this.db
            .select()
            .from(parses)
            .where(eq(parses.rawId, rawId))
            .orderBy(desc(parses.rawRevision), desc(parses.attempt))
    }

    /** A finished parse of the same text by the same prompt, format and model: its answer can be taken as is. */
    async findReusable(parse: ParseRow): Promise<ParseRow | undefined> {
        const [row] = await this.db
            .select()
            .from(parses)
            .where(
                and(
                    eq(parses.textSha256, parse.textSha256),
                    eq(parses.promptVersion, parse.promptVersion),
                    eq(parses.formatVersion, parse.formatVersion),
                    eq(parses.model, parse.model),
                    eq(parses.status, 'succeeded'),
                    isNotNull(parses.answer),
                ),
            )
            .orderBy(desc(parses.id))
            .limit(1)
        return row
    }

    /** Marks the parse running, only while it is not finished; undefined when it already is. */
    async start(id: string): Promise<ParseRow | undefined> {
        const [row] = await this.db
            .update(parses)
            .set({
                status: 'running',
                startedAt: sql`coalesce(${parses.startedAt}, now())`,
            })
            .where(
                and(
                    eq(parses.id, id),
                    inArray(parses.status, [
                        'queued',
                        'running',
                    ]),
                ),
            )
            .returning()
        return row
    }

    async setLlmJob(id: string, llmJobId: string | null) {
        await this.db
            .update(parses)
            .set({
                llmJobId,
            })
            .where(eq(parses.id, id))
    }

    async succeed(
        tx: Tx,
        id: string,
        result: Pick<
            NewParse,
            | 'answer'
            | 'vacancy'
            | 'applyForm'
            | 'report'
            | 'url'
            | 'urlKey'
            | 'reusedFrom'
            | 'promptTokens'
            | 'completionTokens'
        >,
    ): Promise<ParseRow | undefined> {
        const [row] = await tx
            .update(parses)
            .set({
                ...result,
                status: 'succeeded',
                failureCode: null,
                finishedAt: new Date(),
            })
            .where(and(eq(parses.id, id), eq(parses.status, 'running')))
            .returning()
        return row
    }

    async fail(id: string, failureCode: string) {
        await this.db
            .update(parses)
            .set({
                status: 'failed',
                failureCode,
                finishedAt: new Date(),
            })
            .where(
                and(
                    eq(parses.id, id),
                    inArray(parses.status, [
                        'queued',
                        'running',
                    ]),
                ),
            )
    }
}
