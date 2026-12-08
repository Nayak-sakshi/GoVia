import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type Principal } from '../../common/auth/access.decorators.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { RidersService } from './riders.service.js';
import { UpdateRiderDto } from './update-rider.dto.js';

@ApiTags('Riders')
@ApiBearerAuth()
@Roles([Role.RIDER])
@Controller('riders')
export class RidersController {
  constructor(private readonly riders: RidersService) {}

  @Get('me/notifications')
  @ApiEnvelope(200, 'Success')
  notifications(@CurrentUser() user: Principal, @Query() pagination: PaginationDto) {
    return this.riders.notifications(user.id, pagination);
  }

  @Get('me')
  @ApiEnvelope(200, 'Success')
  me(@CurrentUser() user: Principal) {
    return this.riders.get(user.id);
  }

  @Patch('me')
  @ApiEnvelope(200, 'Success')
  updateMe(@CurrentUser() user: Principal, @Body() input: UpdateRiderDto) {
    return this.riders.updatePhone(user.id, input.phone);
  }
}
