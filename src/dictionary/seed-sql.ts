import { termRows } from './dictionary.js'
import { SEED_TERMS } from './seed.js'

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`

/**
 * The SQL of `drizzle/0001_seed_skills.sql`: one row per spelling of the seed
 * terms. A spelling claimed by two terms belongs to the first. The seed is
 * frozen with that migration (a unit test compares them): a new term is added
 * through the API, or by a new migration.
 */
export function seedSql(): string {
    const seen = new Set<string>()
    const values: string[] = []
    for (const term of SEED_TERMS)
        for (const row of termRows(term)) {
            if (seen.has(row.key)) continue
            seen.add(row.key)
            values.push(`    (${quote(row.key)}, ${quote(row.name)}, ${quote(row.kind)})`)
        }
    return `INSERT INTO "skill_terms" ("key", "name", "kind") VALUES\n${values.join(',\n')}\nON CONFLICT ("key") DO NOTHING;\n`
}
