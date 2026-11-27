import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe, Post, Put, Query } from '@nestjs/common'
import { ApiAcceptedResponse, ApiOkResponse, ApiOperation, ApiTags } from '@nestjs/swagger'
import { Internal } from '@nick-lukashik/auth/nest'
import { TailorAccess } from '../access/access.guard.js'
import { notFound } from '../common/http/app-error.js'
import { ApiErrors } from '../common/openapi/openapi.js'
import { DictionaryService } from '../dictionary/dictionary.service.js'
import {
    type ParseListQuery,
    type PutSkillTerm,
    parseDetailSchema,
    parseListQuerySchema,
    parseListSchema,
    parserVersionsSchema,
    parseSchema,
    putSkillTermSchema,
    type Reparse,
    type RetryParse,
    reparseResultSchema,
    reparseSchema,
    retryParseSchema,
    skillFamiliesSchema,
    skillTermListSchema,
    skillTermSchema,
} from './parses.schemas.js'
import { ParsesService } from './parses.service.js'

/** How the parse of a raw item went, its result, and a retry. */
@ApiTags('parses')
@Controller('parses')
@TailorAccess()
export class ParsesController {
    constructor(private readonly parses: ParsesService) {}

    @Get()
    @ApiOperation({
        summary: 'The newest parse of each raw item (`rawIds=a,b`), without the results',
    })
    @ApiOkResponse({
        standardSchema: parseListSchema,
    })
    @ApiErrors(400, 401, 403)
    latest(
        @Query({
            schema: parseListQuerySchema,
        })
        query: ParseListQuery,
    ) {
        return this.parses.latest(query.rawIds)
    }

    @Post('retry')
    @HttpCode(HttpStatus.ACCEPTED)
    @ApiOperation({
        summary: 'Parse the newest text of a raw item once more, with a new model call',
        description:
            'For a failed parse, or to parse again after the dictionary changed. 409 while a parse is under way.',
    })
    @ApiAcceptedResponse({
        standardSchema: parseSchema,
    })
    @ApiErrors(400, 401, 403, 404, 409)
    retry(
        @Body({
            schema: retryParseSchema,
        })
        body: RetryParse,
    ) {
        return this.parses.retry(body.rawId)
    }

    @Post('reparse-outdated')
    @HttpCode(HttpStatus.ACCEPTED)
    @ApiOperation({
        summary: 'Parse again every raw item whose newest parse is of an older prompt or format',
        description:
            'A new attempt each. An earlier answer of the same text, prompt and model is taken without a model call, so a change of the format alone costs nothing. Up to `limit` items per call; call again until `queued` is 0.',
    })
    @ApiAcceptedResponse({
        standardSchema: reparseResultSchema,
    })
    @ApiErrors(400, 401, 403)
    reparse(
        @Body({
            schema: reparseSchema,
        })
        body: Reparse,
    ) {
        return this.parses.reparseOutdated(body.limit, body.failed)
    }

    @Get(':id')
    @ApiOperation({
        summary: 'One parse: the vacancy in the single format, the apply form, the report of the code checks',
    })
    @ApiOkResponse({
        standardSchema: parseDetailSchema,
    })
    @ApiErrors(401, 403, 404)
    detail(
        @Param(
            'id',
            new ParseUUIDPipe({
                exceptionFactory: () => notFound('Parse'),
            }),
        )
        id: string,
    ) {
        return this.parses.detail(id)
    }
}

/** The dictionary of skill spellings and kinds. */
@ApiTags('dictionary')
@Controller('dictionary/skills')
@TailorAccess()
export class DictionaryController {
    constructor(private readonly dictionary: DictionaryService) {}

    @Get()
    @ApiOperation({
        summary: 'Every term with the spellings that point at it',
    })
    @ApiOkResponse({
        standardSchema: skillTermListSchema,
    })
    @ApiErrors(401, 403)
    list() {
        return this.dictionary.list()
    }

    @Put()
    @ApiOperation({
        summary: 'Add a term or change it: the name a card shows, what it is, its other spellings',
        description: 'Vacancies parsed before keep their spelling until they are parsed again.',
    })
    @ApiOkResponse({
        standardSchema: skillTermSchema,
    })
    @ApiErrors(400, 401, 403)
    put(
        @Body({
            schema: putSkillTermSchema,
        })
        body: PutSkillTerm,
    ) {
        return this.dictionary.put(body)
    }
}

/** For other Tailor services, with the service token. */
@ApiTags('internal')
@Controller('internal')
@Internal()
export class InternalDictionaryController {
    constructor(
        private readonly dictionary: DictionaryService,
        private readonly parses: ParsesService,
    ) {}

    @Get('versions')
    @ApiOperation({
        summary: 'The prompt and format versions a parse made now records (D-175), for tailor-api-catalog',
    })
    @ApiOkResponse({
        standardSchema: parserVersionsSchema,
    })
    @ApiErrors(401)
    versions() {
        return this.parses.versions()
    }

    @Post('vacancies/:id/reparse')
    @HttpCode(HttpStatus.ACCEPTED)
    @ApiOperation({
        summary:
            "Parse the vacancy's raw item again with the current prompt and format (D-175), for tailor-api-gateway",
        description:
            "The raw item is the one the catalog's card names. An earlier answer of the same text and versions is taken without a model call. 409 while a parse is under way; 404 for a vacancy the catalog does not have.",
    })
    @ApiAcceptedResponse({
        standardSchema: parseSchema,
    })
    @ApiErrors(401, 404, 409)
    reparse(
        @Param(
            'id',
            new ParseUUIDPipe({
                exceptionFactory: () => notFound('Vacancy'),
            }),
        )
        id: string,
    ) {
        return this.parses.reparseVacancy(id)
    }

    @Get('skill-families')
    @ApiOperation({
        summary: 'Every family of technologies doing the same job, with its terms (D-164), for tailor-api-generator',
    })
    @ApiOkResponse({
        standardSchema: skillFamiliesSchema,
    })
    @ApiErrors(401)
    families() {
        return this.dictionary.families()
    }
}
