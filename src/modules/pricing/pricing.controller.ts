import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '../../common/auth/access.decorators.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { BookRideDto } from '../rides/ride.dto.js';
import { PricingService } from './pricing.service.js';

@ApiTags('Pricing')
@ApiBearerAuth()
@Roles([Role.RIDER])
@Controller('pricing')
export class PricingController {
  constructor(private readonly pricing: PricingService) {}

  @Post('estimate')
  @HttpCode(200)
  @ApiEnvelope(200, 'Success', {
    type: 'object',
    required: ['currency', 'baseFarePaise', 'perKilometerPaise', 'distanceMeters', 'distanceFarePaise', 'totalPaise'],
    properties: {
      currency: { type: 'string', enum: ['INR'] },
      baseFarePaise: { type: 'integer', example: 3000 },
      perKilometerPaise: { type: 'integer', example: 1200 },
      distanceMeters: { type: 'integer', minimum: 0 },
      distanceFarePaise: { type: 'integer', minimum: 0 },
      totalPaise: { type: 'integer', minimum: 0 },
    },
  })
  estimate(@Body() trip: BookRideDto) {
    return this.pricing.estimate(trip);
  }
}
