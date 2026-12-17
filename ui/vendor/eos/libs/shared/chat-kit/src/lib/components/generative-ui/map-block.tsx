import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
} from '@yeos/shared/ui';
import { Maximize2, X } from 'lucide-react';
import * as React from 'react';
import { parseMapData, placeUrl } from './map-data';
import type { MapPlace } from './map-data';
import type { MapCanvasLabels } from './map-canvas';
import { mapPictureKey, usePrintMode } from './print-context';
import type { ResolvedProps } from './registry';

// maplibre is only fetched when a map is actually drawn.
const MapCanvas = React.lazy(() => import('./map-canvas'));

export type MapLabels = MapCanvasLabels & {
  label: string;
  showAll: string;
  openInOsm: string;
  fullscreen: string;
  closeFullscreen: string;
};

const DEFAULT_MAP_LABELS: MapLabels = {
  label: 'Map',
  showAll: 'Show all',
  openInOsm: 'Open in OpenStreetMap',
  fullscreen: 'Full screen',
  closeFullscreen: 'Close full screen',
  windowsHelpText: 'Use Ctrl + scroll to zoom the map',
  macHelpText: 'Use ⌘ + scroll to zoom the map',
  mobileHelpText: 'Use two fingers to move the map',
};

/** Translated map labels, provided by the conversation. */
export const MapLabelsContext =
  React.createContext<MapLabels>(DEFAULT_MAP_LABELS);

const MAP_HEIGHT = 'h-72';

function MapSkeleton() {
  return (
    <div
      data-testid="map-skeleton"
      aria-hidden
      className={`${MAP_HEIGHT} w-full animate-pulse rounded-lg bg-muted/60`}
    />
  );
}

const toolbarButton =
  'rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:bg-muted focus-visible:outline-none';

const pinClasses = (selected: boolean) =>
  [
    'flex size-5 shrink-0 items-center justify-center rounded-full text-[0.6875rem] font-semibold tabular-nums transition-colors',
    selected
      ? 'bg-[var(--chart-2)] text-white'
      : 'bg-foreground text-background',
  ].join(' ');

