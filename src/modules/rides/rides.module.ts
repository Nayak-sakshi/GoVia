import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { RidesController } from './rides.controller.js';
import { RidesRepository } from './rides.repository.js';
import { RidesService } from './rides.service.js';
import { PricingModule } from '../pricing/pricing.module.js';

@Module({
  imports: [DatabaseModule, PricingModule],
  controllers: [RidesController],
  providers: [RidesRepository, RidesService],
})
export class RidesModule {}
