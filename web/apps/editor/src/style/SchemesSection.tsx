import {
  cssColor,
  describeSchemeKey,
  paletteSample,
  schemeMatchesProject,
  type CodableColor,
  type MapColorScheme,
  type ProjectSnapshot,
} from '@nolli/core';
import { useEffect, useMemo, useRef, useState } from 'react';
import { ColorWell } from './ColorWell';
import { Icon } from './Icon';

export interface SchemeActions {
  onSave: (name: string) => void;
  onApply: (scheme: MapColorScheme) => void;
  onUpdateFromMap: (scheme: MapColorScheme) => void;
  onDuplicate: (scheme: MapColorScheme) => void;
  onRename: (scheme: MapColorScheme, name: string) => void;
  onDelete: (scheme: MapColorScheme) => void;
  onSetColor: (scheme: MapColorScheme, key: string, color: CodableColor) => void;
}

/** Library tab: save, apply and edit several colour schemes. Schemes are snapshots. */
export function SchemesSection({
  project,
  actions,
}: {
  project: ProjectSnapshot;
  actions: SchemeActions;
}) {
  const schemes = project.colorSchemes ?? [];
  const [draft, setDraft] = useState('');
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);

  const save = () => {
    actions.onSave(draft.trim() || `Scheme ${schemes.length + 1}`);
    setDraft('');
  };

  return (
    <section className="library-section scheme-section" aria-label="Colour schemes">
      <h2>Colour schemes</h2>
      <div className="scheme-save-row">
        <input
          type="text"
          placeholder={`Scheme ${schemes.length + 1}`}
          aria-label="New scheme name"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault();
              save();
            }
          }}
        />
        <button type="button" onClick={save}>
          Save current as new
        </button>
      </div>
      {schemes.length === 0 ? (
        <p className="hint">No colour schemes yet. Save the current colours to make one.</p>
      ) : (
        <ul className="scheme-list">
          {schemes.map((scheme) => (
            <SchemeRow
              key={scheme.id}
              project={project}
              scheme={scheme}
              actions={actions}
              expanded={expandedId === scheme.id}
              onToggle={() => setExpandedId(expandedId === scheme.id ? null : scheme.id)}
              renaming={renamingId === scheme.id}
              onRenaming={(on) => setRenamingId(on ? scheme.id : null)}
            />
          ))}
        </ul>
      )}
    </section>
  );
}

