import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRouter } from '../../web/routes.ts';
import { places } from '../../web/api.ts';
import tiles from '../../web/public/pune.json' with { type: 'json' };

const route = createRouter(tiles);
const pickup = places.find(p => p.address === 'Shivajinagar');

test('popular Pune trips follow connected streets within plausible distance ranges', () => {
  const ranges = [[8500, 13000], [2800, 4500], [8200, 12000]];
  for (const [i, [min, max]] of ranges.entries()) {
    const result = route(pickup, places[i]);
    assert.ok(result && result.path.length > 10);
    assert.ok(result.meters >= min && result.meters <= max);
    assert.equal(route(places[i], pickup).meters, result.meters);
  }
});

test('missing streets, identical stops and out-of-area trips do not fabricate a route', () => {
  assert.equal(createRouter({})(pickup, places[0]), null);
  assert.equal(route(pickup, pickup), null);
  assert.equal(route(pickup, { latitude: 19.076, longitude: 72.8777 }), null);
});
