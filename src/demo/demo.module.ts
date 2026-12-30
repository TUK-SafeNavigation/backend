import { Module } from '@nestjs/common';
import { DatabaseModule } from '../database/database.module.js';
import { DemoController } from './demo.controller.js';
import { ScoreBasisService } from './score-basis.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [DemoController],
  providers: [ScoreBasisService],
})
export class DemoModule {}
