import { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import L from 'leaflet';
import { CarFront, Crosshair, Plus, Minus, Route } from 'lucide-react';
import type { RoutePreview, StreetTiles } from './routes';
import { pin, places, type Place, type Point } from './api';
import 'leaflet/dist/leaflet.css';

const city: Promise<StreetTiles> = fetch('/pune.json')
  .then((r) => r.json())
  .catch(() => ({}));
const fills: Record<string, string> = {
  block: '#e3e4e2',
  campus: '#e0e9d9',
  green: '#c2e3be',
  water: '#a6d6ed',
};
const roads: [string, string, number][] = [
  ['rail', '#c5c5bf', 3],
  ['rail', '#fff', 1],
  ['lane', '#fafbf9', 2],
  ['street', '#fff', 3.7],
  ['road', '#d9d9d3', 8],
  ['main', '#d6d5cd', 12],
  ['road', '#fff', 6],
  ['main', '#fffef9', 10],
];

class Streets extends L.GridLayer {
  createTile(coords: L.Coords, done: L.DoneCallback) {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d')!;
    canvas.width = canvas.height = 512;
    const scale = 2 ** (coords.z - 13);
    city.then((data) => {
      const tile = data[Math.floor(coords.x / scale) + '-' + Math.floor(coords.y / scale)];
      if (!tile) {
        const image = new Image();
        image.onload = () => {
          ctx.drawImage(image, 0, 0, 512, 512);
          done(undefined, canvas);
        };
        image.onerror = () => done(undefined, canvas);
        image.src = `https://tile.openstreetmap.org/${coords.z}/${coords.x}/${coords.y}.png`;
        return;
      }
      ctx.fillStyle = '#eeeeeb';
      ctx.fillRect(0, 0, 512, 512);
      ctx.scale(2, 2);
      ctx.translate(-256 * (coords.x % scale), -256 * (coords.y % scale));
      ctx.scale(scale / 16, scale / 16);
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      function path(key: string) {
        ctx.beginPath();
        for (const line of tile[key] ?? []) {
          ctx.moveTo(line[0], line[1]);
          for (let i = 2; i < line.length; i += 2) ctx.lineTo(line[i], line[i + 1]);
        }
      }
      for (const [key, color] of Object.entries(fills)) {
        path(key);
        ctx.fillStyle = color;
        ctx.fill();
      }
      for (const [key, color, width] of roads) {
        path(key);
        ctx.strokeStyle = color;
        ctx.lineWidth = ((width * 16) / scale) * Math.min(2, Math.sqrt(scale / 4));
        ctx.stroke();
      }
      done(undefined, canvas);
    });
    return canvas;
  }
}
const labels: [string, number, number, string?, number?][] = [
  ['SHIVAJINAGAR', 18.5347, 73.8402],
  ['SANGAMVADI', 18.5413, 73.8701],
  ['DECCAN GYMKHANA', 18.517, 73.838],
  ['Pune', 18.5192, 73.8564, 'city'],
  ['MODEL COLONY', 18.5395, 73.832],
  ['KASBA PETH', 18.5227, 73.861],
  ['WAKDEWADI', 18.5443, 73.853],
  ['RANGE HILLS', 18.553, 73.844],
  ['GANESHKHIND', 18.547, 73.828],
  ['BHOSALE NAGAR', 18.546, 73.839],
  ['CAMP', 18.513, 73.88],
  ['KOREGAON PARK', 18.536, 73.894],
  ['ERANDWANE', 18.509, 73.83],
  ['KALYANI NAGAR', 18.548, 73.904],
  ['KOTHRUD', 18.51, 73.81],
  ['Pune Junction', 18.5287, 73.8744, 'station'],
  ['Shaniwar Wada', 18.5195, 73.8553, 'poi'],
  ['Fergusson College', 18.5233, 73.8378, 'poi'],
  ['Pataleshwar Cave', 18.5267, 73.849, 'poi'],
  ['B. J. Medical College', 18.5256, 73.871, 'poi'],
  ['COEP', 18.5301, 73.856, 'poi'],
  ['Mula River', 18.5385, 73.862, 'river', -31],
  ['Mutha River', 18.519, 73.8467, 'river', 24],
  ['JM Road', 18.5213, 73.8446, 'road', -46],
  ['Ganeshkhind Road', 18.537, 73.842, 'road', -35],
  ['Old Mumbai Road', 18.5381, 73.8526, 'road', -72],
  ['FC Road', 18.526, 73.8414, 'road', -80],
  ['Sangamvadi Road', 18.5351, 73.867, 'road', -13],
  ['Raja Bahadur Road', 18.53, 73.867, 'road', -16],
  ['Vetal Hill', 18.524, 73.815, 'park'],
  ['Chhatrapati Sambhaji Garden', 18.5195, 73.844, 'park'],
  ['Pune University', 18.5544, 73.8255, 'park'],
  ['Pune Airport', 18.5793, 73.9089, 'station'],
  ['AUNDH', 18.559, 73.807],
  ['YERAWADA', 18.552, 73.882],
  ['VIMAN NAGAR', 18.566, 73.915],
  ['SWARGATE', 18.5018, 73.8636],
  ['BUDHWAR PETH', 18.514, 73.856],
  ['MANGALWAR PETH', 18.525, 73.866],
];
const xy = (p: Point): L.LatLngTuple => [p.latitude, p.longitude];
function useRoute(pickup?: Point, dropoff?: Point) {
  const worker = useRef<Worker | null>(null);
  const [result, save] = useState<{ key: string; preview: RoutePreview | null }>();
  const key = pickup && dropoff ? [...xy(pickup), ...xy(dropoff)].join(',') : '';
  useEffect(() => () => worker.current?.terminate(), []);
  useEffect(() => {
    if (!pickup || !dropoff) return;
    let current = true;
    const complete = (preview: RoutePreview | null) => {
      if (current) save({ key, preview });
    };
    city
      .then((tiles) => {
        if (!current) return;
        const initialize = !worker.current;
        const router = (worker.current ??= new Worker(new URL('./route.worker.ts', import.meta.url), {
          type: 'module',
        }));
        router.onmessage = ({ data }) => {
          if (data.id === key) complete(data.preview);
        };
        router.onerror = () => {
          router.terminate();
          worker.current = null;
          complete(null);
        };
        router.postMessage({ id: key, pickup, dropoff, tiles: initialize ? tiles : undefined });
      })
      .catch(() => complete(null));
    return () => {
      current = false;
    };
  }, [key]);
  return result?.key === key ? result.preview : undefined;
}
type Props = {
  pickup?: Place;
  dropoff?: Place;
  driver?: Point;
  onPoint?: (p: Place) => void;
  picking: boolean;
};
export default function MapView({ pickup, dropoff, driver, onPoint, picking }: Props) {
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const car = useMemo(() => document.createElement('div'), []);
  const route = useRoute(picking ? undefined : pickup, dropoff);
  const click = useRef(onPoint);
  click.current = onPoint;
  function frame() {
    const view = map.current;
    if (!view) return;
    const mobile = innerWidth <= 760;
    const left = mobile ? 0 : Math.min(420, innerWidth * 0.39) + innerWidth * 0.04;
    const points: Point[] = [pickup, dropoff, driver].filter((p): p is Point => !!p);
    if (route) points.push(...route.path);
    if (points.length > 1)
      view.fitBounds(L.latLngBounds(points.map(xy)), {
        paddingTopLeft: [left + (mobile ? 68 : 105), mobile ? 72 : 84],
        paddingBottomRight: [mobile ? 78 : 110, mobile ? 84 : 72],
        maxZoom: 16,
        animate: false,
      });
    else {
      const center = view.project(xy(points[0] ?? places[3]), 15).subtract([left / 2, 0]);
      view.setView(view.unproject(center, 15), 15, { animate: false });
    }
  }
  const reframe = useRef(frame);
  reframe.current = frame;
  useEffect(() => {
    const view = L.map(container.current!, {
      zoomControl: false,
      fadeAnimation: false,
      zoomSnap: 0.5,
      minZoom: 3,
      maxZoom: 18,
      attributionControl: false,
    });
    map.current = view;
    frame();
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      noWrap: true,
      maxZoom: 12,
    }).addTo(view);
    new Streets({
      noWrap: true,
      minZoom: 11,
      maxZoom: 12,
      minNativeZoom: 13,
      zIndex: 2,
      bounds: L.latLngBounds(
        view.unproject([5775 * 256, 3665 * 256], 13),
        view.unproject([5779 * 256, 3669 * 256], 13),
      ),
    }).addTo(view);
    new Streets({ noWrap: true, minZoom: 13 }).addTo(view);
    L.control
      .attribution({ prefix: false })
      .addAttribution(
        '<a href="https://openfreemap.org/">OpenFreeMap</a> · © <a href="https://openmaptiles.org">OpenMapTiles</a> · © <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
      )
      .addTo(view);
    const names = L.layerGroup().addTo(view);
    function drawLabels() {
      names.clearLayers();
      const zoom = view.getZoom();
      if (zoom < 11) return;
      const boxes: L.Bounds[] = [];
      for (const [name, lat, lng, kind = 'area', angle = 0] of labels) {
        if (zoom < 15 && !['area', 'city', 'station'].includes(kind)) continue;
        const p = view.latLngToLayerPoint([lat, lng]);
        const box = L.bounds(p.subtract([name.length * 4, 12]), p.add([name.length * 4, 12]));
        if (boxes.some((b) => b.intersects(box))) continue;
        boxes.push(box);
        const icon = L.divIcon({
          className: 'map-label ' + kind,
          iconSize: [0, 0],
          html: `<span style="transform:translate(-50%,-50%) rotate(${angle}deg)">${name}</span>`,
        });
        L.marker([lat, lng], { icon, interactive: false, keyboard: false, zIndexOffset: -2000 }).addTo(names);
      }
    }
    drawLabels();
    view.on('zoomend', drawLabels);
    view.on('click', (e) => click.current?.(pin({ latitude: e.latlng.lat, longitude: e.latlng.lng })));
    const observer = new ResizeObserver(() => {
      view.invalidateSize();
      reframe.current();
    });
    observer.observe(container.current!);
    return () => {
      observer.disconnect();
      view.remove();
    };
  }, []);
  useEffect(() => {
    if (!picking) frame();
  }, [pickup?.latitude, pickup?.longitude, dropoff?.latitude, dropoff?.longitude, !!driver, picking, route]);
  useEffect(() => {
    const layer = L.layerGroup().addTo(map.current!);
    function marker(p: Point, label: string, kind: string) {
      const html = document.createElement('div');
      html.className = 'marker ' + kind;
      const text = document.createElement('span');
      text.textContent = label;
      html.append(text);
      const icon = L.divIcon({ className: 'pin', html, iconSize: [0, 0] });
      L.marker(xy(p), { icon, interactive: false, keyboard: false }).addTo(layer);
    }
    function label(place: Place, fallback: string) {
      if (place.address.includes(',')) return fallback;
      return place.address
        .replace('Pune International Airport', 'Pune Airport')
        .replace('Pune Railway Station', 'Pune Station');
    }
    if (pickup) marker(pickup, label(pickup, 'Pickup'), 'start');
    if (dropoff) marker(dropoff, label(dropoff, 'Destination'), 'end');
    if (driver) {
      const icon = L.divIcon({ className: 'driverPin', html: car, iconSize: [32, 32] });
      L.marker(xy(driver), { icon, interactive: false, keyboard: false, zIndexOffset: 1000 }).addTo(layer);
    }
    if (pickup && dropoff && !picking) {
      const line = (points: Point[], color: string, weight: number, dashArray?: string) =>
        L.polyline(points.map(xy), { color, weight, dashArray, interactive: false }).addTo(layer);
      if (route) {
        line(route.path, '#ffffff', 9);
        line(route.path, '#161917', 5);
        line([pickup, route.path[0]], '#161917', 3, '2 6');
        line([route.path.at(-1)!, dropoff], '#161917', 3, '2 6');
      } else if (route === null) line([pickup, dropoff], '#191d1b', 4, '6 8');
    }
    return () => {
      layer.remove();
    };
  }, [pickup, dropoff, driver, route, picking]);
  return (
    <div className={'map ' + (picking ? 'picking' : '')}>
      <div ref={container} className="canvas" />
      {driver &&
        createPortal(
          <span className="driverCar" role="img" aria-label="Driver location">
            <CarFront />
          </span>,
          car,
        )}
      {pickup && dropoff && !picking && (
        <div className="routePreview" role="status">
          <Route />
          {route === undefined
            ? 'Checking roads…'
            : route === null
              ? 'Direct line · No road preview'
              : 'Approx. road route · ' + (route.meters / 1000).toFixed(1) + ' km'}
        </div>
      )}
      <div className="controls">
        <button title="Center map" onClick={frame}>
          <Crosshair />
        </button>
        <div>
          <button title="Zoom in" onClick={() => map.current?.zoomIn()}>
            <Plus />
          </button>
          <button title="Zoom out" onClick={() => map.current?.zoomOut()}>
            <Minus />
          </button>
        </div>
      </div>
    </div>
  );
}
