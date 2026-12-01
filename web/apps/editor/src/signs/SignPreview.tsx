import { offsetFromDrag, type ProjectSnapshot, type SignOutput, type SignSide } from '@nolli/core';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react';
import { createPortal } from 'react-dom';
import type { FontEntry } from '../fontStore';
import { Icon } from '../style/Icon';
import { SegmentedControl } from '../style/Controls';
import { drawSignPreview } from './drawSignFace';
import { faceLabel, formatSize } from './signFaces';
import './signFace.css';

/** The slot the inspector gives the preview. */
export const PREVIEW_SLOT = { width: 272, height: 208 } as const;

const NUDGE_PX = 10;
const NUDGE_SHIFT_PX = 50;
const DRAW_DEBOUNCE_MS = 50;

interface Props {
  project: ProjectSnapshot;
  sign: SignOutput;
  fonts: readonly FontEntry[];
  onEditSign: (updater: (sign: SignOutput) => SignOutput, coalesceKey?: string) => void;
}

interface Offset {
  centerOffsetLat: number;
  centerOffsetLon: number;
}

/** The largest size with the sign's aspect ratio that fits the box. */
export function fitSize(
  sign: Pick<SignOutput, 'widthMM' | 'heightMM'>,
  box: { width: number; height: number },
): { width: number; height: number } {
  const aspect = sign.widthMM > 0 && sign.heightMM > 0 ? sign.widthMM / sign.heightMM : 1;
  const width = Math.max(1, Math.min(box.width, box.height * aspect));
  return { width: Math.floor(width), height: Math.max(1, Math.floor(width / aspect)) };
}

/**
 * Draws a face into `canvasRef` whenever what it shows changes: about 50 ms
 * after the last change, and a draw that has been overtaken never lands.
 */
function useFaceDrawing(
  canvasRef: React.RefObject<HTMLCanvasElement | null>,
  project: ProjectSnapshot,
  fonts: readonly FontEntry[],
  sign: SignOutput,
  offset: Offset | null,
  side: SignSide,
  cssWidth: number,
  delay: number,
): string | undefined {
  const [error, setError] = useState<string>();
  const { layers, baseZoom, signArtworkScale } = project;
  const { lat, lon, rotation, backRotation, widthMM, heightMM, dpi, labelScale, iconScale } = sign;
  const offsetLat = offset?.centerOffsetLat ?? sign.centerOffsetLat;
  const offsetLon = offset?.centerOffsetLon ?? sign.centerOffsetLon;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let current = true;
    const frameSign = {
      lat,
      lon,
      rotation,
      backRotation,
      widthMM,
      heightMM,
      dpi,
      labelScale,
      iconScale,
      centerOffsetLat: offsetLat,
      centerOffsetLon: offsetLon,
    };
    const timer = setTimeout(() => {
      const dpr = Math.max(1, window.devicePixelRatio || 1);
      drawSignPreview(
        canvas,
        { layers, baseZoom, signArtworkScale },
        fonts,
        frameSign,
        side,
        cssWidth,
        dpr,
        () => current,
      ).then(
        (drawn) => {
          if (current && drawn) setError(undefined);
        },
        (cause: unknown) => {
          if (current) setError(cause instanceof Error ? cause.message : String(cause));
        },
      );
    }, delay);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [
    canvasRef,
    layers,
    baseZoom,
    signArtworkScale,
    fonts,
    lat,
    lon,
    rotation,
    backRotation,
    widthMM,
    heightMM,
    dpi,
    labelScale,
    iconScale,
    offsetLat,
    offsetLon,
    side,
    cssWidth,
    delay,
  ]);
  return error;
}

/**
 * The live face of a sign, for the inspector: drag to move the map inside the
 * frame, arrow keys to nudge it, and an eye button that shows it large over the
 * map. The offset it writes is the sign's own `centerOffsetLat/Lon`, so
 * the face that is exported is the face that is shown.
 */
