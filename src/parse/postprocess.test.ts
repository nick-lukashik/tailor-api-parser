import { describe, expect, it } from 'vitest'
import { modelAnswer, POSTING } from '../../test/fixtures/vacancy.js'
import { SkillDictionary, termRows } from '../dictionary/dictionary.js'
import { SEED_TERMS } from '../dictionary/seed.js'
import type { RequirementItem } from '../vacancy/vacancy-format.js'
import { vacancySchema } from '../vacancy/vacancy-format.js'
import { checkQuotes, normalizeForQuote, toVacancy } from './postprocess.js'

const dictionary = new SkillDictionary(SEED_TERMS.flatMap(termRows).reverse())

const item = (quote: string, overrides: Partial<RequirementItem> = {}): RequirementItem => ({
    id: 'R1',
    text: 'A requirement',
    importance: 'must',
    categories: [
        'BE',
    ],
    technologies: [],
    quote,
    ...overrides,
})

describe('checkQuotes', () => {
    const text = 'We’re looking for 5+ years of “production”  Node.js — and a calm on-call.\n• Own the billing service'

    it.each([
        [
            'the exact words',
            '5+ years of “production”  Node.js',
        ],
        [
            'other case, spacing and quote marks',
            'we\'re looking for 5+ YEARS of "production" node.js',
        ],
        [
            'a hyphen for a dash',
            'Node.js - and a calm on-call',
        ],
        [
            'a line without its bullet',
            'Own the billing service',
        ],
    ])('keeps a requirement quoted with %s', (_, quote) => {
        expect(
            checkQuotes(
                [
                    item(quote),
                ],
                text,
            ).kept,
        ).toHaveLength(1)
    })

    it.each([
        [
            'words that are not there',
            '7+ years of production Node.js',
        ],
        [
            'a paraphrase',
            'five years of Node.js in production',
        ],
        [
            'nothing',
            '   ',
        ],
    ])('drops a requirement quoted with %s', (_, quote) => {
        expect(
            checkQuotes(
                [
                    item(quote),
                ],
                text,
            ).dropped,
        ).toHaveLength(1)
    })

    it('normalizes without touching letters and digits', () => {
        expect(normalizeForQuote('  “Node.js” —  5+ years… ')).toBe('node.js - 5+ years...')
    })
})

