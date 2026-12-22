import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import type { Environment } from '../../config/env.validation.js';
import { UsersModule } from '../users/users.module.js';
import { DatabaseModule } from '../../infrastructure/database/database.module.js';
import { AuthRateLimitGuard } from './auth-rate-limit.guard.js';
import { AuthRateLimitRepository } from './auth-rate-limit.repository.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { JwtStrategy } from './jwt.strategy.js';
import { PasswordService } from './password.service.js';
import { tokenAudience, tokenIssuer } from './token.config.js';

@Module({
  imports: [
    UsersModule,
    DatabaseModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Environment, true>) => ({
        secret: config.get('JWT_SECRET', { infer: true }),
        signOptions: {
          algorithm: 'HS256',
          issuer: tokenIssuer,
          audience: tokenAudience,
          expiresIn: config.get('JWT_TTL_SECONDS', { infer: true }),
        },
      }),
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, PasswordService, AuthRateLimitGuard, AuthRateLimitRepository],
  exports: [AuthService, JwtModule, JwtStrategy],
})
export class AuthModule {}
