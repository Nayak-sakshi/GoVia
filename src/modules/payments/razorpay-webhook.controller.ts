import { Controller, Headers, HttpCode, Post, Req, type RawBodyRequest } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { ApiHeader, ApiTags } from '@nestjs/swagger';
import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Request } from 'express';
import { Public } from '../../common/auth/access.decorators.js';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import type { Environment } from '../../config/env.validation.js';
import { PaymentsService } from './payments.service.js';

@ApiTags('Payments')
@Controller('webhooks/razorpay')
export class RazorpayWebhookController {
  constructor(private readonly config: ConfigService<Environment, true>, private readonly payments: PaymentsService) {}

  @Post()
  @Public(true)
  @HttpCode(200)
  @ApiHeader({ name: 'X-Razorpay-Signature', required: true })
  @ApiEnvelope(200, 'Success')
  @ApiEnvelope(401, 'Invalid webhook signature')
  async receive(@Req() request: RawBodyRequest<Request>, @Headers('x-razorpay-signature') signature?: string) {
    const secret = this.config.get('RAZORPAY_WEBHOOK_SECRET', { infer: true });
    if (!secret) throw new ApiException(503, 'WEBHOOK_DISABLED', 'Webhook secret is not configured');
    if (!request.rawBody || !signature || !/^[a-f0-9]{64}$/i.test(signature)
      || !timingSafeEqual(createHmac('sha256', secret).update(request.rawBody).digest(), Buffer.from(signature, 'hex'))) {
      throw new ApiException(401, 'INVALID_WEBHOOK_SIGNATURE', 'Invalid webhook signature');
    }
    if (typeof request.body?.event !== 'string') {
      throw new ApiException(400, 'INVALID_WEBHOOK_EVENT', 'Webhook event name is required');
    }
    if (request.body.event === 'order.paid') await this.payments.applyPaidOrder(request.body.payload?.order?.entity);
    return {};
  }
}
