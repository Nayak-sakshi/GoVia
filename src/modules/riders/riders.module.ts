import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { RidersController } from './riders.controller.js';
import { RidersRepository } from './riders.repository.js';
import { RidersService } from './riders.service.js';

@Module({
  imports: [DatabaseModule],
  controllers: [RidersController],
  providers: [RidersRepository, RidersService],
})
export class RidersModule {}
