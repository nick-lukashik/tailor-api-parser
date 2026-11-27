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
        /** Spellings the dictionary knows under another name: `from` (kept as `name`) → `to` (`canonical`). */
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

function normalizeSkills(
    skills: ModelVacancy['skills'],
    dictionary: SkillDictionary,
    report: ParseReport['skills'],
): VacancySkill[] {
    const byKey = new Map<string, VacancySkill>()
    for (const skill of skills) {
        const given = skill.name.replace(/\s+/g, ' ').trim()
        if (!given) continue
        const term = dictionary.find(given)
        const canonical = term?.name ?? given
        const kind = term?.kind ?? skill.kind
        const key = skillKey(canonical) || canonical.toLowerCase()
        if (canonical !== given)
            report.respelled.push({
                from: given,
                to: canonical,
            })
        if (kind !== skill.kind)
            report.rekinded.push({
                name: given,
                from: skill.kind,
                to: kind,
            })
        const existing = byKey.get(key)
        if (existing) {
            // Required once is required; the first spelling of the posting stays.
            existing.required = existing.required || skill.required
            report.merged.push(given)
            continue
        }
        byKey.set(key, {
            name: given,
            canonical,
            required: skill.required,
            kind,
            oneOf: groupLabel(skill.oneOf),
            family: term?.family ?? null,
        })
    }
    // A group of one is no choice: that skill is asked by itself.
    const sizes = new Map<string, number>()
    for (const skill of byKey.values()) if (skill.oneOf) sizes.set(skill.oneOf, (sizes.get(skill.oneOf) ?? 0) + 1)
    return [
        ...byKey.values(),
    ].map(skill =>
        skill.oneOf && (sizes.get(skill.oneOf) ?? 0) < 2
            ? {
                  ...skill,
                  oneOf: null,
              }
            : skill,
    )
}

/** A `oneOf` label as code compares it: lowercase words joined by hyphens; null for none. */
const groupLabel = (label: string | null): string | null =>
    label
        ?.toLowerCase()
        .replace(/[^\p{L}\p{N}]+/gu, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || null

/**
 * The model's answer into the vacancy of the single format: requirements whose
 * quote is not in the text are dropped, ids are made unique, skills, the
 * requirements' technologies and the primary technology get the dictionary's
 * spelling (and skills their kind and family, requirements the families of
 * their technologies), tags are lowercased, and `aiRequirements`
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
            technologies: unique(item.technologies),
        }
    })
    const withFamilies = requirementItems.map(item => ({
        ...item,
        families: item.technologies.flatMap(technology => {
            const family = dictionary.find(technology)?.family
            return family
                ? [
                      {
                          technology,
                          family,
                      },
                  ]
                : []
        }),
    }))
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
            requirementItems: withFamilies,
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
