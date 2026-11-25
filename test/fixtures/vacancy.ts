import { createHash } from 'node:crypto'
import type { ModelVacancy } from '../../src/vacancy/vacancy-format.js'
import type { RawStandIn } from '../stand-ins.js'

/** An invented posting and the answer a model could give for it. */
export const POSTING = `Senior Full-Stack Engineer
Example Labs
Remote, EU

Example Labs builds tools for logistics teams.

What you will do
- Build the order API in Node.js and Postgres
- Ship LLM features that summarise delivery issues for dispatchers

What we look for
- 5+ years of TypeScript in production
- Experience with K8s is a plus

Apply through the form on this page.`

export const sha256 = (text: string) => createHash('sha256').update(text, 'utf8').digest('hex')

export const rawItem = (id: string, overrides: Partial<RawStandIn> = {}): RawStandIn => ({
    id,
    revision: 1,
    url: null,
    urlKey: null,
    state: 'fetched',
    text: POSTING,
    textSha256: sha256(overrides.text ?? POSTING),
    documents: [],
    ...overrides,
})

export const modelAnswer = (overrides: Partial<ModelVacancy> = {}): ModelVacancy => ({
    kind: 'specific',
    kindReason: 'One role with concrete requirements.',
    title: 'Senior Full-Stack Engineer',
    company: 'Example Labs',
    companyDescription: 'Example Labs builds tools for logistics teams.',
    seniority: 'senior',
    language: 'en',
    role: 'fullstack',
    primaryTech: 'typescript',
    aiRole: false,
    aiRoleReason: 'LLM features are one part of a full-stack role.',
    location: 'Remote, EU',
    remote: 'remote',
    regions: [
        'EU',
    ],
    employmentType: null,
    salary: null,
    requirementItems: [
        {
            id: 'R1',
            text: 'Build the order API in Node.js and Postgres',
            importance: 'responsibility',
            categories: [
                'BE',
            ],
            technologies: [
                'Node.js',
                'Postgres',
            ],
            quote: 'Build the order API in Node.js and Postgres',
        },
        {
            id: 'R2',
            text: 'Ship LLM features that summarise delivery issues',
            importance: 'responsibility',
            categories: [
                'AI',
                'EE',
            ],
            technologies: [],
            quote: 'Ship LLM features that summarise delivery issues for dispatchers',
        },
        {
            id: 'R3',
            text: '5+ years of TypeScript in production',
            importance: 'must',
            categories: [
                'BE',
                'FE',
            ],
            technologies: [
                'TypeScript',
            ],
            quote: '5+ years of TypeScript in production',
        },
        {
            id: 'R4',
            text: 'Kubernetes experience',
            importance: 'preferred',
            categories: [
                'RE',
            ],
            technologies: [
                'K8s',
            ],
            quote: 'Experience with K8s is a plus',
        },
        {
            id: 'R5',
            text: 'A degree in computer science',
            importance: 'must',
            categories: [
                'OW',
            ],
            technologies: [],
            quote: 'A degree in computer science is required',
        },
    ],
    skills: [
        {
            name: 'Node.js',
            required: true,
            kind: 'technology',
            oneOf: null,
        },
        {
            name: 'Postgres',
            required: true,
            kind: 'technology',
            oneOf: null,
        },
        {
            name: 'TypeScript',
            required: true,
            kind: 'technology',
            oneOf: null,
        },
        {
            name: 'LLM',
            required: true,
            kind: 'technology',
            oneOf: null,
        },
        {
            name: 'K8s',
            required: false,
            kind: 'technology',
            oneOf: null,
        },
        {
            name: 'postgresql',
            required: false,
            kind: 'technology',
            oneOf: null,
        },
        {
            name: 'Dispatch tooling',
            required: false,
            kind: 'keyword',
            oneOf: null,
        },
    ],
    requirements: [
        '5+ years of TypeScript in production',
    ],
    responsibilities: [
        'Build the order API in Node.js and Postgres',
        'Ship LLM features that summarise delivery issues for dispatchers',
    ],
    niceToHave: [
        'Experience with K8s',
    ],
    tags: [
        'Logistics',
        'b2b',
        'logistics',
    ],
    applyChannels: [
        {
            kind: 'form',
            value: 'The form on the page',
        },
    ],
    summary: 'Example Labs is hiring a senior full-stack engineer to build its order API and LLM features.',
    warnings: [],
    ...overrides,
})
