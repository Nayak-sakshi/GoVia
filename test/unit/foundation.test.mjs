import 'reflect-metadata';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createValidationPipe } from '../../dist/common/pipes/validation.pipe.js';
import { apiResponse } from '../../dist/common/responses/api-response.js';
import { validateEnvironment } from '../../dist/config/env.validation.js';
import { RegisterDto } from '../../dist/modules/auth/auth.dto.js';
import { PasswordService } from '../../dist/modules/auth/password.service.js';
import { BookRideDto } from '../../dist/modules/rides/ride.dto.js';

test('startup validates settings and safely parses numeric and boolean values', () => {
  const base = {
    DATABASE_URL: 'postgresql://rides@localhost/rides',
    JWT_SECRET: 'test-secret-with-at-least-32-bytes',
  };
  assert.equal(validateEnvironment({ ...base, PORT: '3001', SWAGGER_ENABLED: 'false' }).PORT, 3001);
  assert.equal(validateEnvironment({ ...base, NODE_ENV: 'production' }).SWAGGER_ENABLED, false);
  assert.equal(validateEnvironment({ ...base, SWAGGER_ENABLED: 'false' }).SWAGGER_ENABLED, false);
  assert.throws(() => validateEnvironment({ ...base, PORT: '12.5' }), /PORT/);
  assert.deepEqual(validateEnvironment(base).CORS_ORIGINS, []);
  for (const origin of ['*', 'https://test.invalid/path', 'null', 'https://user@test.invalid']) {
    assert.throws(() => validateEnvironment({ ...base, CORS_ORIGINS: origin }), /CORS_ORIGINS/);
  }
  assert.throws(() => validateEnvironment({ ...base, BODY_LIMIT_BYTES: '0' }), /BODY_LIMIT_BYTES/);
  assert.throws(() => validateEnvironment({ ...base, DATABASE_URL: 'https://example.com' }), /DATABASE_URL/);
  assert.throws(() => validateEnvironment({ ...base, JWT_SECRET: 'short' }), /JWT_SECRET/);
  assert.equal(validateEnvironment(base).METRICS_TOKEN, undefined);
  assert.throws(() => validateEnvironment({ ...base, METRICS_TOKEN: 'short' }), /METRICS_TOKEN/);
  assert.throws(() => validateEnvironment({ ...base, METRICS_TOKEN: base.JWT_SECRET }), /METRICS_TOKEN/);
  assert.throws(() => validateEnvironment({ ...base, RAZORPAY_KEY_ID: 'rzp_test_fixture' }), /Test Mode/);
  assert.throws(() => validateEnvironment({ ...base, RAZORPAY_KEY_ID: 'rzp_live_fixture', RAZORPAY_KEY_SECRET: 'fixture' }), /Test Mode/);
});

test('all JSON responses share the same four fields', () => {
  assert.deepEqual(apiResponse(201, 'Created', { id: '1' }), {
    status: true, statuscode: 201, message: 'Created', data: { id: '1' },
  });
  assert.deepEqual(apiResponse(500, 'Internal server error'), {
    status: false, statuscode: 500, message: 'Internal server error', data: {},
  });
  assert.deepEqual(apiResponse(200, 'Success', ['a']).data, { items: ['a'] });
  assert.deepEqual(apiResponse(200, 'Success', 'a').data, { value: 'a' });
  assert.deepEqual(apiResponse(200, 'Success', null).data, {});
});

test('DTO validation canonicalizes registration values and rejects extra fields and admin enrollment', async () => {
  const pipe = createValidationPipe();
  const metadata = { type: 'body', metatype: RegisterDto };
  const input = { email: ' Rider@Example.com ', name: ' Rider ', role: 'RIDER', password: 'a long password' };
  const dto = await pipe.transform(input, metadata);
  assert.equal(dto.email, 'rider@example.com');
  assert.equal(dto.name, 'Rider');
  await assert.rejects(pipe.transform({ ...input, role: 'ADMIN' }, metadata), { code: 'VALIDATION_ERROR' });
  await assert.rejects(pipe.transform({ ...input, extra: true }, metadata), { code: 'VALIDATION_ERROR' });
});

test('nested ride validation reports children and requires numeric coordinates', async () => {
  const pipe = createValidationPipe();
  const location = { address: 'Station', latitude: 18.5, longitude: 73.8 };
  await assert.rejects(pipe.transform({
    pickup: { ...location, latitude: '18.5', longitude: 181 },
    dropoff: location,
  }, { type: 'body', metatype: BookRideDto }), (error) => {
    assert.equal(error.code, 'VALIDATION_ERROR');
    assert.deepEqual(error.details.map(({ field }) => field).sort(), ['pickup.latitude', 'pickup.longitude']);
    return true;
  });
});

test('password hashing uses unique salts and verifies valid hashes', async () => {
  const passwords = new PasswordService();
  const first = await passwords.hash('first password');
  assert.notEqual(await passwords.hash('first password'), first);
  assert.equal(await passwords.verify('first password', first), true);
  assert.equal(await passwords.verify('invalid password', first), false);
  assert.equal(await passwords.verify('first password'), false);
});
