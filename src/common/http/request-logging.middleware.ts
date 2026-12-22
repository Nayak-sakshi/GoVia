import { Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { HttpMetrics } from './http-metrics.js';

export const requestIdHeader = 'X-Request-ID';
const logger = new Logger('HttpAccess');

export function requestLogging(metrics: HttpMetrics | undefined, request: Request, response: Response, next: NextFunction): void {
  const requestId = randomUUID();
  const startedAt = performance.now();
  response.setHeader(requestIdHeader, requestId);
  response.once('close', () => {
    const completed = response.writableFinished;
    const elapsedMs = performance.now() - startedAt;
    const route = request.route?.path;
    if (completed && route !== '/api/v1/metrics') {
      metrics?.observe(request.method, typeof route === 'string' ? route : 'unmatched', response.statusCode, elapsedMs);
    }
    logger.log({
      requestId,
      method: request.method,
      route: route ?? null,
      statuscode: response.headersSent ? response.statusCode : null,
      durationMs: Math.round(elapsedMs),
      outcome: completed ? 'completed' : 'aborted',
    });
  });
  next();
}
