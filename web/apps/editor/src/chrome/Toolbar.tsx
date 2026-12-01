import type { GeocodeResult } from '@nolli/core';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import type { PlaceSearch } from '../area/usePlaceSearch';
import { Icon } from '../style/Icon';
import { usePopover } from './usePopover';

export type Phase = 'area' | 'style' | 'signs';

interface Props {
  hasProject: boolean;
  busy: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  panelsHidden: boolean;
  onTogglePanels: () => void;
  showPreview: boolean;
  onTogglePreview: () => void;

  placeSearch: PlaceSearch;
  onGoToPlace: (place: GeocodeResult) => void;
  fetching: boolean;
  /** True once the project has downloaded layers, so the button reads Refresh data, as in the Area panel. */
  hasData?: boolean;
  onFetch: () => void;

  phase: Phase;
  onPhaseChange: (phase: Phase) => void;
  drawing: boolean;
  onSelectTool: () => void;
  onAreaTool: () => void;

  onNewProject: () => void;
  onOpenProject: () => void;
  onSaveProject: () => void;
  onCloseProject: () => void;
  onExport: () => void;
  exportButtonRef: RefObject<HTMLButtonElement | null>;
}

const NEEDS_PROJECT = 'Open or start a project first';

/** The 52 px toolbar: document, map (search, mode tabs, map tools) and output zones. */
export function Toolbar({
  hasProject,
  busy,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  panelsHidden,
  onTogglePanels,
  showPreview,
  onTogglePreview,
  placeSearch,
  onGoToPlace,
  fetching,
  hasData = false,
  onFetch,
  phase,
  onPhaseChange,
  drawing,
  onSelectTool,
  onAreaTool,
  onNewProject,
  onOpenProject,
  onSaveProject,
  onCloseProject,
  onExport,
  exportButtonRef,
}: Props) {
  return (
    <div className="toolbar" role="region" aria-label="Map toolbar">
      <div className="toolbar-zone toolbar-document">
        <button
          type="button"
          className="toolbar-icon-btn"
          aria-pressed={panelsHidden}
          aria-label={panelsHidden ? 'Show panels' : 'Hide panels'}
          title={panelsHidden ? 'Show side panels' : 'Hide side panels'}
          onClick={onTogglePanels}
        >
          <Icon name="panel-left" size={16} />
        </button>
        <button
          type="button"
          className="toolbar-icon-btn"
          disabled={!canUndo}
          aria-label="Undo"
          title={canUndo ? 'Undo (⌘Z)' : 'Nothing to undo'}
          onClick={onUndo}
        >
          <Icon name="undo-2" size={16} />
        </button>
        <button
          type="button"
          className="toolbar-icon-btn"
          disabled={!canRedo}
          aria-label="Redo"
          title={canRedo ? 'Redo (⌘⇧Z)' : 'Nothing to redo'}
          onClick={onRedo}
        >
          <Icon name="redo-2" size={16} />
        </button>
        <button
          type="button"
          className="toolbar-icon-btn"
          disabled={!hasProject}
          aria-pressed={showPreview && hasProject}
          aria-label="1:1 style preview"
          title={hasProject ? '1:1 style preview (Esc closes)' : `1:1 style preview. ${NEEDS_PROJECT}`}
          onClick={onTogglePreview}
        >
          <Icon name="scan-eye" size={16} />
        </button>
      </div>

      <div className="toolbar-zone toolbar-map">
        <div className="map-data">
          <PlaceSearchField
            search={placeSearch}
            disabled={!hasProject}
            onChoose={onGoToPlace}
          />
          <button
            type="button"
            className="chrome-btn outline-btn"
            disabled={!hasProject || fetching}
            title={
              !hasProject
                ? `${hasData ? 'Refresh' : 'Fetch'} data. ${NEEDS_PROJECT}`
                : fetching
                  ? 'Downloading map data…'
                  : hasData
                  ? 'Download the map data for the area again'
                  : 'Download map data for the area'
            }
            aria-label={hasData ? 'Refresh data' : 'Fetch data'}
            onClick={onFetch}
          >
            <Icon name="refresh-cw" size={14} />
            <span className="btn-label">{hasData ? 'Refresh data' : 'Fetch data'}</span>
          </button>
        </div>

        <nav className="phase-tabs" aria-label="Workflow phases">
          <button
            type="button"
            className={`phase-tab${phase === 'area' ? ' active' : ''}`}
            aria-current={phase === 'area' ? 'page' : undefined}
            disabled={!hasProject}
            title={hasProject ? 'Area: choose where the map is' : `Area. ${NEEDS_PROJECT}`}
            onClick={() => onPhaseChange('area')}
          >
            <Icon name="scan" size={14} />
            <span className="btn-label">Area</span>
          </button>
          <button
            type="button"
            className={`phase-tab${phase === 'style' ? ' active' : ''}`}
            aria-current={phase === 'style' ? 'page' : undefined}
            disabled={!hasProject}
            title={hasProject ? 'Style: design the map' : `Style. ${NEEDS_PROJECT}`}
            onClick={() => onPhaseChange('style')}
          >
            <Icon name="sliders-horizontal" size={14} />
            <span className="btn-label">Style</span>
          </button>
          <button
            type="button"
            className={`phase-tab${phase === 'signs' ? ' active' : ''}`}
            aria-current={phase === 'signs' ? 'page' : undefined}
            disabled={!hasProject}
            title={hasProject ? 'Signs: place and set up signs' : `Signs. ${NEEDS_PROJECT}`}
            onClick={() => onPhaseChange('signs')}
          >
            <Icon name="signpost" size={14} />
            <span className="btn-label">Signs</span>
          </button>
        </nav>

        <div className="map-tools" role="group" aria-label="Map tools">
          <button
            type="button"
            className="chrome-btn tool-btn"
            aria-pressed={!drawing}
            aria-label="Select"
            title="Select: move and zoom the map"
            onClick={onSelectTool}
          >
            <Icon name="mouse-pointer-2" size={16} />
          </button>
          <button
            type="button"
            className="chrome-btn tool-btn"
            aria-pressed={drawing}
            aria-label="Area"
            disabled={!hasProject}
            title={hasProject ? 'Area: drag a rectangle on the map' : `Area. ${NEEDS_PROJECT}`}
            onClick={onAreaTool}
          >
            <Icon name="square-dashed" size={16} />
          </button>
        </div>
      </div>

      <div className="toolbar-zone toolbar-output">
        <FileMenu
          hasProject={hasProject}
          busy={busy}
          onNewProject={onNewProject}
          onOpenProject={onOpenProject}
          onSaveProject={onSaveProject}
          onCloseProject={onCloseProject}
        />
        <span className="toolbar-spacer" />
        <button
          type="button"
          className="chrome-btn primary-btn"
          ref={exportButtonRef}
          disabled={!hasProject}
          aria-haspopup="dialog"
          aria-label="Export"
          title={hasProject ? 'Export the map' : `Export. ${NEEDS_PROJECT}`}
          onClick={onExport}
        >
          <Icon name="share" size={14} />
          <span className="btn-label">Export</span>
        </button>
      </div>
    </div>
  );
}

