import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import type { Prisma } from '../../infrastructure/database/generated/client.js';

@Injectable()
export class RidersRepository {
  constructor(private readonly prisma: PrismaService) {}

  recordNotification(data: Prisma.RiderNotificationCreateManyInput) {
    return this.prisma.riderNotification.createMany({ data, skipDuplicates: true });
  }

  notifications(riderId: string, { page, limit }: PaginationDto) {
    return this.prisma.riderNotification.findMany({
      where: { riderId }, select: { eventId: true, rideId: true, status: true, occurredAt: true },
      orderBy: [{ occurredAt: 'desc' }, { eventId: 'desc' }], skip: (page - 1) * limit, take: limit,
    });
  }

  find(userId: string) {
    return this.prisma.riderProfile.findUnique({ where: { userId } });
  }

  updatePhone(userId: string, phone: string | null) {
    return this.prisma.riderProfile.update({ where: { userId }, data: { phone } });
  }
}
