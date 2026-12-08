import { Catch, HttpException, HttpStatus, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import { ApiException } from '../exceptions/api.exception.js';
import { apiResponse } from '../responses/api-response.js';

@Catch()
export class HttpExceptionFilter implements ExceptionFilter {
  private readonly logger = new Logger(HttpExceptionFilter.name);

  constructor(private readonly adapterHost: HttpAdapterHost) {}

  catch(error: unknown, host: ArgumentsHost): void {
    const status = error instanceof HttpException ? error.getStatus() : 500;
    const unexpected = status >= 500 && !(error instanceof ApiException);
    if (unexpected) {
      this.logger.error(error instanceof Error ? error.stack : 'Unhandled HTTP error');
    }

    const message = unexpected ? 'Internal server error'
      : error instanceof HttpException ? error.message : 'Internal server error';
    const code = error instanceof ApiException ? error.code : (HttpStatus[status] ?? 'HTTP_ERROR');
    const details = error instanceof ApiException ? error.details : undefined;
    const data = details ? { code, details } : { code };

    const { httpAdapter } = this.adapterHost;
    const response = host.switchToHttp().getResponse();
    if (!httpAdapter.isHeadersSent(response)) {
      httpAdapter.reply(response, apiResponse(status, message, data), status);
    }
  }
}
