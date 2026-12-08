import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { ConfigService } from '@nestjs/config';
import { Kafka, logLevel } from 'kafkajs';
import { PrismaService } from '../../dist/infrastructure/database/prisma.service.js';
import { publishPendingBatch } from '../../dist/infrastructure/kafka/outbox-publisher.js';

test('outbox retries failed sends and delivers ordered records through Kafka', { timeout: 60000 }, async t => {
  const url = process.env.TEST_DATABASE_URL;
  assert.ok(url, 'Set TEST_DATABASE_URL to a dedicated migrated database');
  const db = new PrismaService(new ConfigService({ DATABASE_URL: url }));
  const rideId = randomUUID();
  const riderId = randomUUID();
  const driverId = randomUUID();
  const topic = 'ride-test-' + rideId;
  const brokers = (process.env.KAFKA_BROKERS ?? '127.0.0.1:9092').split(',');
  const kafka = new Kafka({ brokers, clientId: 'publisher-test', logLevel: logLevel.NOTHING });
  const admin = kafka.admin();
  const producer = kafka.producer();
  const consumer = kafka.consumer({ groupId: topic });
  let topicCreated = false;
  let worker;
  t.after(async () => {
    if (worker && worker.exitCode === null && worker.signalCode === null) {
      const exited = new Promise(resolve => worker.once('exit', resolve));
      worker.kill();
      await exited;
    }
    await consumer.disconnect();
    await producer.disconnect();
    if (topicCreated) await admin.deleteTopics({ topics: [topic] });
    await admin.disconnect();
    await db.rideOutboxEvent.deleteMany({ where: { rideId } });
    await db.$disconnect();
  });
  assert.equal(await db.rideOutboxEvent.count({ where: { publishedAt: null } }), 0,
    'Use a dedicated test database with an empty pending outbox');
  await admin.connect();
  topicCreated = await admin.createTopics({ topics: [{ topic, numPartitions: 2, replicationFactor: 1 }] });
  await producer.connect();
  await consumer.connect();
  await consumer.subscribe({ topic, fromBeginning: true });
  const received = [];
  await consumer.run({ eachMessage: async ({ message }) => {
    received.push({ key: message.key.toString(), ...JSON.parse(message.value.toString()) });
  } });
  const first = await db.rideOutboxEvent.create({ data: { rideId, riderId, status: 'REQUESTED' } });
  const second = await db.rideOutboxEvent.create({ data: { rideId, riderId, driverId, status: 'ASSIGNED' } });
  await assert.rejects(publishPendingBatch(db, { send: async () => { throw Error('send failed'); } }, topic), /send failed/);
  assert.equal(await db.rideOutboxEvent.count({ where: { rideId, publishedAt: null } }), 2);

  // A competing worker must skip both the locked event and its successor.
  const concurrent = { send: async request => {
    assert.equal(await publishPendingBatch(db, producer, topic), 0);
    return producer.send(request);
  } };
  assert.equal(await publishPendingBatch(db, concurrent, topic), 1);
  worker = spawn(process.execPath, ['dist/infrastructure/kafka/publish-rides.js'], {
    env: { ...process.env, DATABASE_URL: url, KAFKA_BROKERS: brokers.join(','), KAFKA_RIDE_TOPIC: topic },
    stdio: 'inherit',
  });
  const deadline = Date.now() + 25000;
  while (Date.now() < deadline) {
    if (received.length === 2 && await db.rideOutboxEvent.count({ where: { rideId, publishedAt: null } }) === 0) break;
    await delay(100);
  }
  assert.deepEqual(received.map(e => [e.eventId, e.key, e.status]), [
    [String(first.id), rideId, 'REQUESTED'], [String(second.id), rideId, 'ASSIGNED'],
  ]);
  assert.equal(await db.rideOutboxEvent.count({ where: { rideId, publishedAt: null } }), 0);
});
