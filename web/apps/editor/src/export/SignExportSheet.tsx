import { createZip, type ProjectSnapshot, type SignOutput, type ZipFile } from '@nolli/core';
import { useEffect, useId, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import type { FontEntry } from '../fontStore';
import { downloadFile } from '../platform';
import { renderSignPng } from '../signs/drawSignFace';
import {
  countLine,
  duplicateReport,
  faceKey,
  faceLabel,
  filterByType,
  formatSize,
  groupState,
  initialSelection,
  nameFaces,
  NO_TYPE,
  pngTooLarge,
  planFiles,
  selectedFaces,
  sidesOf,
  signState,
  signTypes,
  toggleFace,
  toggleGroup,
  toggleSign,
  tokenText,
  type PdfMode,
  type PlannedFile,
  type SignFormat,
} from '../signs/signFaces';
import type { SignExportReply, SignExportRequest, SignExportStep } from '../signs/signExport.worker';
import '../signs/signFace.css';

interface Props {
  project: ProjectSnapshot | null;
  fonts: readonly FontEntry[];
  /** Sign ids to tick when the sheet opens; every sign if empty or absent. */
  initialSelection?: readonly string[];
  onClose: () => void;
  /** Saves the file name template on the project (an undoable edit). */
  onEditProject?: (updater: (project: ProjectSnapshot) => ProjectSnapshot, coalesceKey?: string) => void;
  /** Name of the open file, used to name the ZIP. */
  fileName?: string;
}

const FORMATS: readonly { id: SignFormat; title: string; note?: string }[] = [
  { id: 'pdf', title: 'PDF', note: 'vector' },
  { id: 'svg', title: 'SVG' },
  { id: 'png', title: 'PNG', note: 'pixels, at the sign’s resolution' },
  { id: 'jsx', title: 'Illustrator', note: '.jsx' },
];

type Status =
  | { kind: 'idle' }
  | { kind: 'working'; done: number; total: number }
  | { kind: 'ok'; text: string; files: string[]; notes: string[] }
  | { kind: 'error'; text: string };

const FOCUSABLE = 'button:not([disabled]), input:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])';

interface DirectoryHandle {
  name: string;
  getFileHandle(name: string, options: { create: boolean }): Promise<{
    createWritable(): Promise<{ write(data: Blob | string | Uint8Array): Promise<void>; close(): Promise<void> }>;
  }>;
  getDirectoryHandle(name: string, options: { create: boolean }): Promise<DirectoryHandle>;
}
type DirectoryPicker = (options?: { mode?: 'readwrite' }) => Promise<DirectoryHandle>;

function directoryPicker(): DirectoryPicker | null {
  const picker = (window as unknown as { showDirectoryPicker?: DirectoryPicker }).showDirectoryPicker;
  return picker ? picker.bind(window) : null;
}

/** Where files go while an export runs: a folder written as they arrive, or a ZIP built in memory. */
interface Sink {
  write(name: string, data: Blob | string | Uint8Array): Promise<void>;
  finish(): Promise<string>;
}

function folderSink(root: DirectoryHandle): Sink {
  return {
    async write(name, data) {
      const parts = name.split('/');
      const leaf = parts.pop()!;
      let dir = root;
      for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });
      const file = await dir.getFileHandle(leaf, { create: true });
      // A new writable replaces the file's contents, so exporting again updates placed links.
      const writable = await file.createWritable();
      await writable.write(data);
      await writable.close();
    },
    finish: () => Promise.resolve(`the folder “${root.name}”`),
  };
}

function zipSink(zipName: string): Sink {
  const files: ZipFile[] = [];
  return {
    async write(name, data) {
      files.push({ name, data: data instanceof Blob ? new Uint8Array(await data.arrayBuffer()) : data });
    },
    finish() {
      downloadFile(zipName, createZip(files), 'application/zip');
      return Promise.resolve(zipName);
    },
  };
}

