import { createRouter, type StreetTiles } from './routes';
import type { Trip } from './api';

let route: ReturnType<typeof createRouter>;
self.onmessage = ({ data }: MessageEvent<Trip & { id: string; tiles?: StreetTiles }>) => {
  if (data.tiles) route = createRouter(data.tiles);
  self.postMessage({ id: data.id, preview: route(data.pickup, data.dropoff) });
};
