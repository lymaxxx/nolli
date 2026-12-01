import { useRef, useState, type KeyboardEvent } from 'react';
import { Icon } from '../style/Icon';
import { filterSigns, summarizeSign, type SignRecord } from './signModel';

/** The Signs phase's left panel: the list of signs, with search, place and export. */
export function SignsPanel({
  signs,
  selectedId,
  placing,
  onSelect,
  onTogglePlacing,
  onDuplicate,
  onDelete,
  onExportSigns,
}: {
  signs: readonly SignRecord[];
  selectedId: string | null;
  placing: boolean;
  onSelect: (id: string) => void;
  onTogglePlacing: () => void;
  onDuplicate: (id: string) => void;
  onDelete: (id: string) => void;
  onExportSigns: () => void;
}) {
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLUListElement>(null);
  const visible = filterSigns(signs, query);
  const focusRow = (id: string) =>
    requestAnimationFrame(() => listRef.current?.querySelector<HTMLElement>(`[data-sign-id="${id}"]`)?.focus());
  // Roving tab stop: the selected row, or the first one when the selection is hidden or empty.
  const tabStopId = visible.some((sign) => sign.id === selectedId) ? selectedId : visible[0]?.id;

  const onRowKeyDown = (event: KeyboardEvent<HTMLLIElement>, sign: SignRecord, index: number) => {
    if (event.target !== event.currentTarget) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const next = visible[index + (event.key === 'ArrowDown' ? 1 : -1)];
      if (next) {
        onSelect(next.id);
        focusRow(next.id);
      }
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(sign.id);
    } else if (event.key === 'Delete' || event.key === 'Backspace') {
      event.preventDefault();
      // Keep a neighbour selected and focused so the keyboard can carry on.
      const neighbour = visible[index + 1] ?? visible[index - 1];
      onDelete(sign.id);
      if (neighbour) {
        onSelect(neighbour.id);
        focusRow(neighbour.id);
      }
    }
  };

  const hint = placing
    ? 'Click the map to place it · Esc to cancel'
    : signs.length === 0
      ? 'Choose + above, then click the map to place a sign'
      : null;

  return (
    <aside className="left-panel signs-panel" aria-label="Signs">
      <div className="signs-head">
        <span className="layers-overline signs-caption" id="signs-caption">
          SIGNS
        </span>
        <button
          type="button"
          className={`signs-add${placing ? ' active' : ''}`}
          aria-pressed={placing}
          aria-label="Place a sign"
          title={placing ? 'Placing a sign. Press Esc to cancel' : 'Place a sign'}
          onClick={onTogglePlacing}
        >
          <Icon name="plus" size={14} />
        </button>
      </div>

      <label className="signs-search">
        <Icon name="search" size={14} />
        <input
          type="search"
          aria-label="Search signs"
          placeholder="Search name, code or type"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </label>

      <div className="layers-scroll signs-scroll">
        {visible.length > 0 ? (
          <ul className="layer-list" aria-labelledby="signs-caption" ref={listRef}>
            {visible.map((sign, index) => {
              const selected = sign.id === selectedId;
              const summary = summarizeSign(sign);
              return (
                <li
                  key={sign.id}
                  data-sign-id={sign.id}
                  tabIndex={sign.id === tabStopId ? 0 : -1}
                  aria-current={selected ? 'true' : undefined}
                  aria-label={`${sign.code ? `${sign.code} ` : ''}${sign.name}. ${summary}`}
                  className={`layer-row sign-row${selected ? ' selected' : ''}`}
                  onClick={() => onSelect(sign.id)}
                  onKeyDown={(event) => onRowKeyDown(event, sign, index)}
                >
                  <span className="layer-icon" aria-hidden="true">
                    <Icon name="signpost" size={16} />
                  </span>
                  <span className="sign-row-text">
                    <span className="layer-name sign-row-title" title={sign.code ? `${sign.code} ${sign.name}` : sign.name}>
                      {sign.code ? <span className="sign-code">{sign.code}</span> : null}
                      {sign.name}
                    </span>
                    <span className="sign-row-summary" title={summary}>
                      {summary}
                    </span>
                  </span>
                  <div className="layer-row-actions" onClick={(event) => event.stopPropagation()}>
                    <button
                      type="button"
                      className="layer-action-btn"
                      title={`Duplicate ${sign.name}`}
                      aria-label={`Duplicate ${sign.name}`}
                      onClick={() => onDuplicate(sign.id)}
                    >
                      <Icon name="copy" size={14} />
                    </button>
                    <button
                      type="button"
                      className="layer-action-btn danger"
                      title={`Delete ${sign.name}`}
                      aria-label={`Delete ${sign.name}`}
                      onClick={() => onDelete(sign.id)}
                    >
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="hint signs-none" role="status">
            {signs.length === 0 ? 'No signs yet.' : `No signs match “${query.trim()}”.`}
          </p>
        )}
      </div>

      <div className="layers-footer signs-footer">
        {hint && (
          <p className="reorder-hint signs-hint" role="status">
            <Icon name="info" size={12} />
            {hint}
          </p>
        )}
        <button
          type="button"
          className="nbtn add-layer-btn"
          disabled={signs.length === 0}
          title={signs.length === 0 ? 'Place a sign first' : 'Export every sign'}
          onClick={onExportSigns}
        >
          <Icon name="share" size={14} />
          Export signs…
        </button>
      </div>
    </aside>
  );
}
