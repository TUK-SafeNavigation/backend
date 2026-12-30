import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import {
  scoreBasisSchema,
  type ScoreBasisQuery,
} from './score-basis.schemas.js';
import { ScoreBasisService } from './score-basis.service.js';

/** 데모 지도 화면만 쓰는 API. 아키텍처의 API 목록에는 없다. */
@Controller('demo')
export class DemoController {
  constructor(private readonly scoreBasis: ScoreBasisService) {}

  /** 구간 점수에 들어간 시설과 그 범위 */
  @Post('score-basis')
  @HttpCode(200)
  findScoreBasis(@Body({ schema: scoreBasisSchema }) body: ScoreBasisQuery) {
    return this.scoreBasis.find(body.segmentIds);
  }
}
