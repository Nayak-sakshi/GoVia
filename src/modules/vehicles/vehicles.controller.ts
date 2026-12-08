import { Body, Controller, Get, Put } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type Principal } from '../../common/auth/access.decorators.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { SaveVehicleDto } from './save-vehicle.dto.js';
import { VehiclesService } from './vehicles.service.js';

@ApiTags('Vehicles')
@ApiBearerAuth()
@Roles([Role.DRIVER])
@Controller('vehicles')
export class VehiclesController {
  constructor(private readonly vehicles: VehiclesService) {}

  @Get('me')
  @ApiEnvelope(200, 'Success')
  me(@CurrentUser() user: Principal) {
    return this.vehicles.get(user.id);
  }

  @Put('me')
  @ApiEnvelope(200, 'Success')
  save(@CurrentUser() user: Principal, @Body() input: SaveVehicleDto) {
    return this.vehicles.save(user.id, input);
  }
}
