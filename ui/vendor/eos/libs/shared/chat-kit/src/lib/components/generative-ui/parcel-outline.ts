/**
 * Parcel outlines for the map. The federal geo.admin API returns a parcel's
 * boundary by EGRID as GeoJSON in WGS84; it is public and allows any origin.
 * The model only names the EGRID, so it never copies a polygon's coordinates.
 */

const FIND_URL = 'https://api3.geo.admin.ch/rest/services/api/MapServer/find';
const CADASTRE_LAYER = 'ch.swisstopo-vd.stand-oerebkataster';

export type ParcelOutline = {
  type: 'Feature';
  geometry:
    | { type: 'Polygon'; coordinates: number[][][] }
    | { type: 'MultiPolygon'; coordinates: number[][][][] };
  properties: { egrid: string };
};

export function parcelOutlineUrl(egrid: string): string {
  const params = new URLSearchParams({
    layer: CADASTRE_LAYER,
    searchText: egrid,
    searchField: 'egris_egrid',
    contains: 'false',
    returnGeometry: 'true',
    geometryFormat: 'geojson',
    sr: '4326',
  });
  return `${FIND_URL}?${params}`;
}

/** The parcel's outline, or null when the register has none for the EGRID. */
export async function fetchParcelOutline(
  egrid: string,
  signal?: AbortSignal,
): Promise<ParcelOutline | null> {
  const response = await fetch(parcelOutlineUrl(egrid), { signal });
  if (!response.ok) return null;
  const data: unknown = await response.json();
  const results =
    data && typeof data === 'object' && 'results' in data
      ? (data as { results: unknown }).results
      : null;
  if (!Array.isArray(results)) return null;
  for (const result of results) {
    const geometry = result?.geometry;
    if (
      result?.properties?.egris_egrid === egrid &&
      (geometry?.type === 'Polygon' || geometry?.type === 'MultiPolygon') &&
      Array.isArray(geometry.coordinates)
    ) {
      return {
        type: 'Feature',
        geometry: { type: geometry.type, coordinates: geometry.coordinates },
        properties: { egrid },
      };
    }
  }
  return null;
}

/** West, south, east and north edge of the outlines. */
export function outlineBounds(
  outlines: ParcelOutline[],
): [number, number, number, number] | null {
  let west = Infinity;
  let south = Infinity;
  let east = -Infinity;
  let north = -Infinity;
  const visit = (value: unknown): void => {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === 'number' && typeof value[1] === 'number') {
      west = Math.min(west, value[0]);
      east = Math.max(east, value[0]);
      south = Math.min(south, value[1]);
      north = Math.max(north, value[1]);
      return;
    }
    value.forEach(visit);
  };
  for (const outline of outlines) visit(outline.geometry.coordinates);
  return west <= east && south <= north ? [west, south, east, north] : null;
}
