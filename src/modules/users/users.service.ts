import { Injectable, NotFoundException } from '@nestjs/common';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { hasPrismaCode } from '../../infrastructure/database/prisma-error.js';
import type { Role } from '../../infrastructure/database/generated/client.js';
import { UsersRepository } from './users.repository.js';

@Injectable()
export class UsersService {
  constructor(private readonly users: UsersRepository) {}

  async create(email: string, name: string, passwordHash: string, role: Role) {
    try {
      return await this.users.create(email, name, passwordHash, role);
    } catch (error) {
      if (hasPrismaCode(error, 'P2002')) throw new ApiException(409, 'EMAIL_TAKEN', 'Email is already registered');
      throw error;
    }
  }

  async get(id: string) {
    const user = await this.users.findPublicUser(id);
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async updateName(id: string, name: string) {
    try {
      return await this.users.updateName(id, name);
    } catch (error) {
      if (hasPrismaCode(error, 'P2025')) throw new NotFoundException('User not found');
      throw error;
    }
  }

  async list(pagination: PaginationDto) {
    return { items: await this.users.list(pagination), ...pagination };
  }
}
