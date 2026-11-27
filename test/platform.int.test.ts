import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { HealthRegistry } from '../src/common/health/health.registry.js'
import { Metrics } from '../src/common/metrics/metrics.js'
import { startApp, type TestApp } from './harness.js'

describe('health, OpenAPI, metrics', () => {
    let t: TestApp

    beforeAll(async () => {
        t = await startApp()
    })
    afterAll(async () => {
        await t?.close()
    })

    it('live answers without checking dependencies', async () => {
        const res = await t.http().get('/health/live')
        expect(res.status).toBe(200)
        expect(res.headers['x-app-version']).toBe('test')
    })

    it('ready reports Postgres, RabbitMQ and tailor-api-sources', async () => {
        const res = await t.http().get('/health/ready')
        expect(res.status).toBe(200)
        expect(res.body.status).toBe('ok')
        expect(Object.keys(res.body.info).sort()).toEqual([
            'postgres',
            'rabbitmq',
            'sources',
        ])
    })

    it('ready answers 503 while a dependency is down', async () => {
        t.app.get(HealthRegistry).register('broken', async () => {
            throw new Error('connection refused')
        })
        const res = await t.http().get('/health/ready')
        expect(res.status).toBe(503)
        expect(res.body.status).toBe('error')
        expect(res.body.error.broken).toMatchObject({
            status: 'down',
        })
    })

    it('serves the OpenAPI document generated from the Zod schemas', async () => {
        const res = await t.http().get('/openapi.json')
        expect(res.status).toBe(200)
        // The committed openapi.json is the same document, but for the version of the build.
        const committed = JSON.parse(readFileSync(new URL('../openapi.json', import.meta.url), 'utf8'))
        expect({
            ...res.body,
            info: committed.info,
        }).toEqual(committed)
        expect(res.body.info.title).toBe('tailor-api-parser')
        expect(Object.keys(res.body.paths).sort()).toEqual([
            '/api/v1/dictionary/skills',
            '/api/v1/internal/skill-families',
            '/api/v1/internal/vacancies/{id}/reparse',
            '/api/v1/internal/versions',
            '/api/v1/me',
            '/api/v1/parses',
            '/api/v1/parses/reparse-outdated',
            '/api/v1/parses/retry',
            '/api/v1/parses/{id}',
        ])
        const { schemas } = res.body.components
        expect(schemas.Vacancy.required).toEqual(
            expect.arrayContaining([
                'formatVersion',
                'requirementItems',
                'aiRequirements',
            ]),
        )
        const { post } = res.body.paths['/api/v1/parses/retry']
        expect(post.requestBody.content['application/json'].schema).toEqual({
            $ref: '#/components/schemas/RetryParse',
        })
        expect(post.security).toEqual([
            {
                bearer: [],
            },
        ])
    })

    it('counts requests by route template', async () => {
        await t.http().get('/api/v1/parses/7')
        const scrape = await t.app.get(Metrics).scrape()
        expect(scrape).toMatch(
            /http_server_requests_total\{method="GET",route="\/api\/v1\/parses\/:id",status_class="4xx"/,
        )
    })

    it('answers unknown routes with the contract body', async () => {
        const res = await t.http().get('/api/v1/unknown')
        expect(res.status).toBe(404)
        expect(res.body.code).toBe('NOT_FOUND')
    })
})
