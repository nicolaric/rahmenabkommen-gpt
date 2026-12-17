import * as React from 'react';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { MapPlace } from './map-data';
import {
  fetchParcelOutline,
  outlineBounds,
  type ParcelOutline,
} from './parcel-outline';
import { useDarkTheme } from '../../hooks/use-dark-theme';

// Inside a bundle maplibre cannot find its worker next to itself, so Vite
// emits the worker as its own file and hands over the URL.
maplibregl.setWorkerUrl(workerUrl);

/**
 * The maplibre part of a map. It is loaded lazily by `MapBlock`, so the
 * library is only downloaded once a map is actually shown.
 */

// OpenFreeMap serves OpenStreetMap vector tiles without an API key. The two
// styles are quiet enough for numbered pins to stand out.
const STYLES = {
  light: 'https://tiles.openfreemap.org/styles/positron',
  dark: 'https://tiles.openfreemap.org/styles/dark',
};

// Zoom for a single place, or when every place sits on the same spot.
const SINGLE_PLACE_ZOOM = 14;
const MAX_FIT_ZOOM = 15;
const FIT_PADDING = 48;
// A parcel is a few dozen metres across: close enough to see its outline.
const PARCEL_ZOOM = 17;
const MAX_PARCEL_FIT_ZOOM = 18;

// One colour that stands out on both the light and the dark style.
const OUTLINE_COLOR = '#ea580c';
const OUTLINE_SOURCE = 'parcel-outlines';

function zoomFor(place: MapPlace): number {
  return place.egrid ? PARCEL_ZOOM : SINGLE_PLACE_ZOOM;
}

/**
 * Adds the outlines to the map's style. A new style (the theme changed)
 * starts without them, so this runs again on every style change.
 */
function drawOutlines(map: maplibregl.Map, outlines: ParcelOutline[]) {
  if (outlines.length === 0 || map.getSource(OUTLINE_SOURCE)) return;
  const data = { type: 'FeatureCollection' as const, features: outlines };
  try {
    map.addSource(OUTLINE_SOURCE, { type: 'geojson', data });
  } catch {
    // The style is still loading; its next `styledata` event draws them.
    return;
  }
  map.addLayer({
    id: `${OUTLINE_SOURCE}-fill`,
    type: 'fill',
    source: OUTLINE_SOURCE,
    paint: { 'fill-color': OUTLINE_COLOR, 'fill-opacity': 0.15 },
  });
  map.addLayer({
    id: `${OUTLINE_SOURCE}-line`,
    type: 'line',
    source: OUTLINE_SOURCE,
    paint: { 'line-color': OUTLINE_COLOR, 'line-width': 2.5 },
  });
}

export type MapCanvasLabels = {
  windowsHelpText: string;
  macHelpText: string;
  mobileHelpText: string;
};

function boundsOf(places: MapPlace[]): maplibregl.LngLatBounds {
  const bounds = new maplibregl.LngLatBounds();
  for (const place of places) bounds.extend([place.lon, place.lat]);
  return bounds;
}

function showAll(map: maplibregl.Map, places: MapPlace[], animate: boolean) {
  const bounds = boundsOf(places);
  const [west, south, east, north] = bounds.toArray().flat();
  if (places.length === 1 || (west === east && south === north)) {
    map.easeTo({
      center: bounds.getCenter(),
      zoom: places.length === 1 ? zoomFor(places[0]) : SINGLE_PLACE_ZOOM,
      duration: animate ? 600 : 0,
    });
    return;
  }
  map.fitBounds(bounds, {
    padding: FIT_PADDING,
    maxZoom: MAX_FIT_ZOOM,
    duration: animate ? 600 : 0,
  });
}

const MARKER_CLASSES =
  'flex size-7 cursor-pointer items-center justify-center rounded-full border-2 border-background text-xs font-semibold tabular-nums shadow-md transition-[transform,background-color] duration-150 motion-reduce:transition-none focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring';
const MARKER_IDLE = ['bg-foreground', 'text-background'];
const MARKER_ACTIVE = ['bg-[var(--chart-2)]', 'text-white', 'scale-125'];

