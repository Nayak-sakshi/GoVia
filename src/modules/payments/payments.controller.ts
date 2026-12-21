import { Controller, HttpCode, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type Principal } from '../../common/auth/access.decorators.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { ResponseMessage } from '../../common/responses/response-message.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@ApiBearerAuth()
@Controller('rides')
@Roles([Role.RIDER])
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post(':id/payment')
  @HttpCode(200)
  @ResponseMessage('Payment details')
  @ApiEnvelope(200, 'Payment details', {
    type: 'object',
    required: ['id', 'rideId', 'status', 'amountPaise', 'currency'],
    properties: {
      id: { type: 'string', format: 'uuid' },
      rideId: { type: 'string', format: 'uuid' },
      status: { type: 'string', enum: ['PENDING', 'PAID'] },
      amountPaise: { type: 'integer' },
      currency: { type: 'string', example: 'INR' },
    },
  })
  @ApiEnvelope(404, 'Ride not found')
  @ApiEnvelope(409, 'Ride is incomplete or has no booking fare')
  initiate(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @CurrentUser() user: Principal) {
    return this.payments.initiate(id, user.id);
  }

  @Post(':id/payment/checkout')
  @HttpCode(200)
  @ApiEnvelope(200, 'Razorpay checkout order', {
    type: 'object', required: ['keyId', 'orderId', 'amountPaise', 'currency'],
    properties: { keyId: { type: 'string' }, orderId: { type: 'string' }, amountPaise: { type: 'integer' }, currency: { type: 'string' } },
  })
  @ResponseMessage('Razorpay checkout order')
  checkout(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @CurrentUser() user: Principal) {
    return this.payments.checkout(id, user.id);
  }

  @Post(':id/payment/confirm')
  @HttpCode(200)
  @ApiEnvelope(200, 'Payment status checked')
  @ResponseMessage('Payment status checked')
  confirm(@Param('id', new ParseUUIDPipe({ version: '4' })) id: string, @CurrentUser() user: Principal) {
    return this.payments.confirm(id, user.id);
  }
}
