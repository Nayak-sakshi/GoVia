import 'dotenv/config';
import { Kafka } from 'kafkajs';
import { rideTopic } from '../kafka/ride-topic.js';
import { createRideQueue, enqueueRideEvent } from './ride-event-queue.js';

async function main(): Promise<void> {
  const { brokers, topic } = rideTopic();
  const consumer = new Kafka({ clientId: 'ride-job-ingress', brokers }).consumer({
    groupId: process.env.KAFKA_RIDE_GROUP ?? 'ride-jobs.v1',
  });
  const queue = createRideQueue();
  queue.on('error', error => console.error('Redis queue connection error', error.message));
  let stop!: () => void;
  const shutdown = new Promise<void>(resolve => { stop = resolve; });
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
  consumer.on(consumer.events.CRASH, ({ payload }) => {
    if (!payload.restart) {
      console.error('Ride job consumer stopped', payload.error.message);
      process.exitCode = 1;
      stop();
    }
  });
  try {
    await consumer.connect();
    await consumer.subscribe({ topic, fromBeginning: true });
    await consumer.run({
      autoCommit: false,
      eachMessage: async ({ topic, partition, message }) => {
        await enqueueRideEvent(queue, message.key, message.value);
        await consumer.commitOffsets([{ topic, partition, offset: String(BigInt(message.offset) + 1n) }]);
      },
    });
    await shutdown;
  } finally {
    try { await consumer.disconnect(); } finally { await queue.close(); }
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Ride job consumer startup failed');
  process.exitCode = 1;
});
