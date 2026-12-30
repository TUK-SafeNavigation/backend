import { StandardSchemaValidationPipe } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { z } from 'zod';
import { HttpErrorFilter } from './common/http-error.filter.js';
import { requestId } from './common/request-id.js';

/** 모든 API에 공통인 설정. main.ts와 시험이 같은 설정을 쓴다. */
export function setupApp(app: NestExpressApplication) {
  z.config(z.locales.ko()); // 입력이 틀렸을 때 나가는 설명을 한국어로
  app.use(requestId);
  app.setGlobalPrefix('api/v1');
  app.useGlobalPipes(new StandardSchemaValidationPipe());
  app.useGlobalFilters(new HttpErrorFilter());
  // 개발 PC에서 연 웹 화면만 부를 수 있다. 배포할 때 웹 주소로 바꾼다.
  app.enableCors({ origin: /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/ });
}
