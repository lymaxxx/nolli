import { hasUserOverride, type RoadSubLayer } from '@nolli/core';
import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent } from 'react';
import { Icon } from './Icon';

const ALL_ROW = 'all';

/**
 * Reorderable, multi-selectable list of the road types present in a roads layer.
 * `selectedIds` empty means "All roads". Selection, visibility and order changes are
 * reported to the caller, which owns the state (and routes edits through undo).
 */
export function RoadTypeList({
  subLayers,
  counts,
  selectedIds,
  onSelect,
  onToggleVisible,
  onMove,
}: {
  subLayers: readonly RoadSubLayer[];
  counts: ReadonlyMap<string, number>;
  selectedIds: readonly string[];
  /** An empty array selects "All roads". */
  onSelect: (ids: string[]) => void;
  onToggleVisible: (subId: string) => void;
  /** Indices into `subLayers` (the full stacking order). */
  onMove: (fromIndex: number, toIndex: number) => void;
}) {
  // Only types that have features are listed; the others stay in the stacking order.
  const rows = subLayers
    .map((sub, index) => ({ sub, index }))
    .filter(({ sub }) => (counts.get(sub.id) ?? 0) > 0);
  const rowIds = [ALL_ROW, ...rows.map((r) => r.sub.id)];

  const [focusId, setFocusId] = useState<string>(ALL_ROW);
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const anchorId = useRef<string>(ALL_ROW);
  const pendingFocus = useRef<string | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    if (pendingFocus.current === null) return;
    const id = pendingFocus.current;
    pendingFocus.current = null;
    listRef.current?.querySelector<HTMLElement>(`[data-row-id="${id}"]`)?.focus();
  });

  const selected = new Set(selectedIds);
  const isSelected = (id: string) => (id === ALL_ROW ? selected.size === 0 : selected.has(id));
  const effectiveFocus = rowIds.includes(focusId) ? focusId : ALL_ROW;

  const rangeTo = (id: string): string[] => {
    const from = Math.max(0, rowIds.indexOf(anchorId.current));
    const to = rowIds.indexOf(id);
    const lo = Math.min(from, to);
    const hi = Math.max(from, to);
    return rowIds.slice(Math.max(lo, 1), hi + 1);
  };

  const choose = (id: string, mode: 'replace' | 'toggle' | 'range') => {
    setFocusId(id);
    if (id === ALL_ROW) {
      anchorId.current = ALL_ROW;
      onSelect([]);
      return;
    }
    if (mode === 'range') {
      onSelect(rangeTo(id));
      return;
    }
    anchorId.current = id;
    if (mode === 'toggle') {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      onSelect(rowIds.filter((rowId) => next.has(rowId)));
      return;
    }
    onSelect([id]);
  };

  const modeFor = (event: MouseEvent | KeyboardEvent): 'replace' | 'toggle' | 'range' =>
    event.shiftKey ? 'range' : event.metaKey || event.ctrlKey ? 'toggle' : 'replace';

  const onRowKeyDown = (event: KeyboardEvent<HTMLElement>, id: string) => {
    if (event.target !== event.currentTarget) return;
    const at = rowIds.indexOf(id);
    if (event.key === ' ' || event.key === 'Enter') {
      event.preventDefault();
      choose(id, modeFor(event));
      return;
    }
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    const step = event.key === 'ArrowDown' ? 1 : -1;
    const targetAt = at + step;
    if (targetAt < 0 || targetAt >= rowIds.length) return;
    const targetId = rowIds[targetAt]!;
    if (event.altKey) {
      if (id === ALL_ROW || targetId === ALL_ROW) return;
      const from = rows.find((r) => r.sub.id === id)?.index;
      const to = rows.find((r) => r.sub.id === targetId)?.index;
      if (from === undefined || to === undefined) return;
      pendingFocus.current = id;
      onMove(from, to);
      return;
    }
    pendingFocus.current = targetId;
    setFocusId(targetId);
    if (event.shiftKey) choose(targetId, 'range');
  };

  return (
    <div className="road-type-block">
      <div className="road-type-header">
        <span className="chips-overline">EDITING</span>
      </div>
      <div
        ref={listRef}
        className="road-type-list"
        role="listbox"
        aria-label="Road types"
        aria-multiselectable="true"
      >
        <div
          role="option"
          aria-selected={isSelected(ALL_ROW)}
          data-row-id={ALL_ROW}
          tabIndex={effectiveFocus === ALL_ROW ? 0 : -1}
          className={`road-type-row${isSelected(ALL_ROW) ? ' selected' : ''}`}
          onClick={(event) => choose(ALL_ROW, modeFor(event))}
          onKeyDown={(event) => onRowKeyDown(event, ALL_ROW)}
        >
          <span className="road-type-grip-gap" aria-hidden="true" />
          <span className="road-type-name">All roads</span>
        </div>
        {rows.map(({ sub, index }) => {
          const sel = isSelected(sub.id);
          const dropClass =
            dropIndex === index ? (dragIndex !== null && dragIndex < index ? ' drop-after' : ' drop-before') : '';
          return (
            <div
              key={sub.id}
              role="option"
              aria-selected={sel}
              data-row-id={sub.id}
              data-testid={`road-type-${sub.name}`}
              tabIndex={effectiveFocus === sub.id ? 0 : -1}
              draggable
              className={`road-type-row${sel ? ' selected' : ''}${!sub.isVisible ? ' is-hidden' : ''}${
                dragIndex === index ? ' is-dragging' : ''
              }${dropClass}`}
              onClick={(event) => choose(sub.id, modeFor(event))}
              onKeyDown={(event) => onRowKeyDown(event, sub.id)}
              onDragStart={(event) => {
                setDragIndex(index);
                event.dataTransfer.effectAllowed = 'move';
                event.dataTransfer.setData('text/plain', sub.name);
              }}
              onDragOver={(event) => {
                if (dragIndex === null) return;
                event.preventDefault();
                if (dragIndex !== index) setDropIndex(index);
              }}
              onDragLeave={() => {
                if (dropIndex === index) setDropIndex(null);
              }}
              onDrop={(event) => {
                event.preventDefault();
                if (dragIndex !== null && dragIndex !== index) onMove(dragIndex, index);
                setDragIndex(null);
                setDropIndex(null);
              }}
              onDragEnd={() => {
                setDragIndex(null);
                setDropIndex(null);
              }}
            >
              <span
                className="road-type-grip"
                aria-hidden="true"
                title="Drag to reorder. With a row focused, press Alt and an arrow key."
              >
                <Icon name="grip-vertical" size={12} />
              </span>
              <span className="road-type-name">{sub.name}</span>
              {hasUserOverride(sub) && (
                <>
                  <span className="road-type-dot" aria-hidden="true" />
                  <span className="sr-only">has its own values</span>
                </>
              )}
              <span className="road-type-count">{(counts.get(sub.id) ?? 0).toLocaleString()}</span>
              <button
                type="button"
                className="road-type-eye"
                aria-label={`${sub.isVisible ? 'Hide' : 'Show'} ${sub.name}`}
                onClick={(event) => {
                  event.stopPropagation();
                  onToggleVisible(sub.id);
                }}
                onKeyDown={(event) => event.stopPropagation()}
              >
                <Icon name={sub.isVisible ? 'eye' : 'eye-off'} size={14} />
              </button>
            </div>
          );
        })}
      </div>
      <p className="road-type-hint">Top draws on top</p>
    </div>
  );
}
