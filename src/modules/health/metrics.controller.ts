import { Controller, Get, Headers, Res } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiExcludeController } from '@nestjs/swagger';
import { timingSafeEqual } from 'node:crypto';
import type { Response } from 'express';
import { Public } from '../../common/auth/access.decorators.js';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { HttpMetrics } from '../../common/http/http-metrics.js';
import type { Environment } from '../../config/env.validation.js';

@ApiExcludeController()
@Controller('metrics')
export class MetricsController {
  constructor(private readonly config: ConfigService<Environment, true>, private readonly metrics: HttpMetrics) {}

  @Get()
  @Public(true)
  async scrape(@Headers('authorization') authorization: string | undefined, @Res() response: Response): Promise<void> {
    const token = this.config.get('METRICS_TOKEN', { infer: true });
    if (!token) throw new ApiException(404, 'NOT_FOUND', 'Resource not found');
    const expected = Buffer.from('Bearer ' + token);
    const supplied = Buffer.from(authorization ?? '');
    if (expected.length !== supplied.length || !timingSafeEqual(expected, supplied)) {
      throw new ApiException(401, 'INVALID_METRICS_TOKEN', 'Metrics authentication required');
    }
    response.setHeader('Cache-Control', 'no-store');
    response.setHeader('Content-Type', this.metrics.registry.contentType);
    response.end(await this.metrics.registry.metrics());
  }
}
