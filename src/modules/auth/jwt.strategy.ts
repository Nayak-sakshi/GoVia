import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { isUUID } from 'class-validator';
import { ExtractJwt, Strategy } from 'passport-jwt';
import type { Environment } from '../../config/env.validation.js';
import { UsersRepository } from '../users/users.repository.js';
import { tokenAudience, tokenIssuer } from './token.config.js';

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(config: ConfigService<Environment, true>, private readonly users: UsersRepository) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      secretOrKey: config.get('JWT_SECRET', { infer: true }),
      algorithms: ['HS256'],
      issuer: tokenIssuer,
      audience: tokenAudience,
    });
  }

  async validate(payload: { sub?: unknown }) {
    if (typeof payload.sub !== 'string' || !isUUID(payload.sub)) throw new UnauthorizedException();
    const user = await this.users.findPrincipal(payload.sub);
    if (!user) throw new UnauthorizedException();
    return user;
  }
}
