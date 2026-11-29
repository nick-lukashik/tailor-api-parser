import { describe, expect, it } from 'vitest'
import { leverApplyPage } from '../../test/fixtures/vacancy-sites.js'
import { formFields } from './html.js'

describe('apply form fields', () => {
    it('reads labels, required marks, radio groups, checkboxes and selects of a plain form', () => {
        expect(formFields(leverApplyPage)).toEqual([
            {
                key: 'resume',
                label: 'Resume/CV',
                type: 'file',
                required: true,
            },
            {
                key: 'name',
                label: 'Full name',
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
                key: 'urls[LinkedIn]',
                label: 'LinkedIn URL',
                type: 'text',
                required: false,
            },
            {
                key: 'cards[c1][field0]',
                label: 'Do you have experience with React Native?',
                type: 'select',
                required: true,
                options: [
                    'Yes',
                    'No',
                ],
            },
            {
                key: 'cards[c2][field0]',
                label: 'Which time zones can you cover?',
                type: 'multiselect',
                required: false,
                options: [
                    'Europe',
                    'Americas',
                ],
            },
            {
                key: 'comments',
                label: 'Additional information',
                type: 'textarea',
                required: false,
            },
            {
                key: 'eeo[gender]',
                label: 'Additional information',
                type: 'select',
                required: false,
                options: [
                    'Female',
                    'Male',
                    'Decline to self-identify',
                ],
            },
        ])
    })

    it('finds nothing without a form', () => {
        expect(formFields('<p>No form here <input name="q"></p>')).toEqual([])
    })
})
