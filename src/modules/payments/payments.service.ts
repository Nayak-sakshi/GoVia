import { Injectable } from '@nestjs/common';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { RideStatus } from '../../infrastructure/database/generated/client.js';
import { PaymentsRepository } from './payments.repository.js';
import { RazorpayClient, verifiedOrder } from './razorpay.client.js';

@Injectable()
export class PaymentsService {
  constructor(private readonly payments: PaymentsRepository, private readonly razorpay: RazorpayClient) {}

  private async paymentForRide(rideId: string, riderId: string) {
    const ride = await this.payments.findOwnedRide(rideId, riderId);
    if (!ride) throw new ApiException(404, 'RIDE_NOT_FOUND', 'Ride not found');
    if (ride.status !== RideStatus.COMPLETED) {
      throw new ApiException(409, 'RIDE_NOT_COMPLETED', 'Payment requires a completed ride');
    }
    if (!ride.fare) throw new ApiException(409, 'FARE_UNAVAILABLE', 'Ride has no booking fare');
    const payment = await this.payments.initiate(rideId);
    return { ...payment, amountPaise: ride.fare.totalPaise, currency: ride.fare.currency };
  }

  async initiate(rideId: string, riderId: string) {
    const { orderId, ...payment } = await this.paymentForRide(rideId, riderId);
    return payment;
  }

  async checkout(rideId: string, riderId: string) {
    const payment = await this.paymentForRide(rideId, riderId);
    if (payment.status === 'PAID') throw new ApiException(409, 'ALREADY_PAID', 'Ride is already paid');
    const keyId = this.razorpay.keyId();
    let orderId = payment.orderId;
    if (!orderId) {
      const created = await this.razorpay.findOrCreate({
        receipt: payment.id, amount: payment.amountPaise, currency: payment.currency,
      });
      orderId = (await this.payments.bindOrder(payment.id, created)).orderId;
    }
    return { keyId, orderId, amountPaise: payment.amountPaise, currency: payment.currency };
  }

  async confirm(rideId: string, riderId: string) {
    const { orderId, ...payment } = await this.paymentForRide(rideId, riderId);
    if (payment.status === 'PAID') return payment;
    if (!orderId) throw new ApiException(409, 'CHECKOUT_REQUIRED', 'Start checkout for this ride first');
    const paid = await this.razorpay.isPaid(orderId, {
      receipt: payment.id, amount: payment.amountPaise, currency: payment.currency,
    });
    if (paid) payment.status = (await this.payments.markPaid(payment.id, orderId)).status;
    return payment;
  }

  async applyPaidOrder(order: unknown) {
    const invalid = () => new ApiException(400, 'INVALID_PAID_ORDER', 'Webhook order does not match the expected paid fare');
    if (!order || typeof order !== 'object' || !('id' in order) || typeof order.id !== 'string'
      || !/^order_[a-zA-Z0-9]+$/.test(order.id)) throw invalid();
    const payment = await this.payments.findByOrder(order.id);
    if (!payment) return;
    const verified = verifiedOrder(order, {
      receipt: payment.id, amount: payment.fare.totalPaise, currency: payment.fare.currency,
    }, invalid);
    if (!verified.paid) throw invalid();
    if (payment.status !== 'PAID') await this.payments.markPaid(payment.id, verified.id);
  }
}
