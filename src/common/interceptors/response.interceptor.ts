import { Injectable, type CallHandler, type ExecutionContext, type NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Response } from 'express';
import { map, type Observable } from 'rxjs';
import { apiResponse } from '../responses/api-response.js';
import { ResponseMessage } from '../responses/response-message.decorator.js';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse<Response>();
    const message = this.reflector.get(ResponseMessage, context.getHandler()) ?? 'Success';
    return next.handle().pipe(map((payload: unknown) => {
      const status = response.statusCode;
      if (status === 204 || status === 205 || status === 304) return undefined;
      return apiResponse(status, message, payload);
    }));
  }
}
