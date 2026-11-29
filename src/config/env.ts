import { z } from 'zod'
import {
    baseEnvSchema,
    defineEnv,
    metricsEnvSchema,
    postgresEnvSchema,
    rabbitEnvSchema,
} from '../common/config/define-env.js'

/** `token`: access tokens of id-api; `open`: no accounts, everyone is one local person. */
export const accessModes = [
    'token',
    'open',
] as const

/** Every variable this service reads. Nothing else touches process.env. */
export const envSchema = baseEnvSchema
    .extend(postgresEnvSchema.shape)
    .extend(rabbitEnvSchema.shape)
    .extend(metricsEnvSchema.shape)
    .extend({
        /** `open` is for local stands and e2e only: no token is asked for. Refused in production. */
        ACCESS_MODE: z.enum(accessModes).default('token'),
        /** Access tokens of id-api (JWKS, issuer, audience). */
        ID_JWKS_URL: z.url().default('http://id-api.prod.svc/.well-known/jwks.json'),
        TOKEN_ISSUER: z.url().default('https://id.nick-lukashik.com'),
        TOKEN_AUDIENCE: z.string().min(1).default('nick-lukashik'),
        /** tailor-api-sources: the raw item of an event is asked from it, with its INTERNAL_API_TOKEN. */
        SOURCES_URL: z.url().default('http://tailor-api-sources.prod.svc'),
        SOURCES_TOKEN: z.string().min(32, {
            error: 'at least 32 characters (the INTERNAL_API_TOKEN of tailor-api-sources)',
        }),
        /** tailor-api-catalog: which raw item a vacancy came from (its reparse, 5.7), with its INTERNAL_API_TOKEN. */
        CATALOG_URL: z.url().default('http://tailor-api-catalog.prod.svc'),
        CATALOG_TOKEN: z.string().min(32, {
            error: 'at least 32 characters (the INTERNAL_API_TOKEN of tailor-api-catalog)',
        }),
        /** The token other services call `/api/v1/internal/*` with (tailor-api-generator, tailor-api-catalog). */
        INTERNAL_API_TOKEN: z.string().min(32, {
            error: 'at least 32 characters',
        }),
        /** The platform model gateway (OpenAI-compatible) and this service's client key in it. */
        LLM_GATEWAY_URL: z.url().default('http://llm-gateway.prod.svc'),
        LLM_GATEWAY_KEY: z.string().min(32, {
            error: 'at least 32 characters (the client key of tailor-api-parser in llm-gateway)',
        }),
        /** The model that parses vacancies and its reasoning effort (`GET /api/v1/models` of the gateway). */
        LLM_PARSE_MODEL: z.string().min(1).max(100).default('claude-sonnet-5-5'),
        LLM_PARSE_EFFORT: z.string().min(1).max(20).default('low'),
    })
    .refine(value => !(value.ACCESS_MODE === 'open' && value.NODE_ENV === 'production'), {
        error: 'ACCESS_MODE=open is for local stands and tests only, never in production',
        path: [
            'ACCESS_MODE',
        ],
    })

export type Env = z.output<typeof envSchema>

export const env = defineEnv(envSchema)
