/**
 * Families of technologies that do the same job in a stack (D-164, D-173): a
 * vacancy that asks for one of a family is met by a person who has another
 * (Kafka for RabbitMQ, Vue for React), and the CV names the vacancy's.
 * Languages are no family: Python never stands for Go. Each term is a name
 * with its other spellings; a name the dictionary already has keeps its
 * spellings. Frozen with the migration `0003_skill_families` (a unit test
 * compares them): a later change is a new migration.
 */
export type SeedFamily = {
    id: string
    terms: [
        string,
        ...string[],
    ][]
}

export const SEED_FAMILIES: SeedFamily[] = [
    {
        id: 'message-broker',
        terms: [
            [
                'Kafka',
            ],
            [
                'RabbitMQ',
            ],
            [
                'NATS',
            ],
            [
                'Amazon SQS',
                'SQS',
                'AWS SQS',
            ],
            [
                'Google Pub/Sub',
                'Pub/Sub',
                'Cloud Pub/Sub',
            ],
            [
                'Apache Pulsar',
                'Pulsar',
            ],
            [
                'ActiveMQ',
            ],
            [
                'Azure Service Bus',
            ],
        ],
    },
    {
        id: 'python-web-framework',
        terms: [
            [
                'Django',
            ],
            [
                'FastAPI',
            ],
            [
                'Flask',
            ],
            [
                'aiohttp',
            ],
            [
                'Starlette',
            ],
            [
                'Litestar',
            ],
        ],
    },
    {
        id: 'frontend-framework',
        terms: [
            [
                'React',
            ],
            [
                'Vue',
            ],
            [
                'Angular',
            ],
            [
                'Svelte',
            ],
            [
                'SolidJS',
                'Solid.js',
            ],
            [
                'Preact',
            ],
            [
                'Ember.js',
                'Ember',
            ],
        ],
    },
    {
        id: 'frontend-meta-framework',
        terms: [
            [
                'Next.js',
            ],
            [
                'Nuxt',
            ],
            [
                'Remix',
            ],
            [
                'Astro',
            ],
        ],
    },
    {
        id: 'js-runtime-framework',
        terms: [
            [
                'NestJS',
            ],
            [
                'Express',
            ],
            [
                'Fastify',
            ],
            [
                'Koa',
                'Koa.js',
            ],
            [
                'Hapi',
                'hapi.js',
            ],
            [
                'Hono',
            ],
        ],
    },
    {
        id: 'jvm-web-framework',
        terms: [
            [
                'Spring Boot',
            ],
            [
                'Quarkus',
            ],
            [
                'Micronaut',
            ],
            [
                'Ktor',
            ],
        ],
    },
    {
        id: 'relational-db',
        terms: [
            [
                'PostgreSQL',
            ],
            [
                'MySQL',
            ],
            [
                'MariaDB',
            ],
            [
                'Microsoft SQL Server',
                'SQL Server',
                'MSSQL',
            ],
            [
                'Oracle Database',
                'Oracle DB',
            ],
            [
                'SQLite',
            ],
            [
                'CockroachDB',
            ],
        ],
    },
    {
        id: 'document-db',
        terms: [
            [
                'MongoDB',
            ],
            [
                'DynamoDB',
            ],
            [
                'Couchbase',
            ],
            [
                'Firestore',
            ],
            [
                'CouchDB',
            ],
        ],
    },
    {
        id: 'in-memory-store',
        terms: [
            [
                'Redis',
            ],
            [
                'Memcached',
            ],
            [
                'Valkey',
            ],
        ],
    },
    {
        id: 'search-engine',
        terms: [
            [
                'Elasticsearch',
            ],
            [
                'OpenSearch',
            ],
            [
                'Apache Solr',
                'Solr',
            ],
            [
                'Meilisearch',
            ],
            [
                'Algolia',
            ],
            [
                'Typesense',
            ],
        ],
    },
    {
        id: 'data-warehouse',
        terms: [
            [
                'Snowflake',
            ],
            [
                'BigQuery',
            ],
            [
                'Amazon Redshift',
                'Redshift',
            ],
            [
                'ClickHouse',
            ],
            [
                'Databricks',
            ],
        ],
    },
    {
        id: 'vector-db',
        terms: [
            [
                'pgvector',
            ],
            [
                'Pinecone',
            ],
            [
                'Weaviate',
            ],
            [
                'Qdrant',
            ],
            [
                'Milvus',
            ],
            [
                'Chroma',
                'ChromaDB',
            ],
        ],
    },
    {
        id: 'cloud',
        terms: [
            [
                'AWS',
            ],
            [
                'GCP',
            ],
            [
                'Azure',
            ],
        ],
    },
    {
        id: 'container-orchestration',
        terms: [
            [
                'Kubernetes',
            ],
            [
                'Amazon ECS',
                'ECS',
            ],
            [
                'Nomad',
            ],
            [
                'OpenShift',
            ],
            [
                'Docker Swarm',
            ],
        ],
    },
    {
        id: 'ci-cd',
        terms: [
            [
                'GitHub Actions',
            ],
            [
                'GitLab CI',
            ],
            [
                'Jenkins',
            ],
            [
                'CircleCI',
            ],
            [
                'Travis CI',
            ],
            [
                'Bitbucket Pipelines',
            ],
            [
                'Azure DevOps',
            ],
        ],
    },
    {
        id: 'infrastructure-as-code',
        terms: [
            [
                'Terraform',
            ],
            [
                'Pulumi',
            ],
            [
                'AWS CloudFormation',
                'CloudFormation',
            ],
            [
                'AWS CDK',
            ],
            [
                'OpenTofu',
            ],
        ],
    },
    {
        id: 'apm',
        terms: [
            [
                'Datadog',
            ],
            [
                'New Relic',
            ],
            [
                'Dynatrace',
            ],
            [
                'Honeycomb',
            ],
        ],
    },
    {
        id: 'error-tracking',
        terms: [
            [
                'Sentry',
            ],
            [
                'Rollbar',
            ],
            [
                'Bugsnag',
            ],
        ],
    },
    {
        id: 'js-unit-testing',
        terms: [
            [
                'Jest',
            ],
            [
                'Vitest',
            ],
            [
                'Mocha',
            ],
        ],
    },
    {
        id: 'e2e-testing',
        terms: [
            [
                'Playwright',
            ],
            [
                'Cypress',
            ],
            [
                'Selenium',
            ],
            [
                'Puppeteer',
            ],
        ],
    },
    {
        id: 'js-bundler',
        terms: [
            [
                'Webpack',
            ],
            [
                'Vite',
            ],
            [
                'Rollup',
            ],
            [
                'esbuild',
            ],
            [
                'Parcel',
            ],
        ],
    },
    {
        id: 'frontend-state-management',
        terms: [
            [
                'Redux',
            ],
            [
                'MobX',
            ],
            [
                'Zustand',
            ],
            [
                'Pinia',
            ],
            [
                'Vuex',
            ],
            [
                'NgRx',
            ],
        ],
    },
    {
        id: 'css-framework',
        terms: [
            [
                'Tailwind CSS',
            ],
            [
                'Bootstrap',
            ],
            [
                'Bulma',
            ],
        ],
    },
    {
        id: 'js-orm',
        terms: [
            [
                'Prisma',
            ],
            [
                'Drizzle',
            ],
            [
                'TypeORM',
            ],
            [
                'Sequelize',
            ],
            [
                'MikroORM',
            ],
        ],
    },
    {
        id: 'workflow-orchestration',
        terms: [
            [
                'Airflow',
            ],
            [
                'Dagster',
            ],
            [
                'Prefect',
            ],
        ],
    },
    {
        id: 'llm-framework',
        terms: [
            [
                'LangChain',
            ],
            [
                'LlamaIndex',
            ],
            [
                'Haystack',
            ],
            [
                'Semantic Kernel',
            ],
        ],
    },
    {
        id: 'llm-api',
        terms: [
            [
                'OpenAI API',
            ],
            [
                'Anthropic API',
            ],
            [
                'Gemini API',
                'Google Gemini API',
            ],
            [
                'Mistral API',
            ],
        ],
    },
    {
        id: 'cross-platform-mobile',
        terms: [
            [
                'React Native',
            ],
            [
                'Flutter',
            ],
            [
                'Ionic',
            ],
        ],
    },
    {
        id: 'backend-as-a-service',
        terms: [
            [
                'Supabase',
            ],
            [
                'Firebase',
            ],
            [
                'Appwrite',
            ],
        ],
    },
]
