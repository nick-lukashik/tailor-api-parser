import { termRows } from './dictionary.js'
import { SEED_FAMILIES } from './families.js'

const quote = (value: string) => `'${value.replace(/'/g, "''")}'`

/**
 * The SQL of `drizzle/0004_seed_skill_families.sql`: the terms of the
 * families the dictionary lacks, with their spellings (a spelling the
 * dictionary has already keeps its term), then every family on its terms by
 * name. Frozen with that migration (a unit test compares them).
 */
export function familiesSql(): string {
    const seen = new Set<string>()
    const values: string[] = []
    for (const family of SEED_FAMILIES)
        for (const [name, ...aliases] of family.terms)
            for (const row of termRows({
                name,
                kind: 'technology',
                aliases,
            })) {
                if (seen.has(row.key)) continue
                seen.add(row.key)
                values.push(`    (${quote(row.key)}, ${quote(row.name)}, 'technology')`)
            }
    const updates = SEED_FAMILIES.map(
        family =>
            `UPDATE "skill_terms" SET "family" = ${quote(family.id)}, "updated_at" = now() WHERE "name" IN (${family.terms.map(([name]) => quote(name)).join(', ')});`,
    )
    return `INSERT INTO "skill_terms" ("key", "name", "kind") VALUES\n${values.join(',\n')}\nON CONFLICT ("key") DO NOTHING;\n--> statement-breakpoint\n${updates.join('\n--> statement-breakpoint\n')}\n`
}
