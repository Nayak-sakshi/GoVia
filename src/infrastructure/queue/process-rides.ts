import 'reflect-metadata';
import 'dotenv/config';
import { ConfigService } from '@nestjs/config';
import { UnrecoverableError, Worker } from 'bullmq';
import { RidersRepository } from '../../modules/riders/riders.repository.js';
import { PrismaService } from '../database/prisma.service.js';
import { parseRideEvent, rideQueueConfig } from './ride-event-queue.js';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { name, connection } = rideQueueConfig();
  const db = new PrismaService(new ConfigService({ DATABASE_URL: databaseUrl }));
  const riders = new RidersRepository(db);
  const worker = new Worker(name, async job => {
    let event: ReturnType<typeof parseRideEvent>;
    try {
      event = parseRideEvent(job.data);
      if (job.name !== event.type) throw new TypeError();
    } catch {
      throw new UnrecoverableError('Invalid ride notification job');
    }
    await riders.recordNotification({
      eventId: BigInt(event.eventId), riderId: event.riderId, rideId: event.rideId,
      status: event.status, occurredAt: new Date(event.occurredAt),
    });
  }, { connection: { ...connection, maxRetriesPerRequest: null } });
  worker.on('error', error => console.error('Ride notification worker error', error.message));
  worker.on('failed', (job, error) => console.error('Ride notification job failed', job?.id, error.message));
  try {
    await new Promise<void>(resolve => {
      process.once('SIGINT', resolve);
      process.once('SIGTERM', resolve);
    });
  } finally {
    try { await worker.close(); } finally { await db.$disconnect(); }
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Ride notification worker startup failed');
  process.exitCode = 1;
});
