import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';

export const requestIdHeader = 'X-Request-ID';
const logger = new Logger('HttpAccess');

export function requestLogging(request: Request, response: Response, next: NextFunction): void {
  const requestId = randomUUID();
  const startedAt = performance.now();
  response.setHeader(requestIdHeader, requestId);
  response.once('close', () => {
    const completed = response.writableFinished;
    logger.log({
      requestId,
      method: request.method,
      route: request.route?.path ?? null,
      statuscode: response.headersSent ? response.statusCode : null,
      durationMs: Math.round(performance.now() - startedAt),
      outcome: completed ? 'completed' : 'aborted',
    });
  });
  next();
}
