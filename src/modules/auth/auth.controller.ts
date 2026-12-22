import { Body, Controller, HttpCode, Post, UseGuards } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { Public } from '../../common/auth/access.decorators.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { ResponseMessage } from '../../common/responses/response-message.decorator.js';
import { CredentialsDto, RegisterDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';
import { AuthAction, AuthRateLimitGuard } from './auth-rate-limit.guard.js';

@ApiTags('Auth')
@Public(true)
@UseGuards(AuthRateLimitGuard)
@ApiEnvelope(429, 'Too many attempts. Try again later.', {
  type: 'object', properties: { code: { type: 'string', example: 'AUTH_RATE_LIMITED' } },
})
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post('register')
  @AuthAction('register')
  @ResponseMessage('Account created')
  @ApiEnvelope(201, 'Account created')
  @ApiEnvelope(409, 'Email is already registered')
  register(@Body() input: RegisterDto) {
    return this.auth.register(input);
  }

  @Post('login')
  @AuthAction('login')
  @HttpCode(200)
  @ResponseMessage('Signed in')
  @ApiEnvelope(200, 'Signed in', {
    type: 'object',
    required: ['accessToken', 'tokenType', 'expiresIn'],
    properties: { accessToken: { type: 'string' }, tokenType: { type: 'string' }, expiresIn: { type: 'integer' } },
  })
  @ApiEnvelope(401, 'Invalid email or password')
  login(@Body() input: CredentialsDto) {
    return this.auth.login(input);
  }
}
