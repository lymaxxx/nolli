import {
  fromScreen,
  projectionOf,
  toScreen,
  type CameraPose,
  type ProjectSnapshot,
  type Viewport,
} from '@nolli/core';
import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import {
  headingFromOffset,
  needleOffset,
  normalizeDegrees,
  snapDegrees,
  updateSign,
  type SignRecord,
} from './signModel';

type EditProject = (updater: (p: ProjectSnapshot) => ProjectSnapshot, coalesceKey?: string) => void;

const NEEDLE = 20;
const BACK_NEEDLE = 14;
/** The undo history merges edits with one key made less than 400 ms apart; a drag beats that. */
const HEARTBEAT_MS = 250;

/** CSS pixels per inch the artwork scale is defined against. */
const CSS_DPI = 96;

/**
 * The signs drawn over the map: a dot with a facing needle each. Dragging the dot moves a sign;
 * dragging the needle's tip turns it. It is positioned from the live camera, like the area outline.
 */
export function SignMarkers({
  project,
  signs,
  selectedId,
  camera,
  onSelect,
  onEditProject,
}: {
  project: ProjectSnapshot;
  signs: readonly SignRecord[];
  selectedId: string | null;
  camera: CameraPose | null;
  onSelect: (id: string) => void;
  onEditProject: EditProject;
}) {
  const rootRef = useRef<HTMLDivElement>(null);
  const [viewport, setViewport] = useState<Viewport>({ width: 0, height: 0 });
  const cameraRef = useRef(camera);
  const viewportRef = useRef(viewport);
  const dragCount = useRef(0);

  useLayoutEffect(() => {
    cameraRef.current = camera;
    viewportRef.current = viewport;
  });

  useEffect(() => {
    const root = rootRef.current;
    if (!root) return;
    const measure = () => setViewport({ width: root.clientWidth, height: root.clientHeight });
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, []);

  const projection = camera && viewport.width > 0 ? projectionOf(camera, viewport) : null;
  const rotation = camera?.rotation ?? 0;

  const localPoint = (event: { clientX: number; clientY: number }) => {
    const rect = rootRef.current?.getBoundingClientRect();
    return { x: event.clientX - (rect?.left ?? 0), y: event.clientY - (rect?.top ?? 0) };
  };

  /** Runs `apply` for each pointer move and keeps the whole drag as one undo step. */
  const startDrag = (
    event: PointerEvent<HTMLElement>,
    id: string,
    apply: (point: { x: number; y: number }, shift: boolean) => ((p: ProjectSnapshot) => ProjectSnapshot) | null,
  ) => {
    if (event.button !== 0) return;
    event.preventDefault();
    event.stopPropagation();
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    dragCount.current += 1;
    const key = `sign.${id}.drag.${dragCount.current}`;
    let heartbeat: ReturnType<typeof setInterval> | undefined;
    const move = (moveEvent: globalThis.PointerEvent) => {
      const updater = apply(localPoint(moveEvent), moveEvent.shiftKey);
      if (!updater) return;
      onEditProject(updater, key);
      if (heartbeat === undefined) {
        heartbeat = setInterval(() => onEditProject((p) => ({ ...p }), key), HEARTBEAT_MS);
      }
    };
    const end = () => {
      clearInterval(heartbeat);
      target.removeEventListener('pointermove', move);
      target.removeEventListener('pointerup', end);
      target.removeEventListener('pointercancel', end);
      target.removeEventListener('lostpointercapture', end);
    };
    target.addEventListener('pointermove', move);
    target.addEventListener('pointerup', end);
    target.addEventListener('pointercancel', end);
    target.addEventListener('lostpointercapture', end);
  };

  const moveTo = (id: string, point: { x: number; y: number }) => {
    const cam = cameraRef.current;
    if (!cam) return null;
    const spot = fromScreen(projectionOf(cam, viewportRef.current), point.x, point.y);
    return (p: ProjectSnapshot) => updateSign(p, id, spot);
  };

  const onDotPointerDown = (event: PointerEvent<HTMLButtonElement>, sign: SignRecord) => {
    onSelect(sign.id);
    event.currentTarget.focus();
    const cam = cameraRef.current;
    if (!cam) return;
    // Keep the grab point: the dot does not jump to the pointer.
    const here = toScreen(projectionOf(cam, viewportRef.current), sign.lat, sign.lon);
    const start = localPoint(event);
    const grab = { x: here.x - start.x, y: here.y - start.y };
    startDrag(event, sign.id, (point) => moveTo(sign.id, { x: point.x + grab.x, y: point.y + grab.y }));
  };

  const onTipPointerDown = (event: PointerEvent<HTMLElement>, sign: SignRecord, back: boolean) => {
    onSelect(sign.id);
    startDrag(event, sign.id, (point, shift) => {
      const cam = cameraRef.current;
      if (!cam) return null;
      const centre = toScreen(projectionOf(cam, viewportRef.current), sign.lat, sign.lon);
      const dx = point.x - centre.x;
      const dy = point.y - centre.y;
      if (Math.hypot(dx, dy) < 4) return null;
      const heading = snapDegrees(headingFromOffset(dx, dy, cam.rotation), shift);
      return (p) => updateSign(p, sign.id, back ? { backRotation: heading } : { rotation: heading });
    });
  };

  const onDotKeyDown = (event: KeyboardEvent<HTMLButtonElement>, sign: SignRecord) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const cam = cameraRef.current;
    if (!cam) return;
    const step = event.shiftKey ? 10 : 1;
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    };
    const arrow = arrows[event.key];
    if (arrow) {
      event.preventDefault();
      event.stopPropagation();
      const here = toScreen(projectionOf(cam, viewportRef.current), sign.lat, sign.lon);
      const spot = fromScreen(projectionOf(cam, viewportRef.current), here.x + arrow[0], here.y + arrow[1]);
      onEditProject((p) => updateSign(p, sign.id, spot), `sign.${sign.id}.nudge`);
    } else if (event.key === '[' || event.key === ']') {
      event.preventDefault();
      const delta = event.key === ']' ? 5 : -5;
      onEditProject(
        (p) => updateSign(p, sign.id, (s) => ({ ...s, rotation: Math.round(normalizeDegrees(s.rotation + delta)) })),
        `sign.${sign.id}.rotation`,
      );
    }
  };

  const selected = signs.find((sign) => sign.id === selectedId);
  const extent = projection && selected ? extentCorners(project, selected, projection) : null;

  return (
    <div className="sign-markers" ref={rootRef}>
      {projection && (
        <svg className="sign-markers-svg" width={viewport.width} height={viewport.height} aria-hidden="true">
          {extent && (
            <polygon
              className="sign-extent"
              points={extent.map((corner) => `${corner.x},${corner.y}`).join(' ')}
            />
          )}
          {signs.map((sign) => {
            const p = toScreen(projection, sign.lat, sign.lon);
            const isSelected = sign.id === selectedId;
            const front = needleOffset(sign.rotation, rotation, NEEDLE);
            const back = needleOffset(sign.backRotation, rotation, BACK_NEEDLE);
            return (
              <g key={sign.id} className={`sign-needles${isSelected ? ' selected' : ''}`}>
                <line x1={p.x} y1={p.y} x2={p.x + front.x} y2={p.y + front.y} className="sign-needle" />
                {sign.isDoubleSided && (
                  <line x1={p.x} y1={p.y} x2={p.x + back.x} y2={p.y + back.y} className="sign-needle back" />
                )}
              </g>
            );
          })}
        </svg>
      )}
      {projection &&
        signs.map((sign) => {
          const p = toScreen(projection, sign.lat, sign.lon);
          if (p.x < -40 || p.y < -40 || p.x > viewport.width + 40 || p.y > viewport.height + 40) return null;
          const isSelected = sign.id === selectedId;
          const front = needleOffset(sign.rotation, rotation, NEEDLE);
          const back = needleOffset(sign.backRotation, rotation, BACK_NEEDLE);
          const facing = Math.round(normalizeDegrees(sign.rotation));
          return (
            <div key={sign.id}>
              <button
                type="button"
                className={`sign-marker${isSelected ? ' selected' : ''}`}
                style={{ left: p.x, top: p.y }}
                aria-label={`${sign.name}, facing ${facing}°`}
                aria-pressed={isSelected}
                title={`${sign.name}, facing ${facing}°`}
                onPointerDown={(event) => onDotPointerDown(event, sign)}
                onKeyDown={(event) => onDotKeyDown(event, sign)}
                onFocus={() => onSelect(sign.id)}
              >
                <span className="sign-marker-dot" />
              </button>
              {isSelected && (
                <>
                  <span
                    className="sign-tip"
                    role="presentation"
                    title="Drag to rotate · hold Shift to snap to 15°"
                    style={{ left: p.x + front.x, top: p.y + front.y }}
                    onPointerDown={(event) => onTipPointerDown(event, sign, false)}
                  />
                  {sign.isDoubleSided && (
                    <span
                      className="sign-tip back"
                      role="presentation"
                      title="Drag to rotate the back"
                      style={{ left: p.x + back.x, top: p.y + back.y }}
                      onPointerDown={(event) => onTipPointerDown(event, sign, true)}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
    </div>
  );
}

/**
 * The selected sign's framed extent on screen, or null. The sign is widthMM at 96 px per inch,
 * drawn at zoom baseZoom + log2(signArtworkScale), so one sign pixel is 2^(view zoom - that zoom)
 * screen pixels. Approximate until core supplies `signGeoBounds`.
 */
export function extentCorners(
  project: ProjectSnapshot,
  sign: SignRecord,
  projection: ReturnType<typeof projectionOf>,
): { x: number; y: number }[] | null {
  if (project.signArtworkScale <= 0) return null;
  const signZoom = project.baseZoom + Math.log2(project.signArtworkScale);
  const px = 2 ** (projection.zoom - signZoom);
  const w = ((sign.widthMM / 25.4) * CSS_DPI * px) / 2;
  const h = ((sign.heightMM / 25.4) * CSS_DPI * px) / 2;
  const centre = toScreen(
    projection,
    sign.lat + sign.centerOffsetLat,
    sign.lon + sign.centerOffsetLon,
  );
  // The sign is turned to face `rotation`, so on screen it is turned by (sign - map) from upright.
  const turn = ((sign.rotation - projection.rotation) * Math.PI) / 180;
  const cos = Math.cos(turn);
  const sin = Math.sin(turn);
  return [
    [-w, -h],
    [w, -h],
    [w, h],
    [-w, h],
  ].map(([x, y]) => ({
    x: centre.x + x! * cos - y! * sin,
    y: centre.y + x! * sin + y! * cos,
  }));
}
