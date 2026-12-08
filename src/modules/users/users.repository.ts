import { Injectable } from '@nestjs/common';
import type { Principal } from '../../common/auth/access.decorators.js';
import type { PaginationDto } from '../../common/dto/pagination.dto.js';
import { Role, type Prisma } from '../../infrastructure/database/generated/client.js';
import { PrismaService } from '../../infrastructure/database/prisma.service.js';

const publicUserSelect = {
  id: true, email: true, name: true, role: true, createdAt: true, updatedAt: true,
} satisfies Prisma.UserSelect;

@Injectable()
export class UsersRepository {
  constructor(private readonly prisma: PrismaService) {}

  create(email: string, name: string, passwordHash: string, role: Role) {
    return this.prisma.user.create({
      data: {
        email, name, passwordHash, role,
        rider: role === Role.RIDER ? { create: {} } : undefined,
        driver: role === Role.DRIVER ? { create: {} } : undefined,
      },
      select: publicUserSelect,
    });
  }

  findCredentials(email: string) {
    return this.prisma.user.findUnique({ where: { email }, select: { id: true, passwordHash: true } });
  }

  findPrincipal(id: string): Promise<Principal | null> {
    return this.prisma.user.findUnique({ where: { id }, select: { id: true, role: true } });
  }

  findPublicUser(id: string) {
    return this.prisma.user.findUnique({ where: { id }, select: publicUserSelect });
  }

  updateName(id: string, name: string) {
    return this.prisma.user.update({ where: { id }, data: { name }, select: publicUserSelect });
  }

  list({ page, limit }: PaginationDto) {
    return this.prisma.user.findMany({
      select: publicUserSelect,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      skip: (page - 1) * limit,
      take: limit,
    });
  }
}
