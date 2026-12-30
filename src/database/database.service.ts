import {
  Injectable,
  Logger,
  ServiceUnavailableException,
  type OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import pg from 'pg';

/** DB 연결 하나를 모든 기능이 함께 쓴다. */
@Injectable()
export class DatabaseService implements OnModuleDestroy {
  private readonly logger = new Logger(DatabaseService.name);
  private readonly pool: pg.Pool;

  constructor(config: ConfigService) {
    this.pool = new pg.Pool({
      host: config.getOrThrow<string>('DB_HOST'),
      port: config.getOrThrow<number>('DB_PORT'),
      database: config.getOrThrow<string>('DB_NAME'),
      user: config.getOrThrow<string>('DB_USER'),
      password: config.getOrThrow<string>('DB_PASSWORD'),
      connectionTimeoutMillis: 5_000,
      statement_timeout: 10_000,
      options: '-c jit=off', // 짧은 조회가 많아, 미리 컴파일하는 시간이 오히려 더 걸린다
    });
    // 쉬고 있던 연결이 끊겨도 서버가 꺼지지 않게 한다
    this.pool.on('error', (error) =>
      this.logger.warn(`DB 연결이 끊겼습니다: ${error.message}`),
    );
  }

  async query<Row extends pg.QueryResultRow>(
    sql: string,
    values: unknown[] = [],
  ): Promise<Row[]> {
    try {
      return (await this.pool.query<Row>(sql, values)).rows;
    } catch (error) {
      // SQL이 틀린 것은 우리 잘못(500), 연결하지 못했거나 너무 오래 걸린 것은 잠시 뒤 다시(503)
      const sqlState =
        error instanceof pg.DatabaseError ? error.code : undefined;
      if (sqlState && !/^(08|53|57)/.test(sqlState)) throw error;
      this.logger.error(`DB를 쓸 수 없습니다: ${String(error)}`);
      throw new ServiceUnavailableException('잠시 뒤 다시 시도해 주세요.');
    }
  }

  async onModuleDestroy() {
    await this.pool.end();
  }
}