export default function MapCanvas({
  places,
  active,
  onSelect,
  onUnavailable,
  labels,
  cooperativeGestures = true,
}: {
  places: MapPlace[];
  /** Index of the selected place, or null to show all places. */
  active: number | null;
  onSelect: (index: number) => void;
  /** The browser cannot draw the map (no WebGL2). */
  onUnavailable: () => void;
  labels: MapCanvasLabels;
  /** Off when the map fills the screen and has no page to scroll. */
  cooperativeGestures?: boolean;
}) {
  const container = React.useRef<HTMLDivElement>(null);
  const mapRef = React.useRef<maplibregl.Map | null>(null);
  const markersRef = React.useRef<HTMLButtonElement[]>([]);
  const onSelectRef = React.useRef(onSelect);
  onSelectRef.current = onSelect;
  const dark = useDarkTheme();
  const initialDark = React.useRef(dark);

  // The map is created once per set of places; theme and selection changes
  // are applied to the running map below.
  React.useEffect(() => {
    if (!container.current) return;
    let map: maplibregl.Map;
    try {
      map = createMap(container.current);
    } catch (error) {
      if (!(error instanceof maplibregl.GPUInitializationError)) throw error;
      onUnavailable();
      return;
    }
    function createMap(element: HTMLElement) {
      return new maplibregl.Map({
        container: element,
        style: initialDark.current ? STYLES.dark : STYLES.light,
        bounds: boundsOf(places),
        fitBoundsOptions: { padding: FIT_PADDING, maxZoom: MAX_FIT_ZOOM },
        // A map inside a scrolling conversation must not swallow the scroll:
        // zooming needs a modifier key, panning on touch needs two fingers.
        cooperativeGestures,
        attributionControl: { compact: true },
        dragRotate: false,
        pitchWithRotate: false,
        locale: {
          'CooperativeGesturesHandler.WindowsHelpText': labels.windowsHelpText,
          'CooperativeGesturesHandler.MacHelpText': labels.macHelpText,
          'CooperativeGesturesHandler.MobileHelpText': labels.mobileHelpText,
        },
      });
    }
    map.touchZoomRotate.disableRotation();
    map.addControl(
      new maplibregl.NavigationControl({ showCompass: false }),
      'top-right',
    );
    mapRef.current = map;

    markersRef.current = places.map((place, index) => {
      // maplibre positions the marker with a transform, so the pin that
      // scales when selected sits inside it.
      const wrapper = document.createElement('div');
      const element = document.createElement('button');
      wrapper.append(element);
      element.type = 'button';
      element.className = `${MARKER_CLASSES} ${MARKER_IDLE.join(' ')}`;
      element.textContent = String(index + 1);
      element.title = place.name;
      element.setAttribute('aria-label', `${index + 1}. ${place.name}`);
      element.addEventListener('click', (event) => {
        event.stopPropagation();
        onSelectRef.current(index);
      });
      new maplibregl.Marker({ element: wrapper })
        .setLngLat([place.lon, place.lat])
        .addTo(map);
      return element;
    });

    if (places.length === 1) {
      map.jumpTo({ zoom: zoomFor(places[0]) });
    }

    // Parcels get their outline once geo.admin has sent it; the pins are
    // shown meanwhile, and a parcel without an outline keeps only its pin.
    let outlines: ParcelOutline[] = [];
    map.on('styledata', () => drawOutlines(map, outlines));
    const aborter = new AbortController();
    const egrids = [
      ...new Set(places.flatMap((place) => (place.egrid ? [place.egrid] : []))),
    ];
    if (egrids.length > 0) {
      void Promise.all(
        egrids.map((egrid) =>
          fetchParcelOutline(egrid, aborter.signal).catch(() => null),
        ),
      ).then((found) => {
        if (aborter.signal.aborted) return;
        outlines = found.filter((outline) => outline !== null);
        drawOutlines(map, outlines);
        const bounds = outlineBounds(outlines);
        // A lone parcel is framed by its outline instead of a fixed zoom.
        if (bounds && places.length === 1) {
          map.fitBounds(bounds, {
            padding: FIT_PADDING,
            maxZoom: MAX_PARCEL_FIT_ZOOM,
            duration: 0,
          });
        }
      });
    }

    return () => {
      aborter.abort();
      map.remove();
      mapRef.current = null;
      markersRef.current = [];
    };
    // The map is rebuilt only for new places: labels only change with the
    // language, which reloads the conversation, and onUnavailable is called
    // at most once, before the map exists.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [places]);

  React.useEffect(() => {
    const map = mapRef.current;
    if (!map || dark === initialDark.current) return;
    initialDark.current = dark;
    map.setStyle(dark ? STYLES.dark : STYLES.light);
  }, [dark]);

  const shownActive = React.useRef<number | null>(null);
  React.useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    markersRef.current.forEach((element, index) => {
      const selected = index === active;
      element.classList.remove(...(selected ? MARKER_IDLE : MARKER_ACTIVE));
      element.classList.add(...(selected ? MARKER_ACTIVE : MARKER_IDLE));
      element.setAttribute('aria-pressed', String(selected));
      const marker = element.parentElement ?? element;
      marker.style.zIndex = selected ? '1' : '';
    });
    // The map starts out showing every place; only a change moves it.
    if (active === shownActive.current) return;
    shownActive.current = active;
    if (active === null) {
      showAll(map, places, true);
    } else {
      const place = places[active];
      if (!place) return;
      map.flyTo({
        center: [place.lon, place.lat],
        zoom: Math.max(map.getZoom(), zoomFor(place)),
        duration: 800,
      });
    }
  }, [active, places]);

  return <div ref={container} className="h-full w-full" />;
}
