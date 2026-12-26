import 'reflect-metadata';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHmac, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { io } from 'socket.io-client';
import { once } from 'node:events';

const integrationUrl = process.env.TEST_DATABASE_URL;
if (!integrationUrl) throw new Error('Set TEST_DATABASE_URL to a migrated disposable PostgreSQL database');
process.env.NODE_ENV = 'test';
process.env.DATABASE_URL = integrationUrl;
process.env.JWT_SECRET = randomUUID() + randomUUID();
process.env.SWAGGER_ENABLED = 'true';
process.env.METRICS_TOKEN = '';
process.env.RAZORPAY_KEY_ID = 'rzp_test_fixture';
process.env.RAZORPAY_KEY_SECRET = 'test-fixture-only';
process.env.RAZORPAY_WEBHOOK_SECRET = 'webhook-fixture-only';

const { createApp } = await import('../../dist/create-app.js');
const { PrismaService } = await import('../../dist/infrastructure/database/prisma.service.js');

const password = 'test-only-password';
const trip = {
  pickup: { address: 'Railway Station', latitude: 18.5288, longitude: 73.8744 },
  dropoff: { address: 'University', latitude: 18.55, longitude: 73.82 },
};

async function start(t) {
  const { app } = await createApp();
  app.useLogger(false);
  const prisma = app.get(PrismaService);
  const tag = randomUUID();
  t.after(async () => {
    try {
      const users = await prisma.user.findMany({
        where: { email: { endsWith: `-${tag}@example.com` } }, select: { id: true },
      });
      const ids = users.map(({ id }) => id);
      await prisma.$transaction([
        prisma.rideOutboxEvent.deleteMany({ where: { riderId: { in: ids } } }),
        prisma.ride.deleteMany({ where: { riderId: { in: ids } } }),
        prisma.user.deleteMany({ where: { id: { in: ids } } }),
      ]);
    } finally {
      await app.close();
    }
  });
  await app.listen(0, '127.0.0.1');
  const base = await app.getUrl();

  async function request(method, path, { token, body, key } = {}) {
    const headers = {};
    if (token) headers.authorization = `Bearer ${token}`;
    if (body !== undefined) headers['content-type'] = 'application/json';
    if (key !== undefined) headers['idempotency-key'] = key;
    const response = await fetch(base + path, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    const json = await response.json();
    if (path !== '/docs-json') {
      assert.deepEqual(Object.keys(json).sort(), ['data', 'message', 'status', 'statuscode']);
      assert.equal(json.statuscode, response.status);
      assert.equal(json.status, response.ok);
      assert.equal(typeof json.message, 'string');
      assert.ok(json.data && typeof json.data === 'object' && !Array.isArray(json.data));
    }
    return { status: response.status, json };
  }

  async function api(method, path, options) {
    return request(method, '/api/v1' + path, options);
  }

  function email(name) {
    return `${name}-${tag}@example.com`;
  }

  async function login(name) {
    const result = await api('POST', '/auth/login', { body: { email: email(name), password } });
    assert.equal(result.status, 200);
    assert.equal(result.json.data.tokenType, 'Bearer');
    return result.json.data.accessToken;
  }

  async function register(name, role) {
    const result = await api('POST', '/auth/register', {
      body: { email: email(name), password, name, role },
    });
    assert.equal(result.status, 201);
    assert.equal(result.json.data.passwordHash, undefined);
    return { id: result.json.data.id, token: await login(name) };
  }

  return { api, request, register, login, email, prisma, base };
}

test('Ride booking and live tracking against PostgreSQL', async (t) => {
  const { api, request, register, login, email, prisma, base } = await start(t);
  let admin;
  let rider;
  let otherRider;
  let driver;
  let otherDriver;
  let firstRide;
  let secondRide;
  const dispatchKey = randomUUID();
  const key = randomUUID();

  await t.test('foundation exposes versioned readiness and Swagger with the response envelope', async () => {
    const health = await api('GET', '/health');
    assert.equal(health.status, 200);
    assert.equal(health.json.data.database, 'up');
    assert.equal((await api('GET', '/metrics')).status, 404);
    assert.equal((await request('GET', '/api/health')).status, 404);
    const docs = await request('GET', '/docs-json');
    assert.equal(docs.status, 200);
    assert.equal(docs.json.paths['/api/v1/rides'].post.parameters[0].name, 'Idempotency-Key');
    const schema = docs.json.paths['/api/v1/health'].get.responses['200'].content['application/json'].schema;
    assert.deepEqual(schema.required, ['status', 'statuscode', 'message', 'data']);
  });

  await t.test('registration, login, CLI admin provisioning, authorization, and self-service work', async () => {
    const forbidden = await api('POST', '/auth/register', {
      body: { email: email('invalid'), password, name: 'Invalid', role: 'ADMIN' },
    });
    assert.equal(forbidden.status, 400);
    assert.equal(forbidden.json.data.code, 'VALIDATION_ERROR');
    assert.equal((await api('POST', '/auth/login', { body: { email: email('nobody'), password } })).status, 401);
    assert.equal((await api('GET', '/users/me')).status, 401);

    execFileSync(process.execPath, ['dist/modules/auth/create-admin.js'], {
      env: { ...process.env, ADMIN_EMAIL: email('admin'), ADMIN_NAME: 'Ops', ADMIN_PASSWORD: password },
    });
    admin = await login('admin');
    rider = await register('rider', 'RIDER');
    otherRider = await register('other-rider', 'RIDER');
    driver = await register('driver', 'DRIVER');
    otherDriver = await register('other-driver', 'DRIVER');
    const tokenParts = rider.token.split('.');
    tokenParts[2] = (tokenParts[2].startsWith('A') ? 'B' : 'A') + tokenParts[2].slice(1);
    assert.equal((await api('GET', '/users/me', { token: tokenParts.join('.') })).status, 401);

    const duplicate = await api('POST', '/auth/register', {
      body: { email: email('rider').toUpperCase(), password, name: 'Duplicate', role: 'RIDER' },
    });
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.json.data.code, 'EMAIL_TAKEN');
    const saved = await api('PATCH', '/users/me', { token: rider.token, body: { name: 'Updated Rider' } });
    assert.equal(saved.json.data.name, 'Updated Rider');
    assert.equal((await api('GET', '/users', { token: rider.token })).status, 403);
    assert.equal((await api('GET', '/users?limit=1', { token: admin })).json.data.items.length, 1);
  });

  await t.test('riders can estimate a trip before booking with a reproducible INR breakdown', async () => {
    const pickup = { address: 'Origin', latitude: 0, longitude: 0 };
    const body = { pickup, dropoff: { ...pickup, longitude: 0.01 } };
    const estimate = (token, trip) => api('POST', '/pricing/estimate', { token, body: trip });
    const response = await estimate(rider.token, body);
    assert.equal(response.status, 200);
    assert.deepEqual(response.json.data, {
      currency: 'INR', baseFarePaise: 3000, perKilometerPaise: 1200,
      distanceMeters: 1113, distanceFarePaise: 1336, totalPaise: 4336,
    });
    assert.deepEqual((await estimate(rider.token, body)).json, response.json);
    assert.equal((await estimate(rider.token, { pickup, dropoff: pickup })).json.data.totalPaise, 3000);
    assert.equal((await estimate(driver.token, body)).status, 403);
    assert.equal((await estimate(undefined, body)).status, 401);
    assert.equal((await estimate(rider.token, { ...body, totalPaise: 1 })).status, 400);
    assert.equal(await prisma.ride.count({ where: { riderId: rider.id } }), 0);
  });

  await t.test('profile ownership, vehicle uniqueness, and driver availability are enforced', async () => {
    assert.equal((await api('GET', '/riders/me', { token: driver.token })).status, 403);
    const phone = await api('PATCH', '/riders/me', { token: rider.token, body: { phone: '+919876543210' } });
    assert.equal(phone.json.data.phone, '+919876543210');
    const cleared = await api('PATCH', '/riders/me', { token: rider.token, body: { phone: null } });
    assert.equal(cleared.json.data.phone, null);

    const unavailable = await api('PATCH', '/drivers/me/availability', { token: driver.token, body: { available: true } });
    assert.equal(unavailable.json.data.code, 'VEHICLE_REQUIRED');
    const car = { plate: randomUUID().replaceAll('-', '').slice(0, 12), make: 'Toyota', model: 'Innova', color: 'White' };
    assert.equal((await api('PUT', '/vehicles/me', { token: driver.token, body: car })).status, 200);
    const duplicate = await api('PUT', '/vehicles/me', { token: otherDriver.token, body: car });
    assert.equal(duplicate.json.data.code, 'PLATE_TAKEN');
    const available = await api('PATCH', '/drivers/me/availability', { token: driver.token, body: { available: true } });
    assert.equal(available.json.data.available, true);
    const drivers = await api('GET', '/drivers/available', { token: admin });
    assert.equal(drivers.json.data.items.some(({ userId }) => userId === driver.id), true);
  });

  const nearbyPath = '/drivers/nearby?latitude=18&longitude=73&radiusMeters=2000';
  let farther;
  await t.test('dispatch searches fresh driver reports by distance, radius, availability and limit', async () => {
    farther = await register('farther', 'DRIVER');
    const report = (token, longitude) => api('PATCH', '/drivers/me/location', {
      token, body: { latitude: 18, longitude },
    });
    const search = async (path = nearbyPath) => {
      const response = await api('GET', path, { token: admin });
      assert.equal(response.status, 200);
      return response.json.data.items;
    };
    assert.equal((await report(rider.token, 73)).status, 403);
    assert.equal((await report(driver.token, 181)).status, 400);
    assert.equal((await api('GET', nearbyPath, { token: driver.token })).status, 403);
    assert.equal((await api('GET', '/drivers/nearby?latitude=&longitude=0', { token: admin })).status, 400);
    assert.ok((await report(driver.token, 73)).json.data.reportedAt);
    assert.equal((await report(farther.token, 73.01)).status, 200);
    const ids = (items) => items.map(({ driverId }) => driverId);
    assert.deepEqual(ids(await search()), [driver.id]);
    await api('PUT', '/vehicles/me', { token: farther.token, body: {
      plate: randomUUID().slice(0, 8), make: 'Toyota', model: 'Corolla', color: 'Blue',
    } });
    await api('PATCH', '/drivers/me/availability', { token: farther.token, body: { available: true } });
    const both = await search();
    assert.deepEqual(ids(both), [driver.id, farther.id]);
    assert.ok(both[1].distanceMeters > 1000 && both[1].distanceMeters < 1100);
    assert.deepEqual(ids(await search(nearbyPath + '&limit=1')), [driver.id]);
    assert.deepEqual(ids(await search(nearbyPath.replace('2000', '100'))), [driver.id]);
    await prisma.$executeRaw`UPDATE "DriverLocation" SET "reportedAt" = now() - interval '3 minutes'
      WHERE "driverId" = ${driver.id}::uuid`;
    assert.deepEqual(ids(await search()), [farther.id]);
    await report(driver.token, 73);
  });

  await t.test('booking assigns the nearest driver once and skips a driver claimed by another booking', async () => {
    const body = { ...trip, pickup: { address: 'Test pickup', latitude: 18, longitude: 73 } };
    const book = (user, requestKey) => api('POST', '/rides', { token: user.token, key: requestKey, body });
    const cancel = (user, id) => api('POST', `/rides/${id}/cancel`, { token: user.token });
    const requestKey = randomUUID();
    const nearest = await book(rider, requestKey);
    assert.equal(nearest.status, 201);
    assert.equal(nearest.json.data.driverId, driver.id);
    const replay = await book(rider, requestKey);
    assert.deepEqual(replay.json.data, nearest.json.data);
    const automaticEvents = await prisma.rideOutboxEvent.findMany({
      where: { rideId: nearest.json.data.id }, orderBy: { id: 'asc' },
      select: { status: true, driverId: true },
    });
    assert.deepEqual(automaticEvents, [
      { status: 'REQUESTED', driverId: null }, { status: 'ASSIGNED', driverId: driver.id },
    ]);
    assert.equal((await cancel(rider, nearest.json.data.id)).status, 200);

    const users = [rider, otherRider];
    const bookings = await Promise.all(users.map(user => book(user, randomUUID())));
    assert.deepEqual(bookings.map(b => b.json.data.status), ['ASSIGNED', 'ASSIGNED']);
    assert.deepEqual(new Set(bookings.map(b => b.json.data.driverId)), new Set([driver.id, farther.id]));
    for (const [index, booking] of bookings.entries()) {
      assert.equal((await cancel(users[index], booking.json.data.id)).status, 200);
    }
  });

  await t.test('live location is delivered only to the active ride owner', async (t) => {
    const booking = await api('POST', '/rides', { token: rider.token, key: randomUUID(),
      body: { ...trip, pickup: { address: 'Test pickup', latitude: 18, longitude: 73 } },
    });
    assert.equal(booking.json.data.driverId, driver.id);
    const rideId = booking.json.data.id;
    const active = token => api('GET', '/rides/active', { token });
    assert.deepEqual((await active(driver.token)).json.data.ride, booking.json.data);
    assert.deepEqual((await active(rider.token)).json.data.ride, booking.json.data);
    assert.deepEqual((await active(otherDriver.token)).json.data, { ride: null });
    assert.deepEqual((await active(otherRider.token)).json.data, { ride: null });
    assert.equal((await active(admin)).status, 403);
    const details = token => api('GET', `/rides/${rideId}/pickup-details`, { token });
    const pickup = await details(rider.token);
    assert.equal(pickup.status, 200);
    const { plate, make, model, color } = await prisma.vehicle.findUniqueOrThrow({ where: { driverId: driver.id } });
    assert.deepEqual(pickup.json.data, { driverName: 'driver', vehicle: { plate, make, model, color } });
    assert.equal((await details(otherRider.token)).status, 404);
    assert.equal((await details(driver.token)).status, 403);
    assert.equal((await details(admin)).status, 403);
    function open(token) {
      const socket = io(base + '/ride-tracking', {
        auth: { token, rideId }, autoConnect: false, reconnection: false, forceNew: true,
      });
      t.after(() => socket.close());
      return socket;
    }
    async function checkConnection(token, event) {
      const socket = open(token);
      const result = once(socket, event, { signal: AbortSignal.timeout(5000) });
      socket.connect();
      await result;
      return socket;
    }
    await checkConnection(otherRider.token, 'connect_error');
    await checkConnection('invalid', 'connect_error');
    const socket = await checkConnection(rider.token, 'connect');
    const location = { latitude: 18, longitude: 73 };
    const report = () => api('PATCH', '/drivers/me/location', { token: driver.token, body: location });
    const event = once(socket, 'driver.location', { signal: AbortSignal.timeout(5000) });
    const saved = await report();
    const [update] = await event;
    assert.deepEqual(update.data, { rideId, ...location, reportedAt: saved.json.data.reportedAt });
    assert.equal((await api('POST', `/rides/${rideId}/cancel`, { token: rider.token })).status, 200);
    assert.equal((await details(rider.token)).status, 404);
    assert.deepEqual((await active(driver.token)).json.data, { ride: null });
    await checkConnection(rider.token, 'connect_error');
    let leaked = false;
    socket.on('driver.location', () => { leaked = true; });
    assert.equal((await report()).status, 200);
    await new Promise(resolve => setTimeout(resolve, 150));
    assert.equal(leaked, false);
  });

  await t.test('booking retries, competing writes, and ride visibility preserve invariants', async () => {
    const missingKey = await api('POST', '/rides', { token: rider.token, body: trip });
    assert.equal(missingKey.json.data.code, 'INVALID_IDEMPOTENCY_KEY');
    const estimate = (await api('POST', '/pricing/estimate', { token: rider.token, body: trip })).json.data;
    const request = { ...trip, expectedTotalPaise: estimate.totalPaise };
    const mismatch = await api('POST', '/rides', {
      token: rider.token, key, body: { ...request, expectedTotalPaise: estimate.totalPaise + 1 },
    });
    assert.equal(mismatch.status, 409);
    assert.equal(mismatch.json.data.code, 'FARE_CHANGED');
    const [booking, duplicate] = await Promise.all([
      api('POST', '/rides', { token: rider.token, key, body: request }),
      api('POST', '/rides', { token: rider.token, key, body: request }),
    ]);
    assert.equal(booking.status, 201);
    assert.equal(booking.json.data.status, 'REQUESTED');
    assert.equal(duplicate.status, 201);
    firstRide = booking.json.data.id;
    assert.equal(duplicate.json.data.id, firstRide);
    assert.deepEqual(booking.json.data.fare, estimate);
    assert.deepEqual(duplicate.json.data.fare, estimate);
    assert.deepEqual((await api('GET', `/rides/${firstRide}`, { token: rider.token })).json.data.fare, estimate);
    const reused = await api('POST', '/rides', {
      token: rider.token, key, body: { ...trip, dropoff: { ...trip.dropoff, address: 'Another destination' } },
    });
    assert.equal(reused.json.data.code, 'IDEMPOTENCY_KEY_REUSED');
    const active = await api('POST', '/rides', { token: rider.token, key: randomUUID(), body: trip });
    assert.equal(active.json.data.code, 'RIDER_ALREADY_ACTIVE');
    assert.equal((await api('GET', `/rides/${firstRide}`, { token: otherRider.token })).status, 404);
    assert.equal((await api('GET', `/rides/${firstRide}`, { token: driver.token })).status, 404);

    const second = await api('POST', '/rides', { token: otherRider.token, key: randomUUID(), body: trip });
    assert.equal(second.status, 201);
    secondRide = second.json.data.id;
    const assignments = await Promise.all([firstRide, secondRide].map((id) =>
      api('POST', `/rides/${id}/assign`, { token: admin, key: dispatchKey, body: { driverId: driver.id } })));
    assert.deepEqual(assignments.map(({ status }) => status).sort(), [200, 409]);
    assert.equal(assignments.find(({ status }) => status === 409).json.data.code, 'DRIVER_ALREADY_ACTIVE');
    const assigned = await prisma.ride.count({ where: { driverId: driver.id, status: 'ASSIGNED' } });
    assert.equal(assigned, 1);
    const nearby = await api('GET', nearbyPath, { token: admin });
    assert.deepEqual(nearby.json.data.items.map(({ driverId }) => driverId), [farther.id]);
  });

  await t.test('driver progress, rider cancellation, and assignment conflicts follow the lifecycle', async () => {
    const candidate = await api('GET', '/rides?status=ASSIGNED', { token: driver.token });
    const assigned = candidate.json.data.items.find(({ id }) => id === firstRide || id === secondRide);
    assert.ok(assigned);
    const pending = assigned.id === firstRide ? secondRide : firstRide;
    const assignedRider = assigned.id === firstRide ? rider : otherRider;
    const pendingRider = pending === firstRide ? rider : otherRider;
    assert.equal((await api('GET', '/rides/active', { token: pendingRider.token })).json.data.ride.id, pending);
    assert.equal((await api('GET', `/rides/${pending}/pickup-details`, { token: pendingRider.token })).status, 404);
    const assignment = (driverId = driver.id, key = dispatchKey) =>
      api('POST', `/rides/${assigned.id}/assign`, { token: admin, key, body: { driverId } });
    const original = await assignment(driver.id.toUpperCase());
    assert.equal(original.status, 200);
    assert.deepEqual(original.json.data, assigned);
    const anotherKey = randomUUID();
    const duplicates = await Promise.all([assignment(driver.id, anotherKey), assignment(driver.id, anotherKey)]);
    assert.ok(duplicates.every(result => result.status === 200));
    assert.equal((await assignment(otherDriver.id)).json.data.code, 'IDEMPOTENCY_KEY_REUSED');
    const conflictingCancel = await api('POST', `/rides/${assigned.id}/cancel`, { token: admin, key: dispatchKey });
    assert.equal(conflictingCancel.json.data.code, 'IDEMPOTENCY_KEY_REUSED');
    assert.equal((await api('POST', `/rides/${assigned.id}/start`, { token: otherDriver.token })).status, 404);
    assert.equal((await api('POST', `/rides/${assigned.id}/complete`, { token: driver.token })).json.data.code, 'INVALID_RIDE_TRANSITION');
    const startKey = randomUUID();
    const start = key => api('POST', `/rides/${assigned.id}/start`, { token: driver.token, key });
    assert.equal((await start('bad-key')).status, 400);
    const [started, duplicateStart] = await Promise.all([start(startKey), start(startKey)]);
    assert.equal((await api('GET', '/rides/active', { token: driver.token })).json.data.ride.status, 'IN_PROGRESS');
    const pickupDetails = () => api('GET', `/rides/${assigned.id}/pickup-details`, { token: assignedRider.token });
    assert.equal((await pickupDetails()).status, 200);
    assert.equal(started.json.data.status, 'IN_PROGRESS');
    assert.deepEqual(started.json.data.fare, assigned.fare);
    assert.ok(started.json.data.fare.totalPaise > 0);
    assert.deepEqual(duplicateStart.json, started.json);
    const conflicting = await api('POST', `/rides/${assigned.id}/complete`, { token: driver.token, key: startKey });
    assert.equal(conflicting.json.data.code, 'IDEMPOTENCY_KEY_REUSED');
    assert.equal((await api('POST', `/rides/${assigned.id}/cancel`, { token: assignedRider.token })).status, 409);
    const payment = token => api('POST', `/rides/${assigned.id}/payment`, { token });
    assert.equal((await payment(assignedRider.token)).json.data.code, 'RIDE_NOT_COMPLETED');
    assert.equal((await api('POST', `/rides/${assigned.id}/complete`, { token: driver.token })).json.data.status, 'COMPLETED');
    assert.equal((await pickupDetails()).status, 404);
    assert.deepEqual((await api('GET', '/rides/active', { token: driver.token })).json.data, { ride: null });
    assert.equal((await payment(pendingRider.token)).status, 404);
    assert.equal((await payment(driver.token)).status, 403);
    const receipts = await Promise.all([payment(assignedRider.token), payment(assignedRider.token)]);
    assert.equal(receipts[0].status, 200);
    assert.deepEqual(receipts[0].json, receipts[1].json);
    assert.deepEqual(receipts[0].json.data, {
      id: receipts[0].json.data.id, rideId: assigned.id, status: 'PENDING',
      amountPaise: assigned.fare.totalPaise, currency: assigned.fare.currency,
    });
    assert.ok(receipts[0].json.data.id);
    const providerUrl = 'https://api.razorpay.com/v1/orders';
    const localFetch = globalThis.fetch;
    const providerOrders = [];
    let loseCreateResponse = true;
    const mockFetch = t.mock.method(globalThis, 'fetch', async (url, options) => {
      if (!String(url).startsWith(providerUrl)) return localFetch(url, options);
      assert.equal(options.headers.Authorization, 'Basic ' + Buffer.from('rzp_test_fixture:test-fixture-only').toString('base64'));
      if (options.method === 'POST') {
        providerOrders.push({ ...JSON.parse(options.body), id: 'order_fixture', status: 'created' });
        if (loseCreateResponse) { loseCreateResponse = false; throw new Error('Response lost'); }
      }
      if (String(url).includes('?receipt=')) return Response.json({ items: providerOrders });
      return Response.json(providerOrders[0]);
    });
    try {
      const call = (action, token = assignedRider.token) => api('POST', `/rides/${assigned.id}/payment/${action}`, { token });
      assert.equal((await call('checkout', pendingRider.token)).status, 404);
      assert.equal((await call('confirm')).json.data.code, 'CHECKOUT_REQUIRED');
      assert.equal((await call('checkout')).status, 502);
      const checkout = await call('checkout');
      assert.equal(checkout.status, 200);
      assert.deepEqual(checkout.json.data, {
        orderId: 'order_fixture', keyId: 'rzp_test_fixture', amountPaise: assigned.fare.totalPaise, currency: 'INR',
      });
      assert.deepEqual((await call('checkout')).json, checkout.json);
      assert.equal(providerOrders.length, 1);
      assert.equal((await call('confirm')).json.data.status, 'PENDING');
      Object.assign(providerOrders[0], { status: 'paid', amount_paid: assigned.fare.totalPaise, amount_due: 0, currency: 'USD' });
      assert.equal((await call('confirm')).status, 502);
      providerOrders[0].currency = 'INR';
      assert.equal((await call('confirm')).json.data.status, 'PAID');
      assert.equal((await call('confirm')).json.data.status, 'PAID');
      assert.equal((await payment(assignedRider.token)).json.data.status, 'PAID');
      assert.equal((await call('checkout')).json.data.code, 'ALREADY_PAID');
    } finally {
      mockFetch.mock.restore();
    }
    assert.deepEqual((await start(startKey)).json, started.json);
    assert.deepEqual((await assignment()).json, original.json);
    assert.equal((await api('GET', `/rides/${assigned.id}`, { token: driver.token })).json.data.status, 'COMPLETED');
    assert.equal((await api('POST', `/rides/${assigned.id}/complete`, { token: driver.token })).status, 200);
    assert.equal((await api('POST', `/rides/${pending}/cancel`, { token: pendingRider.token })).json.data.status, 'CANCELLED');
    assert.equal((await api('POST', `/rides/${pending}/cancel`, { token: pendingRider.token })).status, 200);

    const next = await api('POST', '/rides', { token: rider.token, key: randomUUID(), body: trip });
    assert.equal(next.status, 201);
    const unavailable = await api('POST', `/rides/${next.json.data.id}/assign`, {
      token: admin, body: { driverId: otherDriver.id },
    });
    assert.equal(unavailable.json.data.code, 'DRIVER_UNAVAILABLE');
    const missing = await api('POST', `/rides/${next.json.data.id}/assign`, {
      token: admin, body: { driverId: randomUUID() },
    });
    assert.equal(missing.status, 404);
    const unchanged = await api('GET', `/rides/${next.json.data.id}`, { token: rider.token });
    assert.equal(unchanged.json.data.status, 'REQUESTED');
    assert.equal(unchanged.json.data.driverId, null);
    const events = rideId => prisma.rideOutboxEvent.findMany({
      where: { rideId }, orderBy: { id: 'asc' }, select: { status: true, driverId: true, publishedAt: true },
    });
    const completed = await events(assigned.id);
    assert.deepEqual(completed.map(event => event.status), ['REQUESTED', 'ASSIGNED', 'IN_PROGRESS', 'COMPLETED']);
    assert.deepEqual(completed.map(event => event.driverId), [null, driver.id, driver.id, driver.id]);
    assert.ok(completed.every(event => event.publishedAt === null));
    assert.deepEqual((await events(pending)).map(event => event.status), ['REQUESTED', 'CANCELLED']);
    assert.deepEqual((await events(next.json.data.id)).map(event => event.status), ['REQUESTED']);
  });

  await t.test('parallel bookings with different keys allow one active ride per rider', async () => {
    const results = await Promise.all([randomUUID(), randomUUID()].map((key) =>
      api('POST', '/rides', { token: otherRider.token, key, body: trip })));
    assert.deepEqual(results.map(({ status }) => status).sort(), [201, 409]);
    assert.equal(results.find(({ status }) => status === 409).json.data.code, 'RIDER_ALREADY_ACTIVE');
  });

  await t.test('pre-pricing bookings expose an unknown fare on read and replay', async () => {
    const legacyKey = randomUUID();
    const oldRide = await prisma.ride.create({ data: {
      riderId: rider.id, requestKey: legacyKey, status: 'COMPLETED', driverId: driver.id,
      pickupAddress: trip.pickup.address, pickupLatitude: trip.pickup.latitude, pickupLongitude: trip.pickup.longitude,
      dropoffAddress: trip.dropoff.address, dropoffLatitude: trip.dropoff.latitude, dropoffLongitude: trip.dropoff.longitude,
    } });
    const read = await api('GET', `/rides/${oldRide.id}`, { token: rider.token });
    assert.equal(read.json.data.fare, null);
    const payment = await api('POST', `/rides/${oldRide.id}/payment`, { token: rider.token });
    assert.equal(payment.status, 409);
    assert.equal(payment.json.data.code, 'FARE_UNAVAILABLE');
    const replay = await api('POST', '/rides', { token: rider.token, key: legacyKey, body: trip });
    assert.deepEqual(replay.json.data, read.json.data);
  });

  await t.test('signed Razorpay events reconcile a fare and tolerate duplicate and late deliveries', async () => {
    const orderId = 'order_' + randomUUID().replaceAll('-', '');
    const ride = await prisma.ride.create({ data: {
      riderId: rider.id, driverId: driver.id, requestKey: randomUUID(), status: 'COMPLETED',
      pickupAddress: trip.pickup.address, pickupLatitude: trip.pickup.latitude, pickupLongitude: trip.pickup.longitude,
      dropoffAddress: trip.dropoff.address, dropoffLatitude: trip.dropoff.latitude, dropoffLongitude: trip.dropoff.longitude,
      fare: { create: { currency: 'INR', baseFarePaise: 5000, perKilometerPaise: 1000, distanceMeters: 1000,
        distanceFarePaise: 1000, totalPaise: 6000, payment: { create: { orderId } } } },
    } });
    const current = () => prisma.payment.findUniqueOrThrow({ where: { rideId: ride.id } });
    const order = { id: orderId, receipt: (await current()).id, amount: 6000, amount_paid: 6000, amount_due: 0,
      currency: 'INR', status: 'paid' };
    const event = { event: 'order.paid', payload: { order: { entity: order } } };
    async function deliver(payload, secret = process.env.RAZORPAY_WEBHOOK_SECRET) {
      const body = JSON.stringify(payload, null, 2);
      const signature = createHmac('sha256', secret).update(body).digest('hex');
      return fetch(base + '/api/v1/webhooks/razorpay', { method: 'POST', body,
        headers: { 'Content-Type': 'application/json', 'X-Razorpay-Signature': signature } });
    }
    assert.equal((await deliver(event, 'wrong-secret')).status, 401);
    assert.equal((await deliver({ event: 'order.paid', payload: { order: { entity: { ...order, amount_due: 1 } } } })).status, 400);
    assert.equal((await current()).status, 'PENDING');
    const duplicates = await Promise.all([deliver(event), deliver(event)]);
    assert.deepEqual(duplicates.map(response => response.status), [200, 200]);
    assert.equal((await deliver({ event: 'payment.authorized' })).status, 200);
    assert.equal((await current()).status, 'PAID');
  });
});
