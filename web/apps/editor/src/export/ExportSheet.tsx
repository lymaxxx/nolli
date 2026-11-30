import type { ProjectSnapshot, SvgExportOptions } from '@nolli/core';
import { useEffect, useRef } from 'react';
import type { FontEntry } from '../fontStore';
import { ExportInspector } from './ExportInspector';

interface Props {
  project: ProjectSnapshot | null;
  fonts: FontEntry[];
  onClose: () => void;
  /** Writes the file (the app's SVG export). */
  onExport: (options: SvgExportOptions) => Promise<void>;
}

/** TEMPORARY stand-in: the existing Export panel in a plain dialog. To be replaced by the real sheet. */
export function ExportSheet({ project, onClose, onExport }: Props) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => dialogRef.current?.focus(), []);

  return (
    <div className="sheet-scrim" onMouseDown={(event) => event.target === event.currentTarget && onClose()}>
      <div className="sheet-stub" role="dialog" aria-modal="true" aria-label="Export" tabIndex={-1} ref={dialogRef}>
        <ExportInspector project={project} onExport={onExport} />
        <button type="button" onClick={onClose}>
          Close
        </button>
      </div>
    </div>
  );
}
