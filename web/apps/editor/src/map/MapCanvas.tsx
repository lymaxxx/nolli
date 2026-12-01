import {
  cameraForProject,
  fromScreen,
  cssColor,
  fitBounds,
  OSM_STANDARD,
  panBy,
  projectionOf,
  relativeScreenTransform,
  rotateAround,
  rotateBy,
  sameCamera,
  toCssMatrix,
  zoomAround,
  type BoundingBox,
  type CameraPose,
  type LayerLabelFit,
  type ProjectSnapshot,
  type SvgExportOptions,
} from '@nolli/core';
import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react';
import type { MainMessage, WorkerMessage } from './messages';
import { compensateOverscan, surfaceMetrics } from './surface';
import { Icon } from '../style/Icon';

interface MapStatus {
  zoom: number;
  rotation: number;
  renderMs: number;
  featureCount: number;
  labelCount: number;
  labelMs: number;
  tileCount: number;
  missingTiles: number;
}

/** True when the page was opened with `?debug`, which shows the map's numbers. */
function isDebug(): boolean {
  return new URLSearchParams(window.location.search).has('debug');
}

/** "17" for a whole zoom, otherwise one decimal ("16.5"). */
function formatZoom(zoom: number): string {
  const rounded = Math.round(zoom * 10) / 10;
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
}

interface PointerPosition {
  x: number;
  y: number;
}

/**
 * Milestone M3: the live map. The camera is the only source of truth; the
 * worker draws tiles and vectors through one artwork transform and transfers
 * each finished frame back as an ImageBitmap, which the page paints into a
 * `bitmaprenderer` canvas in the same task that updates the CSS transform.
 * During a gesture the bitmap is moved by a CSS matrix until the next frame
 * arrives.
 */
/** What the rest of the app can ask of the map. */
export interface MapApi {
  /** Frames a place: an area to fit, or a point to centre on at a zoom. */
  flyTo(target: BoundingBox | { lat: number; lon: number; zoom: number }): void;
  /** The area the view shows now, or null before the map is ready. */
  viewBounds(): { area: BoundingBox; zoom: number } | null;
  /** Lets the user drag a rectangle on the map. Resolves with it, or null if they cancel. */
  drawArea(): Promise<BoundingBox | null>;
  /** Stops a drawArea() in progress; its promise resolves with null. */
  cancelDraw(): void;
}

/** Writes an SVG of a project. It runs in the render worker, so the page stays responsive. */
export type SvgExporter = (project: ProjectSnapshot, options: SvgExportOptions) => Promise<string>;

