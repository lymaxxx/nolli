import { fitHeightToArea, type ProjectSnapshot, type SvgExportOptions } from '@nolli/core';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { FontEntry } from '../fontStore';
import { downloadFile } from '../platform';
import { SwitchToggle } from '../style/Controls';
import type { ExportReply, ExportRequest } from './export.worker';
import { describeArtboard, DPI_RANGE, MM_RANGE, parseField } from './exportSettings';

interface Props {
  project: ProjectSnapshot | null;
  /** Font files for the project's fonts; names are set in these where they match. */
  fonts: readonly FontEntry[];
  onClose: () => void;
  /** The map's live rotation, if it differs from the saved one. The export uses it. */
  rotation?: number;
  /** Name of the open file, used to name the download. */
  fileName?: string;
  /** `signs` opens the sheet for the batch of signs. Not acted on yet; another change adds it. */
  mode?: 'map' | 'signs';
}

type FormatId = 'svg' | 'pdf' | 'illustrator';

const FORMATS: readonly { id: FormatId; title: string; note: string; available: boolean; action: string }[] = [
  { id: 'svg', title: 'SVG', note: 'Web & Figma', available: true, action: 'Export SVG…' },
  { id: 'pdf', title: 'PDF', note: 'Print-ready', available: true, action: 'Export PDF…' },
  { id: 'illustrator', title: 'Illustrator', note: 'Script (.jsx)', available: true, action: 'Export script…' },
];

type Status = { kind: 'idle' } | { kind: 'working' } | { kind: 'ok'; text: string } | { kind: 'error'; text: string };

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), [tabindex]:not([tabindex="-1"])';

/**
 * The Export sheet: a modal over the app. It writes the map as an SVG through a
 * worker, so the page stays responsive, and reports what happened in the sheet.
 */
