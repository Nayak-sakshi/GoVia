import { Injectable } from '@nestjs/common';
import type { BookRideDto } from '../rides/ride.dto.js';
import { PricingRepository } from './pricing.repository.js';

const tariff = { currency: 'INR', baseFarePaise: 3000, perKilometerPaise: 1200 } as const;

@Injectable()
export class PricingService {
  constructor(private readonly pricing: PricingRepository) {}

  async estimate(trip: BookRideDto) {
    const distanceMeters = await this.pricing.distanceMeters(trip);
    const distanceFarePaise = Math.round(distanceMeters * tariff.perKilometerPaise / 1000);
    return { ...tariff, distanceMeters, distanceFarePaise, totalPaise: tariff.baseFarePaise + distanceFarePaise };
  }
}