function FileMenu({
  hasProject,
  busy,
  onNewProject,
  onOpenProject,
  onSaveProject,
  onCloseProject,
}: Pick<Props, 'hasProject' | 'busy' | 'onNewProject' | 'onOpenProject' | 'onSaveProject' | 'onCloseProject'>) {
  const { open, setOpen, close, rootRef, triggerRef } = usePopover();
  const menuRef = useRef<HTMLDivElement>(null);
  const menuId = useId();

  const items = [
    { label: 'New project', action: onNewProject, disabled: false },
    { label: 'Open…', action: onOpenProject, disabled: busy, why: 'Busy' },
    { label: 'Save as .nolli', action: onSaveProject, disabled: busy || !hasProject, why: busy ? 'Busy' : NEEDS_PROJECT },
    { label: 'Close project', action: onCloseProject, disabled: !hasProject, why: NEEDS_PROJECT },
  ];

  const enabledItems = () =>
    Array.from(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)') ?? []);

  // Focus goes to the first item when the menu opens.
  useEffect(() => {
    if (open) enabledItems()[0]?.focus();
  }, [open]);

  const move = (event: KeyboardEvent, to: 'next' | 'prev' | 'first' | 'last') => {
    const list = enabledItems();
    if (list.length === 0) return;
    event.preventDefault();
    const at = list.indexOf(document.activeElement as HTMLButtonElement);
    const index =
      to === 'first' ? 0 : to === 'last' ? list.length - 1 : (at + (to === 'next' ? 1 : -1) + list.length) % list.length;
    list[index]?.focus();
  };

  return (
    <div className="popover-host" ref={rootRef}>
      <button
        type="button"
        className="chrome-btn file-menu-btn"
        ref={triggerRef}
        aria-label="File menu"
        title="File menu"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen((current) => !current)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Icon name="file-text" size={16} />
        <Icon name="chevron-down" size={12} />
      </button>
      {open && (
        <div
          className="popover popover-left menu"
          id={menuId}
          role="menu"
          aria-label="File"
          ref={menuRef}
          onKeyDown={(event) => {
            if (event.key === 'ArrowDown') move(event, 'next');
            else if (event.key === 'ArrowUp') move(event, 'prev');
            else if (event.key === 'Home') move(event, 'first');
            else if (event.key === 'End') move(event, 'last');
            else if (event.key === 'Tab') setOpen(false);
          }}
        >
          {items.map((item) => (
            <button
              key={item.label}
              type="button"
              role="menuitem"
              className="chrome-btn menu-item"
              disabled={item.disabled}
              title={item.disabled ? item.why : undefined}
              onClick={() => {
                close();
                item.action();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function PlaceSearchField({
  search,
  disabled,
  onChoose,
}: {
  search: PlaceSearch;
  disabled: boolean;
  onChoose: (place: GeocodeResult) => void;
}) {
  const { query, setQuery, results, searching, error } = search;
  // The highlighted option belongs to one list of results; a new list starts with none.
  const [highlight, setHighlight] = useState<{ results: GeocodeResult[] | null; index: number }>({ results: null, index: -1 });
  const active = highlight.results === results ? highlight.index : -1;
  const setActive = (index: number) => setHighlight({ results, index });
  const rootRef = useRef<HTMLDivElement>(null);
  const listId = useId();
  const optionId = (index: number) => `${listId}-option-${index}`;
  const hasPanel = searching || error !== undefined || results !== null;
  const hasOptions = results !== null && results.length > 0;

  // A click or Tab outside closes the list.
  useEffect(() => {
    if (!hasPanel) return;
    const outside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) search.clear();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
    };
  }, [hasPanel, search]);

  const choose = (place: GeocodeResult) => {
    onChoose(place);
    setActive(-1);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown' && hasOptions) {
      event.preventDefault();
      setActive((active + 1) % results.length);
    } else if (event.key === 'ArrowUp' && hasOptions) {
      event.preventDefault();
      setActive(active <= 0 ? results.length - 1 : active - 1);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      const place = hasOptions && active >= 0 ? results[active] : undefined;
      if (place) choose(place);
      else void search.search();
    } else if (event.key === 'Escape' && hasPanel) {
      event.preventDefault();
      event.stopPropagation();
      search.clear();
    }
  };

  return (
    <div className="search-field" ref={rootRef}>
      <Icon name="search" size={14} />
      <input
        type="text"
        role="combobox"
        aria-label="Search location"
        aria-autocomplete="list"
        aria-expanded={hasOptions}
        aria-controls={hasOptions ? listId : undefined}
        aria-activedescendant={hasOptions && active >= 0 ? optionId(active) : undefined}
        placeholder="Search location"
        title={disabled ? `Search location. ${NEEDS_PROJECT}` : 'Search for a place, then press Enter'}
        autoComplete="off"
        disabled={disabled}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        onKeyDown={onKeyDown}
      />
      {hasPanel && (
        <div className="popover popover-below search-results">
          {searching && (
            <p className="popover-hint" role="status">
              Searching…
            </p>
          )}
          {error && (
            <p className="popover-hint warn" role="alert">
              {error}
            </p>
          )}
          {!searching && results !== null && results.length === 0 && (
            <p className="popover-hint" role="status">
              Nothing found for that name.
            </p>
          )}
          {hasOptions && (
            <ul id={listId} role="listbox" aria-label="Places found">
              {results.map((place, index) => (
                <li
                  key={`${place.lat},${place.lon},${place.displayName}`}
                  id={optionId(index)}
                  role="option"
                  aria-selected={index === active}
                  className={index === active ? 'active' : undefined}
                  // Keep focus in the field while choosing.
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => choose(place)}
                >
                  <strong>{place.shortName}</strong>
                  <span>{place.displayName.split(',').slice(1, 4).join(',').trim()}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}