export function SignPreview({ project, sign, fonts, onEditSign }: Props) {
  const [sideState, setSide] = useState<SignSide>('front');
  const side: SignSide = sign.isDoubleSided ? sideState : 'front';
  const [large, setLarge] = useState(false);
  const [live, setLive] = useState<Offset | null>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const eyeRef = useRef<HTMLButtonElement>(null);
  const dragRef = useRef<{ x: number; y: number; start: SignOutput; pointer: number } | null>(null);
  const size = useMemo(() => fitSize(sign, PREVIEW_SLOT), [sign]);
  const error = useFaceDrawing(canvasRef, project, fonts, sign, live, side, size.width, live ? 0 : DRAW_DEBOUNCE_MS);
  const offsetNow = sign.centerOffsetLat !== 0 || sign.centerOffsetLon !== 0;

  const moveBy = useCallback(
    (start: SignOutput, dx: number, dy: number): Offset =>
      offsetFromDrag(project, start, side, dx, dy, size.width),
    [project, side, size.width],
  );

  function onPointerDown(event: PointerEvent<HTMLCanvasElement>) {
    if (event.button !== 0 || dragRef.current) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragRef.current = { x: event.clientX, y: event.clientY, start: sign, pointer: event.pointerId };
    // Focus moves with the click so the arrow keys work straight after.
    event.currentTarget.focus();
  }

  function onPointerMove(event: PointerEvent<HTMLCanvasElement>) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    setLive(moveBy(drag.start, event.clientX - drag.x, event.clientY - drag.y));
  }

  function endDrag(event: PointerEvent<HTMLCanvasElement>, commit: boolean) {
    const drag = dragRef.current;
    if (!drag || drag.pointer !== event.pointerId) return;
    dragRef.current = null;
    const dx = event.clientX - drag.x;
    const dy = event.clientY - drag.y;
    setLive(null);
    // A click that did not move is not an edit.
    if (!commit || (dx === 0 && dy === 0)) return;
    const next = moveBy(drag.start, dx, dy);
    onEditSign((s) => ({ ...s, ...next }));
  }

  function onKeyDown(event: KeyboardEvent<HTMLCanvasElement>) {
    if (event.key === 'Escape' && dragRef.current) {
      dragRef.current = null;
      setLive(null);
      return;
    }
    const step = event.shiftKey ? NUDGE_SHIFT_PX : NUDGE_PX;
    const move =
      event.key === 'ArrowLeft'
        ? [-step, 0]
        : event.key === 'ArrowRight'
          ? [step, 0]
          : event.key === 'ArrowUp'
            ? [0, -step]
            : event.key === 'ArrowDown'
              ? [0, step]
              : null;
    if (!move) return;
    event.preventDefault();
    event.stopPropagation();
    // Each press is measured from the sign as it is now; presses in a row undo together.
    onEditSign((s) => ({ ...s, ...offsetFromDrag(project, s, side, move[0]!, move[1]!, size.width) }), `sign-offset:${sign.id}`);
  }

  function recentre() {
    if (!offsetNow) return;
    onEditSign((s) => ({ ...s, centerOffsetLat: 0, centerOffsetLon: 0 }));
  }

  const closeLarge = useCallback(() => {
    setLarge(false);
    // The overlay unmounts first; give focus back to the button that opened it.
    requestAnimationFrame(() => eyeRef.current?.focus());
  }, []);

  return (
    <div className="sign-preview">
      {sign.isDoubleSided && (
        <SegmentedControl<SignSide>
          ariaLabel="Face to preview"
          value={side}
          onChange={setSide}
          options={[
            { value: 'front', label: 'Front' },
            { value: 'back', label: 'Back' },
          ]}
        />
      )}
      <div className="sign-preview-slot" style={{ width: PREVIEW_SLOT.width, height: PREVIEW_SLOT.height }}>
        <canvas
          ref={canvasRef}
          className="sign-preview-canvas"
          style={{ width: size.width, height: size.height }}
          tabIndex={0}
          role="application"
          aria-label="Sign preview, drag or use arrow keys to move the map"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(event) => endDrag(event, true)}
          onPointerCancel={(event) => endDrag(event, false)}
          onKeyDown={onKeyDown}
          onDoubleClick={recentre}
          data-testid="sign-preview-canvas"
        />
        <button
          ref={eyeRef}
          type="button"
          className="sign-preview-eye toolbar-icon-btn"
          aria-pressed={large}
          aria-label="Show large"
          title="Show large"
          onClick={() => setLarge((value) => !value)}
        >
          <Icon name="eye" size={14} />
        </button>
      </div>
      <div className="sign-preview-foot">
        <p className="sign-preview-caption">Live preview · drag to reframe · {formatSize(sign)}</p>
        <button
          type="button"
          className="sign-preview-recentre"
          aria-disabled={!offsetNow || undefined}
          title={offsetNow ? 'Put the map back at the sign (double-click the preview)' : 'The map is already centred on the sign'}
          onClick={recentre}
        >
          Recentre
        </button>
      </div>
      {error && (
        <p className="sign-preview-error" role="alert">
          {error}
        </p>
      )}
      {large && (
        <LargeFace
          project={project}
          sign={sign}
          fonts={fonts}
          side={side}
          onSide={setSide}
          onClose={closeLarge}
        />
      )}
    </div>
  );
}