export function MapCanvas({
  project,
  projectSession = 0,
  fonts = [],
  onCameraChange,
  onLabelFitsChange,
  exporterRef,
  mapApiRef,
  showArea = false,
  placing = false,
  onPlaceAt,
}: {
  project: ProjectSnapshot | null;
  /** Bumped when a new project file is opened, so style edits do not reset the camera. */
  projectSession?: number;
  /** Font files for project fonts; road names are set in these where they match. */
  fonts?: readonly { family: string; style: string; data: ArrayBuffer }[];
  onCameraChange?: (camera: CameraPose) => void;
  onLabelFitsChange?: (fits: Record<string, LayerLabelFit>) => void;
  /** Filled with a function that exports an SVG through the map's worker. */
  exporterRef?: MutableRefObject<SvgExporter | null>;
  /** Filled with the map's controls for the rest of the app. */
  mapApiRef?: MutableRefObject<MapApi | null>;
  /** Outline the project's area on the map. */
  showArea?: boolean;
  /** A plain click (not a drag) on the map calls `onPlaceAt` with the spot, and the cursor is a crosshair. */
  placing?: boolean;
  onPlaceAt?: (spot: { lat: number; lon: number }) => void;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const workerRef = useRef<Worker | null>(null);
  /** Posts to the worker, holding messages until it says it is listening. */
  const readyRef = useRef<() => void>(() => {});
  const postRef = useRef<(message: MainMessage, transfer?: Transferable[]) => void>(() => {});
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const painterRef = useRef<ImageBitmapRenderingContext | null>(null);
  const projectRef = useRef<ProjectSnapshot | null>(project);
  const sessionRef = useRef<number>(-1);
  const lastArtboardRotationRef = useRef<number | null>(null);
  const cameraRef = useRef<CameraPose | null>(null);
  const renderedRef = useRef<CameraPose | null>(null);
  const viewportRef = useRef({ width: 0, height: 0 });
  const inFlightRef = useRef(false);
  const queuedRef = useRef(false);
  const epochRef = useRef(0);
  const onCameraChangeRef = useRef(onCameraChange);
  const onLabelFitsChangeRef = useRef(onLabelFitsChange);
  const placingRef = useRef(placing);
  const onPlaceAtRef = useRef(onPlaceAt);
  const cancelDrawRef = useRef<() => void>(() => {});
  const drawModeRef = useRef<{ resolve: (area: BoundingBox | null) => void } | null>(null);
  const [drawRect, setDrawRect] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const exportsRef = useRef(new Map<number, { resolve: (svg: string) => void; reject: (error: Error) => void }>());
  const exportIdRef = useRef(0);
  const [status, setStatus] = useState<MapStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onCameraChangeRef.current = onCameraChange;
  }, [onCameraChange]);

  useEffect(() => {
    onLabelFitsChangeRef.current = onLabelFitsChange;
  }, [onLabelFitsChange]);

  useEffect(() => {
    placingRef.current = placing;
    onPlaceAtRef.current = onPlaceAt;
    hostRef.current?.classList.toggle('placing', placing);
  }, [placing, onPlaceAt]);

  const applyTransform = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rendered = renderedRef.current;
    const current = cameraRef.current;
    const viewport = viewportRef.current;

    if (
      !rendered ||
      !current ||
      viewport.width <= 0 ||
      viewport.height <= 0 ||
      sameCamera(rendered, current, 1e-9)
    ) {
      canvas.style.transform = 'none';
      return;
    }

    const transform = relativeScreenTransform(
      projectionOf(rendered, viewport),
      projectionOf(current, viewport),
    );
    canvas.style.transform = toCssMatrix(
      compensateOverscan(transform, surfaceMetrics(viewport, 1)),
    );
  }, []);

  const requestDraw = useCallback(() => {
    const worker = workerRef.current;
    const camera = cameraRef.current;
    const viewport = viewportRef.current;
    if (!worker || !camera || viewport.width <= 0 || viewport.height <= 0) return;
    if (inFlightRef.current) {
      queuedRef.current = true;
      return;
    }

    inFlightRef.current = true;
    const epoch = (epochRef.current += 1);
    const message: MainMessage = { type: 'draw', camera, epoch };
    postRef.current(message);
  }, []);

  const updateCamera = useCallback(
    (camera: CameraPose) => {
      cameraRef.current = camera;
      onCameraChangeRef.current?.(camera);
      applyTransform();
      requestDraw();
    },
    [applyTransform, requestDraw],
  );

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    setError(null);
    const canvas = document.createElement('canvas');
    canvas.className = 'map-canvas';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);
    canvasRef.current = canvas;

    let worker: Worker;
    try {
      const painter = canvas.getContext('bitmaprenderer');
      if (!painter) throw new Error('no bitmaprenderer');
      painterRef.current = painter;
      worker = new Worker(new URL('./render.worker.ts', import.meta.url), { type: 'module' });
      workerRef.current = worker;
      let ready = false;
      const waiting: Array<[MainMessage, Transferable[] | undefined]> = [];
      postRef.current = (message, transfer) => {
        if (ready) worker.postMessage(message, transfer ?? []);
        else waiting.push([message, transfer]);
      };
      readyRef.current = () => {
        ready = true;
        for (const [message, transfer] of waiting.splice(0)) worker.postMessage(message, transfer ?? []);
      };
    } catch {
      queueMicrotask(() => setError('This browser cannot create the offscreen map canvas.'));
      canvas.remove();
      canvasRef.current = null;
      return;
    }

    worker.onmessage = (event: MessageEvent<WorkerMessage>) => {
      const message = event.data;
      if (message.type === 'ready') {
        readyRef.current();
        return;
      }
      if (message.type === 'svg' || message.type === 'exportError') {
        const pending = exportsRef.current.get(message.id);
        exportsRef.current.delete(message.id);
        if (message.type === 'svg') pending?.resolve(message.svg);
        else pending?.reject(new Error(message.message));
        return;
      }
      if (message.type === 'error') {
        setError(message.message);
        inFlightRef.current = false;
        return;
      }

      if (message.epoch !== null) inFlightRef.current = false;
      // Pixels and transform change in this one task, so the browser never
      // shows a frame of new pixels under the old transform or the reverse.
      painterRef.current?.transferFromImageBitmap(message.bitmap);
      renderedRef.current = message.camera;
      applyTransform();
      setError(null);
      setStatus({
        zoom: message.camera.zoom,
        rotation: message.camera.rotation,
        renderMs: message.renderMs,
        featureCount: message.featureCount,
        labelCount: message.labelCount,
        labelMs: message.labelMs,
        tileCount: message.tileCount,
        missingTiles: message.missingTiles,
      });
      onLabelFitsChangeRef.current?.(message.labelFits);

      const current = cameraRef.current;
      if (current && !sameCamera(message.camera, current)) {
        queuedRef.current = false;
        requestDraw();
      } else if (queuedRef.current) {
        queuedRef.current = false;
        requestDraw();
      }
    };
    worker.onerror = (event) => {
      setError(event.message || 'The map renderer stopped.');
      inFlightRef.current = false;
    };

    const applySurface = () => {
      const rect = host.getBoundingClientRect();
      const width = Math.round(rect.width);
      const height = Math.round(rect.height);
      if (width < 1 || height < 1) return;

      const dpr = Math.max(1, Math.min(window.devicePixelRatio || 1, 2.5));
      viewportRef.current = { width, height };
      const metrics = surfaceMetrics({ width, height }, dpr);
      canvas.style.width = `${metrics.cssWidth}px`;
      canvas.style.height = `${metrics.cssHeight}px`;
      canvas.style.left = `${-metrics.offsetX}px`;
      canvas.style.top = `${-metrics.offsetY}px`;
      renderedRef.current = null;
      canvas.style.transform = 'none';

      const message: MainMessage = { type: 'surface', width, height, dpr };
      postRef.current(message);
      if (!cameraRef.current && projectRef.current) {
        const camera = cameraForProject(projectRef.current);
        cameraRef.current = camera;
        onCameraChangeRef.current?.(camera);
      }
      requestDraw();
    };

    const observer = new ResizeObserver(applySurface);
    observer.observe(host);
    applySurface();
    window.addEventListener('resize', applySurface);

    // Gestures ------------------------------------------------------------
    const pointers = new Map<number, PointerPosition>();
    let mode: 'pan' | 'rotate' | null = null;
    let lastPoint: PointerPosition = { x: 0, y: 0 };
    let lastAngle = 0;
    let pinch: { distance: number; angle: number; mid: PointerPosition } | null = null;
    // Placing a sign: a press that does not travel is a click on the spot.
    let placeCandidate: PointerPosition | null = null;

    const localPoint = (event: { clientX: number; clientY: number }): PointerPosition => {
      const rect = host.getBoundingClientRect();
      return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };

    const angleFromCenter = (point: PointerPosition): number => {
      const viewport = viewportRef.current;
      return (
        (Math.atan2(point.y - viewport.height / 2, point.x - viewport.width / 2) * 180) /
        Math.PI
      );
    };

    const firstTwoPointers = (): [PointerPosition, PointerPosition] | null => {
      const values = [...pointers.values()];
      const first = values[0];
      const second = values[1];
      return first && second ? [first, second] : null;
    };

    const pinchState = (): { distance: number; angle: number; mid: PointerPosition } | null => {
      const pair = firstTwoPointers();
      if (!pair) return null;
      const [first, second] = pair;
      return {
        distance: Math.hypot(second.x - first.x, second.y - first.y),
        angle: (Math.atan2(second.y - first.y, second.x - first.x) * 180) / Math.PI,
        mid: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
      };
    };

    // Drawing an area: a drag makes a rectangle instead of moving the map.
    let drawStart: PointerPosition | null = null;
    const finishDraw = (area: BoundingBox | null) => {
      const pending = drawModeRef.current;
      drawModeRef.current = null;
      drawStart = null;
      setDrawRect(null);
      host.classList.remove('drawing');
      pending?.resolve(area);
    };
    const boundsOfRect = (a: PointerPosition, b: PointerPosition): BoundingBox | null => {
      const camera = cameraRef.current;
      if (!camera || Math.abs(a.x - b.x) < 8 || Math.abs(a.y - b.y) < 8) return null;
      const projection = projectionOf(camera, viewportRef.current);
      const corners = [
        fromScreen(projection, a.x, a.y),
        fromScreen(projection, b.x, a.y),
        fromScreen(projection, b.x, b.y),
        fromScreen(projection, a.x, b.y),
      ];
      const lats = corners.map((corner) => corner.lat);
      const lons = corners.map((corner) => corner.lon);
      return { minLat: Math.min(...lats), minLon: Math.min(...lons), maxLat: Math.max(...lats), maxLon: Math.max(...lons) };
    };

    const onPointerDown = (event: PointerEvent) => {
      if (event.pointerType === 'mouse' && event.button !== 0) return;
      const point = localPoint(event);
      if (drawModeRef.current) {
        drawStart = point;
        host.setPointerCapture(event.pointerId);
        setDrawRect({ x0: point.x, y0: point.y, x1: point.x, y1: point.y });
        event.preventDefault();
        return;
      }
      pointers.set(event.pointerId, point);
      host.setPointerCapture(event.pointerId);
      host.classList.add('dragging');
      placeCandidate = placingRef.current && pointers.size === 1 ? point : null;

      if (pointers.size === 1) {
        mode = event.altKey ? 'rotate' : 'pan';
        lastPoint = point;
        lastAngle = angleFromCenter(point);
        host.classList.toggle('rotating', mode === 'rotate');
      } else if (pointers.size === 2) {
        mode = null;
        pinch = pinchState();
      }
      event.preventDefault();
    };

    const onPointerMove = (event: PointerEvent) => {
      if (drawModeRef.current && drawStart) {
        const point = localPoint(event);
        setDrawRect({ x0: drawStart.x, y0: drawStart.y, x1: point.x, y1: point.y });
        event.preventDefault();
        return;
      }
      if (!pointers.has(event.pointerId)) return;
      const point = localPoint(event);
      pointers.set(event.pointerId, point);
      if (placeCandidate && Math.hypot(point.x - placeCandidate.x, point.y - placeCandidate.y) > 5) {
        placeCandidate = null;
      }

      const camera = cameraRef.current;
      if (!camera) return;
      const viewport = viewportRef.current;

      if (pointers.size >= 2) {
        const current = pinchState();
        if (!current) return;
        if (pinch && pinch.distance > 0 && current.distance > 0) {
          let next = panBy(
            camera,
            current.mid.x - pinch.mid.x,
            current.mid.y - pinch.mid.y,
            viewport,
          );
          next = zoomAround(
            next,
            next.zoom + Math.log2(current.distance / pinch.distance),
            current.mid,
            viewport,
          );
          let rotationDelta = current.angle - pinch.angle;
          rotationDelta = ((rotationDelta + 540) % 360) - 180;
          if (Math.abs(rotationDelta) > 0.05) {
            // Screen angles grow clockwise; camera positive rotation is counter-clockwise.
            next = rotateAround(next, -rotationDelta, current.mid, viewport);
          }
          updateCamera(next);
        }
        pinch = current;
      } else if (mode === 'rotate') {
        const angle = angleFromCenter(point);
        updateCamera(rotateBy(camera, lastAngle - angle));
        lastAngle = angle;
        lastPoint = point;
      } else if (mode === 'pan') {
        updateCamera(panBy(camera, point.x - lastPoint.x, point.y - lastPoint.y, viewport));
        lastPoint = point;
      }
      event.preventDefault();
    };

    const endPointer = (event: PointerEvent) => {
      if (drawModeRef.current && drawStart) {
        finishDraw(boundsOfRect(drawStart, localPoint(event)));
        return;
      }
      pointers.delete(event.pointerId);
      pinch = null;
      if (placeCandidate && event.type === 'pointerup') {
        const camera = cameraRef.current;
        const spot = camera
          ? fromScreen(projectionOf(camera, viewportRef.current), placeCandidate.x, placeCandidate.y)
          : null;
        if (spot) onPlaceAtRef.current?.(spot);
      }
      placeCandidate = null;

      if (pointers.size === 1) {
        const pair = firstTwoPointers();
        if (pair) {
          mode = 'pan';
          lastPoint = pair[0];
          lastAngle = angleFromCenter(pair[0]);
        }
      } else if (pointers.size === 0) {
        mode = null;
        host.classList.remove('dragging', 'rotating');
        requestDraw();
      }
    };

    const onWheel = (event: WheelEvent) => {
      const camera = cameraRef.current;
      if (!camera) return;
      event.preventDefault();
      const viewport = viewportRef.current;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? viewport.height : 1;
      const delta = event.deltaY * unit;
      const factor = event.ctrlKey || event.metaKey ? 0.01 : 0.0015;
      updateCamera(
        zoomAround(camera, camera.zoom - delta * factor, localPoint(event), viewport),
      );
    };

    const onDoubleClick = (event: MouseEvent) => {
      const camera = cameraRef.current;
      if (!camera) return;
      updateCamera(
        zoomAround(
          camera,
          camera.zoom + 1,
          localPoint(event),
          viewportRef.current,
        ),
      );
    };

    host.addEventListener('pointerdown', onPointerDown);
    host.addEventListener('pointermove', onPointerMove);
    host.addEventListener('pointerup', endPointer);
    host.addEventListener('pointercancel', endPointer);
    host.addEventListener('lostpointercapture', endPointer);
    host.addEventListener('wheel', onWheel, { passive: false });
    host.addEventListener('dblclick', onDoubleClick);

    // Keyboard: the map can be moved, zoomed and turned without a mouse.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.target !== host || event.metaKey || event.ctrlKey || event.altKey) return;
      const camera = cameraRef.current;
      if (!camera) return;
      const viewport = viewportRef.current;
      const centre = { x: viewport.width / 2, y: viewport.height / 2 };
      const step = event.shiftKey ? 20 : 80;
      let next: CameraPose;
      switch (event.key) {
        // A key moves the view that way, so the map content moves the other way.
        case 'ArrowLeft':
          next = event.shiftKey ? rotateAround(camera, -5, centre, viewport) : panBy(camera, step, 0, viewport);
          break;
        case 'ArrowRight':
          next = event.shiftKey ? rotateAround(camera, 5, centre, viewport) : panBy(camera, -step, 0, viewport);
          break;
        case 'ArrowUp':
          next = panBy(camera, 0, step, viewport);
          break;
        case 'ArrowDown':
          next = panBy(camera, 0, -step, viewport);
          break;
        case '+':
        case '=':
          next = zoomAround(camera, camera.zoom + 0.5, centre, viewport);
          break;
        case '-':
        case '_':
          next = zoomAround(camera, camera.zoom - 0.5, centre, viewport);
          break;
        case '0':
          next = rotateBy(camera, -camera.rotation);
          break;
        default:
          return;
      }
      event.preventDefault();
      updateCamera(next);
    };
    host.addEventListener('keydown', onKeyDown);
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && drawModeRef.current) finishDraw(null);
    };
    window.addEventListener('keydown', onEscape);
    cancelDrawRef.current = () => finishDraw(null);

    return () => {
      observer.disconnect();
      window.removeEventListener('resize', applySurface);
      host.removeEventListener('pointerdown', onPointerDown);
      host.removeEventListener('pointermove', onPointerMove);
      host.removeEventListener('pointerup', endPointer);
      host.removeEventListener('pointercancel', endPointer);
      host.removeEventListener('lostpointercapture', endPointer);
      host.removeEventListener('wheel', onWheel);
      host.removeEventListener('dblclick', onDoubleClick);
      host.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keydown', onEscape);
      cancelDrawRef.current = () => {};
      worker.terminate();
      workerRef.current = null;
      canvas.remove();
      canvasRef.current = null;
      inFlightRef.current = false;
      queuedRef.current = false;
    };
  }, [applyTransform, requestDraw, updateCamera]);

  useEffect(() => {
    projectRef.current = project;
    const worker = workerRef.current;
    if (!worker) return;

    if (!project) {
      sessionRef.current = -1;
      lastArtboardRotationRef.current = null;
      cameraRef.current = null;
      renderedRef.current = null;
      if (canvasRef.current) canvasRef.current.style.transform = 'none';
      postRef.current({ type: 'clear' } satisfies MainMessage);
      return;
    }

    if (sessionRef.current !== projectSession || !cameraRef.current) {
      sessionRef.current = projectSession;
      lastArtboardRotationRef.current = project.artboardRotation;
      const camera = cameraForProject(project);
      cameraRef.current = camera;
      onCameraChangeRef.current?.(camera);
      renderedRef.current = null;
      if (canvasRef.current) canvasRef.current.style.transform = 'none';
    } else if (lastArtboardRotationRef.current !== project.artboardRotation) {
      lastArtboardRotationRef.current = project.artboardRotation;
      const delta = project.artboardRotation - cameraRef.current.rotation;
      if (Math.abs(delta) > 1e-4) {
        const nextCamera = rotateBy(cameraRef.current, delta);
        cameraRef.current = nextCamera;
        onCameraChangeRef.current?.(nextCamera);
      }
    }

    const background =
      project.artboardBackgroundEnabled && project.artboardBackground
        ? cssColor(project.artboardBackground)
        : null;

    postRef.current({
      type: 'project',
      layers: project.layers,
      baseZoom: project.baseZoom,
    } satisfies MainMessage);
    postRef.current({
      type: 'view',
      showTiles: project.settings.showTileBackground,
      tileOpacity: project.settings.tileOpacity,
      background,
      area: showArea ? (project.boundingBox ?? null) : null,
      source: OSM_STANDARD,
    } satisfies MainMessage);
    requestDraw();
  }, [project, projectSession, requestDraw, showArea]);

  useEffect(() => {
    if (!mapApiRef) return;
    mapApiRef.current = {
      flyTo(target) {
        const camera = cameraRef.current ?? (projectRef.current ? cameraForProject(projectRef.current) : null);
        const viewport = viewportRef.current;
        if (!camera) return;
        if ('minLat' in target) {
          if (viewport.width > 0) updateCamera(fitBounds(camera, target, viewport, 48));
        } else {
          updateCamera({ ...camera, centerLat: target.lat, centerLon: target.lon, zoom: target.zoom });
        }
      },
      viewBounds() {
        const camera = cameraRef.current;
        const viewport = viewportRef.current;
        if (!camera || viewport.width <= 0 || viewport.height <= 0) return null;
        const projection = projectionOf(camera, viewport);
        const corners = [
          fromScreen(projection, 0, 0),
          fromScreen(projection, viewport.width, 0),
          fromScreen(projection, viewport.width, viewport.height),
          fromScreen(projection, 0, viewport.height),
        ];
        const lats = corners.map((corner) => corner.lat);
        const lons = corners.map((corner) => corner.lon);
        return {
          area: { minLat: Math.min(...lats), minLon: Math.min(...lons), maxLat: Math.max(...lats), maxLon: Math.max(...lons) },
          zoom: camera.zoom,
        };
      },
      cancelDraw() {
        cancelDrawRef.current();
      },
      drawArea() {
        cancelDrawRef.current();
        return new Promise<BoundingBox | null>((resolve) => {
          drawModeRef.current = { resolve };
          hostRef.current?.classList.add('drawing');
        });
      },
    };
    return () => {
      mapApiRef.current = null;
      cancelDrawRef.current();
    };
  }, [mapApiRef, updateCamera]);

  useEffect(() => {
    if (!exporterRef) return;
    const pendingExports = exportsRef.current;
    exporterRef.current = (exported, options) =>
      new Promise<string>((resolve, reject) => {
        exportIdRef.current += 1;
        const id = exportIdRef.current;
        pendingExports.set(id, { resolve, reject });
        postRef.current({ type: 'exportSvg', id, project: exported, options } satisfies MainMessage);
      });
    return () => {
      exporterRef.current = null;
      for (const pending of pendingExports.values()) pending.reject(new Error('The map was closed.'));
      pendingExports.clear();
    };
  }, [exporterRef]);

  // Send font files to the worker. Each send carries copies, so the page keeps its own bytes.
  useEffect(() => {
    const copies = fonts.map((font) => ({ family: font.family, style: font.style, data: font.data.slice(0) }));
    postRef.current(
      { type: 'fonts', fonts: copies } satisfies MainMessage,
      copies.map((font) => font.data),
    );
  }, [fonts]);

  const zoomBy = (delta: number) => {
    const camera = cameraRef.current;
    const viewport = viewportRef.current;
    if (!camera || viewport.width <= 0) return;
    updateCamera(
      zoomAround(camera, camera.zoom + delta, {
        x: viewport.width / 2,
        y: viewport.height / 2,
      }, viewport),
    );
  };

  const fitProject = () => {
    const camera = cameraRef.current;
    const bounds = projectRef.current?.boundingBox;
    const viewport = viewportRef.current;
    if (!camera || !bounds || viewport.width <= 0) return;
    updateCamera(fitBounds(camera, bounds, viewport, 32));
  };

  const resetNorth = () => {
    const camera = cameraRef.current;
    if (camera) updateCamera(rotateBy(camera, -camera.rotation));
  };

  const showTiles = project?.settings.showTileBackground ?? false;
  const debug = isDebug();

  return (
    <div className="map-frame">
      <div
        className="map-host"
        ref={hostRef}
        role="region"
        aria-label="Map"
        aria-description="Arrow keys move the map, plus and minus zoom, shift with left or right arrow turns it, zero points north."
        tabIndex={0}
      />
      {/* The numbers behind the map are for developers: shown with ?debug, kept readable by tests. */}
      {debug ? (
        <div className="map-hud">
          {project && status ? (
            <>
              <span data-testid="map-status">
                Z {status.zoom.toFixed(2)} · {Math.round(status.rotation)}°
              </span>
              <span className="map-perf">
                {status.featureCount.toLocaleString()} features · {status.labelCount.toLocaleString()} labels ·{' '}
                {status.renderMs.toFixed(0)} ms{status.labelMs > 0 ? ` · labels ${status.labelMs.toFixed(0)} ms` : ''}
                {status.missingTiles > 0 ? ` · ${status.missingTiles} tiles loading` : ''}
              </span>
            </>
          ) : (
            <span>{project ? 'Preparing map…' : 'No project open'}</span>
          )}
        </div>
      ) : (
        project &&
        status && (
          <span className="sr-only" data-testid="map-status">
            Z {status.zoom.toFixed(2)} · {Math.round(status.rotation)}°
          </span>
        )
      )}
      <div className="map-controls" role="group" aria-label="Map controls">
        <button type="button" className="chrome-btn" onClick={resetNorth} title="Reset north" aria-label="Reset north">
          <Icon name="navigation" size={14} />
        </button>
        <button
          type="button"
          className="chrome-btn"
          onClick={fitProject}
          title={project?.boundingBox ? 'Fit project' : 'Fit project (download an area first)'}
          aria-label="Fit project"
          disabled={!project?.boundingBox}
        >
          <Icon name="maximize" size={14} />
        </button>
        <button type="button" className="chrome-btn" onClick={() => zoomBy(-1)} title="Zoom out" aria-label="Zoom out">
          <Icon name="minus" size={14} />
        </button>
        <span className="map-zoom-value" role="img" aria-label={status ? `Zoom ${status.zoom.toFixed(1)}` : 'Zoom'}>
          {status ? formatZoom(status.zoom) : '–'}
        </span>
        <button type="button" className="chrome-btn" onClick={() => zoomBy(1)} title="Zoom in" aria-label="Zoom in">
          <Icon name="plus" size={14} />
        </button>
      </div>
      {drawRect && (
        <div
          className="draw-rect"
          data-testid="draw-rect"
          style={{
            left: Math.min(drawRect.x0, drawRect.x1),
            top: Math.min(drawRect.y0, drawRect.y1),
            width: Math.abs(drawRect.x1 - drawRect.x0),
            height: Math.abs(drawRect.y1 - drawRect.y0),
          }}
        />
      )}
      {showTiles && <p className="map-attribution">© OpenStreetMap contributors</p>}
      {project?.showNorthArrow && (
        <div
          className={`north-arrow north-arrow-${project.northArrowPosition}`}
          data-testid="north-arrow"
          title="North arrow"
          style={{ transform: `rotate(${-(status?.rotation ?? 0)}deg)` }}
        >
          <span>N</span>
          <svg viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
            <path d="M8 2L12.5 13L8 10.5L3.5 13L8 2Z" fill="currentColor" />
          </svg>
        </div>
      )}
      {error && (
        <p className="map-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
