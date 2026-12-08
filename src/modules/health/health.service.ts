import { Injectable } from '@nestjs/common';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

@Injectable()
export class HealthService {
  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<{ database: 'up' }> {
    try {
      await this.prisma.$queryRaw`SELECT 1`;
      return { database: 'up' };
    } catch {
      throw new ApiException(503, 'DATABASE_UNAVAILABLE', 'Service is unavailable');
    }
  }
}
