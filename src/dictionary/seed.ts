import type { SkillKind } from '../vacancy/vacancy-format.js'

export type SeedTerm = {
    /** The spelling a vacancy card shows. */
    name: string
    kind: SkillKind
    /** Other spellings of the same thing; case and punctuation do not matter. */
    aliases?: string[]
}

const technologies: [
    string,
    ...string[],
][] = [
    [
        'JavaScript',
        'JS',
        'ECMAScript',
    ],
    [
        'TypeScript',
        'TS',
    ],
    [
        'Node.js',
        'Node',
        'NodeJS',
    ],
    [
        'React',
        'React.js',
        'ReactJS',
    ],
    [
        'React Native',
    ],
    [
        'Next.js',
        'Next',
        'NextJS',
    ],
    [
        'Vue',
        'Vue.js',
        'VueJS',
    ],
    [
        'Nuxt',
        'Nuxt.js',
    ],
    [
        'Angular',
        'AngularJS',
    ],
    [
        'Svelte',
        'SvelteKit',
    ],
    [
        'NestJS',
        'Nest',
        'Nest.js',
    ],
    [
        'Express',
        'Express.js',
        'ExpressJS',
    ],
    [
        'Fastify',
    ],
    [
        'Python',
    ],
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
        'Go',
        'Golang',
    ],
    [
        'Rust',
    ],
    [
        'Java',
    ],
    [
        'Kotlin',
    ],
    [
        'Scala',
    ],
    [
        'Spring Boot',
        'Spring',
    ],
    [
        'C#',
        'CSharp',
    ],
    [
        '.NET',
        'dotnet',
    ],
    [
        'C++',
        'Cpp',
    ],
    [
        'Ruby',
    ],
    [
        'Ruby on Rails',
        'Rails',
        'RoR',
    ],
    [
        'PHP',
    ],
    [
        'Laravel',
    ],
    [
        'Elixir',
    ],
    [
        'Swift',
    ],
    [
        'SQL',
    ],
    [
        'PostgreSQL',
        'Postgres',
        'Postgre',
    ],
    [
        'MySQL',
    ],
    [
        'MongoDB',
        'Mongo',
    ],
    [
        'Redis',
    ],
    [
        'Elasticsearch',
        'Elastic Search',
    ],
    [
        'ClickHouse',
    ],
    [
        'DynamoDB',
    ],
    [
        'Snowflake',
    ],
    [
        'BigQuery',
    ],
    [
        'Kafka',
        'Apache Kafka',
    ],
    [
        'RabbitMQ',
    ],
    [
        'NATS',
    ],
    [
        'Temporal',
    ],
    [
        'Airflow',
        'Apache Airflow',
    ],
    [
        'Spark',
        'Apache Spark',
    ],
    [
        'dbt',
    ],
    [
        'GraphQL',
    ],
    [
        'REST',
        'REST API',
        'REST APIs',
        'RESTful',
        'RESTful APIs',
    ],
    [
        'gRPC',
    ],
    [
        'WebSockets',
        'WebSocket',
    ],
    [
        'tRPC',
    ],
    [
        'Docker',
    ],
    [
        'Kubernetes',
        'K8s',
    ],
    [
        'Terraform',
    ],
    [
        'Helm',
    ],
    [
        'Argo CD',
        'ArgoCD',
    ],
    [
        'AWS',
        'Amazon Web Services',
    ],
    [
        'GCP',
        'Google Cloud',
        'Google Cloud Platform',
    ],
    [
        'Azure',
        'Microsoft Azure',
    ],
    [
        'Cloudflare',
    ],
    [
        'Vercel',
    ],
    [
        'Supabase',
    ],
    [
        'Firebase',
    ],
    [
        'Linux',
    ],
    [
        'Git',
    ],
    [
        'GitHub Actions',
        'GH Actions',
    ],
    [
        'GitLab CI',
        'GitLab CI/CD',
    ],
    [
        'Jenkins',
    ],
    [
        'Prometheus',
    ],
    [
        'Grafana',
    ],
    [
        'Datadog',
    ],
    [
        'Sentry',
    ],
    [
        'OpenTelemetry',
        'OTel',
    ],
    [
        'HTML',
        'HTML5',
    ],
    [
        'CSS',
        'CSS3',
    ],
    [
        'Tailwind CSS',
        'Tailwind',
        'TailwindCSS',
    ],
    [
        'Redux',
    ],
    [
        'Webpack',
    ],
    [
        'Vite',
    ],
    [
        'Jest',
    ],
    [
        'Vitest',
    ],
    [
        'Playwright',
    ],
    [
        'Cypress',
    ],
    [
        'Storybook',
    ],
    [
        'Prisma',
    ],
    [
        'Drizzle',
        'Drizzle ORM',
    ],
    [
        'Stripe',
    ],
    [
        'OpenAI API',
        'OpenAI',
    ],
    [
        'Anthropic API',
        'Anthropic',
    ],
    [
        'Claude',
    ],
    [
        'Claude Code',
    ],
    [
        'Cursor',
    ],
    [
        'Codex',
    ],
    [
        'GitHub Copilot',
        'Copilot',
    ],
    [
        'LangChain',
    ],
    [
        'LangGraph',
    ],
    [
        'LlamaIndex',
    ],
    [
        'MCP',
        'Model Context Protocol',
    ],
    [
        'PyTorch',
    ],
    [
        'TensorFlow',
    ],
    [
        'Hugging Face',
        'HuggingFace',
    ],
    [
        'pgvector',
    ],
    [
        'Pinecone',
    ],
    [
        'Solidity',
    ],
    [
        'Figma',
    ],
    [
        'Jira',
    ],
]

