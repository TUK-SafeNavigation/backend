import {
  Catch,
  HttpException,
  Logger,
  type ArgumentsHost,
  type ExceptionFilter,
} from '@nestjs/common';
import type { Response } from 'express';

const DEFAULT_CODES: Record<number, string> = {
  400: 'INVALID_REQUEST',
  404: 'NOT_FOUND',
  503: 'TEMPORARILY_UNAVAILABLE',
};

/** 모든 오류를 { code, message, requestId } 모양으로 맞춘다. */
@Catch()
export class HttpErrorFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpErrorFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    const res = host.switchToHttp().getResponse<Response>();
    const requestId = res.locals.requestId as string;

    if (!(error instanceof HttpException)) {
      this.logger.error(
        `${requestId} ${error instanceof Error ? error.stack : String(error)}`,
      );
      res.status(500).json({
        code: 'INTERNAL_ERROR',
        message: '서버에서 오류가 났습니다.',
        requestId,
      });
      return;
    }

    const status = error.getStatus();
    const body = error.getResponse() as
      string | { code?: string; message?: string | string[] };
    const { code, message } =
      typeof body === 'string' ? { code: undefined, message: body } : body;
    res.status(status).json({
      code: code ?? DEFAULT_CODES[status] ?? 'ERROR',
      message: [message ?? error.message].flat().join(', '),
      requestId,
    });
  }
}
