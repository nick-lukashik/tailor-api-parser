import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { SkillDictionary, termRows } from './dictionary.js'
import { SEED_FAMILIES } from './families.js'
import { familiesSql } from './families-sql.js'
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
                family: null,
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

describe('the families (D-164)', () => {
    it('are at least 15, each with two terms or more, no term in two families', () => {
        expect(SEED_FAMILIES.length).toBeGreaterThanOrEqual(15)
        const owners = new Map<string, string>()
        for (const family of SEED_FAMILIES) {
            expect(family.terms.length).toBeGreaterThanOrEqual(2)
            for (const [name] of family.terms) {
                expect(owners.get(skillKey(name))).toBeUndefined()
                owners.set(skillKey(name), family.id)
            }
        }
    })

    it('name the terms of the seed by their names, so the migration finds them', () => {
        const seed = new Map(
            SEED_TERMS.flatMap(termRows).map(row => [
                row.key,
                row.name,
            ]),
        )
        for (const family of SEED_FAMILIES)
            for (const [name] of family.terms) {
                const known = seed.get(skillKey(name))
                if (known) expect(known).toBe(name)
            }
    })

    it('are what their migration writes', () => {
        const migration = readFileSync(new URL('../../drizzle/0004_seed_skill_families.sql', import.meta.url), 'utf8')
        expect(migration).toBe(familiesSql())
    })

    it('lists each family with its terms', () => {
        const dictionary = new SkillDictionary([
            {
                key: 'kafka',
                name: 'Kafka',
                kind: 'technology',
                family: 'message-broker',
            },
            {
                key: 'rabbitmq',
                name: 'RabbitMQ',
                kind: 'technology',
                family: 'message-broker',
            },
            {
                key: 'rabbit',
                name: 'RabbitMQ',
                kind: 'technology',
                family: 'message-broker',
            },
            {
                key: 'python',
                name: 'Python',
                kind: 'technology',
                family: null,
            },
        ])
        expect(dictionary.find('Rabbit')?.family).toBe('message-broker')
        expect(dictionary.families()).toEqual([
            {
                id: 'message-broker',
                terms: [
                    'Kafka',
                    'RabbitMQ',
                ],
            },
        ])
    })
})
