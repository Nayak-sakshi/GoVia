import 'reflect-metadata';
import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from '../../app.module.js';
import { createValidationPipe } from '../../common/pipes/validation.pipe.js';
import { CreateAdminDto } from './auth.dto.js';
import { AuthService } from './auth.service.js';

async function main(): Promise<void> {
  const input: CreateAdminDto = await createValidationPipe().transform({
    email: process.env.ADMIN_EMAIL,
    name: process.env.ADMIN_NAME,
    password: process.env.ADMIN_PASSWORD,
  }, { type: 'body', metatype: CreateAdminDto });
  const app = await NestFactory.createApplicationContext(AppModule, { logger: false, abortOnError: false });
  try {
    const admin = await app.get(AuthService).createAdmin(input);
    console.log(`Admin created (${admin.id})`);
  } finally {
    await app.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Admin creation failed');
  process.exitCode = 1;
});
