import { applyDecorators } from '@nestjs/common';
import { ApiResponse, type ApiResponseSchemaHost } from '@nestjs/swagger';

export function ApiEnvelope(status: number, description: string, data: ApiResponseSchemaHost['schema'] = { type: 'object' }) {
  return applyDecorators(ApiResponse({
    status,
    description,
    schema: {
      type: 'object',
      required: ['status', 'statuscode', 'message', 'data'],
      properties: {
        status: { type: 'boolean', example: status < 400 },
        statuscode: { type: 'integer', example: status },
        message: { type: 'string', example: description },
        data,
      },
    },
  }));
}
