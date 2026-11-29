import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SkillDictionary, termRows } from './dictionary.js'
import { SEED_TERMS } from './seed.js'
import { seedSql } from './seed-sql.js'
import { skillKey } from './skill-key.js'

const seeded = () => new SkillDictionary(SEED_TERMS.flatMap(termRows).reverse())

describe('skillKey', () => {
    it.each([
        [
            'React.js',
            'reactjs',
        ],
        [
            ' Node JS ',
            'nodejs',
        ],
        [
            'C++',
            'c++',
        ],
        [
            'C#',
            'c#',
        ],
        [
            'CI/CD',
            'cicd',
        ],
    ])('%s → %s', (spelling, key) => {
        expect(skillKey(spelling)).toBe(key)
    })
})

describe('SkillDictionary', () => {
    it('finds a term by any of its spellings', () => {
        const dictionary = seeded()
        for (const spelling of [
            'Postgres',
            'postgresql',
            'PostgreSQL',
        ])
            expect(dictionary.find(spelling)).toEqual({
                name: 'PostgreSQL',
                kind: 'technology',
            })
        expect(dictionary.find('K8s')?.name).toBe('Kubernetes')
        expect(dictionary.find('Golang')?.name).toBe('Go')
        expect(dictionary.find('Distributed systems')?.kind).toBe('keyword')
    })

    it('keeps an unknown spelling, trimmed', () => {
        const dictionary = seeded()
        expect(dictionary.find('Braintrust')).toBeUndefined()
        expect(dictionary.spell('  Edge   Functions ')).toBe('Edge Functions')
    })
})

describe('the seed', () => {
    it('gives every spelling to one term only', () => {
        const owners = new Map<string, string>()
        const clashes: string[] = []
        for (const term of SEED_TERMS)
            for (const row of termRows(term)) {
                const owner = owners.get(row.key)
                if (owner && owner !== term.name) clashes.push(`${row.key}: ${owner} and ${term.name}`)
                owners.set(row.key, term.name)
            }
        expect(clashes).toEqual([])
    })

    it('is what the first migration inserts; later fixes are their own migrations', () => {
        const migration = readFileSync(new URL('../../drizzle/0001_seed_skills.sql', import.meta.url), 'utf8')
        expect(migration).toBe(seedSql())
    })
})
