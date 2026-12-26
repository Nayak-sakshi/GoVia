import 'reflect-metadata';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';

// A separate test process exercises the real database adapter against an unavailable endpoint.
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = 'postgresql://probe@127.0.0.1:1/probe';
process.env.JWT_SECRET = randomUUID();
process.env.METRICS_TOKEN = randomUUID();
process.env.CORS_ORIGINS = 'https://rider.example.com, https://driver.example.com';
process.env.BODY_LIMIT_BYTES = '1024';
const { createApp } = await import('../../dist/create-app.js');

test('the web client and its assets load independently of database readiness', async t => {
  const { app } = await createApp();
  t.after(() => app.close());
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const home = await fetch(base);
  assert.equal(home.status, 200);
  assert.match(home.headers.get('content-type'), /text\/html/);
  const html = await home.text();
  assert.match(html, /id="root"/);
  const bundle = html.match(/src="(\/assets\/[^"]+\.js)"/);
  assert.ok(bundle);
  const script = await fetch(base + bundle[1], { method: 'HEAD' });
  assert.equal(script.status, 200);
  assert.match(script.headers.get('content-type'), /javascript/);
  const map = await fetch(base + '/pune.json', { method: 'HEAD' });
  assert.equal(map.status, 200);
  assert.match(map.headers.get('content-type'), /application\/json/);
});

test('browser security headers, CORS and payload limits apply before authentication', async t => {
  const { app } = await createApp();
  t.after(() => app.close());
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();
  const url = base + '/api/v1/rides';
  const origin = 'https://driver.example.com';
  const preflight = await fetch(url, {
    method: 'OPTIONS', headers: { origin, 'Access-Control-Request-Method': 'POST' },
  });
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('access-control-allow-origin'), origin);
  assert.match(preflight.headers.get('access-control-allow-headers'), /Idempotency-Key/i);
  const denied = await fetch(url, { headers: { origin: origin + '.invalid' } });
  assert.equal(denied.headers.get('access-control-allow-origin'), null);
  assert.equal(denied.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(denied.headers.has('content-security-policy'));
  assert.equal(denied.headers.has('x-powered-by'), false);
  for (const type of ['application/json', 'application/x-www-form-urlencoded']) {
    const result = await fetch(url, {
      method: 'POST', headers: { origin, 'Content-Type': type }, body: JSON.stringify({ data: 'x'.repeat(1024) }),
    });
    assert.equal(result.status, 413);
    assert.equal(result.headers.get('access-control-allow-origin'), origin);
    assert.equal((await result.json()).data.code, 'PAYLOAD_TOO_LARGE');
  }
  const tracking = base + '/socket.io/?EIO=4&transport=polling';
  assert.equal((await fetch(tracking, { headers: { origin: 'https://denied.example.com' } })).status, 403);
  const allowed = await fetch(tracking, { headers: { origin } });
  assert.equal(allowed.headers.get('access-control-allow-origin'), origin);
  assert.equal(JSON.parse((await allowed.text()).slice(1)).maxPayload, 1024);
});

test('an unavailable database fails readiness while the API stays live', async (t) => {
  const { app } = await createApp();
  t.after(() => app.close());
  app.useLogger(false);
  await app.listen(0, '127.0.0.1');
  const health = (await app.getUrl()) + '/api/v1/health';
  const readiness = await fetch(health);
  assert.equal(readiness.status, 503);
  assert.equal((await readiness.json()).data.code, 'DATABASE_UNAVAILABLE');
  const metrics = (await app.getUrl()) + '/api/v1/metrics';
  assert.equal((await fetch(metrics)).status, 401);
  const headers = { authorization: 'Bearer ' + process.env.METRICS_TOKEN };
  const scrape = await fetch(metrics, { headers });
  assert.equal(scrape.status, 200);
  assert.match(scrape.headers.get('content-type'), /^text\/plain/);
  assert.match(await scrape.text(), /ride_api_http_requests_total\{[^}]*status="503"[^}]*\} 1/);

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
  const metrics = await fetch(base + '/api/v1/metrics', {
    headers: { authorization: 'Bearer ' + process.env.METRICS_TOKEN },
  });
  const output = await metrics.text();
  assert.match(output, /ride_api_http_request_duration_seconds_count\{[^}]*health\/live[^}]*\} 1/);
  assert.match(output, /ride_api_http_requests_total\{[^}]*status="401"[^}]*\} 1/);
  assert.match(output, /ride_api_http_requests_total\{[^}]*status="404"[^}]*\} 1/);
  assert.doesNotMatch(output, /private=value|unknown|status="503"/);
  const repeat = await fetch(base + '/api/v1/metrics', {
    headers: { authorization: 'Bearer ' + process.env.METRICS_TOKEN },
  });
  assert.equal(await repeat.text(), output);
});
