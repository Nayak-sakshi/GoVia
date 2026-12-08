import { Controller, Get } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth/access.decorators.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { ResponseMessage } from '../../common/responses/response-message.decorator.js';
import { HealthService } from './health.service.js';

@ApiTags('Health')
@Public(true)
@Controller('health')
export class HealthController {
  constructor(private readonly health: HealthService) {}

  @Get()
  @ResponseMessage('Service is healthy')
  @ApiEnvelope(200, 'Service is healthy', {
    type: 'object', properties: { database: { type: 'string', example: 'up' } },
  })
  @ApiEnvelope(503, 'Service is unavailable', {
    type: 'object', properties: { code: { type: 'string', example: 'DATABASE_UNAVAILABLE' } },
  })
  check() {
    return this.health.check();
  }
}
