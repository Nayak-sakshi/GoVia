import assert from 'node:assert/strict';
import { test } from 'node:test';
import { searchPlaces } from '../../web/search.ts';
import { stop } from '../../web/api.ts';

test('place search prioritizes exact names and supports local aliases', () => {
  const result = searchPlaces('  BALEWADI  ')[0];
  assert.equal(result.address, 'Balewadi');
  assert.deepEqual(searchPlaces('बालेवाडी')[0], result);
  assert.equal(searchPlaces('station dapodi').length, 2);
  assert.equal(searchPlaces('airport')[0].address, 'Pune International Airport');
  assert.equal(searchPlaces('unmapped test location').length, 0);
  assert.ok(searchPlaces('Pune').length <= 8);
});

test('coordinates respect geographic bounds and match the booking payload', () => {
  assert.deepEqual(stop(searchPlaces(' -18.53, +73.85 ')[0]), {
    address: '-18.53000, 73.85000', latitude: -18.53, longitude: 73.85,
  });
  assert.deepEqual(searchPlaces('91, 0'), []);
  assert.deepEqual(searchPlaces('0, -181'), []);
});
