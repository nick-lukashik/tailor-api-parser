import { Inject, Injectable } from '@nestjs/common'
import { asc, sql } from 'drizzle-orm'
import { DB } from '../common/database/database.js'
import { skillTerms } from '../db/schema.js'
import type { Db, SkillTermRow } from '../db/types.js'
import type { SkillKind } from '../vacancy/vacancy-format.js'

@Injectable()
export class DictionaryRepository {
    constructor(@Inject(DB) private readonly db: Db) {}

    all(): Promise<SkillTermRow[]> {
        return this.db.select().from(skillTerms).orderBy(asc(skillTerms.name), asc(skillTerms.key))
    }

    /** The spellings of a term, each pointing at it from now on. */
    async upsert(
        rows: {
            key: string
            name: string
            kind: SkillKind
        }[],
    ) {
        if (rows.length === 0) return
        await this.db
            .insert(skillTerms)
            .values(rows)
            .onConflictDoUpdate({
                target: skillTerms.key,
                set: {
                    name: sql`excluded.name`,
                    kind: sql`excluded.kind`,
                    updatedAt: new Date(),
                },
            })
    }
}
