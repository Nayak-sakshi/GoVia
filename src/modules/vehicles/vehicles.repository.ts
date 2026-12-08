import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { SaveVehicleDto } from './save-vehicle.dto.js';

@Injectable()
export class VehiclesRepository {
  constructor(private readonly prisma: PrismaService) {}

  find(driverId: string) {
    return this.prisma.vehicle.findUnique({ where: { driverId } });
  }

  save(driverId: string, input: SaveVehicleDto) {
    const { plate, make, model, color } = input;
    const vehicle = { plate, make, model, color };
    return this.prisma.vehicle.upsert({
      where: { driverId },
      create: { driverId, ...vehicle },
      update: vehicle,
    });
  }
}
