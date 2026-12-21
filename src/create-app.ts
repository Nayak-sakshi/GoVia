import { VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { createValidationPipe } from './common/pipes/validation.pipe.js';
import { requestLogging } from './common/http/request-logging.middleware.js';
import type { Environment } from './config/env.validation.js';
import { setupSwagger } from './config/swagger.js';

export async function createApp() {
  const app = await NestFactory.create(AppModule, { abortOnError: false, rawBody: true });
  const config = app.get<ConfigService<Environment, true>>(ConfigService);
  app.use(requestLogging);
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  app.useGlobalPipes(createValidationPipe());
  if (config.get('SWAGGER_ENABLED', { infer: true })) setupSwagger(app);
  return { app, config };
}
