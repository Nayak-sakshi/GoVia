import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { Kafka, logLevel } from 'kafkajs';
import { createRideQueue } from '../../dist/infrastructure/queue/ride-event-queue.js';

test('consumer queues redeliveries once and leaves a rejected event uncommitted', { timeout: 60000 }, async t => {
  const name = 'queue-test-' + randomUUID();
  process.env.RIDE_QUEUE_NAME = name;
  const queue = createRideQueue();
  const kafka = new Kafka({ brokers: (process.env.KAFKA_BROKERS ?? '127.0.0.1:9092').split(','), logLevel: logLevel.NOTHING });
  const admin = kafka.admin();
  const producer = kafka.producer();
  let child;
  let created = false;
  t.after(async () => {
    if (child && child.exitCode === null && child.signalCode === null) {
      const exited = new Promise(resolve => child.once('exit', resolve));
      child.kill();
      await exited;
    }
    await producer.disconnect();
    if (created) await admin.deleteTopics({ topics: [name] });
    await admin.disconnect();
    await queue.obliterate({ force: true });
    await queue.close();
  });
  await admin.connect();
  created = await admin.createTopics({ topics: [{ topic: name, numPartitions: 1, replicationFactor: 1 }] });
  await producer.connect();
  const event = {
    type: 'ride.status.changed', version: 1, eventId: '9007199254740993',
    rideId: randomUUID(), riderId: randomUUID(), driverId: null, status: 'REQUESTED',
    occurredAt: new Date().toISOString(),
  };
  const record = { key: event.rideId, value: JSON.stringify(event) };
  await producer.send({ topic: name, messages: [record, record, { ...record, value: '{}' }] });
  child = spawn(process.execPath, ['dist/infrastructure/queue/consume-rides.js'], {
    env: { ...process.env, KAFKA_RIDE_TOPIC: name, KAFKA_RIDE_GROUP: name }, stdio: 'ignore',
  });
  const deadline = Date.now() + 25000;
  while (child.exitCode === null && Date.now() < deadline) await delay(100);
  assert.equal(child.exitCode, 1, 'invalid message stops the consumer');
  const offsets = await admin.fetchOffsets({ groupId: name, topics: [name] });
  assert.equal(offsets[0].partitions[0].offset, '2');
  assert.equal(await queue.getWaitingCount(), 1);
  assert.deepEqual((await queue.getJob('ride-event-' + event.eventId)).data, event);
});
