import { Injectable, NotFoundException } from '@nestjs/common';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { hasPrismaCode } from '../../infrastructure/database/prisma-error.js';
import { DriversRepository } from './drivers.repository.js';
import { RideTrackingGateway } from './ride-tracking.gateway.js';
import type { DriverLocationDto, NearbyDriversDto } from './driver-location.dto.js';

@Injectable()
export class DriversService {
  constructor(private readonly drivers: DriversRepository, private readonly tracking: RideTrackingGateway) {}

  async reportLocation(driverId: string, input: DriverLocationDto) {
    const { reportedAt, rideId } = await this.drivers.reportLocation(driverId, input);
    if (rideId) this.tracking.publish(rideId, input, reportedAt);
    return { reportedAt };
  }

  async nearby(input: NearbyDriversDto) {
    return { items: await this.drivers.nearby(input) };
  }

  async get(userId: string) {
    const driver = await this.drivers.find(userId);
    if (!driver) throw new NotFoundException('Driver profile not found');
    return driver;
  }

  async setAvailability(userId: string, available: boolean) {
    try {
      return await this.drivers.updateAvailability(userId, available);
    } catch (error) {
      if (!hasPrismaCode(error, 'P2025')) throw error;
      await this.get(userId);
      throw new ApiException(409, 'VEHICLE_REQUIRED', 'Register a vehicle before going available');
    }
  }

  async listAvailable(pagination: PaginationDto) {
    return { items: await this.drivers.listAvailable(pagination), ...pagination };
  }
}
