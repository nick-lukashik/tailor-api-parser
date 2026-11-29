import { Module, type OnModuleInit } from '@nestjs/common'
import { CatalogClient } from '../catalog-client/catalog.client.js'
import { HealthRegistry } from '../common/health/health.registry.js'
import { DictionaryRepository } from '../dictionary/dictionary.repository.js'
import { DictionaryService } from '../dictionary/dictionary.service.js'
import { LlmGatewayClient } from '../llm/llm-gateway.client.js'
import { SourcesClient } from '../sources-client/sources.client.js'
import { ParseJob } from './parse.job.js'
import { DictionaryController, InternalDictionaryController, ParsesController } from './parses.controller.js'
import { ParsesRepository } from './parses.repository.js'
import { ParsesService } from './parses.service.js'
import { RawCreatedConsumer } from './raw-created.consumer.js'

/** Raw items into vacancies: the consumer, the job, the dictionary and what people can ask. */
@Module({
    controllers: [
        ParsesController,
        DictionaryController,
        InternalDictionaryController,
    ],
    providers: [
        DictionaryRepository,
        DictionaryService,
        LlmGatewayClient,
        SourcesClient,
        CatalogClient,
        ParsesRepository,
        ParseJob,
        ParsesService,
        RawCreatedConsumer,
    ],
})
export class ParseModule implements OnModuleInit {
    constructor(
        private readonly health: HealthRegistry,
        private readonly sources: SourcesClient,
    ) {}

    /** Without tailor-api-sources parses wait in the queue; reads still work. */
    onModuleInit() {
        this.health.register('sources', () => this.sources.ping(), {
            required: false,
        })
    }
}
