import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { z } from 'zod';
import { DemoModule } from './demo/demo.module.js';
import { FacilitiesModule } from './facilities/facilities.module.js';
import { RouteSearchesModule } from './route-searches/route-searches.module.js';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      // .env에 빠진 값이 있으면 서버가 켜질 때 바로 알려 준다
      validationSchema: z.object({
        PORT: z.coerce.number().int().default(3000),
        DB_HOST: z.string(),
        DB_PORT: z.coerce.number().int(),
        DB_NAME: z.string(),
        DB_USER: z.string(),
        DB_PASSWORD: z.string(),
      }),
    }),
    FacilitiesModule,
    RouteSearchesModule,
    DemoModule,
  ],
})
export class AppModule {}
