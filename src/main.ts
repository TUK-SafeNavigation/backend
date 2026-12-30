import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module.js';
import { setupApp } from './app.setup.js';

async function bootstrap() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  setupApp(app);
  app.useStaticAssets(join(import.meta.dirname, '..', 'public')); // 결과를 확인하는 지도 화면
  app.enableShutdownHooks();
  // 아직 로그인이 없어서 이 PC에서만 열리게 한다
  await app.listen(
    app.get(ConfigService).getOrThrow<number>('PORT'),
    '127.0.0.1',
  );
}
await bootstrap();
