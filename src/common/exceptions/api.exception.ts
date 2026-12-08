import { HttpException } from '@nestjs/common';

export class ApiException extends HttpException {
  constructor(
    status: number,
    readonly code: string,
    message: string,
    readonly details?: readonly { field: string; messages: string[] }[],
  ) {
    super(message, status);
  }
}