const keywords: [
    string,
    ...string[],
][] = [
    [
        'LLM',
        'LLMs',
        'Large Language Models',
    ],
    [
        'RAG',
        'Retrieval-Augmented Generation',
    ],
    [
        'AI agents',
        'Agents',
        'Agentic systems',
    ],
    [
        'Prompt engineering',
    ],
    [
        'Machine learning',
        'ML',
    ],
    [
        'Evals',
        'LLM evals',
        'Evaluations',
    ],
    [
        'APIs',
        'API',
        // Frozen with 0001_seed_skills; 0002_api_design_apart makes it a term of its own.
        'API design',
    ],
    [
        'Microservices',
        'Microservice architecture',
    ],
    [
        'Distributed systems',
    ],
    [
        'System design',
    ],
    [
        'Event-driven architecture',
    ],
    [
        'CI/CD',
        'CICD',
        'Continuous integration',
    ],
    [
        'Observability',
    ],
    [
        'Testing',
        'Automated testing',
    ],
    [
        'Backend development',
        'Backend',
    ],
    [
        'Frontend development',
        'Frontend',
    ],
    [
        'Full-stack development',
        'Fullstack',
        'Full stack',
    ],
    [
        'Data structures',
    ],
    [
        'Algorithms',
    ],
    [
        'Databases',
        'Relational databases',
    ],
    [
        'Cloud infrastructure',
        'Cloud',
    ],
    [
        'Security',
    ],
    [
        'Performance optimization',
    ],
    [
        'Agile',
        'Scrum',
    ],
    [
        'Code review',
    ],
    [
        'Mentoring',
    ],
    [
        'Communication',
    ],
    [
        'Web3',
        'Blockchain',
    ],
    [
        'Payments',
    ],
]

const terms = (
    list: [
        string,
        ...string[],
    ][],
    kind: SkillKind,
): SeedTerm[] =>
    list.map(([name, ...aliases]) => ({
        name,
        kind,
        aliases,
    }))

/**
 * The dictionary a new database starts with (the migration `0001_seed_skills`
 * is generated from it, so this list is frozen; a fix of the seed is a later
 * migration, a person's change goes through `PUT /dictionary/skills`).
 * Spellings from the old skill rows (D-118) plus what vacancies usually name.
 */
export const SEED_TERMS: SeedTerm[] = [
    ...terms(technologies, 'technology'),
    ...terms(keywords, 'keyword'),
]
