import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

/** 요청마다 번호를 붙인다. 오류를 신고받았을 때 서버 기록에서 찾는 데 쓴다. */
export function requestId(_req: Request, res: Response, next: NextFunction) {
  res.locals.requestId = randomUUID();
  res.setHeader('X-Request-Id', res.locals.requestId as string);
  next();
}
