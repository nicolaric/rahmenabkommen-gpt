import { z } from 'zod';
import type { UiPropValue } from './parse';

/**
 * Map content is a JSON array of places. Places without valid coordinates are
 * dropped; content that is not a list of places falls back to its raw text.
 */

export const MAX_MAP_PLACES = 50;

export type MapPlace = {
  name: string;
  lat: number;
  lon: number;
  detail: string | null;
  /** A Swiss land parcel's EGRID: the map draws the parcel's outline. */
  egrid: string | null;
};

export type MapParseResult =
  | { kind: 'map'; places: MapPlace[] }
  | { kind: 'text'; text: string };

const coordinate = z.union([
  z.number(),
  z
    .string()
    .regex(/^\s*-?\d+(?:\.\d+)?\s*$/)
    .transform(Number),
]);

const placeSchema = z.object({
  name: z.union([z.string(), z.number()]).transform(String),
  lat: coordinate.pipe(z.number().min(-90).max(90)),
  // `lng` and `lon` are both common; either is accepted.
  lon: coordinate.pipe(z.number().min(-180).max(180)).optional(),
  lng: coordinate.pipe(z.number().min(-180).max(180)).optional(),
  detail: z.string().nullish(),
  egrid: z.string().nullish(),
});

const EGRID = /^CH[0-9A-Z]{12}$/;

export function parseMapData(raw: string): MapParseResult {
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return { kind: 'text', text: raw };
  }
  if (!Array.isArray(json)) return { kind: 'text', text: raw };

  const places: MapPlace[] = [];
  for (const item of json.slice(0, MAX_MAP_PLACES)) {
    const parsed = placeSchema.safeParse(item);
    if (!parsed.success) continue;
    const { name, lat, lon, lng, detail, egrid } = parsed.data;
    const longitude = lon ?? lng;
    if (longitude === undefined) continue;
    const parcel = egrid?.replace(/\s/g, '').toUpperCase();
    places.push({
      name,
      lat,
      lon: longitude,
      detail: detail || null,
      egrid: parcel && EGRID.test(parcel) ? parcel : null,
    });
  }
  return places.length > 0
    ? { kind: 'map', places }
    : { kind: 'text', text: raw };
}

/** Link that opens a place in OpenStreetMap. */
export function placeUrl(place: MapPlace): string {
  return `https://www.openstreetmap.org/?mlat=${place.lat}&mlon=${place.lon}#map=16/${place.lat}/${place.lon}`;
}

/** Plain-text version of a map: its title and a list of the places. */
export function mapFallbackMarkdown(
  props: Record<string, UiPropValue>,
  raw: string,
): string {
  const result = parseMapData(raw);
  if (result.kind === 'text') return result.text;
  const lines = result.places.map(
    (place) =>
      `- [${place.name}](${placeUrl(place)})${place.detail ? `: ${place.detail}` : ''}`,
  );
  const parts = [
    typeof props['title'] === 'string' ? `**${props['title']}**` : '',
    lines.join('\n'),
    typeof props['caption'] === 'string' ? props['caption'] : '',
  ];
  return parts.filter(Boolean).join('\n\n');
}
