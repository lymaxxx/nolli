import {
  FETCH_KINDS,
  LAYER_CATEGORIES,
  LAYER_KIND_META,
  searchPlaces,
  type BoundingBox,
  type GeocodeResult,
  type LayerKind,
  type ProjectSnapshot,
} from '@nolli/core';
import { useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { MapApi } from '../map/MapCanvas';
import { CollapsibleSection } from '../style/Controls';
import { Icon, layerKindIcon } from '../style/Icon';

/** What is checked before the person chooses: the base map, as it always was. */
const DEFAULT_CHOSEN: readonly LayerKind[] = [...FETCH_KINDS, 'background'];

/** How many things each kind has in the area, and how the counting stands. */
export interface AreaCounts {
  /** idle: no area yet. counting: asked, not answered. ready: counts are real. failed: could not count. */
  status: 'idle' | 'counting' | 'ready' | 'failed';
  counts: Partial<Record<LayerKind, number>>;
}

export const NO_COUNTS: AreaCounts = { status: 'idle', counts: {} };

/** How a download stands. */
export interface FetchProgress {
  running: boolean;
  /** The layer being downloaded now. */
  current?: LayerKind;
  /** How many layers are done, and how many were asked for. */
  done: number;
  total: number;
  /** A message for each layer that could not be downloaded. */
  errors: Partial<Record<LayerKind, string>>;
  /** True once a run has finished (so the panel can say how it went). */
  finished: boolean;
  cancelled: boolean;
}

export const IDLE_PROGRESS: FetchProgress = {
  running: false,
  done: 0,
  total: 0,
  errors: {},
  finished: false,
  cancelled: false,
};

interface Props {
  project: ProjectSnapshot | null;
  mapApiRef: MutableRefObject<MapApi | null>;
  progress: FetchProgress;
  areaCounts: AreaCounts;
  onSetArea: (area: BoundingBox, viewZoom: number) => void;
  onFetch: (kinds: LayerKind[]) => void;
  onCancel: () => void;
}

const formatBounds = (area: BoundingBox) =>
  `${area.minLat.toFixed(4)}, ${area.minLon.toFixed(4)} → ${area.maxLat.toFixed(4)}, ${area.maxLon.toFixed(4)}`;

/**
 * The Area phase: find a place, choose the area, and download its map data.
 * Searches happen only when asked for, because the place-search service does
 * not allow searching as the user types.
 */
export function AreaInspector({ project, mapApiRef, progress, areaCounts, onSetArea, onFetch, onCancel }: Props) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<GeocodeResult[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string>();
  const [drawing, setDrawing] = useState(false);
  const [chosen, setChosen] = useState<Set<LayerKind>>(() => new Set(DEFAULT_CHOSEN));
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(['base_map']));
  const lastSearch = useRef(0);

  const area = project?.boundingBox;
  const hasLayers = (project?.layers.length ?? 0) > 0;

  async function search() {
    if (query.trim() === '') return;
    // The place-search service asks for at most one request a second.
    const wait = lastSearch.current + 1000 - Date.now();
    if (wait > 0) await new Promise((resolve) => setTimeout(resolve, wait));
    lastSearch.current = Date.now();
    setSearching(true);
    setSearchError(undefined);
    try {
      setResults(await searchPlaces(query, { fetchImpl: (url, init) => fetch(url, init as RequestInit) }));
    } catch (error) {
      setResults(null);
      setSearchError(error instanceof Error ? error.message : String(error));
    } finally {
      setSearching(false);
    }
  }

  function goTo(place: GeocodeResult) {
    mapApiRef.current?.flyTo(place.boundingBox ?? { lat: place.lat, lon: place.lon, zoom: 16 });
    setResults(null);
    setQuery(place.shortName);
  }

  function useCurrentView() {
    const view = mapApiRef.current?.viewBounds();
    if (view) onSetArea(view.area, view.zoom);
  }

  async function drawArea() {
    setDrawing(true);
    const drawn = await mapApiRef.current?.drawArea();
    setDrawing(false);
    const view = mapApiRef.current?.viewBounds();
    if (drawn && view) onSetArea(drawn, view.zoom);
  }

  const toggle = (kind: LayerKind) =>
    setChosen((current) => {
      const next = new Set(current);
      if (next.has(kind)) next.delete(kind);
      else next.add(kind);
      return next;
    });

  const toggleMany = (group: readonly LayerKind[], on: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      for (const kind of group) {
        if (on) next.add(kind);
        else next.delete(kind);
      }
      return next;
    });

  const toggleGroupOpen = (id: string) =>
    setOpenGroups((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const { status, counts } = areaCounts;
  const isAbsent = (kind: LayerKind) => status === 'ready' && kind !== 'background' && counts[kind] === 0;
  const allKinds = LAYER_CATEGORIES.flatMap((category) => category.kinds);
  const available = allKinds.filter((kind) => !isAbsent(kind));
  const absent = allKinds.filter(isAbsent);
  const kinds = available.filter((kind) => chosen.has(kind));
  const failed = Object.entries(progress.errors);

  return (
    <aside className="right-panel" aria-label="Area">
      <header className="area-header">
        <span className="area-header-icon" aria-hidden="true">
          <Icon name="scan" size={16} />
        </span>
        <div className="area-header-titles">
          <h2>Area</h2>
          <p className="inspector-subtitle">Choose where the map is, then download it</p>
        </div>
      </header>

      <div className="inspector-scroll">
        <CollapsibleSection title="Place" variant="area">
          <form
            className="area-search"
            role="search"
            onSubmit={(event) => {
              event.preventDefault();
              void search();
            }}
          >
            <input
              type="search"
              aria-label="Search for a place"
              placeholder="Search for a place"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button type="submit" className="nbtn action-btn" disabled={searching || query.trim() === ''}>
              <Icon name="search" size={13} /> Search
            </button>
          </form>
          {searching && <p className="hint">Searching…</p>}
          {searchError && (
            <p className="hint warn" role="alert">
              {searchError}
            </p>
          )}
          {results && results.length === 0 && <p className="hint">Nothing found for that name.</p>}
          {results && results.length > 0 && (
            <ul className="area-results" aria-label="Places found">
              {results.map((place) => (
                <li key={`${place.lat},${place.lon},${place.displayName}`}>
                  <button type="button" className="area-result" onClick={() => goTo(place)}>
                    <strong>{place.shortName}</strong>
                    <span>{place.displayName.split(',').slice(1, 4).join(',').trim()}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </CollapsibleSection>

        <CollapsibleSection title="Area" variant="area">
          <div className="area-actions">
            <button type="button" className="nbtn action-btn" onClick={useCurrentView}>
              <Icon name="maximize" size={13} /> Use current view
            </button>
            <button
              type="button"
              className={`nbtn action-btn${drawing ? ' is-active' : ''}`}
              onClick={() => void drawArea()}
              aria-pressed={drawing}
            >
              <Icon name="square-dashed" size={13} /> {drawing ? 'Drag on the map…' : 'Draw area'}
            </button>
          </div>
          {drawing && <p className="hint">Drag a rectangle on the map. Press Escape to cancel.</p>}
          <p className="hint area-coords" data-testid="area-bounds">
            {area ? formatBounds(area) : 'No area yet. Pan and zoom the map to the place, then use the current view or draw one.'}
          </p>
        </CollapsibleSection>

        <CollapsibleSection
          title="Layers to download"
          variant="area"
          className="area-layers-section"
          trailing={
            <span className="area-selected-count" data-testid="area-selected-count">
              {kinds.length} of {available.length} selected
            </span>
          }
        >
          {status === 'failed' && (
            <p className="hint" role="status">
              Couldn't count what's in this area. You can still download.
            </p>
          )}
          <div className="area-groups">
            {LAYER_CATEGORIES.map((category) => {
              const here = category.kinds.filter((kind) => !isAbsent(kind));
              const picked = here.filter((kind) => chosen.has(kind)).length;
              const none = here.length === 0;
              const open = !none && openGroups.has(category.id);
              return (
                <div key={category.id} className={`area-group${none ? ' is-empty' : ''}`} role="group" aria-label={category.displayName}>
                  <div className="area-group-header">
                    <button
                      type="button"
                      className="area-group-toggle"
                      aria-expanded={open}
                      aria-controls={`area-group-${category.id}`}
                      aria-label={category.displayName}
                      disabled={none}
                      title={none ? `Nothing in ${category.displayName} was found in this area` : undefined}
                      onClick={() => toggleGroupOpen(category.id)}
                    >
                      <span className="area-chevron" aria-hidden="true">
                        <Icon name="chevron-right" size={12} />
                      </span>
                    </button>
                    <TriCheckbox
                      label={`Select all in ${category.displayName}`}
                      state={picked === 0 ? 'none' : picked === here.length ? 'all' : 'some'}
                      disabled={none}
                      onChange={() => toggleMany(here, picked !== here.length)}
                    />
                    {/* The name is a larger target for the chevron button; keyboard and screen reader
                        users get the same control from the button above. */}
                    <span
                      className="area-group-name"
                      aria-hidden="true"
                      onClick={() => {
                        if (!none) toggleGroupOpen(category.id);
                      }}
                    >
                      {category.displayName}
                    </span>
                    <span className="area-group-summary">{none ? 'none here' : `${picked} of ${here.length}`}</span>
                  </div>
                  {open && (
                    <ul className="area-layers" id={`area-group-${category.id}`}>
                      {here.map((kind) => (
                        <li key={kind}>
                          <label>
                            <input
                              type="checkbox"
                              className="nbox"
                              checked={chosen.has(kind)}
                              onChange={() => toggle(kind)}
                            />
                            <span className="area-layer-icon">
                              <Icon name={layerKindIcon(kind)} size={14} />
                            </span>
                            <span className="area-layer-name">{LAYER_KIND_META[kind].displayName}</span>
                            {kind !== 'background' && status === 'counting' && <span className="layer-count">Counting…</span>}
                            {kind !== 'background' && status === 'ready' && (
                              <span className="layer-count">{(counts[kind] ?? 0).toLocaleString()}</span>
                            )}
                          </label>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              );
            })}
          </div>
          {absent.length > 0 && (
            <div className="area-absent" role="group" aria-labelledby="area-absent-title">
              <p className="area-absent-title" id="area-absent-title">
                <span>Not in this area</span>
                <span>{absent.length}</span>
              </p>
              <p className="area-absent-list">{absent.map((kind) => LAYER_KIND_META[kind].displayName).join(' · ')}</p>
            </div>
          )}
        </CollapsibleSection>

        <div className="area-fetch">
          {progress.running ? (
            <>
              <div className="progress" role="progressbar" aria-valuemin={0} aria-valuemax={progress.total} aria-valuenow={progress.done}>
                <div style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
              </div>
              <p className="hint" role="status">
                Downloading {progress.current ? LAYER_KIND_META[progress.current].displayName : ''}… ({Math.min(progress.done + 1, progress.total)} of {progress.total})
              </p>
              <button type="button" className="nbtn action-btn" onClick={onCancel}>
                Cancel
              </button>
            </>
          ) : (
            <button
              type="button"
              className="nbtn action-primary"
              disabled={!area || kinds.length === 0}
              onClick={() => onFetch(kinds)}
            >
              <Icon name="refresh-cw" size={14} />
              {hasLayers ? 'Refresh data' : 'Fetch data'}
            </button>
          )}
          {!area && <p className="hint">Choose an area first.</p>}
          {area && kinds.length === 0 && !progress.running && (
            <p className="hint">Choose at least one layer to download.</p>
          )}
          {progress.finished && !progress.running && (
            <p className="hint" role="status">
              {progress.cancelled
                ? 'Cancelled. What was downloaded so far is kept.'
                : failed.length === 0
                  ? 'Done. Switch to Style to design the map.'
                  : `Done, except ${failed.length} layer${failed.length === 1 ? '' : 's'}.`}
            </p>
          )}
          {failed.length > 0 && !progress.running && (
            <ul className="area-errors" role="alert">
              {failed.map(([kind, message]) => (
                <li key={kind}>
                  <strong>{LAYER_KIND_META[kind as LayerKind].displayName}:</strong> {message}
                </li>
              ))}
              <li>Public map servers are often busy. Try again in a minute.</li>
            </ul>
          )}
        </div>
      </div>
    </aside>
  );
}

/** A checkbox for a group: checked when all are chosen, mixed when only some are. */
function TriCheckbox({
  label,
  state,
  disabled,
  onChange,
}: {
  label: string;
  state: 'none' | 'some' | 'all';
  disabled: boolean;
  onChange: () => void;
}) {
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.indeterminate = state === 'some';
  }, [state]);
  return (
    <input
      ref={ref}
      type="checkbox"
      className="nbox"
      aria-label={label}
      checked={state === 'all'}
      disabled={disabled}
      onChange={onChange}
    />
  );
}
