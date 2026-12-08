import { ValidationPipe, type ValidationError } from '@nestjs/common';
import { ApiException } from '../exceptions/api.exception.js';

function fieldErrors(errors: ValidationError[], parent = ''): { field: string; messages: string[] }[] {
  return errors.flatMap((error) => {
    const field = [parent, error.property].filter(Boolean).join('.') || 'body';
    const own = error.constraints ? [{ field, messages: Object.values(error.constraints) }] : [];
    return own.concat(fieldErrors(error.children ?? [], field));
  });
}

export function createValidationPipe(): ValidationPipe {
  return new ValidationPipe({
    transform: true,
    whitelist: true,
    forbidNonWhitelisted: true,
    exceptionFactory: (errors) => new ApiException(400, 'VALIDATION_ERROR', 'Request validation failed', fieldErrors(errors)),
  });
}
