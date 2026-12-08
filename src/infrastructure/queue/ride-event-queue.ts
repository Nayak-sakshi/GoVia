import { Queue } from 'bullmq';
import { isISO8601, isUUID } from 'class-validator';
import { RideStatus } from '../database/generated/enums.js';

export function rideQueueConfig() {
  const port = Number(process.env.REDIS_PORT ?? 6379);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid REDIS_PORT');
  return {
    name: process.env.RIDE_QUEUE_NAME ?? 'ride-events',
    connection: {
      host: process.env.REDIS_HOST ?? '127.0.0.1', port, password: process.env.REDIS_PASSWORD || undefined,
      maxRetriesPerRequest: 1, connectTimeout: 3000,
    },
  };
}

export function createRideQueue() {
  const { name, connection } = rideQueueConfig();
  return new Queue(name, {
    connection,
    defaultJobOptions: {
      attempts: 5, backoff: { type: 'exponential', delay: 1000 },
      removeOnComplete: false, removeOnFail: false,
    },
  });
}

export function parseRideEvent(input: unknown) {
  const event = input as Record<string, unknown> | null;
  if (!event || event.version !== 1 || event.type !== 'ride.status.changed' ||
      typeof event.eventId !== 'string' || !/^[1-9]\d*$/.test(event.eventId) ||
      typeof event.rideId !== 'string' || !isUUID(event.rideId) ||
      typeof event.riderId !== 'string' || !isUUID(event.riderId) ||
      !(event.driverId === null || (typeof event.driverId === 'string' && isUUID(event.driverId))) ||
      !Object.values(RideStatus).some(status => status === event.status) ||
      typeof event.occurredAt !== 'string' || !isISO8601(event.occurredAt)) {
    throw new TypeError('Invalid ride event envelope');
  }
  return {
    type: event.type, version: event.version, eventId: event.eventId, rideId: event.rideId,
    riderId: event.riderId, driverId: event.driverId, status: event.status as RideStatus, occurredAt: event.occurredAt,
  };
}

export async function enqueueRideEvent(queue: Pick<Queue, 'add'>, key: Buffer | null, value: Buffer | null) {
  const event = parseRideEvent(JSON.parse(value?.toString() ?? 'null'));
  if (key?.toString() !== event.rideId) throw new TypeError('Invalid ride event key');
  await queue.add(event.type, event, { jobId: 'ride-event-' + event.eventId });
}
