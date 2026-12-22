import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';

const base = 'http://127.0.0.1:3000/api/v1';

async function request(path, body, headers = {}) {
  const response = await fetch(base + path, {
    method: body ? 'POST' : 'GET',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
  });
  assert.ok(response.ok, `${path} returned HTTP ${response.status}`);
  return (await response.json()).data;
}

const credentials = { email: `${randomUUID()}@example.com`, password: randomUUID() };
await request('/auth/register', { ...credentials, name: 'Smoke test rider', role: 'RIDER' });
const { accessToken } = await request('/auth/login', credentials);
const auth = { Authorization: `Bearer ${accessToken}` };
const ride = await request('/rides', {
  pickup: { address: 'Railway Station', latitude: 18.5288, longitude: 73.8744 },
  dropoff: { address: 'University', latitude: 18.55, longitude: 73.82 },
}, { ...auth, 'Idempotency-Key': randomUUID() });

const deadline = Date.now() + 60000;
while (true) {
  const { items } = await request('/riders/me/notifications', undefined, auth);
  if (items.some(item => item.rideId === ride.id && item.status === 'REQUESTED')) break;
  assert.ok(Date.now() < deadline, 'Timed out waiting for the booking notification');
  await delay(1000);
}
console.log('Booking notification reached the rider inbox');
