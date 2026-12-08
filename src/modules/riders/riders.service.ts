import { Injectable, NotFoundException } from '@nestjs/common';
import { hasPrismaCode } from '../../infrastructure/database/prisma-error.js';
import { RidersRepository } from './riders.repository.js';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';

@Injectable()
export class RidersService {
  constructor(private readonly riders: RidersRepository) {}

  async notifications(userId: string, pagination: PaginationDto) {
    const rows = await this.riders.notifications(userId, pagination);
    return { items: rows.map(row => ({ ...row, eventId: row.eventId.toString() })), ...pagination };
  }

  async get(userId: string) {
    const rider = await this.riders.find(userId);
    if (!rider) throw new NotFoundException('Rider profile not found');
    return rider;
  }

  async updatePhone(userId: string, phone: string | null) {
    try {
      return await this.riders.updatePhone(userId, phone);
    } catch (error) {
      if (hasPrismaCode(error, 'P2025')) throw new NotFoundException('Rider profile not found');
      throw error;
    }
  }
}
