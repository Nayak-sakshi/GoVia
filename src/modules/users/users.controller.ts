import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type Principal } from '../../common/auth/access.decorators.js';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { UpdateUserDto } from './update-user.dto.js';
import { UsersService } from './users.service.js';

@ApiTags('Users')
@ApiBearerAuth()
@Controller('users')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get('me')
  @ApiEnvelope(200, 'Success')
  me(@CurrentUser() user: Principal) {
    return this.users.get(user.id);
  }

  @Patch('me')
  @ApiEnvelope(200, 'Success')
  updateMe(@CurrentUser() user: Principal, @Body() input: UpdateUserDto) {
    return this.users.updateName(user.id, input.name);
  }

  @Get()
  @Roles([Role.ADMIN])
  @ApiEnvelope(200, 'Success')
  list(@Query() pagination: PaginationDto) {
    return this.users.list(pagination);
  }
}
