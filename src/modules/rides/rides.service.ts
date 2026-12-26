import { Injectable, NotFoundException } from '@nestjs/common';
import type { Principal } from '../../common/auth/access.decorators.js';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { RideStatus } from '../../infrastructure/database/generated/client.js';
import { hasPrismaCode } from '../../infrastructure/database/prisma-error.js';
import { PricingService } from '../pricing/pricing.service.js';
import type { BookRideDto, CreateBookingDto, ListRidesDto } from './ride.dto.js';
import { rideTransitions, type RideAction } from './ride-lifecycle.js';
import { type RideRecord, RidesRepository } from './rides.repository.js';

function rideResponse(ride: RideRecord) {
  return {
    id: ride.id,
    riderId: ride.riderId,
    driverId: ride.driverId,
    status: ride.status,
    fare: ride.fare,
    pickup: { address: ride.pickupAddress, latitude: ride.pickupLatitude, longitude: ride.pickupLongitude },
    dropoff: { address: ride.dropoffAddress, latitude: ride.dropoffLatitude, longitude: ride.dropoffLongitude },
    createdAt: ride.createdAt,
    updatedAt: ride.updatedAt,
  };
}

function invalidTransition() {
  return new ApiException(409, 'INVALID_RIDE_TRANSITION', 'Ride cannot make that transition from its current status');
}

@Injectable()
export class RidesService {
  constructor(private readonly rides: RidesRepository, private readonly pricing: PricingService) {}

  private replay(existing: RideRecord, input: CreateBookingDto) {
    const response = rideResponse(existing);
    const sameLocation = (a: BookRideDto['pickup'], b: BookRideDto['pickup']) =>
      a.address === b.address && a.latitude === b.latitude && a.longitude === b.longitude;
    if (!sameLocation(response.pickup, input.pickup) || !sameLocation(response.dropoff, input.dropoff)
      || (input.expectedTotalPaise !== undefined && input.expectedTotalPaise !== response.fare?.totalPaise)) {
      throw new ApiException(409, 'IDEMPOTENCY_KEY_REUSED', 'Idempotency key was used with different ride details');
    }
    return response;
  }

  async book(riderId: string, requestKey: string, input: CreateBookingDto) {
    const previous = await this.rides.findByRequestKey(riderId, requestKey);
    if (previous) return this.replay(previous, input);
    const fare = await this.pricing.estimate(input);
    if (input.expectedTotalPaise !== undefined && fare.totalPaise !== input.expectedTotalPaise) {
      throw new ApiException(409, 'FARE_CHANGED', 'Fare differs from the expected amount. Request a new estimate');
    }
    try {
      return rideResponse(await this.rides.book(riderId, requestKey, input, fare));
    } catch (error) {
      if (!hasPrismaCode(error, 'P2002')) throw error;
      const existing = await this.rides.findByRequestKey(riderId, requestKey);
      if (!existing) throw new ApiException(409, 'RIDER_ALREADY_ACTIVE', 'Rider already has an active ride');
      return this.replay(existing, input);
    }
  }

  private async findVisible(user: Principal, id: string) {
    const ride = await this.rides.find(id, user);
    if (!ride) throw new NotFoundException('Ride not found');
    return ride;
  }

  async get(user: Principal, id: string) {
    return rideResponse(await this.findVisible(user, id));
  }

  async active(user: Principal) {
    const ride = await this.rides.findActive(user);
    return { ride: ride ? rideResponse(ride) : null };
  }

  async pickupDetails(id: string, riderId: string) {
    const driver = (await this.rides.pickupDetails(id, riderId))?.driver;
    if (!driver?.vehicle) throw new NotFoundException('Pickup details unavailable');
    return { driverName: driver.user.name, vehicle: driver.vehicle };
  }

  async list(user: Principal, input: ListRidesDto) {
    const items = (await this.rides.list(user, input)).map(rideResponse);
    return { items, page: input.page, limit: input.limit };
  }

  async assign(user: Principal, id: string, requestedDriverId: string, key?: string) {
    const driverId = requestedDriverId.toLowerCase();
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const ride = await this.rides.assign(id, user, driverId, key);
        if (!ride) throw new NotFoundException('Ride not found');
        if (ride.status === RideStatus.ASSIGNED && ride.driverId === driverId) return rideResponse(ride);
        throw invalidTransition();
      } catch (error) {
        if (hasPrismaCode(error, 'P2002')) throw new ApiException(409, 'DRIVER_ALREADY_ACTIVE', 'Driver already has an active ride');
        if (hasPrismaCode(error, 'P2003')) throw new NotFoundException('Driver not found');
        if (!hasPrismaCode(error, 'P2034')) throw error;
      }
    }
    throw new ApiException(409, 'RIDE_WRITE_CONFLICT', 'Ride changed concurrently. Retry the request');
  }

  async transition(user: Principal, id: string, action: RideAction, key?: string) {
    const { from, to } = rideTransitions[action];
    const ride = await this.rides.transition(id, user, from, to, key);
    if (!ride) throw new NotFoundException('Ride not found');
    if (ride.status !== to) throw invalidTransition();
    return rideResponse(ride);
  }
}
