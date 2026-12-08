import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Environment } from '../../config/env.validation.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { UsersRepository } from '../users/users.repository.js';
import { UsersService } from '../users/users.service.js';
import type { CreateAdminDto, CredentialsDto, RegisterDto } from './auth.dto.js';
import { PasswordService } from './password.service.js';

@Injectable()
export class AuthService {
  constructor(
    private readonly users: UsersService,
    private readonly usersRepository: UsersRepository,
    private readonly passwords: PasswordService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService<Environment, true>,
  ) {}

  async register({ email, name, password, role }: RegisterDto) {
    return this.users.create(email, name, await this.passwords.hash(password), role);
  }

  async createAdmin({ email, name, password }: CreateAdminDto) {
    return this.users.create(email, name, await this.passwords.hash(password), Role.ADMIN);
  }

  async login({ email, password }: CredentialsDto) {
    const credentials = await this.usersRepository.findCredentials(email);
    const valid = await this.passwords.verify(password, credentials?.passwordHash);
    if (!credentials || !valid) throw new UnauthorizedException('Invalid email or password');

    const expiresIn = this.config.get('JWT_TTL_SECONDS', { infer: true });
    const accessToken = await this.jwt.signAsync({ sub: credentials.id });
    return { accessToken, tokenType: 'Bearer', expiresIn };
  }
}
