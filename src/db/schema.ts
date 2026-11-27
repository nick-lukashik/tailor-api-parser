import { sql } from 'drizzle-orm'
import { boolean, check, index, integer, jsonb, pgTable, text, timestamp, uniqueIndex, uuid } from 'drizzle-orm/pg-core'
import type { ParseReport } from '../parse/postprocess.js'
import type { ApplyForm } from '../vacancy/apply-form.js'
import type { ModelVacancy, Vacancy } from '../vacancy/vacancy-format.js'

// Platform tables every service with events carries: outbox and inbox.
export { inbox, outbox } from '../common/messaging/outbox.schema.js'

/** Millisecond precision, so an ISO string from JSON round-trips exactly. */
const at = (name: string) =>
    timestamp(name, {
        withTimezone: true,
        precision: 3,
    })

/** What the event said about the raw item, kept for the `vacancy.parsed` event. */
export type ParseSource = {
    sourceId: string
    sourceKind: string
    addedBy: string | null
}

/**
 * One parse of one revision of a raw item: which prompt and model, the model's
 * answer as it came, the vacancy the code made of it and the report of its
 * checks. A retry is a new row (`attempt` + 1); rows are never rewritten once
 * they succeeded or failed.
 */
export const parses = pgTable(
    'parses',
    {
        /** UUID v7, made by the service. */
        id: uuid('id').primaryKey(),
        rawId: uuid('raw_id').notNull(),
        rawRevision: integer('raw_revision').notNull(),
        attempt: integer('attempt').notNull(),
        textSha256: text('text_sha256').notNull(),
        source: jsonb('source').$type<ParseSource>().notNull(),
        status: text('status').notNull(),
        /** Short code of a failure: `llm_provider_timeout`, `llm_invalid_output`, `raw_not_found`, `superseded`, … */
        failureCode: text('failure_code'),
        formatVersion: integer('format_version').notNull(),
        promptVersion: integer('prompt_version').notNull(),
        model: text('model').notNull(),
        effort: text('effort').notNull(),
        /** False for a retry the person asked for: the model is called even if this text was parsed before. */
        allowReuse: boolean('allow_reuse').notNull().default(true),
        /** The gateway's job, to pick the answer up after a restart instead of asking again. */
        llmJobId: text('llm_job_id'),
        /** The parse whose answer was taken instead of a model call: same text, prompt, format and model. */
        reusedFrom: uuid('reused_from'),
        /** The model's answer as it came. */
        answer: jsonb('answer').$type<ModelVacancy>(),
        vacancy: jsonb('vacancy').$type<Vacancy>(),
        applyForm: jsonb('apply_form').$type<ApplyForm>(),
        report: jsonb('report').$type<ParseReport>(),
        /** The link the text came from, as sources had it. */
        url: text('url'),
        urlKey: text('url_key'),
        promptTokens: integer('prompt_tokens'),
        completionTokens: integer('completion_tokens'),
        createdAt: at('created_at').notNull().defaultNow(),
        startedAt: at('started_at'),
        finishedAt: at('finished_at'),
    },
    t => [
        uniqueIndex('parses_raw_revision_attempt_idx').on(t.rawId, t.rawRevision, t.attempt),
        index('parses_reuse_idx').on(t.textSha256, t.promptVersion, t.formatVersion, t.model),
        check('parses_status', sql`${t.status} in ('queued', 'running', 'succeeded', 'failed')`),
    ],
)

/**
 * The dictionary of skill spellings: one row per spelling (`key`: lowercase,
 * letters, digits, `+`, `#`), pointing at the name a card shows and at what
 * the skill is and the family it belongs to. The spellings of one skill share `name`.
 */
export const skillTerms = pgTable(
    'skill_terms',
    {
        key: text('key').primaryKey(),
        name: text('name').notNull(),
        kind: text('kind').notNull(),
        /** The family of technologies doing the same job (`message-broker`), D-164; null for none. */
        family: text('family'),
        updatedAt: at('updated_at').notNull().defaultNow(),
    },
    t => [
        index('skill_terms_name_idx').on(t.name),
        check('skill_terms_kind', sql`${t.kind} in ('technology', 'keyword')`),
    ],
)