export function ExportSheet({ project, fonts, onClose, rotation, fileName }: Props) {
  const titleId = useId();
  const subtitleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const [format, setFormat] = useState<FormatId>('svg');
  const [widthText, setWidthText] = useState(String(project?.settings.defaultWidthMM ?? 400));
  const [heightText, setHeightText] = useState(String(project?.settings.defaultHeightMM ?? 400));
  const [dpiText, setDpiText] = useState(String(project?.settings.defaultDPI ?? 300));
  const [liveText, setLiveText] = useState(false);
  const [status, setStatus] = useState<Status>({ kind: 'idle' });

  const bbox = project?.boundingBox;
  const widthMM = parseField(widthText, 400, MM_RANGE);
  const heightMM = parseField(heightText, 400, MM_RANGE);
  const dpi = parseField(dpiText, 300, DPI_RANGE);
  const artboard = useMemo(() => describeArtboard(widthMM, heightMM, dpi), [widthMM, heightMM, dpi]);
  const working = status.kind === 'working';
  const selected = FORMATS.find((f) => f.id === format) ?? FORMATS[0]!;
  const canExport = !!project && !!bbox && !working;

  // Remember what had focus, move focus in, and give it back on close.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheetRef.current?.querySelector<HTMLElement>('[role="radio"][aria-checked="true"]')?.focus();
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

  // Esc closes from anywhere, even if focus has slipped out of the sheet.
  const closeRef = useRef(onClose);
  useEffect(() => {
    closeRef.current = onClose;
  }, [onClose]);
  useEffect(() => {
    const onEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') closeRef.current();
    };
    document.addEventListener('keydown', onEscape);
    return () => document.removeEventListener('keydown', onEscape);
  }, []);

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab' || !sheetRef.current) return;
    const items = Array.from(sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter(
      (el) => el.tabIndex >= 0,
    );
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    const active = document.activeElement;
    if (!sheetRef.current.contains(active)) {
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

  function onFormatKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const step = event.key === 'ArrowRight' || event.key === 'ArrowDown' ? 1 : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const available = FORMATS.filter((f) => f.available);
    const index = available.findIndex((f) => f.id === format);
    const next = available[(index + step + available.length) % available.length];
    if (!next) return;
    setFormat(next.id);
    event.currentTarget.querySelector<HTMLElement>(`[data-format="${next.id}"]`)?.focus();
  }

  function fitToArea() {
    if (bbox) setHeightText(String(Math.round(fitHeightToArea(bbox, widthMM))));
  }

  function run() {
    if (!project || !bbox) return;
    setStatus({ kind: 'working' });
    const options: SvgExportOptions = { widthMM, heightMM, dpi, text: liveText ? 'live' : 'outlines', embedBBoxMeta: false };
    const request: ExportRequest = {
      project: { ...project, artboardRotation: rotation ?? project.artboardRotation },
      fonts: fonts.map((font) => ({ family: font.family, style: font.style, data: font.data.slice(0) })),
      options,
      format,
    };
    const worker = new Worker(new URL('./export.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;
    const finish = (next: Status) => {
      worker.terminate();
      if (workerRef.current === worker) workerRef.current = null;
      setStatus(next);
    };
    worker.onmessage = (event: MessageEvent<ExportReply>) => {
      const reply = event.data;
      if ('ready' in reply) {
        worker.postMessage(request, request.fonts.map((font) => font.data));
        return;
      }
      if ('error' in reply) {
        finish({ kind: 'error', text: reply.error });
        return;
      }
      try {
        const base = (fileName ?? 'Nolli map').replace(/\.[^.]*$/, '');
        const name = `${base}.${reply.extension}`;
        downloadFile(name, reply.data, reply.mimeType);
        finish({ kind: 'ok', text: [`Exported ${name}.`, ...reply.notes].join(' ') });
      } catch (error) {
        finish({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
      }
    };
    worker.onerror = (event) => finish({ kind: 'error', text: event.message || 'The export failed.' });
  }

  const field = (label: string, name: string, value: string, set: (v: string) => void, range: { min: number; max: number }, current: number) => (
    <label className="export-sheet-field">
      <span className="export-sheet-field-label">{label}</span>
      <input
        type="text"
        inputMode="numeric"
        aria-label={name}
        value={value}
        onChange={(event) => {
          set(event.target.value);
          if (status.kind !== 'working') setStatus({ kind: 'idle' });
        }}
        onBlur={() => set(String(parseField(value, current, range)))}
        onKeyDown={(event) => {
          if (event.key === 'Enter') set(String(parseField(value, current, range)));
        }}
      />
    </label>
  );

  return createPortal(
    <div className="export-sheet-scrim" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div
        ref={sheetRef}
        className="export-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="export-sheet-title">
          Export map
        </h2>
        <p id={subtitleId} className="export-sheet-subtitle">
          Exports the area inside the dashed box, using the current rotation.
        </p>

        <p className="export-sheet-caption" id={`${titleId}-format`}>
          Format
        </p>
        <div className="export-sheet-formats" role="radiogroup" aria-labelledby={`${titleId}-format`} onKeyDown={onFormatKeyDown}>
          {FORMATS.map((f) => (
            <div
              key={f.id}
              role="radio"
              data-format={f.id}
              aria-checked={format === f.id}
              aria-disabled={!f.available || undefined}
              tabIndex={f.available && format === f.id ? 0 : -1}
              className={`export-sheet-card${format === f.id ? ' is-selected' : ''}${f.available ? '' : ' is-disabled'}`}
              onClick={() => f.available && setFormat(f.id)}
              onKeyDown={(event) => {
                if (event.key === ' ' && f.available) {
                  event.preventDefault();
                  setFormat(f.id);
                }
              }}
            >
              <span className="export-sheet-card-title">{f.title}</span>
              <span className="export-sheet-card-note">{f.available ? f.note : 'Not available yet'}</span>
            </div>
          ))}
        </div>

        <div className="export-sheet-row">
          <p className="export-sheet-caption">Artboard (mm)</p>
          <button type="button" className="export-sheet-link" disabled={!bbox} onClick={fitToArea}>
            Fit to area
          </button>
        </div>
        <div className="export-sheet-fields">
          {field('W', 'Width in millimetres', widthText, setWidthText, MM_RANGE, widthMM)}
          {field('H', 'Height in millimetres', heightText, setHeightText, MM_RANGE, heightMM)}
          {field('DPI', 'Resolution in dots per inch', dpiText, setDpiText, DPI_RANGE, dpi)}
        </div>
        <p className="export-sheet-hint" data-testid="export-pixels">
          {artboard.line}
        </p>
        {artboard.large && (
          <p className="export-sheet-hint is-warn">That is a large file. Some editors will be slow to open it.</p>
        )}

        <div className="export-sheet-switch">
          <div className="export-sheet-switch-text">
            <span className="export-sheet-switch-label">
              Live type for curved road names
            </span>
            <span className="export-sheet-hint">
              {format === 'svg'
                ? `Keeps names editable in Illustrator.${liveText ? ' They use the viewer’s fonts, so install the project fonts first.' : ''}`
                : 'Only SVG has live type for now; this format writes names as outlines.'}
            </span>
          </div>
          <SwitchToggle checked={liveText && format === 'svg'} onChange={setLiveText} disabled={format !== 'svg'} ariaLabel="Live type for curved road names" />
        </div>

        <div className="export-sheet-footer">
          <div className="export-sheet-message">
            {project && !bbox && <p className="export-sheet-hint is-warn">This project has no area to export yet.</p>}
            {status.kind === 'ok' && (
              <p className="export-sheet-hint" role="status">
                {status.text}
              </p>
            )}
            {status.kind === 'error' && (
              <p className="export-sheet-hint is-warn" role="alert">
                {status.text}
              </p>
            )}
          </div>
          <button type="button" className="export-sheet-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="export-sheet-btn is-primary" aria-disabled={!canExport || undefined} onClick={() => canExport && run()}>
            {working ? 'Exporting…' : selected.action}
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
