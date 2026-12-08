import { nearbyDriversQuery } from './nearby-drivers.query.js';
import { Injectable } from '@nestjs/common';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import { activeDriverStatuses } from '../rides/ride-lifecycle.js';
import type { DriverLocationDto, NearbyDriversDto } from './driver-location.dto.js';

@Injectable()
export class DriversRepository {
  constructor(private readonly prisma: PrismaService) {}

  async reportLocation(driverId: string, { latitude, longitude }: DriverLocationDto) {
    const [result] = await this.prisma.$queryRaw<{ reportedAt: Date; rideId: string | null }[]>`
      WITH report AS (INSERT INTO "DriverLocation" ("driverId", point, "reportedAt")
      VALUES (${driverId}::uuid, ST_SetSRID(ST_MakePoint(${longitude}, ${latitude}), 4326)::geography, clock_timestamp())
      ON CONFLICT ("driverId") DO UPDATE
      SET point = EXCLUDED.point, "reportedAt" = clock_timestamp()
      RETURNING "driverId", "reportedAt")
      SELECT report."reportedAt", ride.id AS "rideId"
      FROM report LEFT JOIN "Ride" ride ON ride."driverId" = report."driverId"
        AND ride.status IN ('ASSIGNED', 'IN_PROGRESS')
    `;
    return result;
  }

  trackedRide(id: string, riderId: string) {
    return this.prisma.ride.findFirst({
      where: { id, riderId, status: { in: activeDriverStatuses } },
      select: { id: true },
    });
  }

  nearby(input: NearbyDriversDto) {
    return this.prisma.$queryRaw<{ driverId: string; distanceMeters: number }[]>(nearbyDriversQuery(input));
  }

  find(userId: string) {
    return this.prisma.driverProfile.findUnique({ where: { userId }, include: { vehicle: true } });
  }

  updateAvailability(userId: string, available: boolean) {
    return this.prisma.driverProfile.update({
      where: { userId, ...(available ? { vehicle: { isNot: null } } : {}) },
      data: { available },
    });
  }

  listAvailable({ page, limit }: PaginationDto) {
    return this.prisma.driverProfile.findMany({
      where: {
        available: true,
        vehicle: { isNot: null },
        rides: { none: { status: { in: activeDriverStatuses } } },
      },
      select: { userId: true, available: true, user: { select: { name: true } }, vehicle: true },
      orderBy: { userId: 'asc' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }
}
