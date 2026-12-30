import { Controller, Get, Query } from '@nestjs/common';
import {
  facilityQuerySchema,
  type FacilityQuery,
} from './facilities.schemas.js';
import { FacilitiesService } from './facilities.service.js';

@Controller('facilities')
export class FacilitiesController {
  constructor(private readonly facilities: FacilitiesService) {}

  /** API22 시설 조회 */
  @Get()
  find(@Query({ schema: facilityQuerySchema }) query: FacilityQuery) {
    return this.facilities.find(query);
  }
}
