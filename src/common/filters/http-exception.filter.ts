import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ApiException } from '../exceptions/api.exception.js';
import { apiResponse } from '../responses/api-response.js';
import type { Response } from 'express';
import { requestIdHeader } from '../http/request-logging.middleware.js';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost): void {
    if (error instanceof Error && 'type' in error && 'status' in error && error.status === 413
      && (error.type === 'entity.too.large' || error.type === 'parameters.too.many')) {
      error = new ApiException(413, 'PAYLOAD_TOO_LARGE', 'Request body is too large');
    }
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const unexpected = status >= 500 && !(error instanceof ApiException);
    const response = host.switchToHttp().getResponse<Response>();
    if (unexpected) {
      this.logger.error({ requestId: response.getHeader(requestIdHeader), message: 'Unhandled HTTP error' },
        error instanceof Error ? error.stack : undefined);
    }

    const message = unexpected ? 'Internal server error'
      : error instanceof HttpException ? error.message : 'Internal server error';
    const code = error instanceof ApiException ? error.code : (HttpStatus[status] ?? 'HTTP_ERROR');
    const details = error instanceof ApiException ? error.details : undefined;
    const data = details ? { code, details } : { code };

    const { httpAdapter } = this.adapterHost;
    if (!httpAdapter.isHeadersSent(response)) {
      httpAdapter.reply(response, apiResponse(status, message, data), status);
    }
  }
}