describe('toVacancy', () => {
    const run = (overrides = {}) =>
        toVacancy(modelAnswer(overrides), {
            rawText: POSTING,
            promptVersion: 4,
            dictionary,
        })

    it('makes a vacancy of the single format', () => {
        const { vacancy } = run()
        expect(vacancySchema.safeParse(vacancy).success).toBe(true)
        expect(vacancy.formatVersion).toBe(4)
        expect(vacancy.promptVersion).toBe(4)
    })

    it('counts aiRequirements from the requirements that were kept', () => {
        expect(run().vacancy.aiRequirements).toBe(true)
        const withoutAi = run({
            requirementItems: modelAnswer().requirementItems.filter(entry => !entry.categories.includes('AI')),
        })
        expect(withoutAi.vacancy.aiRequirements).toBe(false)
        // An AI requirement whose quote is not in the text does not count.
        const invented = run({
            requirementItems: [
                item('Build agents with LangGraph', {
                    categories: [
                        'AI',
                    ],
                }),
            ],
        })
        expect(invented.vacancy.aiRequirements).toBe(false)
        expect(invented.report.requirements).toMatchObject({
            total: 1,
            kept: 0,
        })
    })

    it('gives repeated requirement ids a suffix, and an empty one a number', () => {
        const { vacancy } = run({
            requirementItems: [
                item('Build the order API in Node.js and Postgres'),
                item('5+ years of TypeScript in production'),
                item('Experience with K8s is a plus', {
                    id: ' ',
                }),
            ],
        })
        expect(vacancy.requirementItems.map(entry => entry.id)).toEqual([
            'R1',
            'R1-2',
            'R3',
        ])
    })

    it("keeps the posting's spelling, adds the dictionary's name, merges spellings and lets the dictionary decide the kind", () => {
        const { vacancy, report } = run({
            skills: [
                {
                    name: 'ReactJS',
                    required: false,
                    kind: 'keyword',
                    oneOf: null,
                },
                {
                    name: 'react',
                    required: true,
                    kind: 'technology',
                    oneOf: null,
                },
                {
                    name: 'Braintrust',
                    required: false,
                    kind: 'technology',
                    oneOf: null,
                },
                {
                    name: 'Calm on-call',
                    required: false,
                    kind: 'keyword',
                    oneOf: null,
                },
            ],
            primaryTech: 'golang',
        })
        expect(vacancy.skills).toEqual([
            {
                name: 'ReactJS',
                canonical: 'React',
                required: true,
                kind: 'technology',
                oneOf: null,
                family: null,
            },
            {
                name: 'Braintrust',
                canonical: 'Braintrust',
                required: false,
                kind: 'technology',
                oneOf: null,
                family: null,
            },
            {
                name: 'Calm on-call',
                canonical: 'Calm on-call',
                required: false,
                kind: 'keyword',
                oneOf: null,
                family: null,
            },
        ])
        expect(vacancy.primaryTech).toBe('Go')
        expect(report.skills).toEqual({
            total: 4,
            kept: 3,
            respelled: [
                {
                    from: 'ReactJS',
                    to: 'React',
                },
                {
                    from: 'react',
                    to: 'React',
                },
            ],
            rekinded: [
                {
                    name: 'ReactJS',
                    from: 'keyword',
                    to: 'technology',
                },
            ],
            merged: [
                'react',
            ],
        })
    })

    it('lowercases and deduplicates tags, and keeps an empty primary technology null', () => {
        const { vacancy } = run({
            tags: [
                'FinTech',
                'fintech ',
                'B2B',
            ],
            primaryTech: ' ',
        })
        expect(vacancy.tags).toEqual([
            'fintech',
            'b2b',
        ])
        expect(vacancy.primaryTech).toBeNull()
    })

    it('keeps alternative skills as one group and drops a group of one', () => {
        const { vacancy } = run({
            skills: [
                {
                    name: 'Kafka',
                    required: true,
                    kind: 'technology',
                    oneOf: 'Queue',
                },
                {
                    name: 'RabbitMQ',
                    required: true,
                    kind: 'technology',
                    oneOf: 'queue ',
                },
                {
                    name: 'AWS',
                    required: true,
                    kind: 'technology',
                    oneOf: 'cloud',
                },
            ],
        })
        expect(
            vacancy.skills.map(skill => [
                skill.name,
                skill.oneOf,
            ]),
        ).toEqual([
            [
                'Kafka',
                'queue',
            ],
            [
                'RabbitMQ',
                'queue',
            ],
            [
                'AWS',
                null,
            ],
        ])
    })

    it('gives a skill and a requirement technology the family of the dictionary (D-164)', () => {
        const families = new SkillDictionary([
            ...SEED_TERMS.flatMap(termRows),
            {
                key: 'kafka',
                name: 'Kafka',
                kind: 'technology',
                family: 'message-broker',
            },
        ])
        const { vacancy } = toVacancy(
            modelAnswer({
                requirementItems: [
                    item('Experience with K8s is a plus', {
                        technologies: [
                            'kafka',
                            'Node.js',
                        ],
                    }),
                ],
                skills: [
                    {
                        name: 'Kafka',
                        required: true,
                        kind: 'technology',
                        oneOf: null,
                    },
                ],
            }),
            {
                rawText: POSTING,
                promptVersion: 4,
                dictionary: families,
            },
        )
        expect(vacancy.skills[0]?.family).toBe('message-broker')
        expect(vacancy.requirementItems[0]?.families).toEqual([
            {
                technology: 'kafka',
                family: 'message-broker',
            },
        ])
    })
})
