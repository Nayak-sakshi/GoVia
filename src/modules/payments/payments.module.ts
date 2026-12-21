import { Module } from '@nestjs/common';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { PaymentsController } from './payments.controller.js';
import { PaymentsRepository } from './payments.repository.js';
import { PaymentsService } from './payments.service.js';
import { RazorpayClient } from './razorpay.client.js';
import { RazorpayWebhookController } from './razorpay-webhook.controller.js';

@Module({
  imports: [DatabaseModule],
  controllers: [PaymentsController, RazorpayWebhookController],
  providers: [PaymentsRepository, PaymentsService, RazorpayClient],
})
export class PaymentsModule {}
