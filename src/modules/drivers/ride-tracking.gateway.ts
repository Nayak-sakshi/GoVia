import { JwtService } from '@nestjs/jwt';
import { WebSocketGateway, WebSocketServer, type OnGatewayConnection, type OnGatewayInit } from '@nestjs/websockets';
import { isUUID } from 'class-validator';
import type { Namespace, Socket } from 'socket.io';
import { apiResponse } from '../../common/responses/api-response.js';
import { JwtStrategy } from '../auth/jwt.strategy.js';
import { tokenAudience, tokenIssuer } from '../auth/token.config.js';
import type { DriverLocationDto } from './driver-location.dto.js';
import { DriversRepository } from './drivers.repository.js';

@WebSocketGateway({ namespace: '/ride-tracking', serveClient: false })
export class RideTrackingGateway implements OnGatewayInit, OnGatewayConnection {
  @WebSocketServer()
  private namespace!: Namespace;

  constructor(
    private readonly jwt: JwtService,
    private readonly accounts: JwtStrategy,
    private readonly drivers: DriversRepository,
  ) {}

  afterInit(namespace: Namespace): void {
    namespace.use(async (socket, next) => {
      const { token, rideId } = socket.handshake.auth;
      try {
        if (typeof token !== 'string' || !isUUID(rideId, '4')) throw new Error();
        const claims = await this.jwt.verifyAsync<{ sub: string; exp: number }>(token, {
          algorithms: ['HS256'], issuer: tokenIssuer, audience: tokenAudience,
        });
        const user = await this.accounts.validate(claims);
        const ride = user.role === 'RIDER' && await this.drivers.trackedRide(rideId, user.id);
        if (!ride || !Number.isFinite(claims.exp) || claims.exp * 1000 <= Date.now()) throw new Error();
        socket.data.expiresAt = claims.exp * 1000;
        await socket.join(ride.id);
      } catch {
        return next(new Error('Ride tracking access denied'));
      }
      next();
    });
  }

  handleConnection(socket: Socket): void {
    const timer = setTimeout(() => socket.disconnect(), socket.data.expiresAt - Date.now());
    socket.once('disconnect', () => clearTimeout(timer));
  }

  publish(rideId: string, location: DriverLocationDto, reportedAt: Date): void {
    this.namespace.to(rideId).emit('driver.location', apiResponse(200, 'Driver location updated', {
      rideId, ...location, reportedAt,
    }));
  }
}