function SchemeRow({
  project,
  scheme,
  actions,
  expanded,
  onToggle,
  renaming,
  onRenaming,
}: {
  project: ProjectSnapshot;
  scheme: MapColorScheme;
  actions: SchemeActions;
  expanded: boolean;
  onToggle: () => void;
  renaming: boolean;
  onRenaming: (on: boolean) => void;
}) {
  const matches = useMemo(() => schemeMatchesProject(project, scheme), [project, scheme]);
  const [menuOpen, setMenuOpen] = useState(false);
  const [nameDraft, setNameDraft] = useState(scheme.name);
  const menuBtnRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const panelId = `scheme-edit-${scheme.id}`;

  useEffect(() => {
    if (!menuOpen) return;
    menuRef.current?.querySelector<HTMLElement>('[role="menuitem"]')?.focus();
    const onPointerDown = (event: MouseEvent) => {
      const target = event.target as Node;
      if (menuRef.current?.contains(target) || menuBtnRef.current?.contains(target)) return;
      setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [menuOpen]);

  const closeMenu = (restoreFocus: boolean) => {
    setMenuOpen(false);
    if (restoreFocus) menuBtnRef.current?.focus();
  };

  const startRename = () => {
    setNameDraft(scheme.name);
    onRenaming(true);
  };

  const commitRename = () => {
    const next = nameDraft.trim();
    if (next && next !== scheme.name) actions.onRename(scheme, next);
    onRenaming(false);
  };

  const onMenuKeyDown = (event: React.KeyboardEvent) => {
    const items = Array.from(
      menuRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [],
    );
    const index = items.indexOf(document.activeElement as HTMLElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Home') {
      event.preventDefault();
      items[0]?.focus();
    } else if (event.key === 'End') {
      event.preventDefault();
      items[items.length - 1]?.focus();
    } else if (event.key === 'Tab') {
      setMenuOpen(false);
    }
  };

  const runItem = (run: () => void, restoreFocus = true) => {
    closeMenu(restoreFocus);
    run();
  };

  return (
    <li className="scheme-item" data-testid={`scheme-row-${scheme.name}`}>
      <div className="scheme-row">
        <button
          type="button"
          className="scheme-icon-btn"
          aria-expanded={expanded}
          aria-controls={panelId}
          aria-label={`Edit colours of ${scheme.name}`}
          onClick={onToggle}
        >
          <Icon name={expanded ? 'chevron-down' : 'chevron-right'} size={12} />
        </button>
        <span className="scheme-palette" aria-hidden="true">
          {paletteSample(scheme).map((sample, idx) => (
            <span key={idx} className="scheme-chip" style={{ background: cssColor(sample) }} />
          ))}
        </span>
        <span className="scheme-title">
          {renaming ? (
            <input
              type="text"
              className="scheme-rename"
              aria-label={`Rename scheme ${scheme.name}`}
              value={nameDraft}
              autoFocus
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) => setNameDraft(event.target.value)}
              onBlur={commitRename}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  commitRename();
                } else if (event.key === 'Escape') {
                  event.preventDefault();
                  event.stopPropagation();
                  onRenaming(false);
                }
              }}
            />
          ) : (
            <span
              className="scheme-name"
              tabIndex={0}
              title={`${scheme.name}. Double-click or press F2 to rename.`}
              onDoubleClick={startRename}
              onKeyDown={(event) => {
                if (event.key === 'F2') {
                  event.preventDefault();
                  startRename();
                }
              }}
            >
              {scheme.name}
            </span>
          )}
          {matches ? <span className="scheme-tag">Matches map</span> : null}
        </span>
        <button
          type="button"
          className="scheme-apply"
          aria-label={`Apply scheme ${scheme.name}`}
          onClick={() => actions.onApply(scheme)}
        >
          Apply
        </button>
        <div className="scheme-menu-wrap">
          <button
            ref={menuBtnRef}
            type="button"
            className="scheme-icon-btn"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            aria-label={`More actions for ${scheme.name}`}
            onClick={() => setMenuOpen((open) => !open)}
            onKeyDown={(event) => {
              if (event.key === 'ArrowDown' && !menuOpen) {
                event.preventDefault();
                setMenuOpen(true);
              }
            }}
          >
            <span aria-hidden="true">…</span>
          </button>
          {menuOpen ? (
            <div
              ref={menuRef}
              className="scheme-menu"
              role="menu"
              aria-label={`${scheme.name} actions`}
              onKeyDown={onMenuKeyDown}
            >
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => runItem(() => actions.onUpdateFromMap(scheme))}
              >
                Update from map
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => runItem(() => actions.onDuplicate(scheme))}
              >
                Duplicate
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                onClick={() => runItem(startRename, false)}
              >
                Rename
              </button>
              <button
                type="button"
                role="menuitem"
                tabIndex={-1}
                className="danger"
                onClick={() => runItem(() => actions.onDelete(scheme), false)}
              >
                Delete
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {expanded ? (
        <SchemeColours id={panelId} project={project} scheme={scheme} actions={actions} />
      ) : null}
    </li>
  );
}

function SchemeColours({
  id,
  project,
  scheme,
  actions,
}: {
  id: string;
  project: ProjectSnapshot;
  scheme: MapColorScheme;
  actions: SchemeActions;
}) {
  const groups = useMemo(() => {
    const byGroup = new Map<string, { key: string; label: string; color: CodableColor }[]>();
    for (const [key, color] of Object.entries(scheme.colors)) {
      const { group, label } = describeSchemeKey(project, key);
      const list = byGroup.get(group) ?? [];
      list.push({ key, label, color });
      byGroup.set(group, list);
    }
    return Array.from(byGroup.entries());
  }, [project, scheme.colors]);

  return (
    <div className="scheme-edit" id={id} role="group" aria-label={`Colours in ${scheme.name}`}>
      <p className="hint">Editing this scheme doesn’t change the map. Apply it to see the result.</p>
      {groups.map(([group, rows]) => (
        <div key={group} className="scheme-edit-group">
          <h3>{group}</h3>
          {rows.map((row) => (
            <div key={row.key} className="scheme-edit-row">
              <span className="scheme-edit-label">{row.label}</span>
              <ColorWell
                label={`${group} ${row.label.toLowerCase()} in ${scheme.name}`}
                color={row.color}
                onChange={(next) => actions.onSetColor(scheme, row.key, next)}
              />
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
