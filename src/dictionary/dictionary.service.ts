import { Injectable } from '@nestjs/common'
import type { SkillKind } from '../vacancy/vacancy-format.js'
import { SkillDictionary, termRows } from './dictionary.js'
import { DictionaryRepository } from './dictionary.repository.js'

/** How long a pod keeps the dictionary it read; a change by `PUT` is seen by this pod at once. */
const CACHE_MS = 60_000

/** The dictionary of skill spellings: read for every parse (cached briefly), changed by a person. */
@Injectable()
export class DictionaryService {
    private cached?: {
        at: number
        dictionary: SkillDictionary
    }

    constructor(private readonly repository: DictionaryRepository) {}

    async dictionary(): Promise<SkillDictionary> {
        if (this.cached && Date.now() - this.cached.at < CACHE_MS) return this.cached.dictionary
        const dictionary = new SkillDictionary(await this.repository.all())
        this.cached = {
            at: Date.now(),
            dictionary,
        }
        return dictionary
    }

    /** The terms, each with every spelling that points at it. */
    async list() {
        const terms = new Map<
            string,
            {
                name: string
                kind: SkillKind
                family: string | null
                keys: string[]
            }
        >()
        for (const row of await this.repository.all()) {
            const term = terms.get(row.name) ?? {
                name: row.name,
                kind: row.kind as SkillKind,
                family: row.family,
                keys: [],
            }
            term.family ??= row.family
            term.keys.push(row.key)
            terms.set(row.name, term)
        }
        return {
            items: [
                ...terms.values(),
            ],
        }
    }

    /** Adds a term or changes it: its name, kind and spellings. Vacancies already parsed keep theirs until parsed again. */
    async put(term: { name: string; kind: SkillKind; aliases: string[]; family?: string | null }) {
        const rows = termRows(term)
        await this.repository.upsert(rows, term.family)
        this.cached = undefined
        const stored = (await this.repository.all()).find(row => row.key === rows[0]?.key)
        return {
            name: term.name,
            kind: term.kind,
            family: stored?.family ?? null,
            keys: rows.map(row => row.key),
        }
    }

    /** Every family of technologies with its terms, for tailor-api-generator (D-164). */
    async families() {
        return {
            families: (await this.dictionary()).families(),
        }
    }
}
