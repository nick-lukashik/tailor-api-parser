import { describe, expect, it } from 'vitest'
import { greenhouseJob, leverApplyPage, plainJobPage, workableFormAnswer } from '../../test/fixtures/vacancy-sites.js'
import { extractApplyForm, type RawDocument } from './extract.js'

const document = (kind: string, body: unknown, format: RawDocument['format'] = 'json'): RawDocument => ({
    kind,
    url: 'https://example.com/source',
    format,
    body: typeof body === 'string' ? body : JSON.stringify(body),
    truncated: false,
})

describe('extractApplyForm', () => {
    it('reads the questions of a Greenhouse job', () => {
        const form = extractApplyForm(
            [
                document('greenhouse.job', greenhouseJob),
            ],
            'https://boards.greenhouse.io/examplelabs/jobs/4012345',
        )
        expect(form?.source).toBe('greenhouse')
        expect(form?.url).toBe('https://boards.greenhouse.io/examplelabs/jobs/4012345')
        expect(form?.fields.slice(0, 4)).toEqual([
            {
                key: 'first_name',
                label: 'First Name',
                type: 'text',
                required: true,
            },
            {
                key: 'last_name',
                label: 'Last Name',
                type: 'text',
                required: true,
            },
            {
                key: 'email',
                label: 'Email',
                type: 'text',
                required: true,
            },
            {
                key: 'resume',
                label: 'Resume/CV',
                type: 'file',
                required: true,
            },
        ])
        expect(form?.fields.find(field => field.key === 'question_30000002')).toMatchObject({
            type: 'boolean',
            options: [
                'Yes',
                'No',
            ],
        })
    })

    it('reads the apply page of Lever, and gives a form without fields when the page was not read', () => {
        const posting = document('lever.posting', {})
        const form = extractApplyForm(
            [
                posting,
                document('lever.apply-page', leverApplyPage, 'html'),
            ],
            'https://jobs.lever.co/examplelabs/0b9e5c4e-1111-4a2b-9c3d-000000000001/',
        )
        expect(form?.url).toBe('https://jobs.lever.co/examplelabs/0b9e5c4e-1111-4a2b-9c3d-000000000001/apply')
        expect(form?.fields[0]).toMatchObject({
            key: 'resume',
            type: 'file',
        })
        expect(
            extractApplyForm(
                [
                    posting,
                ],
                null,
            ),
        ).toEqual({
            source: 'lever',
            url: null,
            fields: [],
        })
    })

    it('reads the form of Workable', () => {
        const form = extractApplyForm(
            [
                document('workable.job', {}),
                document('workable.form', workableFormAnswer),
            ],
            'https://apply.workable.com/examplelabs/j/ABC123DEF4',
        )
        expect(form?.source).toBe('workable')
        expect(form?.fields.length).toBeGreaterThan(2)
    })

    it('knows that Ashby has a form whose questions its API does not give', () => {
        expect(
            extractApplyForm(
                [
                    document('ashby.job', {}),
                ],
                'https://jobs.ashbyhq.com/examplelabs/2f1c8a52-1111-4a2b-9c3d-000000000002',
            ),
        ).toEqual({
            source: 'ashby',
            url: 'https://jobs.ashbyhq.com/examplelabs/2f1c8a52-1111-4a2b-9c3d-000000000002/application',
            fields: [],
        })
    })

    it('takes a form of the page only when it asks for a file', () => {
        const withCv = '<form><label for="n">Name</label><input id="n" name="name"><input type="file" name="cv"></form>'
        expect(
            extractApplyForm(
                [
                    document('page.html', withCv, 'html'),
                ],
                'https://example.com/jobs/1',
            ),
        ).toMatchObject({
            source: 'page',
            fields: [
                {
                    key: 'name',
                    label: 'Name',
                },
                {
                    key: 'cv',
                    type: 'file',
                },
            ],
        })
        expect(
            extractApplyForm(
                [
                    document('page.html', plainJobPage, 'html'),
                ],
                'https://example.com/jobs/2',
            ),
        ).toBeNull()
    })

    it('is null for a pasted text and survives a document that is not JSON', () => {
        expect(extractApplyForm([], null)).toBeNull()
        expect(
            extractApplyForm(
                [
                    document('greenhouse.job', '{oops'),
                ],
                null,
            ),
        ).toEqual({
            source: 'greenhouse',
            url: null,
            fields: [],
        })
    })
})
