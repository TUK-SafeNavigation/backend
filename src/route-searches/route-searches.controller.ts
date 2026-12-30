import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  routeSearchSchema,
  type RouteSearch,
} from './route-searches.schemas.js';
import { RouteSearchesService } from './route-searches.service.js';

@Controller('route-searches')
export class RouteSearchesController {
  constructor(private readonly routeSearches: RouteSearchesService) {}

  /** API23 경로 검색 */
  @Post()
  @HttpCode(200)
  search(@Body({ schema: routeSearchSchema }) body: RouteSearch) {
    return this.routeSearches.search(body);
  }
}