const tick = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/**
 * The Export signs sheet: tick faces and formats, name the files, then write
 * them into a folder (replacing earlier exports of the same names) or a ZIP.
 * Vector formats are written in a worker; PNGs are drawn here, one at a time,
 * with the same code as the preview.
 */
export function SignExportSheet({ project, fonts, initialSelection: initialIds, onClose, onEditProject, fileName }: Props) {
  const titleId = useId();
  const subtitleId = useId();
  const sheetRef = useRef<HTMLDivElement>(null);
  const templateRef = useRef<HTMLInputElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const cancelledRef = useRef(false);
  const signs = useMemo<SignOutput[]>(() => project?.signOutputs ?? [], [project?.signOutputs]);
  const [selection, setSelection] = useState(() => initialSelection(signs, initialIds));
  const [typeFilter, setTypeFilter] = useState('');
  const [formats, setFormats] = useState<ReadonlySet<SignFormat>>(() => new Set<SignFormat>(['pdf']));
  const [pdfMode, setPdfMode] = useState<PdfMode>('combined');
  const [template, setTemplate] = useState(project?.signFileNameTemplate ?? '{code}_{name}_{side}');
  const [status, setStatus] = useState<Status>({ kind: 'idle' });
  const working = status.kind === 'working';
  const pickFolder = directoryPicker();

  const types = useMemo(() => signTypes(signs), [signs]);
  const hasUntyped = useMemo(() => signs.some((sign) => sign.type.trim() === ''), [signs]);
  const listed = useMemo(() => filterByType(signs, typeFilter), [signs, typeFilter]);
  const faces = useMemo(() => selectedFaces(signs, selection), [signs, selection]);
  const named = useMemo(() => nameFaces(template, faces), [template, faces]);
  const plan = useMemo(() => planFiles(named, formats, pdfMode), [named, formats, pdfMode]);
  const duplicates = useMemo(() => duplicateReport(named), [named]);
  const oversize = useMemo(
    () => (formats.has('png') ? faces.filter((face) => pngTooLarge(face.sign)).length : 0),
    [faces, formats],
  );
  const customFields = project?.signFields ?? [];
  const example = named[0] ? `${named[0].name}.${FORMATS.find((f) => formats.has(f.id))?.id ?? 'pdf'}` : null;

  const disabledReason = !project
    ? 'No project is open.'
    : signs.length === 0
      ? 'This project has no signs yet. Add one in the Signs phase.'
      : faces.length === 0
        ? 'Tick at least one face to export.'
        : formats.size === 0
          ? 'Tick at least one format.'
          : null;
  const canExport = disabledReason === null && !working;

  // Remember what had focus, move focus in, and give it back on close.
  useEffect(() => {
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    sheetRef.current?.querySelector<HTMLElement>('input[type="checkbox"]')?.focus();
    return () => {
      cancelledRef.current = true;
      workerRef.current?.terminate();
      workerRef.current = null;
      if (opener?.isConnected) opener.focus();
    };
  }, []);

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
    const items = Array.from(sheetRef.current.querySelectorAll<HTMLElement>(FOCUSABLE)).filter((el) => el.tabIndex >= 0);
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

  function changed(next: () => void) {
    next();
    if (status.kind === 'ok' || status.kind === 'error') setStatus({ kind: 'idle' });
  }

  function editTemplate(value: string) {
    changed(() => setTemplate(value));
    onEditProject?.((p) => ({ ...p, signFileNameTemplate: value }), 'sign-file-name-template');
  }

  function insertToken(token: string) {
    const input = templateRef.current;
    const text = tokenText(token);
    const start = input?.selectionStart ?? template.length;
    const end = input?.selectionEnd ?? template.length;
    editTemplate(template.slice(0, start) + text + template.slice(end));
    const caret = start + text.length;
    requestAnimationFrame(() => {
      input?.focus();
      input?.setSelectionRange(caret, caret);
    });
  }

  function toggleFormat(id: SignFormat) {
    changed(() =>
      setFormats((current) => {
        const next = new Set(current);
        if (!next.delete(id)) next.add(id);
        return next;
      }),
    );
  }

  async function run(delivery: 'folder' | 'zip') {
    if (!project || !canExport) return;
    cancelledRef.current = false;
    let sink: Sink;
    try {
      if (delivery === 'folder') {
        const picker = directoryPicker();
        if (!picker) return;
        sink = folderSink(await picker({ mode: 'readwrite' }));
      } else {
        sink = zipSink(`${(fileName ?? 'Nolli').replace(/\.[^.]*$/, '')} signs.zip`);
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
      return;
    }

    const files: PlannedFile[] = plan;
    const total = files.length;
    const written: string[] = [];
    const notes: string[] = [];
    let counted = 0;
    const progress = () => setStatus({ kind: 'working', done: counted, total });
    progress();

    const fail = (error: unknown) => {
      if (cancelledRef.current) return;
      cancelledRef.current = true;
      workerRef.current?.terminate();
      workerRef.current = null;
      setStatus({ kind: 'error', text: error instanceof Error ? error.message : String(error) });
    };

    try {
      const vector = files.filter((file) => file.format !== 'png');
      if (vector.length > 0) {
        const steps: SignExportStep[] = vector.map((file) => ({
          fileName: file.fileName,
          format: file.format as SignExportStep['format'],
          faces: file.faces.map((face) => ({ signId: face.sign.id, side: face.side })),
        }));
        const request: SignExportRequest = {
          project,
          fonts: fonts.map((font) => ({ family: font.family, style: font.style, data: font.data.slice(0) })),
          steps,
        };
        const names = new Set(vector.map((file) => file.fileName));
        await new Promise<void>((resolve, reject) => {
          const worker = new Worker(new URL('../signs/signExport.worker.ts', import.meta.url), { type: 'module' });
          workerRef.current = worker;
          let chain = Promise.resolve();
          worker.onmessage = (event: MessageEvent<SignExportReply>) => {
            const reply = event.data;
            if ('ready' in reply) {
              worker.postMessage(request, request.fonts.map((font) => font.data));
            } else if ('error' in reply) {
              reject(new Error(reply.error));
            } else if ('note' in reply) {
              notes.push(reply.note);
            } else if ('file' in reply) {
              const { fileName: name, data } = reply.file;
              chain = chain.then(async () => {
                if (cancelledRef.current) return;
                await sink.write(name, data);
                written.push(name);
                if (names.has(name)) counted += 1;
                progress();
              });
              chain.catch(reject);
            } else {
              chain.then(resolve, reject);
            }
          };
          worker.onerror = (event) => reject(new Error(event.message || 'The export failed.'));
        });
        workerRef.current?.terminate();
        workerRef.current = null;
      }

      for (const file of files.filter((f) => f.format === 'png')) {
        if (cancelledRef.current) return;
        const { sign, side } = file.faces[0]!;
        await tick();
        const blob = await renderSignPng(project, fonts, sign, side);
        if (cancelledRef.current) return;
        await sink.write(file.fileName, blob);
        written.push(file.fileName);
        counted += 1;
        progress();
      }

      if (cancelledRef.current) return;
      const where = await sink.finish();
      setStatus({
        kind: 'ok',
        text:
          delivery === 'folder'
            ? `Wrote ${written.length} ${written.length === 1 ? 'file' : 'files'} to ${where}.`
            : `Downloaded ${where} with ${written.length} ${written.length === 1 ? 'file' : 'files'}.`,
        files: written,
        notes,
      });
    } catch (error) {
      fail(error);
    }
  }

  function cancel() {
    cancelledRef.current = true;
    workerRef.current?.terminate();
    workerRef.current = null;
    setStatus({ kind: 'idle' });
  }

  const allState = groupState(listed, selection);
  const typeOptions = hasUntyped && types.length > 0 ? [...types, NO_TYPE] : types;

  return createPortal(
    <div className="export-sheet-scrim" onMouseDown={(event) => event.target === event.currentTarget && !working && onClose()}>
      <div
        ref={sheetRef}
        className="export-sheet sign-export"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={subtitleId}
        onKeyDown={onKeyDown}
      >
        <h2 id={titleId} className="export-sheet-title">
          Export signs
        </h2>
        <p id={subtitleId} className="export-sheet-subtitle">
          Each face is framed heads-up at its own facing, with the shared sign zoom.
        </p>

        <div className="sign-export-toolbar">
          <label className="sign-export-check">
            <input
              type="checkbox"
              checked={allState === 'all'}
              ref={(el) => {
                if (el) el.indeterminate = allState === 'some';
              }}
              disabled={listed.length === 0 || working}
              onChange={() => changed(() => setSelection(toggleGroup(selection, listed)))}
            />
            Select all
          </label>
          {typeOptions.length > 0 && (
            <select
              className="sign-export-select"
              aria-label="Filter by type"
              value={typeFilter}
              disabled={working}
              onChange={(event) => setTypeFilter(event.target.value)}
            >
              <option value="">All types</option>
              {typeOptions.map((type) => (
                <option key={type} value={type}>
                  {type === NO_TYPE ? 'No type' : type}
                </option>
              ))}
            </select>
          )}
        </div>
        <ul className="sign-export-list" aria-label="Signs">
          {listed.length === 0 && (
            <li className="sign-export-row sign-export-meta">
              {signs.length === 0 ? 'This project has no signs yet.' : 'No signs of this type.'}
            </li>
          )}
          {listed.map((sign) => {
            const state = signState(sign, selection);
            const label = [sign.code, sign.name].filter((part) => part !== '').join(' · ') || 'Untitled sign';
            return (
              <li key={sign.id} className="sign-export-row">
                <div className="sign-export-row-main">
                  <label className="sign-export-check sign-export-row-name">
                    <input
                      type="checkbox"
                      checked={state === 'all'}
                      ref={(el) => {
                        if (el) el.indeterminate = state === 'some';
                      }}
                      disabled={working}
                      onChange={() => changed(() => setSelection(toggleSign(selection, sign)))}
                    />
                    <span className="sign-export-row-name">
                      {sign.code && <span className="sign-export-code">{sign.code}</span>}
                      {sign.code && sign.name ? ' · ' : ''}
                      {sign.name || (sign.code ? '' : 'Untitled sign')}
                    </span>
                  </label>
                  <span className="sign-export-meta">
                    {[sign.type.trim(), formatSize(sign)].filter((part) => part !== '').join(' · ')}
                  </span>
                </div>
                {sign.isDoubleSided && (
                  <div className="sign-export-sides">
                    {sidesOf(sign).map((side) => (
                      <label key={side} className="sign-export-check">
                        <input
                          type="checkbox"
                          aria-label={`${label}, ${faceLabel(side).toLowerCase()}`}
                          checked={selection.has(faceKey(sign.id, side))}
                          disabled={working}
                          onChange={() => changed(() => setSelection(toggleFace(selection, sign.id, side)))}
                        />
                        {faceLabel(side)}
                      </label>
                    ))}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="sign-export-count" role="status">
          {countLine(faces)}
        </p>

        <p className="export-sheet-caption">Formats</p>
        <div className="sign-export-formats" role="group" aria-label="Formats">
          {FORMATS.map((format) => (
            <label key={format.id} className="sign-export-check">
              <input
                type="checkbox"
                checked={formats.has(format.id)}
                disabled={working}
                onChange={() => toggleFormat(format.id)}
              />
              <span>
                {format.title}
                {format.note && <span className="sign-export-format-note"> ({format.note})</span>}
              </span>
            </label>
          ))}
        </div>
        {formats.has('pdf') && (
          <fieldset className="sign-export-pdfmode" disabled={working}>
            <legend>PDF files</legend>
            <label className="sign-export-check">
              <input type="radio" name={`${titleId}-pdf`} checked={pdfMode === 'combined'} onChange={() => changed(() => setPdfMode('combined'))} />
              One PDF with every face
            </label>
            <label className="sign-export-check">
              <input type="radio" name={`${titleId}-pdf`} checked={pdfMode === 'per-face'} onChange={() => changed(() => setPdfMode('per-face'))} />
              One PDF per face
            </label>
          </fieldset>
        )}
        {oversize > 0 && (
          <p className="export-sheet-hint is-warn">
            {oversize === 1 ? 'One face is' : `${oversize} faces are`} too large for a PNG in the browser. {oversize === 1 ? 'It' : 'They'} will fail; lower the sign’s dpi or use PDF or SVG.
          </p>
        )}

        <p className="export-sheet-caption" style={{ marginTop: 16 }}>
          File names
        </p>
        <input
          ref={templateRef}
          className="sign-export-template"
          type="text"
          aria-label="File name template"
          spellCheck={false}
          value={template}
          disabled={working}
          onChange={(event) => editTemplate(event.target.value)}
        />
        <div className="sign-export-chips" role="group" aria-label="Insert a field into the file name">
          {['code', 'name', 'type', 'side', 'n', ...customFields].map((token) => (
            <button
              key={token}
              type="button"
              className="sign-export-chip"
              aria-label={`Insert ${tokenText(token)}`}
              disabled={working}
              onClick={() => insertToken(token)}
            >
              {tokenText(token)}
            </button>
          ))}
        </div>
        <p className="sign-export-example">
          Example: {example ? <code>{example}</code> : 'tick a face to see its file name'}
        </p>
        {duplicates.count > 0 && duplicates.example && (
          <p className="export-sheet-hint is-warn">
            {duplicates.count === 1 ? 'One face gets' : `${duplicates.count} faces get`} the same name as another face, so{' '}
            {duplicates.count === 1 ? 'it is' : 'they are'} numbered, for example “{duplicates.example.raw}” becomes “{duplicates.example.name}”. Add {'{code}'} or {'{side}'} to keep names apart.
          </p>
        )}

        {pickFolder && (
          <p className="export-sheet-hint">
            Exporting again to the same folder replaces the files, so placed links update.
          </p>
        )}

        <div className="export-sheet-footer" style={{ flexWrap: 'wrap' }}>
          <div className="export-sheet-message">
            {working && (
              <>
                <p className="export-sheet-hint" role="status">
                  Exporting {Math.min(status.done + 1, status.total)} of {status.total}…
                </p>
                <div className="sign-export-progress" aria-hidden="true">
                  <span style={{ width: `${status.total ? (status.done / status.total) * 100 : 0}%` }} />
                </div>
              </>
            )}
            {status.kind === 'ok' && (
              <div role="status">
                <p className="export-sheet-hint">{status.text}</p>
                {status.notes.map((note) => (
                  <p key={note} className="export-sheet-hint is-warn">
                    {note}
                  </p>
                ))}
                <ul className="sign-export-results" aria-label="Files written">
                  {status.files.map((name) => (
                    <li key={name}>{name}</li>
                  ))}
                </ul>
              </div>
            )}
            {status.kind === 'error' && (
              <p className="export-sheet-hint is-warn" role="alert">
                {status.text}
              </p>
            )}
            {!working && status.kind !== 'ok' && status.kind !== 'error' && disabledReason && (
              <p className="export-sheet-hint">{disabledReason}</p>
            )}
          </div>
          {working ? (
            <button type="button" className="export-sheet-btn" onClick={cancel}>
              Cancel export
            </button>
          ) : (
            <button type="button" className="export-sheet-btn" onClick={onClose}>
              {status.kind === 'ok' ? 'Done' : 'Cancel'}
            </button>
          )}
          {pickFolder && (
            <button
              type="button"
              className="export-sheet-btn is-primary"
              aria-disabled={!canExport || undefined}
              title={disabledReason ?? undefined}
              onClick={() => canExport && void run('folder')}
            >
              Export to folder…
            </button>
          )}
          <button
            type="button"
            className={`export-sheet-btn${pickFolder ? '' : ' is-primary'}`}
            aria-disabled={!canExport || undefined}
            title={disabledReason ?? undefined}
            onClick={() => canExport && void run('zip')}
          >
            Download ZIP
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
