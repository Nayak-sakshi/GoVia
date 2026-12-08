import 'reflect-metadata';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { createRideQueue } from '../../dist/infrastructure/queue/ride-event-queue.js';

test('worker persists a single rider notification across redelivery', { timeout: 60000 }, async t => {
  assert.ok(process.env.TEST_DATABASE_URL, 'Set TEST_DATABASE_URL to a migrated disposable database');
  process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
  process.env.JWT_SECRET = randomUUID() + randomUUID();
  process.env.NODE_ENV = 'test';
  process.env.RIDE_QUEUE_NAME = 'processor-test-' + randomUUID();
  const { createApp } = await import('../../dist/create-app.js');
  const { PrismaService } = await import('../../dist/infrastructure/database/prisma.service.js');
  const { app } = await createApp();
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl() + '/api/v1';
  const db = app.get(PrismaService);
  const queue = createRideQueue();
  const emails = [];
  const worker = spawn(process.execPath, ['dist/infrastructure/queue/process-rides.js'], {
    env: process.env, stdio: 'inherit',
  });
  t.after(async () => {
    if (worker.exitCode === null && worker.signalCode === null) {
      const exited = new Promise(resolve => worker.once('exit', resolve));
      worker.kill();
      await exited;
    }
    await queue.obliterate({ force: true });
    await queue.close();
    await db.user.deleteMany({ where: { email: { in: emails } } });
    await app.close();
  });
  async function rider() {
    const email = randomUUID() + '@example.com';
    emails.push(email);
    const credentials = { email, password: 'test-only-password' };
    const post = (path, body) => fetch(base + path, {
      method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
    });
    const registered = await post('/auth/register', { ...credentials, name: 'Test Rider', role: 'RIDER' });
    assert.equal(registered.status, 201);
    const id = (await registered.json()).data.id;
    const login = await post('/auth/login', credentials);
    return { id, token: (await login.json()).data.accessToken };
  }
  const owner = await rider();
  const other = await rider();
  const event = {
    type: 'ride.status.changed', version: 1, eventId: BigInt('0x1' + randomUUID().replaceAll('-', '').slice(0, 14)).toString(),
    rideId: randomUUID(), riderId: owner.id, driverId: null, status: 'REQUESTED', occurredAt: new Date().toISOString(),
  };
  // Separate jobs bypass Redis job-ID deduplication and exercise the database constraint.
  const jobs = await Promise.all([queue.add(event.type, event), queue.add(event.type, event), queue.add('bad', {})]);
  const deadline = Date.now() + 20000;
  let states;
  do {
    states = await Promise.all(jobs.map(job => job.getState()));
    if (states.every(state => ['completed', 'failed'].includes(state))) break;
    await delay(100);
  } while (Date.now() < deadline);
  assert.deepEqual(states, ['completed', 'completed', 'failed']);
  async function inbox(token) {
    const response = await fetch(base + '/riders/me/notifications', { headers: { authorization: 'Bearer ' + token } });
    assert.equal(response.status, 200);
    return (await response.json()).data.items;
  }
  assert.deepEqual(await inbox(owner.token), [{
    eventId: event.eventId, rideId: event.rideId, status: event.status, occurredAt: event.occurredAt,
  }]);
  assert.deepEqual(await inbox(other.token), []);
});
