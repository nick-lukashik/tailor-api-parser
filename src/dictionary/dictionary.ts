import type { SkillKind } from '../vacancy/vacancy-format.js'
import { skillKey } from './skill-key.js'

export type Term = {
    name: string
    kind: SkillKind
}

/** The dictionary in memory: every spelling's key to its term. */
export class SkillDictionary {
    private readonly byKey = new Map<string, Term>()

    constructor(
        rows: {
            key: string
            name: string
            kind: string
        }[],
    ) {
        for (const row of rows)
            this.byKey.set(row.key, {
                name: row.name,
                kind: row.kind === 'keyword' ? 'keyword' : 'technology',
            })
    }

    /** The term a spelling stands for, if the dictionary knows it. */
    find(spelling: string): Term | undefined {
        return this.byKey.get(skillKey(spelling))
    }

    /** The dictionary's spelling, or the given one trimmed. */
    spell(spelling: string): string {
        return this.find(spelling)?.name ?? spelling.replace(/\s+/g, ' ').trim()
    }

    get size(): number {
        return this.byKey.size
    }
}

/** The rows of a term: its own key and one per alias. */
export function termRows(term: { name: string; kind: SkillKind; aliases?: string[] }) {
    const rows = new Map<
        string,
        {
            key: string
            name: string
            kind: SkillKind
        }
    >()
    for (const spelling of [
        term.name,
        ...(term.aliases ?? []),
    ]) {
        const key = skillKey(spelling)
        if (key)
            rows.set(key, {
                key,
                name: term.name,
                kind: term.kind,
            })
    }
    return [
        ...rows.values(),
    ]
}
