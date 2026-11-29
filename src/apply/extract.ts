import { z } from 'zod'
import { type ApplyField, type ApplyFieldType, type ApplyForm, applyForm } from '../vacancy/apply-form.js'
import { formFields } from './html.js'

/** What a reader of sources received, as `GET /internal/raw/:id` returns it. */
export type RawDocument = {
    kind: string
    url: string
    format: 'json' | 'html'
    body: string
    truncated: boolean
}

const optionalText = z.string().nullish()

const isYesNo = (options: string[]) =>
    options.length === 2
    && options.some(option => /^yes$/i.test(option.trim()))
    && options.some(option => /^no$/i.test(option.trim()))

const jsonOf = (document: RawDocument): unknown => {
    try {
        return JSON.parse(document.body)
    } catch {
        return undefined
    }
}

// Greenhouse: the job with `?questions=true`

const greenhouseQuestion = z.looseObject({
    label: optionalText,
    required: z.boolean().nullish(),
    fields: z
        .array(
            z.looseObject({
                name: z.string(),
                type: z.string(),
                values: z
                    .array(
                        z.looseObject({
                            label: z.unknown(),
                        }),
                    )
                    .nullish(),
            }),
        )
        .nullish(),
})

const greenhouseJobSchema = z.looseObject({
    questions: z.array(greenhouseQuestion).nullish(),
    location_questions: z.array(greenhouseQuestion).nullish(),
})

const GREENHOUSE_TYPES: Record<string, ApplyFieldType> = {
    input_text: 'text',
    textarea: 'textarea',
    input_file: 'file',
    multi_value_single_select: 'select',
    multi_value_multi_select: 'multiselect',
}

function greenhouseField(question: z.infer<typeof greenhouseQuestion>): ApplyField | undefined {
    const fields = (question.fields ?? []).filter(field => field.type !== 'input_hidden')
    // A file question also offers a text box to paste into: the file is the field.
    const field = fields.find(item => item.type === 'input_file') ?? fields[0]
    if (!field) return undefined
    const options = (field.values ?? []).map(value => String(value.label ?? '')).filter(Boolean)
    const type = GREENHOUSE_TYPES[field.type] ?? 'other'
    return {
        key: field.name,
        label: question.label ?? field.name,
        type: type === 'select' && isYesNo(options) ? 'boolean' : type,
        required: question.required === true,
        ...(options.length > 0
            ? {
                  options,
              }
            : {}),
    }
}

export function greenhouseFields(data: unknown): ApplyField[] {
    const job = greenhouseJobSchema.safeParse(data)
    if (!job.success) return []
    return [
        ...(job.data.questions ?? []),
        ...(job.data.location_questions ?? []),
    ]
        .map(greenhouseField)
        .filter(field => field !== undefined)
}

// Workable: `…/jobs/<shortcode>/form`

const workableChoice = z.looseObject({
    body: optionalText,
    label: optionalText,
    name: optionalText,
})

const workableFieldSchema = z.looseObject({
    id: z.union([
        z.string(),
        z.number(),
    ]),
    label: optionalText,
    type: optionalText,
    required: z.boolean().nullish(),
    /** A question with choices answered with one (true) or several. */
    singleAnswer: z.boolean().nullish(),
    choices: z.array(workableChoice).nullish(),
    options: z.array(workableChoice).nullish(),
})

const workableSections = z.array(
    z.looseObject({
        fields: z.array(workableFieldSchema),
    }),
)

/** Sections of fields, as a list or under `sections`, or the fields alone. */
const workableFormSchema = z.union([
    workableSections,
    z
        .looseObject({
            sections: workableSections,
        })
        .transform(form => form.sections),
    z
        .looseObject({
            fields: z.array(workableFieldSchema),
        })
        .transform(form => [
            form,
        ]),
])

const WORKABLE_TYPES: Record<string, ApplyFieldType> = {
    text: 'text',
    string: 'text',
    short_text: 'text',
    email: 'text',
    phone: 'text',
    date: 'text',
    number: 'text',
    url: 'text',
    paragraph: 'textarea',
    free_text: 'textarea',
    long_text: 'textarea',
    textarea: 'textarea',
    dropdown: 'select',
    select: 'select',
    radio: 'select',
    multiple: 'multiselect',
    checkbox: 'multiselect',
    boolean: 'boolean',
    yes_no: 'boolean',
    file: 'file',
    resume: 'file',
    avatar: 'file',
}

function workableField(field: z.infer<typeof workableFieldSchema>): ApplyField {
    const options = [
        ...(field.choices ?? []),
        ...(field.options ?? []),
    ]
        .map(choice => choice.body ?? choice.label ?? choice.name ?? '')
        .filter(Boolean)
    const raw = (field.type ?? '').toLowerCase()
    const mapped =
        raw === 'multiple_choice' ? (field.singleAnswer === false ? 'multiselect' : 'select') : WORKABLE_TYPES[raw]
    const key = String(field.id)
    return {
        key,
        label: field.label ?? key,
        type: mapped ?? 'other',
        required: field.required === true,
        ...(options.length > 0
            ? {
                  options,
              }
            : mapped === 'boolean'
              ? {
                    options: [
                        'Yes',
                        'No',
                    ],
                }
              : {}),
    }
}

export function workableFields(data: unknown): ApplyField[] {
    const form = workableFormSchema.safeParse(data)
    if (!form.success) return []
    return form.data.flatMap(section => section.fields).map(workableField)
}

// Any other page

/** A page's own apply form only when it takes a file (a CV): search and newsletter forms are not. */
export function pageFormFields(html: string): ApplyField[] | undefined {
    for (const [form] of html.matchAll(/<form\b[^>]*>[\s\S]*?<\/form\s*>/gi)) {
        const fields = formFields(form)
        if (fields.some(field => field.type === 'file')) return fields
    }
    return undefined
}

/**
 * The apply form of a raw item, from what its reader received: the questions
 * of Greenhouse, the apply page of Lever, the form of Workable, a page's own
 * form with a file field. Ashby has a form whose questions its public API
 * does not give: a form without fields. Null: nothing says there is a form
 * (a pasted text, a page without one).
 */
export function extractApplyForm(documents: RawDocument[], url: string | null): ApplyForm | null {
    const find = (kind: string) => documents.find(document => document.kind === kind)

    const greenhouse = find('greenhouse.job')
    if (greenhouse) return applyForm('greenhouse', url, greenhouseFields(jsonOf(greenhouse)))

    if (find('lever.posting')) {
        const page = find('lever.apply-page')
        return applyForm('lever', url ? `${url.replace(/\/+$/, '')}/apply` : null, page ? formFields(page.body) : [])
    }

    if (find('workable.job')) {
        const form = find('workable.form')
        return applyForm('workable', url, form ? workableFields(jsonOf(form)) : [])
    }

    if (find('ashby.job')) return applyForm('ashby', url ? `${url.replace(/\/+$/, '')}/application` : null, [])

    const page = find('page.html')
    if (page) {
        const fields = pageFormFields(page.body)
        if (fields) return applyForm('page', url, fields)
    }
    return null
}
