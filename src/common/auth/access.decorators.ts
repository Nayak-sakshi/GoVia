import { createParamDecorator, type ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import type { Role } from '../../infrastructure/database/generated/client.js';

export interface Principal {
  id: string;
  role: Role;
}

export const Public = Reflector.createDecorator<boolean>();
export const Roles = Reflector.createDecorator<readonly Role[]>();
export const CurrentUser = createParamDecorator((_: unknown, context: ExecutionContext): Principal => {
  return context.switchToHttp().getRequest<Request & { user: Principal }>().user;
});
