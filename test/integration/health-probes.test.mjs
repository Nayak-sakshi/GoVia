import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

// A separate test process exercises the real database adapter against an unavailable endpoint.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://probe@127.0.0.1:1/probe';
process.env.JWT_SECRET = randomUUID();
const { createApp } = await import('../../dist/create-app.js');

test('an unavailable database fails readiness while the API stays live', async (t) => {
  const { app } = await createApp();
  t.after(() => app.close());
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  const health = (await app.getUrl()) + '/api/v1/health';
  const readiness = await fetch(health);
  assert.equal(readiness.status, 503);
  assert.equal((await readiness.json()).data.code, 'DATABASE_UNAVAILABLE');

  const live = await fetch(health + '/live');
  assert.equal(live.status, 200);
  assert.equal(live.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await live.json(), {
    status: true, statuscode: 200, message: 'Service is alive', data: { api: 'up' },
  });
});

test('HTTP responses correlate with access logs on success and error', async (t) => {
  const { app } = await createApp();
  t.after(() => app.close());
  const entries = [];
  app.useLogger({
    log(entry, context) { if (context === 'HttpAccess') entries.push(entry); },
    warn() {}, error() {},
  });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const incoming = randomUUID();
  const paths = ['/api/v1/health/live?private=value', '/api/v1/users/me', '/unknown'];
  const responses = await Promise.all(paths.map(path => fetch(base + path, { headers: { 'X-Request-ID': incoming } })));
  assert.deepEqual(responses.map(response => response.status), [200, 401, 404]);
  const ids = responses.map(response => response.headers.get('X-Request-ID'));
  assert.equal(new Set(ids).size, paths.length);
  for (const [index, id] of ids.entries()) {
    assert.match(id, /^[a-f0-9-]{36}$/);
    assert.notEqual(id, incoming);
    const matching = entries.filter(entry => entry.requestId === id);
    assert.equal(matching.length, 1);
    assert.equal(matching[0].statuscode, responses[index].status);
    assert.equal(matching[0].outcome, 'completed');
    assert.ok(matching[0].durationMs >= 0);
  }
  assert.ok(!JSON.stringify(entries).includes('private=value'));
});
