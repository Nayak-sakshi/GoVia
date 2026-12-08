import { Body, Controller, Get, Patch, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, Roles, type Principal } from '../../common/auth/access.decorators.js';
import { PaginationDto } from '../../common/dto/pagination.dto.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { DriversService } from './drivers.service.js';
import { UpdateAvailabilityDto } from './update-availability.dto.js';
import { DriverLocationDto, NearbyDriversDto } from './driver-location.dto.js';

@ApiTags('Drivers')
@ApiBearerAuth()
@Controller('drivers')
export class DriversController {
  constructor(private readonly drivers: DriversService) {}

  @Patch('me/location')
  @Roles([Role.DRIVER])
  @ApiEnvelope(200, 'Success')
  reportLocation(@CurrentUser() user: Principal, @Body() input: DriverLocationDto) {
    return this.drivers.reportLocation(user.id, input);
  }

  @Get('nearby')
  @Roles([Role.ADMIN])
  @ApiEnvelope(200, 'Success')
  nearby(@Query() input: NearbyDriversDto) {
    return this.drivers.nearby(input);
  }

  @Get('me')
  @Roles([Role.DRIVER])
  @ApiEnvelope(200, 'Success')
  me(@CurrentUser() user: Principal) {
    return this.drivers.get(user.id);
  }

  @Patch('me/availability')
  @Roles([Role.DRIVER])
  @ApiEnvelope(200, 'Success')
  updateAvailability(@CurrentUser() user: Principal, @Body() input: UpdateAvailabilityDto) {
    return this.drivers.setAvailability(user.id, input.available);
  }

  @Get('available')
  @Roles([Role.ADMIN])
  @ApiEnvelope(200, 'Success')
  available(@Query() pagination: PaginationDto) {
    return this.drivers.listAvailable(pagination);
  }
}
