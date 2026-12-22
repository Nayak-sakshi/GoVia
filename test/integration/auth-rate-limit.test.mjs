import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

if (!process.env.TEST_DATABASE_URL) throw new Error('Set TEST_DATABASE_URL to a disposable migrated database');
process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
process.env.NODE_ENV = 'test';
process.env.JWT_SECRET = randomUUID();
const { createApp } = await import('../../dist/create-app.js');
const { AuthRateLimitRepository } = await import('../../dist/modules/auth/auth-rate-limit.repository.js');
const { PrismaService } = await import('../../dist/infrastructure/database/prisma.service.js');

test('authentication budgets apply across replicas before password processing', async t => {
  const urls = [];
  let replica;
  for (let i = 0; i < 2; i++) {
    const { app } = await createApp();
    t.after(() => app.close());
    app.useLogger(false);
    await app.listen(0, '127.0.0.1');
    urls.push(await app.getUrl());
    replica = app;
  }

  async function attempt(action, index, email) {
    return fetch(urls[index % 2] + '/api/v1/auth/' + action, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Forwarded-For': '192.0.2.' + index },
      body: JSON.stringify({ email, password: 'wrong-password' }),
    });
  }

  const email = randomUUID() + '@example.com';
  const results = await Promise.all(Array.from({ length: 6 }, (_, i) =>
    attempt('login', i, i % 2 ? email : ' ' + email.toUpperCase() + ' ')));
  assert.deepEqual(results.map(r => r.status).sort(), [401, 401, 401, 401, 401, 429]);
  const limited = results.find(r => r.status === 429);
  const retry = Number(limited.headers.get('retry-after'));
  assert.ok(retry > 0 && retry <= 60);
  assert.deepEqual(await limited.json(), {
    status: false, statuscode: 429, message: 'Too many attempts. Try again later.',
    data: { code: 'AUTH_RATE_LIMITED' },
  });
  assert.equal((await attempt('login', 7, 'another@example.com')).status, 401);
  const registrations = await Promise.all(Array.from({ length: 16 }, (_, i) => attempt('register', i)));
  assert.equal(registrations.filter(r => r.status === 400).length, 15);
  assert.equal(registrations.filter(r => r.status === 429).length, 1);
  const logins = await Promise.all(Array.from({ length: 24 }, (_, i) => attempt('login', i)));
  assert.equal(logins.filter(r => r.status === 400).length, 23);
  assert.equal(logins.filter(r => r.status === 429).length, 1);

  const repository = replica.get(AuthRateLimitRepository);
  const db = replica.get(PrismaService);
  const key = randomUUID();
  assert.equal(await repository.consume(key, 1), 0);
  assert.ok(await repository.consume(key, 1) > 0);
  await db.authRateLimit.update({ where: { key }, data: { expiresAt: new Date(0) } });
  assert.equal(await repository.consume(key, 1), 0);
  await db.authRateLimit.delete({ where: { key } });
});
