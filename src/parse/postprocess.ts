import type { SkillDictionary } from '../dictionary/dictionary.js'
import { skillKey } from '../dictionary/skill-key.js'
import {
    type ModelVacancy,
    type RequirementItem,
    VACANCY_FORMAT_VERSION,
    type Vacancy,
    type VacancySkill,
} from '../vacancy/vacancy-format.js'

/** What the code's checks did to the model's answer; stored with the parse and shown on the card. */
export type ParseReport = {
    requirements: {
        /** As the model returned them. */
        total: number
        /** Kept: the quote is in the text. */
        kept: number
        /** Dropped: the quote is not in the text. */
        dropped: {
            id: string
            text: string
            quote: string
        }[]
    }
    skills: {
        total: number
        kept: number
        /** Spellings changed to the dictionary's: `from` → `to`. */
        respelled: {
            from: string
            to: string
        }[]
        /** Kinds the dictionary decided against the model. */
        rekinded: {
            name: string
            from: string
            to: string
        }[]
        /** Names merged into one skill as spellings of the same thing. */
        merged: string[]
    }
}

/**
 * Text as the quote check compares it: case, spacing and the typographic
 * variants of quotes, dashes and bullets do not matter; every letter and digit
 * does.
 */
export const normalizeForQuote = (value: string) =>
    value
        .normalize('NFKC')
        .toLowerCase()
        .replace(/[‐-―−]/g, '-')
        .replace(/[“”«»"'‘’`´]/g, '')
        .replace(/…/g, '...')
        .replace(/[•·●◦⁃*]/g, ' ')
        .replace(/[\s ​﻿]+/g, ' ')
        .trim()

/** The rule of the format: a requirement whose quote is not in the posting is dropped. */
export function checkQuotes(items: RequirementItem[], rawText: string) {
    const text = normalizeForQuote(rawText)
    const kept: RequirementItem[] = []
    const dropped: RequirementItem[] = []
    for (const item of items) {
        const quote = normalizeForQuote(item.quote)
        if (quote && text.includes(quote)) kept.push(item)
        else dropped.push(item)
    }
    return {
        kept,
        dropped,
    }
}

const unique = (values: string[]) => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const value of values) {
        const clean = value.replace(/\s+/g, ' ').trim()
        const key = clean.toLowerCase()
        if (!clean || seen.has(key)) continue
        seen.add(key)
        out.push(clean)
    }
    return out
}

/** Dictionary spellings, each technology once (by its key). */
const spellAll = (names: string[], dictionary: SkillDictionary) => {
    const seen = new Set<string>()
    const out: string[] = []
    for (const name of names) {
        const spelled = dictionary.spell(name)
        const key = skillKey(spelled)
        if (!key || seen.has(key)) continue
        seen.add(key)
        out.push(spelled)
    }
    return out
}

function normalizeSkills(skills: VacancySkill[], dictionary: SkillDictionary, report: ParseReport['skills']) {
    const byKey = new Map<string, VacancySkill>()
    for (const skill of skills) {
        const given = skill.name.replace(/\s+/g, ' ').trim()
        if (!given) continue
        const term = dictionary.find(given)
        const name = term?.name ?? given
        const kind = term?.kind ?? skill.kind
        const key = skillKey(name) || name.toLowerCase()
        if (name !== given)
            report.respelled.push({
                from: given,
                to: name,
            })
        if (kind !== skill.kind)
            report.rekinded.push({
                name,
                from: skill.kind,
                to: kind,
            })
        const existing = byKey.get(key)
        if (existing) {
            // Required once is required.
            existing.required = existing.required || skill.required
            report.merged.push(given)
            continue
        }
        byKey.set(key, {
            name,
            required: skill.required,
            kind,
        })
    }
    return [
        ...byKey.values(),
    ]
}

/**
 * The model's answer into the vacancy of the single format: requirements whose
 * quote is not in the text are dropped, ids are made unique, skills, the
 * requirements' technologies and the primary technology get the dictionary's
 * spelling (and skills its kind), tags are lowercased, and `aiRequirements`
 * is counted from the kept requirements.
 */
export function toVacancy(
    answer: ModelVacancy,
    input: {
        rawText: string
        promptVersion: number
        dictionary: SkillDictionary
    },
): {
    vacancy: Vacancy
    report: ParseReport
} {
    const { dictionary } = input
    const { kept, dropped } = checkQuotes(answer.requirementItems, input.rawText)
    const ids = new Set<string>()
    const requirementItems = kept.map((item, index) => {
        let id = item.id.trim() || `R${index + 1}`
        while (ids.has(id)) id = `${id}-${index + 1}`
        ids.add(id)
        return {
            ...item,
            id,
            text: item.text.trim(),
            categories: [
                ...new Set(item.categories),
            ],
            technologies: spellAll(item.technologies, dictionary),
        }
    })
    const skillsReport: ParseReport['skills'] = {
        total: answer.skills.length,
        kept: 0,
        respelled: [],
        rekinded: [],
        merged: [],
    }
    const skills = normalizeSkills(answer.skills, dictionary, skillsReport)
    skillsReport.kept = skills.length

    return {
        vacancy: {
            formatVersion: VACANCY_FORMAT_VERSION,
            promptVersion: input.promptVersion,
            ...answer,
            primaryTech: answer.primaryTech?.trim() ? dictionary.spell(answer.primaryTech) : null,
            requirementItems,
            skills,
            requirements: unique(answer.requirements),
            responsibilities: unique(answer.responsibilities),
            niceToHave: unique(answer.niceToHave),
            tags: unique(answer.tags.map(tag => tag.toLowerCase())),
            regions: unique(answer.regions),
            warnings: unique(answer.warnings),
            aiRequirements: requirementItems.some(item => item.categories.includes('AI')),
        },
        report: {
            requirements: {
                total: answer.requirementItems.length,
                kept: kept.length,
                dropped: dropped.map(item => ({
                    id: item.id,
                    text: item.text,
                    quote: item.quote,
                })),
            },
            skills: skillsReport,
        },
    }
}
