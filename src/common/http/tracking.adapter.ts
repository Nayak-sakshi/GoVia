import type { INestApplication } from '@nestjs/common';
import { IoAdapter } from '@nestjs/platform-socket.io';
import type { Server, ServerOptions } from 'socket.io';

export class TrackingAdapter extends IoAdapter {
  constructor(app: INestApplication, private readonly origins: string[], private readonly limit: number) {
    super(app);
  }

  override createIOServer(port: number | undefined, options?: Partial<ServerOptions>): Server {
    const settings: Partial<ServerOptions> = {
      ...options,
      maxHttpBufferSize: this.limit,
      cors: { origin: this.origins },
      allowRequest: (request, callback) => {
        const { origin, host } = request.headers;
        const protocol = 'encrypted' in request.socket && request.socket.encrypted ? 'https' : 'http';
        callback(null, !origin || origin === `${protocol}://${host}` || this.origins.includes(origin));
      },
    };
    return super.createIOServer(port, settings);
  }
}
