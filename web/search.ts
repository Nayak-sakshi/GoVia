import { places, pin, type Place } from './api.ts';
import mapNames from './places.json' with { type: 'json' };

type Suggestion = Place & { area: string };
const normalize = (text: string) =>
  text
    .normalize('NFC')
    .toLowerCase()
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim();
const index = new Map<string, { place: Suggestion; aliases: string }>();
function add(place: Suggestion, aliases = '') {
  const key = normalize(place.address);
  const existing = index.get(key);
  if (existing) existing.aliases += ' ' + normalize(aliases);
  else index.set(key, { place, aliases: normalize(aliases) });
}
places.forEach((place) => add(place));
for (const [name, kind, latitude, longitude, aliases] of mapNames) {
  const station = kind === 'subway' ? 'Metro Station' : kind === 'station' ? 'Railway Station' : '';
  const address = station && !/station/i.test(String(name)) ? name + ' ' + station : String(name);
  add(
    {
      address,
      latitude: Number(latitude),
      longitude: Number(longitude),
      area: station ? 'Transit · Pune region' : 'Pune region, Maharashtra',
    },
    String(aliases),
  );
}

export function searchPlaces(input: string): Suggestion[] {
  const coords = input.match(/^\s*([+-]?\d+(?:\.\d+)?)\s*,\s*([+-]?\d+(?:\.\d+)?)\s*$/);
  if (coords) {
    const latitude = Number(coords[1]),
      longitude = Number(coords[2]);
    if (Math.abs(latitude) > 90 || Math.abs(longitude) > 180) return [];
    return [{ ...pin({ latitude, longitude }), area: 'Map coordinates' }];
  }
  const query = normalize(input);
  if (!query) return places.slice(0, 6);
  const words = query.split(' ');
  const matches: { place: Suggestion; score: number }[] = [];
  for (const [name, { place, aliases }] of index) {
    const names = name + ' ' + aliases;
    const text = names + ' ' + normalize(place.area);
    if (!words.every((word) => text.includes(word))) continue;
    const score =
      name === query || aliases === query
        ? 0
        : name.startsWith(query)
          ? 1
          : names.includes(query)
            ? 2
            : words.every((word) => names.includes(word))
              ? 3
              : 4;
    matches.push({ place, score });
  }
  return matches
    .sort((a, b) => a.score - b.score)
    .slice(0, 8)
    .map((result) => result.place);
}
