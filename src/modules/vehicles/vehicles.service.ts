import { Injectable, NotFoundException } from '@nestjs/common';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { hasPrismaCode } from '../../infrastructure/database/prisma-error.js';
import type { SaveVehicleDto } from './save-vehicle.dto.js';
import { VehiclesRepository } from './vehicles.repository.js';

@Injectable()
export class VehiclesService {
  constructor(private readonly vehicles: VehiclesRepository) {}

  async get(driverId: string) {
    const vehicle = await this.vehicles.find(driverId);
    if (!vehicle) throw new NotFoundException('Vehicle not found');
    return vehicle;
  }

  async save(driverId: string, input: SaveVehicleDto) {
    try {
      return await this.vehicles.save(driverId, input);
    } catch (error) {
      if (hasPrismaCode(error, 'P2002')) throw new ApiException(409, 'PLATE_TAKEN', 'Vehicle plate is already registered');
      if (hasPrismaCode(error, 'P2003')) throw new NotFoundException('Driver profile not found');
      throw error;
    }
  }
}
