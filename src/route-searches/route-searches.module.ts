import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { RouteSearchesController } from './route-searches.controller.js';
import { RouteSearchesRepository } from './route-searches.repository.js';
import { RouteSearchesService } from './route-searches.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [RouteSearchesController],
  providers: [RouteSearchesService, RouteSearchesRepository],
})
export class RouteSearchesModule {}
