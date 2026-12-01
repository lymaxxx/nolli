import type { ProjectSnapshot } from '@nolli/core';
import { useEffect, useId, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { FontEntry } from '../fontStore';
import { AreaExportBody } from './AreaExportBody';
import { SignExportBody } from './SignExportBody';

export type ExportTab = 'area' | 'signs';

interface Props {
  project: ProjectSnapshot | null;
  fonts: readonly FontEntry[];
  /** Which tab the dialog opens on. */
  initialTab: ExportTab;
  /** Called when the person picks a tab, so the choice can be remembered. */
  onTabChange?: (tab: ExportTab) => void;
  /** Sign ids to tick in the Signs tab; every sign if empty or absent. */
  initialSigns?: readonly string[];
  onClose: () => void;
  /** Saves the sign file name template on the project (an undoable edit). */
  onEditProject?: (updater: (project: ProjectSnapshot) => ProjectSnapshot, coalesceKey?: string) => void;
  /** The map's live rotation, if it differs from the saved one. */
  rotation?: number;
  /** Name of the open file, used to name downloads. */
  fileName?: string;
}

const TABS: readonly { id: ExportTab; label: string; title: string; subtitle: string }[] = [
  { id: 'area', label: 'Whole area', title: 'Export map', subtitle: 'Exports the whole map area, using the current rotation.' },
  { id: 'signs', label: 'Signs', title: 'Export signs', subtitle: 'Each face is framed heads-up at its own facing, with the shared sign zoom.' },
];

const NO_SIGNS = 'No signs yet. Add one in the Signs phase.';
const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The Export dialog: one modal with a Whole area and a Signs tab. Both bodies
 * stay mounted while it is open, so switching tabs keeps each one's settings.
 */
export function ExportDialog({ project, fonts, initialTab, onTabChange, initialSigns, onClose, onEditProject, rotation, fileName }: Props) {
  const titleId = useId();
  const subtitleId = useId();
  const dialogRef = useRef<HTMLDivElement>(null);
  const hasSigns = (project?.signOutputs?.length ?? 0) > 0;
  const [tab, setTab] = useState<ExportTab>(initialTab === 'signs' && hasSigns ? 'signs' : 'area');
  const [busy, setBusy] = useState(false);
  const current = TABS.find((t) => t.id === tab) ?? TABS[0]!;

  // Remember what had focus, move focus in, and give it back on close.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    dialogRef.current?.querySelector<HTMLElement>('[role="tab"][aria-selected="true"]')?.focus();
    return () => {
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  // Esc closes from anywhere, even if focus has slipped out of the dialog.
  // While a sign export runs, Esc does nothing, like the scrim: "Cancel export" stops it on purpose.
  const closeRef = useRef(onClose);
  const busyRef = useRef(false);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    busyRef.current = busy;
  }, [busy]);
  useEffect(() => {
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) closeRef.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, []);

  function choose(next: ExportTab) {
    if (next === 'signs' && !hasSigns) return;
    setTab(next);
    onTabChange?.(next);
  }

  function onTabKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    const jump = event.key === 'Home' ? 0 : event.key === 'End' ? TABS.length - 1 : -1;
    if (step === 0 && jump < 0) return;
    event.preventDefault();
    const enabled = TABS.filter((t) => t.id === 'area' || hasSigns);
    const index = enabled.findIndex((t) => t.id === tab);
    const next = jump >= 0 ? enabled[Math.min(jump, enabled.length - 1)] : enabled[(index + step + enabled.length) % enabled.length];
    if (!next) return;
    choose(next.id);
    event.currentTarget.querySelector<HTMLElement>(`[data-tab="${next.id}"]`)?.focus();
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const root = dialogRef.current;
    if (event.key !== 'Tab' || !root) return;
    const items = Array.from(root.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0 && !el.closest('[hidden]'));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (!root.contains(active)) {
      event.preventDefault();
      first.focus();
    } else if (event.shiftKey && active === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && active === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return createPortal(
    <div className="export-sheet-scrim" onMouseDown={(event) => event.target === event.currentTarget && !busy && onClose()}>
      <div
        ref={dialogRef}
        className={`export-sheet${tab === 'signs' ? ' sign-export' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="export-sheet-title">
          {current.title}
        </h2>
        <p id={subtitleId} className="export-sheet-subtitle">
          {current.subtitle}
        </p>

        <div className="export-tabs" role="tablist" aria-label="What to export" onKeyDown={onTabKeyDown}>
          {TABS.map((t) => {
            const disabled = t.id === 'signs' && !hasSigns;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                id={`${titleId}-tab-${t.id}`}
                data-tab={t.id}
                aria-selected={tab === t.id}
                aria-controls={`${titleId}-panel-${t.id}`}
                aria-disabled={disabled || undefined}
                title={disabled ? NO_SIGNS : undefined}
                tabIndex={tab === t.id ? 0 : -1}
                className={`export-tab${tab === t.id ? ' is-selected' : ''}${disabled ? ' is-disabled' : ''}`}
                onClick={() => choose(t.id)}
              >
                {t.label}
              </button>
            );
          })}
        </div>
        {!hasSigns && <p className="export-sheet-hint export-tabs-reason">{NO_SIGNS}</p>}

        <div role="tabpanel" id={`${titleId}-panel-area`} aria-labelledby={`${titleId}-tab-area`} hidden={tab !== 'area'}>
          <AreaExportBody project={project} fonts={fonts} rotation={rotation} fileName={fileName} onClose={onClose} />
        </div>
        {hasSigns && (
          <div role="tabpanel" id={`${titleId}-panel-signs`} aria-labelledby={`${titleId}-tab-signs`} hidden={tab !== 'signs'}>
            <SignExportBody
              project={project}
              fonts={fonts}
              initialSelection={initialSigns}
              fileName={fileName}
              onEditProject={onEditProject}
              onBusyChange={setBusy}
              onClose={onClose}
            />
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}
