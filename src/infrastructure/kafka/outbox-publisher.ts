import type { Producer } from 'kafkajs';
import type { RideOutboxEvent } from '../database/generated/client.js';
import type { PrismaService } from '../database/prisma.service.js';

export async function publishPendingBatch(
  db: PrismaService, producer: Pick<Producer, 'send'>, topic: string,
): Promise<number> {
  return db.$transaction(async tx => {
    // Lock only the oldest pending event for each ride, even across workers.
    const events = await tx.$queryRaw<RideOutboxEvent[]>`
      SELECT e.* FROM "RideOutboxEvent" e
      WHERE e."publishedAt" IS NULL AND NOT EXISTS (
        SELECT 1 FROM "RideOutboxEvent" earlier
        WHERE earlier."rideId" = e."rideId" AND earlier.id < e.id AND earlier."publishedAt" IS NULL
      )
      ORDER BY e.id LIMIT 32 FOR UPDATE OF e SKIP LOCKED
    `;
    if (!events.length) return 0;
    await producer.send({
      topic, acks: -1, timeout: 5000,
      messages: events.map(event => ({
        key: event.rideId,
        value: JSON.stringify({
          eventId: event.id.toString(), version: 1, type: 'ride.status.changed',
          rideId: event.rideId, riderId: event.riderId, driverId: event.driverId,
          status: event.status, occurredAt: event.occurredAt,
        }),
      })),
    });
    await tx.rideOutboxEvent.updateMany({
      where: { id: { in: events.map(event => event.id) } }, data: { publishedAt: new Date() },
    });
    return events.length;
  }, { timeout: 15000 });
}
