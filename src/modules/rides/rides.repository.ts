import { defaultRadiusMeters, nearbyDriversQuery } from '../drivers/nearby-drivers.query.js';
import { hasPrismaCode } from '../../infrastructure/database/prisma-error.js';
import { Injectable } from '@nestjs/common';
import { type Principal } from '../../common/auth/access.decorators.js';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { Prisma, RideStatus, Role, type RideFare } from '../../infrastructure/database/generated/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { BookRideDto, ListRidesDto } from './ride.dto.js';
import { activeDriverStatuses } from './ride-lifecycle.js';

class DriverClaimConflict extends Error {}

const rideSelect = {
  id: true, riderId: true, driverId: true, status: true,
  pickupAddress: true, pickupLatitude: true, pickupLongitude: true,
  dropoffAddress: true, dropoffLatitude: true, dropoffLongitude: true,
  createdAt: true, updatedAt: true,
  fare: { select: {
    currency: true, baseFarePaise: true, perKilometerPaise: true,
    distanceMeters: true, distanceFarePaise: true, totalPaise: true,
  } },
} satisfies Prisma.RideSelect;

export type RideRecord = Prisma.RideGetPayload<{ select: typeof rideSelect }>;

function visibility(user: Principal): Pick<Prisma.RideWhereInput, 'riderId' | 'driverId'> {
  switch (user.role) {
    case Role.RIDER: return { riderId: user.id };
    case Role.DRIVER: return { driverId: user.id };
    case Role.ADMIN: return {};
  }
}

@Injectable()
export class RidesRepository {
  constructor(private readonly prisma: PrismaService) {}

  async book(riderId: string, requestKey: string, { pickup, dropoff }: BookRideDto, fare: Omit<RideFare, 'rideId'>) {
    const data = {
      riderId, requestKey, fare: { create: fare },
      pickupAddress: pickup.address, pickupLatitude: pickup.latitude, pickupLongitude: pickup.longitude,
      dropoffAddress: dropoff.address, dropoffLatitude: dropoff.latitude, dropoffLongitude: dropoff.longitude,
    };
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        return await this.prisma.$transaction(async (tx) => {
          const ride = await tx.ride.create({ data, select: rideSelect });
          const [candidate] = await tx.$queryRaw<{ driverId: string }[]>(nearbyDriversQuery({
            latitude: pickup.latitude, longitude: pickup.longitude, radiusMeters: defaultRadiusMeters, limit: 1,
          }, true));
          if (!candidate) return ride;
          try {
            const assigned = await this.claim(tx, ride.id, candidate.driverId);
            if (!assigned) throw new DriverClaimConflict();
            return assigned;
          } catch (error) {
            if (hasPrismaCode(error, 'P2002')) throw new DriverClaimConflict();
            throw error;
          }
        });
      } catch (error) {
        if (!(error instanceof DriverClaimConflict) && !hasPrismaCode(error, 'P2034')) throw error;
      }
    }
    // Preserve the booking for manual dispatch after repeated claim conflicts.
    return this.prisma.ride.create({ data, select: rideSelect });
  }

  findByRequestKey(riderId: string, requestKey: string) {
    return this.prisma.ride.findUnique({
      where: { riderId_requestKey: { riderId, requestKey } },
      select: rideSelect,
    });
  }

  find(id: string, user: Principal) {
    return this.prisma.ride.findUnique({ where: { id, ...visibility(user) }, select: rideSelect });
  }

  findActive(user: Principal) {
    const statuses = user.role === Role.DRIVER
      ? activeDriverStatuses
      : [RideStatus.REQUESTED, ...activeDriverStatuses];
    return this.prisma.ride.findFirst({
      where: { ...visibility(user), status: { in: statuses } },
      select: rideSelect,
    });
  }

  pickupDetails(id: string, riderId: string) {
    return this.prisma.ride.findUnique({
      where: { id, riderId, status: { in: activeDriverStatuses } },
      select: { driver: { select: {
        user: { select: { name: true } },
        vehicle: { select: { make: true, model: true, color: true, plate: true } },
      } } },
    });
  }

  list(user: Principal, { page, limit, status }: ListRidesDto) {
    return this.prisma.ride.findMany({
      where: { ...visibility(user), status },
      select: rideSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
  }

  private async applyTransition(
    db: Prisma.TransactionClient, id: string, user: Principal, from: RideStatus[], to: RideStatus,
  ) {
    const where = { id, ...visibility(user) };
    await db.ride.updateMany({
      where: { ...where, status: { in: from } },
      data: { status: to },
    });
    return db.ride.findUnique({ where, select: rideSelect });
  }

  transition(id: string, user: Principal, from: RideStatus[], to: RideStatus, key?: string) {
    if (!key) return this.prisma.$transaction(tx => this.applyTransition(tx, id, user, from, to));
    return this.prisma.$transaction(tx => this.withReceipt(
      tx, id, user, key, to, () => this.applyTransition(tx, id, user, from, to),
    ));
  }

  private async withReceipt(
    tx: Prisma.TransactionClient, id: string, user: Principal, key: string, to: RideStatus,
    apply: () => Promise<RideRecord | null>, driverId?: string,
  ) {
    const where = { id, ...visibility(user) };
    if (!await tx.ride.findUnique({ where, select: { id: true } })) return null;
    // Serialize receipt lookup and state changes across API instances.
    await tx.$queryRaw`SELECT id FROM "Ride" WHERE id = ${id}::uuid FOR UPDATE`;
    const identity = { rideId: id, actorId: user.id, requestKey: key };
    const receipt = await tx.rideTransitionReceipt.findUnique({
      where: { rideId_actorId_requestKey: identity },
    });
    if (receipt) {
      if (receipt.status !== to || (driverId !== undefined && receipt.driverId !== driverId)) {
        throw new ApiException(409, 'IDEMPOTENCY_KEY_REUSED', 'Key was used for a different ride request');
      }
      const ride = await tx.ride.findUnique({ where, select: rideSelect });
      return ride && { ...ride, status: receipt.status, updatedAt: receipt.updatedAt, driverId: receipt.driverId };
    }

    const ride = await apply();
    if (ride?.status === to && (driverId === undefined || ride.driverId === driverId)) {
      await tx.rideTransitionReceipt.createMany({
        skipDuplicates: true,
        data: { ...identity, status: to, updatedAt: ride.updatedAt, driverId: ride.driverId },
      });
    }
    return ride;
  }

  private async claim(tx: Prisma.TransactionClient, id: string, driverId: string) {
    const { count } = await tx.ride.updateMany({
      where: { id, status: RideStatus.REQUESTED, driverId: null },
      data: { status: RideStatus.ASSIGNED, driverId },
    });
    return count ? tx.ride.findUniqueOrThrow({ where: { id }, select: rideSelect }) : null;
  }

  private async applyAssignment(tx: Prisma.TransactionClient, id: string, driverId: string) {
    const ride = await this.claim(tx, id, driverId);
    if (ride) {
      const driver = await tx.driverProfile.findUnique({
        where: { userId: driverId, available: true, vehicle: { isNot: null } },
        select: { userId: true },
      });
      if (!driver) throw new ApiException(409, 'DRIVER_UNAVAILABLE', 'Driver must be available and have a vehicle');
    }
    return ride ?? tx.ride.findUnique({ where: { id }, select: rideSelect });
  }

  assign(id: string, user: Principal, driverId: string, key?: string) {
    return this.prisma.$transaction(tx => {
      const apply = () => this.applyAssignment(tx, id, driverId);
      return key ? this.withReceipt(tx, id, user, key, RideStatus.ASSIGNED, apply, driverId) : apply();
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
  }
}
