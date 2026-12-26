import { VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import helmet from 'helmet';
import { resolve } from 'node:path';
import { AppModule } from './app.module.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';
import { requestIdHeader, requestLogging } from './common/http/request-logging.middleware.js';
import { TrackingAdapter } from './common/http/tracking.adapter.js';
import { HttpMetrics } from './common/http/http-metrics.js';
import type { Environment } from './config/env.validation.js';
import { setupSwagger } from './config/swagger.js';

export async function createApp() {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { abortOnError: false, rawBody: true });
  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  const metrics = config.get('METRICS_TOKEN', { infer: true }) ? app.get(HttpMetrics) : undefined;
  app.use(requestLogging.bind(null, metrics));
  const production = config.get('NODE_ENV', { infer: true }) === 'production';
  app.use(helmet({
    strictTransportSecurity: production,
    contentSecurityPolicy: { directives: {
      upgradeInsecureRequests: production ? [] : null,
      scriptSrc: ["'self'", 'https://checkout.razorpay.com'],
      frameSrc: ["'self'", 'https://*.razorpay.com'],
      connectSrc: ["'self'", 'https://*.razorpay.com'],
      imgSrc: ["'self'", 'data:', 'https://tile.openstreetmap.org', 'https://*.razorpay.com'],
    } },
  }));
  const origins = config.get('CORS_ORIGINS', { infer: true });
  const limit = config.get('BODY_LIMIT_BYTES', { infer: true });
  if (origins.length) {
    app.enableCors({
      origin: origins,
      allowedHeaders: ['Authorization', 'Content-Type', 'Idempotency-Key'],
      exposedHeaders: [requestIdHeader, 'Retry-After'],
    });
  }
  app.useBodyParser('json', { limit });
  app.useBodyParser('urlencoded', { extended: true, limit });
  app.useWebSocketAdapter(new TrackingAdapter(app, origins, limit));
  app.useStaticAssets(resolve('dist/web'));
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(createValidationPipe());
  if (config.get('SWAGGER_ENABLED', { infer: true })) setupSwagger(app);
  return { app, config };
}
