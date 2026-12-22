import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';
import { createHmac } from 'node:crypto';
import type { Request, Response } from 'express';
import { ApiException } from '../../common/exceptions/api.exception.js';
import type { Environment } from '../../config/env.validation.js';
import { AuthRateLimitRepository } from './auth-rate-limit.repository.js';
import { normalizeEmail } from './auth.dto.js';

export const AuthAction = Reflector.createDecorator<'login' | 'register'>();

@Injectable()
export class AuthRateLimitGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly limits: AuthRateLimitRepository,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const action = this.reflector.get(AuthAction, context.getHandler());
    if (!action) return true;
    const http = context.switchToHttp();
    const request = http.getRequest<Request>();
    const ip = request.ip ?? request.socket.remoteAddress ?? 'unknown';
    let retryAfter = await this.consume(action + ':ip', ip, action === 'login' ? 30 : 15);
    const email = request.body?.email;
    if (!retryAfter && action === 'login' && typeof email === 'string') {
      retryAfter = await this.consume('login:email', normalizeEmail(email), 5);
    }
    if (retryAfter) {
      http.getResponse<Response>().setHeader('Retry-After', retryAfter);
      throw new ApiException(429, 'AUTH_RATE_LIMITED', 'Too many attempts. Try again later.');
    }
    return true;
  }

  private consume(scope: string, value: string, limit: number): Promise<number> {
    const secret = this.config.get('JWT_SECRET', { infer: true });
    const key = createHmac('sha256', secret).update('auth-limit:' + scope + ':' + value).digest('hex');
    return this.limits.consume(key, limit);
  }
}
