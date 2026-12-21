import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class PaymentsRepository {
  constructor(private readonly prisma: PrismaService) {}

  findOwnedRide(rideId: string, riderId: string) {
    return this.prisma.ride.findFirst({
      where: { id: rideId, riderId },
      select: { status: true, fare: { select: { totalPaise: true, currency: true } } },
    });
  }

  async initiate(rideId: string) {
    const [, payment] = await this.prisma.$transaction([
      this.prisma.payment.createMany({ data: [{ rideId }], skipDuplicates: true }),
      this.prisma.payment.findUniqueOrThrow({ where: { rideId } }),
    ]);
    return payment;
  }

  async bindOrder(id: string, orderId: string) {
    const [, payment] = await this.prisma.$transaction([
      this.prisma.payment.updateMany({ where: { id, orderId: null }, data: { orderId } }),
      this.prisma.payment.findUniqueOrThrow({ where: { id } }),
    ]);
    return payment;
  }

  markPaid(id: string, orderId: string) {
    return this.prisma.payment.update({ where: { id, orderId }, data: { status: 'PAID' } });
  }

  findByOrder(orderId: string) {
    return this.prisma.payment.findUnique({
      where: { orderId },
      select: { id: true, status: true, fare: { select: { totalPaise: true, currency: true } } },
    });
  }
}
