import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { BookRideDto } from '../rides/ride.dto.js';

@Injectable()
export class PricingRepository {
  constructor(private readonly db: PrismaService) {}

  async distanceMeters({ pickup, dropoff }: BookRideDto): Promise<number> {
    const [result] = await this.db.$queryRaw<{ meters: number }[]>`
      SELECT round(ST_Distance(
        ST_SetSRID(ST_MakePoint(${pickup.longitude}, ${pickup.latitude}), 4326)::geography,
        ST_SetSRID(ST_MakePoint(${dropoff.longitude}, ${dropoff.latitude}), 4326)::geography
      ))::integer AS meters
    `;
    return result.meters;
  }
}
