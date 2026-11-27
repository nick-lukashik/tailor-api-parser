import { randomUUID } from 'node:crypto'
import { createServer, type IncomingMessage, type Server } from 'node:http'

const listen = async (server: Server) => {
    await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve))
    const address = server.address()
    if (!address || typeof address === 'string') throw new Error('no address')
    return `http://127.0.0.1:${address.port}`
}

const close = (server: Server) =>
    new Promise<void>(resolve => {
        server.closeAllConnections()
        server.close(() => resolve())
    })

const bodyOf = async (request: IncomingMessage) => {
    const chunks: Buffer[] = []
    for await (const chunk of request) chunks.push(chunk as Buffer)
    return Buffer.concat(chunks).toString('utf8')
}

export const SOURCES_TEST_TOKEN = 'test-sources-token-0123456789abcdef'

export type RawStandIn = {
    id: string
    revision: number
    url: string | null
    urlKey: string | null
    state: string
    text: string
    textSha256: string | null
    documents: {
        kind: string
        url: string
        format: 'json' | 'html'
        body: string
        truncated: boolean
    }[]
}

/** A stand-in for tailor-api-sources: the raw items the test put there, behind the service token. */
export async function startSources() {
    const items = new Map<string, RawStandIn>()
    let down = false
    const server = createServer((request, response) => {
        response.setHeader('content-type', 'application/json')
        if (request.url === '/health/live') {
            response.end('{}')
            return
        }
        if (down) {
            response.statusCode = 503
            response.end('{}')
            return
        }
        if (request.headers.authorization !== `Bearer ${SOURCES_TEST_TOKEN}`) {
            response.statusCode = 401
            response.end('{}')
            return
        }
        const id = /^\/api\/v1\/internal\/raw\/([^/?]+)$/.exec(request.url ?? '')?.[1]
        const item = id ? items.get(id) : undefined
        if (!item) {
            response.statusCode = 404
            response.end('{}')
            return
        }
        response.end(JSON.stringify(item))
    })
    const url = await listen(server)
    return {
        url,
        put: (item: RawStandIn) => items.set(item.id, item),
        setDown: (value: boolean) => {
            down = value
        },
        close: () => close(server),
    }
}

export const CATALOG_TEST_TOKEN = 'test-catalog-token-0123456789abcdef'

/** A stand-in for tailor-api-catalog's internal card: `put(vacancyId, rawId)` says which raw item a vacancy came from. */
export async function startCatalog() {
    const vacancies = new Map<string, string>()
    const server = createServer((request, response) => {
        response.setHeader('content-type', 'application/json')
        if (request.headers.authorization !== `Bearer ${CATALOG_TEST_TOKEN}`) {
            response.statusCode = 401
            response.end('{}')
            return
        }
        const id = /^\/api\/v1\/internal\/vacancies\/([^/?]+)$/.exec(request.url ?? '')?.[1]
        const rawId = id ? vacancies.get(id) : undefined
        if (!id || !rawId) {
            response.statusCode = 404
            response.end('{}')
            return
        }
        response.end(
            JSON.stringify({
                vacancy: {
                    id,
                },
                source: {
                    rawId,
                },
            }),
        )
    })
    return listen(server).then(url => ({
        url,
        put: (vacancyId: string, rawId: string) => vacancies.set(vacancyId, rawId),
        close: () => close(server),
    }))
}

export const LLM_TEST_KEY = 'test-llm-key-0123456789abcdef-0123456789'

type ChatRequest = {
    model: string
    reasoning_effort?: string
    messages: {
        role: string
        content: string
    }[]
    response_format: {
        type: string
        json_schema: {
            name: string
            schema: Record<string, unknown>
        }
    }
    metadata?: Record<string, string>
}

type Reply =
    | {
          output: unknown
      }
    | {
          error: {
              code: string
              retryable: boolean
          }
      }
    | 'pending'

/**
 * A stand-in for the model gateway's jobs: `POST /api/v1/jobs` stores the
 * request and answers 202, `GET /api/v1/jobs/:id` answers what `reply` says
 * for that request right now.
 */
export async function startLlmGateway() {
    const jobs = new Map<string, ChatRequest>()
    const requests: ChatRequest[] = []
    let reply: (request: ChatRequest) => Reply = () => 'pending'
    const server = createServer(async (request, response) => {
        response.setHeader('content-type', 'application/json')
        if (request.headers.authorization !== `Bearer ${LLM_TEST_KEY}`) {
            response.statusCode = 401
            response.end(
                JSON.stringify({
                    error: {
                        code: 'invalid_api_key',
                    },
                }),
            )
            return
        }
        if (request.method === 'POST' && request.url === '/api/v1/jobs') {
            const chat = JSON.parse(await bodyOf(request)) as ChatRequest
            const id = randomUUID()
            jobs.set(id, chat)
            requests.push(chat)
            response.statusCode = 202
            response.end(
                JSON.stringify({
                    id,
                    object: 'job',
                    status: 'queued',
                    created_at: new Date().toISOString(),
                }),
            )
            return
        }
        const id = /^\/api\/v1\/jobs\/([^/?]+)$/.exec(request.url ?? '')?.[1]
        const chat = id ? jobs.get(id) : undefined
        if (request.method !== 'GET' || !id || !chat) {
            response.statusCode = 404
            response.end(
                JSON.stringify({
                    code: 'NOT_FOUND',
                    message: 'Job not found',
                }),
            )
            return
        }
        const answer = reply(chat)
        const base = {
            id,
            object: 'job',
            created_at: new Date().toISOString(),
            started_at: null,
            finished_at: null,
            result: null,
            error: null,
        }
        if (answer === 'pending') {
            response.end(
                JSON.stringify({
                    ...base,
                    status: 'running',
                }),
            )
            return
        }
        if ('error' in answer) {
            response.end(
                JSON.stringify({
                    ...base,
                    status: 'failed',
                    error: {
                        error: {
                            message: 'The provider said something long',
                            type: answer.error.code,
                            code: answer.error.code,
                            param: null,
                            retryable: answer.error.retryable,
                            resets_at: null,
                        },
                    },
                }),
            )
            return
        }
        response.end(
            JSON.stringify({
                ...base,
                status: 'succeeded',
                result: {
                    id: `chatcmpl-${id}`,
                    object: 'chat.completion',
                    model: chat.model,
                    choices: [
                        {
                            index: 0,
                            message: {
                                role: 'assistant',
                                content:
                                    typeof answer.output === 'string' ? answer.output : JSON.stringify(answer.output),
                            },
                            finish_reason: 'stop',
                        },
                    ],
                    usage: {
                        prompt_tokens: 1200,
                        completion_tokens: 800,
                        total_tokens: 2000,
                    },
                },
            }),
        )
    })
    const url = await listen(server)
    return {
        url,
        /** Every request queued so far. */
        requests,
        /** What the gateway answers for a request from now on. */
        answer: (next: (request: ChatRequest) => Reply) => {
            reply = next
        },
        reset: () => {
            requests.length = 0
            jobs.clear()
            reply = () => 'pending'
        },
        close: () => close(server),
    }
}