function LargeFace({
  project,
  sign,
  fonts,
  side,
  onSide,
  onClose,
}: {
  project: ProjectSnapshot;
  sign: SignOutput;
  fonts: readonly FontEntry[];
  side: SignSide;
  onSide: (side: SignSide) => void;
  onClose: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const [host] = useState<HTMLElement>(() => document.querySelector<HTMLElement>('.workspace-map') ?? document.body);
  const inMap = host !== document.body;

  useEffect(() => {
    backRef.current?.focus();
  }, []);

  useEffect(() => {
    const onKey = (event: globalThis.KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.stopPropagation();
      onClose();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [onClose]);

  useEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    const measure = () => {
      const rect = body.getBoundingClientRect();
      setBox({ width: Math.max(0, rect.width - 48), height: Math.max(0, rect.height - 48) });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  const size = useMemo(() => (box && box.width > 0 && box.height > 0 ? fitSize(sign, box) : { width: 1, height: 1 }), [sign, box]);
  const error = useFaceDrawing(canvasRef, project, fonts, sign, null, side, size.width, DRAW_DEBOUNCE_MS);

  // Keep Tab inside the overlay: the map behind it is not reachable while it covers it.
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Tab') return;
    const items = Array.from(event.currentTarget.querySelectorAll<HTMLElement>('button:not([disabled])'));
    const first = items[0];
    const last = items[items.length - 1];
    if (!first || !last) return;
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  }

  return createPortal(
    <div
      className={`sign-large${inMap ? '' : ' is-fixed'}`}
      role="dialog"
      aria-modal="false"
      aria-label={`${sign.name || 'Sign'}, ${faceLabel(side).toLowerCase()}, large preview`}
      onKeyDown={onKeyDown}
    >
      <div className="sign-large-bar">
        <button ref={backRef} type="button" className="sign-large-back" onClick={onClose}>
          <Icon name="x" size={12} /> Back to map
        </button>
        <span className="sign-large-title">
          {sign.name || 'Sign'} · {faceLabel(side)} · {formatSize(sign)}
        </span>
        {sign.isDoubleSided && (
          <div className="sign-large-side">
            <SegmentedControl<SignSide>
              ariaLabel="Face to preview"
              value={side}
              onChange={onSide}
              options={[
                { value: 'front', label: 'Front' },
                { value: 'back', label: 'Back' },
              ]}
            />
          </div>
        )}
      </div>
      <div ref={bodyRef} className="sign-large-body">
        <canvas
          ref={canvasRef}
          className="sign-large-canvas"
          style={{ width: size.width, height: size.height }}
          role="img"
          aria-label={`${sign.name || 'Sign'}, ${faceLabel(side).toLowerCase()}, drawn at its own facing`}
        />
        {error && (
          <p className="sign-preview-error" role="alert">
            {error}
          </p>
        )}
      </div>
    </div>,
    host,
  );
}
