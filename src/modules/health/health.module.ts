import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { HealthController } from './health.controller.js';
import { HealthService } from './health.service.js';
import { HttpMetrics } from '../../common/http/http-metrics.js';
import { MetricsController } from './metrics.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [HealthController, MetricsController],
  providers: [HealthService, HttpMetrics],
})
export class HealthModule {}
