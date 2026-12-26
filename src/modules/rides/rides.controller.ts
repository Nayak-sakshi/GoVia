import { Body, Controller, createParamDecorator, Get, Header, HttpCode, Param, ParseUUIDPipe, Post, Query, type ExecutionContext } from '@nestjs/common';
import { ApiBearerAuth, ApiHeader, ApiParam, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { CurrentUser, Roles, type Principal } from '../../common/auth/access.decorators.js';
import { ApiException } from '../../common/exceptions/api.exception.js';
import { ApiEnvelope } from '../../common/responses/api-envelope.decorator.js';
import { ResponseMessage } from '../../common/responses/response-message.decorator.js';
import { Role } from '../../infrastructure/database/generated/client.js';
import { AssignRideDto, CreateBookingDto, ListRidesDto } from './ride.dto.js';
import { RidesService } from './rides.service.js';

const rideId = () => Param('id', new ParseUUIDPipe({ version: '4' }));
const requestKey = createParamDecorator((_: unknown, context: ExecutionContext) =>
  context.switchToHttp().getRequest<Request>().headers['idempotency-key']);
const requestKeyPipe = (optional = false) => new ParseUUIDPipe({
  optional,
  version: '4',
  exceptionFactory: () => new ApiException(400, 'INVALID_IDEMPOTENCY_KEY', 'Idempotency-Key must be a UUID v4'),
});

@ApiTags('Rides')
@ApiBearerAuth()
@Controller('rides')
export class RidesController {
  constructor(private readonly rides: RidesService) {}

  @Post()
  @Roles([Role.RIDER])
  @ResponseMessage('Ride booked')
  @ApiHeader({ name: 'Idempotency-Key', required: true, schema: { type: 'string', format: 'uuid' } })
  @ApiEnvelope(201, 'Ride booked')
  @ApiEnvelope(409, 'Booking conflicts with an existing ride')
  book(
    @CurrentUser() user: Principal,
    @requestKey(requestKeyPipe()) key: string,
    @Body() input: CreateBookingDto,
  ) {
    return this.rides.book(user.id, key, input);
  }

  @Get()
  @ApiEnvelope(200, 'Success')
  list(@CurrentUser() user: Principal, @Query() input: ListRidesDto) {
    return this.rides.list(user, input);
  }

  @Get('active')
  @Roles([Role.RIDER, Role.DRIVER])
  @Header('Cache-Control', 'private, no-store')
  @ResponseMessage('Current ride')
  @ApiEnvelope(200, 'Current ride', {
    type: 'object', required: ['ride'],
    properties: { ride: { type: 'object', nullable: true, description: 'Visible active ride or null when idle' } },
  })
  @ApiEnvelope(403, 'Rider or driver access required')
  active(@CurrentUser() user: Principal) {
    return this.rides.active(user);
  }

  @Get(':id')
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ApiEnvelope(200, 'Success')
  get(@CurrentUser() user: Principal, @rideId() id: string) {
    return this.rides.get(user, id);
  }

  @Get(':id/pickup-details')
  @Roles([Role.RIDER])
  @Header('Cache-Control', 'private, no-store')
  @ApiParam({ name: 'id', schema: { type: 'string', format: 'uuid' } })
  @ResponseMessage('Pickup details')
  @ApiEnvelope(200, 'Pickup details', {
    type: 'object', required: ['driverName', 'vehicle'],
    properties: {
      driverName: { type: 'string' },
      vehicle: {
        type: 'object', required: ['make', 'model', 'color', 'plate'],
        properties: {
          make: { type: 'string' }, model: { type: 'string' },
          color: { type: 'string' }, plate: { type: 'string' },
        },
      },
    },
  })
  @ApiEnvelope(403, 'Rider access required')
  @ApiEnvelope(404, 'Pickup details unavailable')
  pickupDetails(@CurrentUser() user: Principal, @rideId() id: string) {
    return this.rides.pickupDetails(id, user.id);
  }

  @Post(':id/assign')
  @HttpCode(200)
  @Roles([Role.ADMIN])
  @ApiEnvelope(200, 'Success')
  @ApiHeader({ name: 'Idempotency-Key', required: false, schema: { type: 'string', format: 'uuid' } })
  assign(
    @CurrentUser() user: Principal, @rideId() id: string, @Body() input: AssignRideDto,
    @requestKey(requestKeyPipe(true)) key?: string,
  ) {
    return this.rides.assign(user, id, input.driverId, key);
  }

  @Post(':id/start')
  @HttpCode(200)
  @Roles([Role.DRIVER])
  @ApiEnvelope(200, 'Success')
  @ApiHeader({ name: 'Idempotency-Key', required: false, schema: { type: 'string', format: 'uuid' } })
  start(
    @CurrentUser() user: Principal,
    @rideId() id: string,
    @requestKey(requestKeyPipe(true)) key?: string,
  ) {
    return this.rides.transition(user, id, 'start', key);
  }

  @Post(':id/complete')
  @HttpCode(200)
  @Roles([Role.DRIVER])
  @ApiEnvelope(200, 'Success')
  @ApiHeader({ name: 'Idempotency-Key', required: false, schema: { type: 'string', format: 'uuid' } })
  complete(
    @CurrentUser() user: Principal,
    @rideId() id: string,
    @requestKey(requestKeyPipe(true)) key?: string,
  ) {
    return this.rides.transition(user, id, 'complete', key);
  }

  @Post(':id/cancel')
  @HttpCode(200)
  @Roles([Role.RIDER, Role.ADMIN])
  @ApiEnvelope(200, 'Success')
  @ApiHeader({ name: 'Idempotency-Key', required: false, schema: { type: 'string', format: 'uuid' } })
  cancel(
    @CurrentUser() user: Principal,
    @rideId() id: string,
    @requestKey(requestKeyPipe(true)) key?: string,
  ) {
    return this.rides.transition(user, id, 'cancel', key);
  }
}
