import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { DriversController } from './drivers.controller.js';
import { DriversRepository } from './drivers.repository.js';
import { DriversService } from './drivers.service.js';
import { AuthModule } from '../auth/auth.module.js';
import { RideTrackingGateway } from './ride-tracking.gateway.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [DriversController],
  providers: [DriversRepository, DriversService, RideTrackingGateway],
})
export class DriversModule {}
