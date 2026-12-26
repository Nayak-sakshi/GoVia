import type { Point } from './api';

export type StreetTiles = Record<string, Record<string, number[][]>>;
export type RoutePreview = { path: Point[]; meters: number };
type Position = { x: number; y: number };
type Junction = Position & { links: Set<Junction> };

// The bundled Pune tiles use Web Mercator at zoom 13 with a 4096-unit extent.
const extent = 4096;
const world = extent * 2 ** 13;
const radians = Math.PI / 180;
const project = (p: Point): Position => ({
  x: world * (p.longitude / 360 + 0.5),
  y: (world * (1 - Math.asinh(Math.tan(p.latitude * radians)) / Math.PI)) / 2,
});
const unproject = ({ x, y }: Position): Point => ({
  longitude: (x / world - 0.5) * 360,
  latitude: Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / world))) / radians,
});
const distance = (a: Position, b: Position) => Math.hypot(a.x - b.x, a.y - b.y);

// Simplified map lines can omit a vertex where a side street meets a longer segment.
// Check only dangling endpoints within two tile units (about two metres in Pune).
function connectEndpoints(nodes: Map<number, Junction>) {
  const cell = 32;
  const buckets = new Map<number, Junction[]>();
  const key = (x: number, y: number) => Math.floor(x / cell) * world + Math.floor(y / cell);
  for (const node of nodes.values()) {
    if (node.links.size !== 1) continue;
    const id = key(node.x, node.y);
    if (!buckets.has(id)) buckets.set(id, []);
    buckets.get(id)!.push(node);
  }
  const joins: [Junction, Junction, Junction][] = [];
  for (const a of nodes.values())
    for (const b of a.links) {
      if (a.x > b.x || (a.x === b.x && a.y >= b.y)) continue;
      const dx = b.x - a.x,
        dy = b.y - a.y;
      const minX = Math.min(a.x, b.x) - 2,
        maxX = Math.max(a.x, b.x) + 2;
      const minY = Math.min(a.y, b.y) - 2,
        maxY = Math.max(a.y, b.y) + 2;
      for (let x = minX; x < maxX + cell; x += cell)
        for (let y = minY; y < maxY + cell; y += cell) {
          const candidates = buckets.get(key(x, y));
          if (!candidates) continue;
          for (const p of candidates) {
            if (p === a || p === b || p.links.has(a) || p.links.has(b)) continue;
            const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / (dx * dx + dy * dy);
            if (t >= 0 && t <= 1 && Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy) <= 2)
              joins.push([p, a, b]);
          }
        }
    }
  for (const [p, a, b] of joins) {
    p.links.add(a);
    a.links.add(p);
    p.links.add(b);
    b.links.add(p);
  }
}

function connectedStreets(tiles: StreetTiles) {
  const nodes = new Map<number, Junction>();
  for (const [key, tile] of Object.entries(tiles)) {
    const [tx, ty] = key.split('-').map(Number);
    for (const kind of ['main', 'road', 'street']) {
      for (const line of tile[kind] ?? []) {
        let previous: Junction | undefined;
        for (let i = 0; i < line.length; i += 2) {
          const x = tx * extent + line[i],
            y = ty * extent + line[i + 1];
          const id = y * world + x;
          let node = nodes.get(id);
          if (!node) {
            node = { x, y, links: new Set() };
            nodes.set(id, node);
          }
          if (previous && previous !== node) {
            previous.links.add(node);
            node.links.add(previous);
          }
          previous = node;
        }
      }
    }
  }
  // Ignore isolated fragments when snapping a stop to the street network.
  connectEndpoints(nodes);
  const remaining = new Set(nodes.values());
  let largest: Junction[] = [];
  for (const node of remaining) {
    remaining.delete(node);
    const component = [node];
    for (const current of component) {
      for (const neighbor of current.links) if (remaining.delete(neighbor)) component.push(neighbor);
    }
    if (component.length > largest.length) largest = component;
  }
  return largest;
}

function shortestPath(start: Junction, end: Junction) {
  const costs = new Map([[start, 0]]);
  const previous = new Map<Junction, Junction>();
  // A* with a straight-line lower bound. The lowest score is at the end.
  const queue = [{ node: start, cost: 0, score: distance(start, end) }];
  while (queue.length) {
    const { node, cost } = queue.pop()!;
    if (cost !== costs.get(node)) continue;
    if (node === end) {
      const path = [node];
      while (path.at(-1) !== start) path.push(previous.get(path.at(-1)!)!);
      return { path: path.reverse().map(unproject), cost };
    }
    for (const next of node.links) {
      const candidate = cost + distance(node, next);
      if (candidate >= (costs.get(next) ?? Infinity)) continue;
      costs.set(next, candidate);
      previous.set(next, node);
      const score = candidate + distance(next, end);
      let low = 0,
        high = queue.length;
      while (low < high) {
        const mid = (low + high) >>> 1;
        if (queue[mid].score > score) low = mid + 1;
        else high = mid;
      }
      queue.splice(low, 0, { node: next, cost: candidate, score });
    }
  }
}

export function createRouter(tiles: StreetTiles) {
  const streets = connectedStreets(tiles);
  function nearest(point: Position, limit: number) {
    let best: Junction | undefined;
    for (const node of streets) {
      const d = distance(point, node);
      if (d < limit) {
        limit = d;
        best = node;
      }
    }
    return best;
  }
  return (pickup: Point, dropoff: Point): RoutePreview | null => {
    const scale = (40075017 * Math.cos(((pickup.latitude + dropoff.latitude) * radians) / 2)) / world;
    const from = project(pickup),
      to = project(dropoff);
    const direct = distance(from, to);
    const limit = Math.min(300 / scale, direct / 3);
    const start = nearest(from, limit),
      end = nearest(to, limit);
    if (!start || !end || start === end) return null;
    const result = shortestPath(start, end);
    if (!result || result.cost > direct * 2.25) return null;
    return {
      path: result.path,
      meters: Math.round((result.cost + distance(from, start) + distance(to, end)) * scale),
    };
  };
}