export function MapBlock({
  props,
  raw,
  pending,
  inline,
}: {
  props: ResolvedProps;
  raw: string;
  /** The map's JSON is still streaming in. */
  pending: boolean;
  /** Renders model text (title, caption, details) as inline Markdown. */
  inline: (text: string) => React.ReactNode;
}) {
  const labels = React.useContext(MapLabelsContext);
  // The PDF shows the worker's static picture instead of a live map.
  const print = usePrintMode();
  const [active, setActive] = React.useState<number | null>(null);
  // Without WebGL2 there is no map, but the list of places still works.
  const [unavailable, setUnavailable] = React.useState(false);
  const [fullscreen, setFullscreen] = React.useState(false);
  const result = React.useMemo(
    () => (pending ? null : parseMapData(raw)),
    [pending, raw],
  );
  const title = typeof props.title === 'string' ? props.title : null;
  const caption = typeof props.caption === 'string' ? props.caption : null;
  const header = title ? (
    <div className="min-w-0 text-sm font-medium">{inline(title)}</div>
  ) : null;

  if (!result) {
    return (
      <div className="flex min-w-0 flex-col gap-2">
        {header}
        <MapSkeleton />
      </div>
    );
  }
  if (result.kind === 'text') {
    return (
      <p className="whitespace-pre-wrap break-words text-sm text-muted-foreground">
        {result.text}
      </p>
    );
  }

  const { places } = result;
  if (print) {
    const picture = print.mapPicture(mapPictureKey(raw));
    return (
      <figure
        className="m-0 flex min-w-0 break-inside-avoid flex-col gap-2"
        aria-label={title ?? labels.label}
      >
        {header}
        {picture ? (
          <img
            src={picture}
            alt={title ?? labels.label}
            className="m-0 w-full rounded-lg border"
          />
        ) : null}
        <PlaceList
          places={places}
          active={null}
          onSelect={() => undefined}
          inline={inline}
        />
        {caption ? (
          <figcaption className="text-xs text-muted-foreground">
            {inline(caption)}
          </figcaption>
        ) : null}
      </figure>
    );
  }
  const selected = active === null ? null : places[active];
  const showMap = !unavailable;
  const select = (index: number) =>
    setActive((current) => (current === index ? null : index));

  const toolbar = (
    <>
      {selected && showMap ? (
        <>
          <a
            className={toolbarButton}
            href={placeUrl(selected)}
            target="_blank"
            rel="noreferrer"
          >
            {labels.openInOsm}
          </a>
          {places.length > 1 ? (
            <button
              type="button"
              className={toolbarButton}
              onClick={() => setActive(null)}
            >
              {labels.showAll}
            </button>
          ) : null}
        </>
      ) : null}
    </>
  );

  const placeList = (
    <PlaceList
      places={places}
      active={active}
      onSelect={select}
      inline={inline}
    />
  );

  return (
    <figure
      className="m-0 flex min-w-0 flex-col gap-2"
      aria-label={title ?? labels.label}
    >
      <div className="flex min-h-7 min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">{header}</div>
        <div className="flex shrink-0 gap-1">
          {toolbar}
          {showMap ? (
            <button
              type="button"
              className={`${toolbarButton} inline-flex items-center`}
              onClick={() => setFullscreen(true)}
              // Stays clickable where the block is otherwise read-only (deltos editor).
              data-block-action=""
              aria-label={labels.fullscreen}
              title={labels.fullscreen}
            >
              <Maximize2 className="size-3.5" aria-hidden="true" />
            </button>
          ) : null}
        </div>
      </div>
      {showMap && !fullscreen ? (
        <div
          className={`${MAP_HEIGHT} relative w-full min-w-0 overflow-hidden rounded-lg border bg-muted/40 [&_.maplibregl-ctrl-attrib]:text-[0.625rem]`}
        >
          <React.Suspense fallback={<MapSkeleton />}>
            <MapCanvas
              places={places}
              active={active}
              onSelect={setActive}
              onUnavailable={() => setUnavailable(true)}
              labels={labels}
            />
          </React.Suspense>
        </div>
      ) : showMap ? (
        // Keeps the conversation from jumping while the map is full screen.
        <div className={`${MAP_HEIGHT} w-full rounded-lg border bg-muted/40`} />
      ) : null}
      {placeList}
      {caption ? (
        <figcaption className="text-xs text-muted-foreground">
          {inline(caption)}
        </figcaption>
      ) : null}
      <Dialog open={fullscreen && showMap} onOpenChange={setFullscreen}>
        <DialogContent
          showCloseButton={false}
          aria-describedby={undefined}
          // Above the deltos panel (z-[100]), which can hold this map.
          overlayClassName="z-[110]"
          className="z-[110] flex h-svh max-h-svh w-screen max-w-none flex-col gap-0 rounded-none border-0 p-0 shadow-none sm:max-w-none"
        >
          <div className="flex min-h-12 shrink-0 items-center justify-between gap-2 border-b px-3 py-2">
            <DialogTitle className="min-w-0 truncate text-sm font-medium">
              {title ? inline(title) : labels.label}
            </DialogTitle>
            <div className="flex shrink-0 items-center gap-1">
              {toolbar}
              <DialogClose
                className={`${toolbarButton} inline-flex items-center`}
                aria-label={labels.closeFullscreen}
                title={labels.closeFullscreen}
              >
                <X className="size-4" aria-hidden="true" />
              </DialogClose>
            </div>
          </div>
          <div className="flex min-h-0 flex-1 flex-col md:flex-row">
            <div className="relative min-h-0 flex-1 bg-muted/40">
              <React.Suspense fallback={<MapSkeleton />}>
                <MapCanvas
                  places={places}
                  active={active}
                  onSelect={setActive}
                  onUnavailable={() => setUnavailable(true)}
                  labels={labels}
                  cooperativeGestures={false}
                />
              </React.Suspense>
            </div>
            {places.length > 1 ? (
              <div className="max-h-[35%] shrink-0 overflow-y-auto border-t p-2 md:max-h-none md:w-80 md:border-l md:border-t-0">
                {placeList}
              </div>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </figure>
  );
}

function PlaceList({
  places,
  active,
  onSelect,
  inline,
}: {
  places: MapPlace[];
  active: number | null;
  onSelect: (index: number) => void;
  inline: (text: string) => React.ReactNode;
}) {
  return (
    <ol className="m-0 flex list-none flex-col p-0">
      {places.map((place, index) => (
        <li
          key={index}
          className={`m-0 flex min-w-0 items-start gap-2.5 rounded-md px-2 py-1.5 text-sm transition-colors ${index === active ? 'bg-muted/60' : ''}`}
        >
          {/* Details may hold links and citations, so only the number and
              name select the place; the details sit beside the button. */}
          <span className={`mt-px ${pinClasses(index === active)}`}>
            {index + 1}
          </span>
          <span className="min-w-0 flex-1">
            <button
              type="button"
              aria-pressed={index === active}
              onClick={() => onSelect(index)}
              className="text-left font-medium underline-offset-4 hover:underline focus-visible:underline focus-visible:outline-none"
            >
              {place.name}
            </button>
            {place.detail ? (
              <span className="block text-muted-foreground">
                {inline(place.detail)}
              </span>
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
