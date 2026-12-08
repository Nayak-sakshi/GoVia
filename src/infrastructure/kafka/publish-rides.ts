import 'reflect-metadata';
import 'dotenv/config';
import { setTimeout as delay } from 'node:timers/promises';
import { ConfigService } from '@nestjs/config';
import { Kafka } from 'kafkajs';
import { PrismaService } from '../database/prisma.service.js';
import { publishPendingBatch } from './outbox-publisher.js';
import { rideTopic } from './ride-topic.js';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const { brokers, topic } = rideTopic();
  const db = new PrismaService(new ConfigService({ DATABASE_URL: databaseUrl }));
  const producer = new Kafka({
    clientId: 'ride-outbox', brokers, requestTimeout: 5000, retry: { retries: 0 },
  }).producer();
  let stopping = false;
  const stop = () => { stopping = true; };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    let connected = false;
    while (!stopping) {
      try {
        if (!connected) {
          await producer.connect();
          connected = true;
        }
        const count = await publishPendingBatch(db, producer, topic);
        if (!count) await delay(500);
      } catch (error) {
        console.error('Ride event delivery failed', error instanceof Error ? error.message : error);
        connected = false;
        await delay(2000);
      }
    }
  } finally {
    try { await producer.disconnect(); } finally { await db.$disconnect(); }
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Publisher startup failed');
  process.exitCode = 1;
});
