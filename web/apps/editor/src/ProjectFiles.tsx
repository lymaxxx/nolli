import {
  addProjectLayer,
  applyColorScheme,
  applyDocumentEdit,
  applyFetchedLayer,
  applyTextStyleToLabel,
  captureColorScheme,
  duplicateScheme,
  renameScheme,
  setSchemeColor,
  updateSchemeFromProject,
  captureTextStyleFromLabel,
  createDocumentHistory,
  createEmptyProject,
  fetchLayerCounts,
  fetchLayerData,
  fontsUsed,
  fromScreen,
  hasManualEdits,
  LAYER_CATEGORIES,
  loadProject,
  markDocumentSaved,
  moveProjectLayer,
  projectionOf,
  redoDocument,
  removeProjectLayer,
  serializeProject,
  setProjectArea,
  toScreen,
  syncSubLabelStyles,
  undoDocument,
  updateProjectLayer,
  type BoundingBox,
  type CameraPose,
  type CodableColor,
  type DocumentHistory,
  type FontRequest,
  type GeocodeResult,
  type LayerKind,
  type LayerLabelFit,
  type LayerSnapshot,
  type MapColorScheme,
  type ProjectSnapshot,
} from '@nolli/core';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  canReadInstalledFonts,
  deleteSavedFont,
  fontKey,
  installedFontsAllowed,
  loadSavedFonts,
  readInstalledFonts,
  saveFont,
  type FontEntry,
} from './fontStore';
import { AreaInspector, IDLE_PROGRESS, NO_COUNTS, type AreaCounts, type FetchProgress } from './area/AreaInspector';
import { MapCanvas, type MapApi, type SvgExporter } from './map/MapCanvas';
import {
  openProjectFile,
  saveProjectFile,
  type OpenedProjectFile,
  type SavedProjectFile,
} from './platform';
import { summarizeProject } from './projectSummary';
import type { ColorLibraryActions } from './style/ColorWell';
import { LayersPanel } from './style/LayersPanel';
import { ExportDialog, type ExportTab } from './export/ExportDialog';
import { Titlebar } from './chrome/Titlebar';
import { Toolbar, type Phase } from './chrome/Toolbar';
import { usePlaceSearch } from './area/usePlaceSearch';
import { Icon } from './style/Icon';
import { StyleInspector } from './style/StyleInspector';
import type { SchemeActions } from './style/SchemesSection';
import { SamplePreview } from './map/SamplePreview';
import { SignInspector } from './signs/SignInspector';
import { SignPreview } from './signs/SignPreview';
import { SignMarkers } from './signs/SignMarkers';
import { SignsPanel } from './signs/SignsPanel';
import { createSign, duplicateSign, removeSignField, signsOf, updateSign } from './signs/signModel';
import { TextSpike } from './TextSpike';
import { useTheme } from './theme';

interface Notice {
  kind: 'ok' | 'error';
  text: string;
  /** A button shown after the text, such as Undo. */
  action?: { label: string; run: () => void };
}

/** A project that was closed (or replaced) and can still be brought back. */
interface ClosedDocument {
  history: DocumentHistory;
  file: SavedProjectFile;
}

function describeError(error: unknown): string {
  if (error instanceof SyntaxError) return 'This file is not valid JSON.';
  if (error instanceof Error && error.name === 'ZodError') {
    return 'This file does not match the Nolli project format.';
  }
  return error instanceof Error ? error.message : String(error);
}

export function ProjectFiles() {
  const [history, setHistory] = useState<DocumentHistory | null>(null);
  const [projectSession, setProjectSession] = useState(0);
  const [selectedLayerId, setSelectedLayerId] = useState<string | null>(null);
  const [panelsHidden, setPanelsHidden] = useState(false);
  const [file, setFile] = useState<SavedProjectFile>();
  const [notice, setNotice] = useState<Notice>();
  const [busy, setBusy] = useState(false);
  const [showSpike, setShowSpike] = useState(false);
  const [showPreview, setShowPreview] = useState(false);
  const closePreview = useCallback(() => setShowPreview(false), []);
  const [liveCamera, setLiveCamera] = useState<CameraPose | null>(null);
  const [labelFits, setLabelFits] = useState<Record<string, LayerLabelFit>>({});
  const cameraRef = useRef<CameraPose | null>(null);
  const [fontEntries, setFontEntries] = useState<FontEntry[]>([]);
  const [phase, setPhase] = useState<Phase>('style');
  const [exportOpen, setExportOpen] = useState(false);
  const [exportTab, setExportTab] = useState<ExportTab>('area');
  const [exportPreselect, setExportPreselect] = useState<string[] | undefined>(undefined);
  const [selectedSignId, setSelectedSignId] = useState<string | null>(null);
  const [placingSign, setPlacingSign] = useState(false);
  const [drawing, setDrawing] = useState(false);
  const drawToken = useRef(0);
  const placeSearch = usePlaceSearch();
  const fetchKindsRef = useRef<LayerKind[]>([]);
  const exportButtonRef = useRef<HTMLButtonElement>(null);
  const closedRef = useRef<ClosedDocument | null>(null);
  const reopenClosedRef = useRef<() => void>(() => {});
  const [fetchProgress, setFetchProgress] = useState<FetchProgress>(IDLE_PROGRESS);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const [countResult, setCountResult] = useState<{ key: string; failed: boolean; counts: AreaCounts['counts'] }>();
  const mapApiRef = useRef<MapApi | null>(null);
  const { preference: themePreference, set: setTheme } = useTheme();
  const exporterRef = useRef<SvgExporter | null>(null);

  const project = history?.present ?? null;
  const historyRef = useRef(history);
  const fileRef = useRef(file);
  useEffect(() => {
    historyRef.current = history;
    fileRef.current = file;
  });
  const requests = useMemo<FontRequest[]>(
    () => (project ? fontsUsed(project.layers) : []),
    [project],
  );

  const handleCameraChange = useCallback((camera: CameraPose) => {
    cameraRef.current = camera;
    setLiveCamera(camera);
  }, []);

  /** Adds or replaces font entries; a later entry for the same face wins. */
  const addFonts = useCallback((added: FontEntry[]) => {
    setFontEntries((current) => {
      const byKey = new Map(
        current.map((entry) => [fontKey(entry.family, entry.style), entry]),
      );
      for (const entry of added) byKey.set(fontKey(entry.family, entry.style), entry);
      return [...byKey.values()];
    });
  }, []);

  useEffect(() => {
    void loadSavedFonts().then(addFonts);
  }, [addFonts]);

  const findInstalledFonts = useCallback(async () => {
    setBusy(true);
    try {
      const found = await readInstalledFonts(requests);
      addFonts(found);
      setNotice({
        kind: found.length > 0 ? 'ok' : 'error',
        text:
          found.length > 0
            ? `Found ${found.length} installed font file${found.length === 1 ? '' : 's'}.`
            : "None of this project's fonts are installed on this computer.",
      });
    } catch (error) {
      setNotice({
        kind: 'error',
        text: `Installed fonts could not be read: ${describeError(error)}`,
      });
    } finally {
      setBusy(false);
    }
  }, [addFonts, requests]);

  useEffect(() => {
    if (requests.length === 0 || !canReadInstalledFonts()) return;
    let cancelled = false;
    void installedFontsAllowed().then((allowed) => {
      if (allowed && !cancelled) {
        void readInstalledFonts(requests).then((found) => !cancelled && addFonts(found));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [requests, addFonts]);

  const chooseFontFile = useCallback(
    async (request: FontRequest, chosen: File) => {
      const entry: FontEntry = {
        family: request.family,
        style: request.style,
        source: 'file',
        data: await chosen.arrayBuffer(),
      };
      addFonts([entry]);
      await saveFont(entry);
    },
    [addFonts],
  );

  const removeFontFile = useCallback(async (entry: FontEntry) => {
    setFontEntries((current) => current.filter((candidate) => candidate !== entry));
    await deleteSavedFont(entry.family, entry.style);
  }, []);

  /** Puts the current project aside so it can be brought back, and says so. Returns the notice text. */
  const setAsideCurrent = useCallback((): string | undefined => {
    const current = historyRef.current;
    const currentFile = fileRef.current;
    if (!current || !currentFile) {
      closedRef.current = null;
      return undefined;
    }
    closedRef.current = { history: current, file: currentFile };
    return `Closed ${currentFile.name}`;
  }, []);

  const loadFile = useCallback(async (next: OpenedProjectFile) => {
    const loaded = loadProject(next.content);
    // Opening over unsaved work must not lose it: keep the old document so it can be reopened.
    const replaced = historyRef.current?.isDirty ? setAsideCurrent() : undefined;
    if (!replaced) closedRef.current = null;
    cameraRef.current = null;
    setLiveCamera(null);
    setLabelFits({});
    const nextHistory = createDocumentHistory(loaded);
    setHistory(nextHistory);
    setProjectSession((s) => s + 1);
    // Land on the Map row in Style: base zoom is the first thing to check after opening.
    setSelectedLayerId(null);
    setPhase('style');
    setSelectedSignId(null);
    setPlacingSign(false);
    setFile({ name: next.name, path: next.path, handle: next.handle });
    setNotice({
      kind: 'ok',
      text: replaced ? `Opened ${next.name}. ${replaced}.` : `Opened ${next.name}.`,
      action: replaced ? { label: 'Reopen', run: () => reopenClosedRef.current() } : undefined,
    });
  }, [setAsideCurrent]);

  useEffect(() => {
    const desktop = window.nolliDesktop;
    if (!desktop) return;
    desktop.ready();
    return desktop.onOpenProject((event) => {
      if ('error' in event) {
        setNotice({ kind: 'error', text: event.error });
        return;
      }
      void loadFile(event.file).catch((error: unknown) => {
        setNotice({ kind: 'error', text: describeError(error) });
      });
    });
  }, [loadFile]);

  const editProject = useCallback(
    (updater: (p: ProjectSnapshot) => ProjectSnapshot, coalesceKey?: string) => {
      setHistory((current) =>
        current ? applyDocumentEdit(current, updater, { coalesceKey }) : current,
      );
    },
    [],
  );

  const editLayer = useCallback(
    (
      layerId: string,
      updater: (l: LayerSnapshot) => LayerSnapshot,
      coalesceKey?: string,
    ) => {
      editProject((p) => updateProjectLayer(p, layerId, updater), coalesceKey);
    },
    [editProject],
  );

  const handleUndo = useCallback(() => {
    setHistory((current) => (current ? undoDocument(current) : current));
  }, []);

  const handleRedo = useCallback(() => {
    setHistory((current) => (current ? redoDocument(current) : current));
  }, []);

  /** Brings back the project that was closed last, putting aside whatever is open now. */
  const reopenClosed = useCallback(() => {
    const doc = closedRef.current;
    if (!doc) return;
    const aside = historyRef.current?.isDirty ? setAsideCurrent() : undefined;
    if (!aside) closedRef.current = null;
    cameraRef.current = null;
    setLiveCamera(null);
    setLabelFits({});
    setHistory(doc.history);
    setProjectSession((session) => session + 1);
    setSelectedLayerId(null);
    setPhase('style');
    setSelectedSignId(null);
    setPlacingSign(false);
    setFile(doc.file);
    setNotice({
      kind: 'ok',
      text: aside ? `Reopened ${doc.file.name}. ${aside}.` : `Reopened ${doc.file.name}.`,
      action: aside ? { label: 'Reopen', run: () => reopenClosedRef.current() } : undefined,
    });
  }, [setAsideCurrent]);
  useEffect(() => {
    reopenClosedRef.current = reopenClosed;
  }, [reopenClosed]);

  /** Closes the open project at once; it stays in memory so it can be reopened until the next close. */
  const closeProject = useCallback(() => {
    const closed = setAsideCurrent();
    setHistory(null);
    setFile(undefined);
    setSelectedLayerId(null);
    setSelectedSignId(null);
    setPlacingSign(false);
    setLabelFits({});
    setLiveCamera(null);
    cameraRef.current = null;
    setExportOpen(false);
    // With nothing open, the Signs and Area panels have nothing to show, so go back to the plain start.
    setPhase('style');
    setFetchProgress(IDLE_PROGRESS);
    setProjectSession((session) => session + 1);
    setNotice(
      closed ? { kind: 'ok', text: closed, action: { label: 'Reopen', run: () => reopenClosedRef.current() } } : undefined,
    );
  }, [setAsideCurrent]);

  /** Starts a project with no layers and no area, looking at what the map shows now. */
  const newProject = useCallback(() => {
    const closed = setAsideCurrent();
    const camera = cameraRef.current;
    const nextHistory = createDocumentHistory(
      createEmptyProject(
        camera ? { lat: camera.centerLat, lon: camera.centerLon, zoom: camera.zoom } : undefined,
      ),
    );
    cameraRef.current = null;
    setLiveCamera(null);
    setLabelFits({});
    setHistory(nextHistory);
    setProjectSession((session) => session + 1);
    setSelectedLayerId(null);
    setSelectedSignId(null);
    setPlacingSign(false);
    setFile({ name: 'Untitled.nolli' });
    setFetchProgress(IDLE_PROGRESS);
    setPhase('area');
    setNotice(
      closed ? { kind: 'ok', text: closed, action: { label: 'Reopen', run: () => reopenClosedRef.current() } } : undefined,
    );
  }, [setAsideCurrent]);

  const setArea = useCallback(
    (area: BoundingBox, viewZoom: number) => {
      editProject((p) => setProjectArea(p, area, viewZoom));
    },
    [editProject],
  );

  // How much of each kind is in the area, asked once the area settles. Until the answer for
  // the current area arrives, the status reads as counting, so old numbers are never shown.
  // A failed count stays failed until the area changes, so a busy server is not hammered.
  const area = project?.boundingBox;
  const endpoint = project?.settings.overpassEndpoint;
  const areaKey = area ? `${area.minLat},${area.minLon},${area.maxLat},${area.maxLon}` : undefined;
  useEffect(() => {
    if (!areaKey || !area || !endpoint || phase !== 'area') return;
    if (countResult?.key === areaKey) return;
    const controller = new AbortController();
    const timer = setTimeout(() => {
      fetchLayerCounts(
        LAYER_CATEGORIES.flatMap((category) => category.kinds),
        area,
        { endpoint, signal: controller.signal, fetchImpl: (url, init) => fetch(url, init as RequestInit) },
      ).then(
        (counts) => setCountResult({ key: areaKey, failed: false, counts }),
        () => {
          if (!controller.signal.aborted) setCountResult({ key: areaKey, failed: true, counts: {} });
        },
      );
    }, 600);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
    // `area` is read through `areaKey`, which changes whenever it does.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [areaKey, endpoint, phase, countResult]);
  const areaCounts: AreaCounts = !areaKey
    ? NO_COUNTS
    : countResult?.key !== areaKey
      ? { status: 'counting', counts: {} }
      : { status: countResult.failed ? 'failed' : 'ready', counts: countResult.counts };

  const cancelFetch = useCallback(() => fetchAbortRef.current?.abort(), []);

  /** Downloads the chosen layers one at a time, so a slow or failing one does not hold up the rest. */
  const startFetch = useCallback(
    async (kinds: LayerKind[]) => {
      const area = project?.boundingBox;
      if (!project || !area || kinds.length === 0) return;
      const wasEmpty = project.layers.length === 0;
      const endpoint = project.settings.overpassEndpoint;
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const errors: FetchProgress['errors'] = {};
      // Downloading again replaces what it fetches, hand edits included. That is one undo step
      // per layer, so keep count and offer to undo them all.
      const applied: LayerKind[] = [];
      setNotice(undefined);
      setFetchProgress({ ...IDLE_PROGRESS, running: true, total: kinds.length });

      for (const [index, kind] of kinds.entries()) {
        if (controller.signal.aborted) break;
        setFetchProgress((current) => ({ ...current, current: kind, done: index, errors: { ...errors } }));
        try {
          const data =
            kind === 'background'
              ? null
              : await fetchLayerData(kind, area, {
                  endpoint,
                  signal: controller.signal,
                  fetchImpl: (url, init) => fetch(url, init as RequestInit),
                });
          editProject((p) => applyFetchedLayer(p, kind, data, area));
          applied.push(kind);
        } catch (error) {
          if (controller.signal.aborted) break;
          errors[kind] = error instanceof Error ? error.message : String(error);
        }
      }

      const cancelled = controller.signal.aborted;
      fetchAbortRef.current = null;
      setFetchProgress({
        running: false,
        done: kinds.length,
        total: kinds.length,
        errors,
        finished: true,
        cancelled,
      });
      const replacedNames = project.layers
        .filter((layer) => applied.includes(layer.kind) && hasManualEdits(layer))
        .map((layer) => layer.name);
      if (replacedNames.length > 0) {
        setNotice({
          kind: 'ok',
          text: `Replaced hand edits on ${replacedNames.join(', ')}`,
          action: {
            label: 'Undo',
            run: () => {
              setHistory((current) => {
                let next = current;
                for (let i = 0; i < applied.length && next; i++) next = undoDocument(next);
                return next;
              });
              setNotice({ kind: 'ok', text: 'Undid the download.' });
            },
          },
        });
      }
      // The first successful download of a new project goes straight to designing it.
      if (wasEmpty && !cancelled && Object.keys(errors).length < kinds.length) {
        setPhase('style');
        setSelectedLayerId((current) => current ?? null);
      }
    },
    [editProject, project],
  );

  const openProject = useCallback(async () => {
    setBusy(true);
    try {
      const next = await openProjectFile();
      if (next) await loadFile(next);
    } catch (error) {
      setNotice({ kind: 'error', text: describeError(error) });
    } finally {
      setBusy(false);
    }
  }, [loadFile]);

  const saveProject = useCallback(async () => {
    if (!project || !file) return;
    setBusy(true);
    try {
      const camera = cameraRef.current;
      const snapshot: ProjectSnapshot = camera
        ? {
            ...project,
            cameraLat: camera.centerLat,
            cameraLon: camera.centerLon,
            cameraZoom: camera.zoom,
            artboardRotation: camera.rotation,
          }
        : project;
      const saved = await saveProjectFile(serializeProject(snapshot), {
        name: file.name,
        path: file.path,
        handle: file.handle,
      });
      if (saved) {
        setFile({ ...file, ...saved });
        setHistory((current) => (current ? markDocumentSaved(current, snapshot) : current));
        setNotice({ kind: 'ok', text: `Saved ${saved.name}.` });
      }
    } catch (error) {
      setNotice({ kind: 'error', text: describeError(error) });
    } finally {
      setBusy(false);
    }
  }, [file, project]);

  // Global keyboard shortcuts (Undo, Redo, Save, Escape -> Map)
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      const isEditingInput =
        target instanceof HTMLInputElement ||
        target instanceof HTMLTextAreaElement ||
        target instanceof HTMLSelectElement ||
        Boolean(target?.isContentEditable);

      if (event.key === 'Escape' && !isEditingInput) {
        setSelectedLayerId(null);
        return;
      }

      const mod = event.metaKey || event.ctrlKey;
      if (!mod) return;

      if (event.key.toLowerCase() === 'z' && !isEditingInput) {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
      } else if (event.key.toLowerCase() === 'y' && !isEditingInput) {
        event.preventDefault();
        handleRedo();
      } else if (event.key.toLowerCase() === 's') {
        event.preventDefault();
        void saveProject();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleUndo, saveProject]);

  const colorLibrary = useMemo<ColorLibraryActions>(
    () => ({
      swatches: project?.colorSwatches ?? [],
      schemes: project?.colorSchemes ?? [],
      onAddSwatch: (color: CodableColor) => {
        editProject((p) => ({
          ...p,
          colorSwatches: [...(p.colorSwatches ?? []), { ...color }],
        }));
      },
      onRemoveSwatch: (index: number) => {
        editProject((p) => ({
          ...p,
          colorSwatches: (p.colorSwatches ?? []).filter((_, idx) => idx !== index),
        }));
      },
      onSaveScheme: (name: string) => {
        editProject((p) => {
          const scheme = captureColorScheme(
            p,
            name,
            `00000000-0000-4000-8000-${Date.now().toString(16).padStart(12, '0').slice(-12)}`,
          );
          return {
            ...p,
            colorSchemes: [...(p.colorSchemes ?? []), scheme],
          };
        });
      },
      onApplyScheme: (scheme: MapColorScheme) => {
        editProject((p) => applyColorScheme(p, scheme));
        setNotice({
          kind: 'ok',
          text: `Applied ${scheme.name}.`,
          action: { label: 'Undo', run: handleUndo },
        });
      },
      onDeleteScheme: (id: string) => {
        const name = project?.colorSchemes?.find((scheme) => scheme.id === id)?.name ?? 'scheme';
        editProject((p) => ({
          ...p,
          colorSchemes: (p.colorSchemes ?? []).filter((scheme) => scheme.id !== id),
        }));
        setNotice({
          kind: 'ok',
          text: `Deleted ${name}.`,
          action: { label: 'Undo', run: handleUndo },
        });
      },
    }),
    [editProject, handleUndo, project?.colorSchemes, project?.colorSwatches],
  );

  const schemeActions = useMemo<SchemeActions>(
    () => ({
      onSave: colorLibrary.onSaveScheme,
      onApply: colorLibrary.onApplyScheme,
      onDelete: (scheme) => colorLibrary.onDeleteScheme(scheme.id),
      onUpdateFromMap: (scheme) => {
        editProject((p) => updateSchemeFromProject(p, scheme.id));
        setNotice({
          kind: 'ok',
          text: `Updated ${scheme.name} from the map.`,
          action: { label: 'Undo', run: handleUndo },
        });
      },
      onDuplicate: (scheme) => {
        editProject((p) => duplicateScheme(p, scheme.id, crypto.randomUUID()));
      },
      onRename: (scheme, name) => editProject((p) => renameScheme(p, scheme.id, name)),
      onSetColor: (scheme, key, color) =>
        editProject((p) => setSchemeColor(p, scheme.id, key, color), `scheme:${scheme.id}:${key}`),
    }),
    [colorLibrary, editProject, handleUndo],
  );

  const handleSaveTextStyle = useCallback(
    (layerId: string, name: string) => {
      editProject((p) => {
        const layer = p.layers.find((l) => l.id === layerId);
        if (!layer) return p;
        const preset = captureTextStyleFromLabel(name, layer.labelStyle);
        return {
          ...p,
          textStyles: [...p.textStyles, preset],
          layers: p.layers.map((l) =>
            l.id === layerId
              ? syncSubLabelStyles({
                  ...l,
                  labelStyle: applyTextStyleToLabel(l.labelStyle, preset),
                })
              : l,
          ),
        };
      });
    },
    [editProject],
  );

  const handleDeleteTextStyle = useCallback(
    (id: string) => {
      editProject((p) => ({
        ...p,
        textStyles: p.textStyles.filter((ts) => ts.id !== id),
      }));
    },
    [editProject],
  );

  const roadFeatures = useMemo(() => {
    const roads = project?.layers.find((layer) => layer.kind === 'roads');
    return roads ? roads.lineFeatures.length + roads.polygonFeatures.length + roads.pointFeatures.length : undefined;
  }, [project]);
  const summary = useMemo(() => (project ? summarizeProject(project) : null), [project]);
  const canUndo = (history?.undoStack.length ?? 0) > 0;
  const canRedo = (history?.redoStack.length ?? 0) > 0;
  const isDirty = history?.isDirty ?? false;

  const signs = useMemo(() => (project ? signsOf(project) : []), [project]);
  const placing = placingSign && phase === 'signs';
  const selectedSign = signs.find((sign) => sign.id === selectedSignId) ?? null;

  const changePhase = useCallback((next: Phase) => {
    setPhase(next);
    if (next !== 'signs') setPlacingSign(false);
  }, []);

  useEffect(() => {
    if (!placing) return;
    const onEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPlacingSign(false);
    };
    window.addEventListener('keydown', onEscape);
    return () => window.removeEventListener('keydown', onEscape);
  }, [placing]);

  /** A click on the map while placing: a new sign, facing the way the map is turned. */
  const placeSign = useCallback(
    (spot: { lat: number; lon: number }) => {
      const id = crypto.randomUUID();
      const facing = cameraRef.current?.rotation ?? 0;
      editProject((p) => ({ ...p, signOutputs: [...signsOf(p), createSign(p, id, spot, facing)] }));
      setSelectedSignId(id);
      setPlacingSign(false);
    },
    [editProject],
  );

  const deleteSign = useCallback(
    (id: string) => {
      const current = historyRef.current?.present;
      const sign = current ? signsOf(current).find((s) => s.id === id) : undefined;
      if (!sign) return;
      editProject((p) => ({ ...p, signOutputs: signsOf(p).filter((s) => s.id !== id) }));
      setSelectedSignId((selected) => (selected === id ? null : selected));
      setNotice({ kind: 'ok', text: `Deleted ${sign.name}`, action: { label: 'Undo', run: handleUndo } });
    },
    [editProject, handleUndo],
  );

  const copySign = useCallback(
    (id: string) => {
      const current = historyRef.current?.present;
      const sign = current ? signsOf(current).find((s) => s.id === id) : undefined;
      if (!sign) return;
      // Nudge the copy 24 screen pixels down and right so it does not sit on the original.
      const camera = cameraRef.current;
      let offset = { lat: -0.0001, lon: 0.0001 };
      if (camera) {
        const projection = projectionOf(camera, { width: 1000, height: 1000 });
        const at = toScreen(projection, sign.lat, sign.lon);
        const moved = fromScreen(projection, at.x + 24, at.y + 24);
        offset = { lat: moved.lat - sign.lat, lon: moved.lon - sign.lon };
      }
      const copy = duplicateSign(sign, crypto.randomUUID(), offset);
      editProject((p) => ({ ...p, signOutputs: [...signsOf(p), copy] }));
      setSelectedSignId(copy.id);
    },
    [editProject],
  );

  const removeField = useCallback(
    (name: string) => {
      editProject((p) => removeSignField(p, name));
      setNotice({ kind: 'ok', text: `Removed field ${name}`, action: { label: 'Undo', run: handleUndo } });
    },
    [editProject, handleUndo],
  );

  const goToPlace = useCallback(
    (place: GeocodeResult) => {
      mapApiRef.current?.flyTo(place.boundingBox ?? { lat: place.lat, lon: place.lon, zoom: 16 });
      placeSearch.choose(place);
    },
    [placeSearch],
  );

  /** The toolbar's Area tool: drag a rectangle on the map to set the area. */
  const startDrawingArea = useCallback(async () => {
    const api = mapApiRef.current;
    if (!api || !project) return;
    setPhase('area');
    drawToken.current += 1;
    const token = drawToken.current;
    setDrawing(true);
    const drawn = await api.drawArea();
    // Starting another drawing cancels this one; only the latest owns the tool state.
    if (token === drawToken.current) setDrawing(false);
    const view = api.viewBounds();
    if (drawn && view) setArea(drawn, view.zoom);
  }, [project, setArea]);

  const stopDrawingArea = useCallback(() => mapApiRef.current?.cancelDraw(), []);

  /** The toolbar's Fetch data. It only downloads from the Area phase, where the layers can be seen. */
  const fetchFromToolbar = useCallback(() => {
    if (!project) return;
    if (phase !== 'area' || panelsHidden || !project.boundingBox) {
      setPhase('area');
      setPanelsHidden(false);
      setNotice({
        kind: 'ok',
        text: project.boundingBox
          ? 'Check the layers to download, then choose Fetch data.'
          : 'Choose an area first, then choose Fetch data.',
      });
      return;
    }
    const kinds = fetchKindsRef.current;
    if (kinds.length === 0) {
      setNotice({ kind: 'error', text: 'Choose at least one layer to download.' });
      return;
    }
    void startFetch(kinds);
  }, [panelsHidden, phase, project, startFetch]);

  const closeExport = useCallback(() => {
    setExportOpen(false);
    setExportPreselect(undefined);
    // Return focus to the button that opened the sheet, once it is out of the way.
    requestAnimationFrame(() => exportButtonRef.current?.focus());
  }, []);

  return (
    <div className="app-shell" inert={exportOpen}>
      <Titlebar
        fileName={file?.name}
        fileTitle={file?.path ?? file?.name}
        hasProject={!!project}
        isDirty={isDirty}
        onNewProject={newProject}
        onCloseProject={closeProject}
        theme={themePreference}
        onThemeChange={setTheme}
        showTextSample={showSpike}
        onShowTextSampleChange={setShowSpike}
      />

      <Toolbar
        hasProject={!!project}
        busy={busy}
        canUndo={canUndo}
        canRedo={canRedo}
        onUndo={handleUndo}
        onRedo={handleRedo}
        panelsHidden={panelsHidden}
        onTogglePanels={() => setPanelsHidden((current) => !current)}
        showPreview={showPreview}
        onTogglePreview={() => setShowPreview((current) => !current)}
        placeSearch={placeSearch}
        onGoToPlace={goToPlace}
        fetching={fetchProgress.running}
        hasData={(project?.layers.length ?? 0) > 0}
        onFetch={fetchFromToolbar}
        phase={phase}
        onPhaseChange={changePhase}
        drawing={drawing}
        onSelectTool={stopDrawingArea}
        onAreaTool={() => void startDrawingArea()}
        onNewProject={newProject}
        onOpenProject={() => void openProject()}
        onSaveProject={() => void saveProject()}
        onCloseProject={closeProject}
        onExport={() => {
          // The Signs phase opens on Signs; elsewhere the last tab used this session.
          setExportTab(phase === 'signs' && signs.length > 0 ? 'signs' : 'area');
          setExportPreselect(undefined);
          setExportOpen(true);
        }}
        exportButtonRef={exportButtonRef}
      />

      {/* Main 3-column workspace */}
      <main className={`workspace${panelsHidden ? ' panels-hidden' : ''}`}>
        {!panelsHidden && phase === 'signs' && (
          <SignsPanel
            signs={signs}
            selectedId={selectedSignId}
            placing={placing}
            onSelect={setSelectedSignId}
            onTogglePlacing={() => {
              setPlacingSign((current) => !current);
              mapApiRef.current?.cancelDraw();
            }}
            onDuplicate={copySign}
            onDelete={deleteSign}
            onExportSigns={() => {
              setExportTab('signs');
              setExportPreselect(selectedSignId ? [selectedSignId] : undefined);
              setExportOpen(true);
            }}
          />
        )}
        {!panelsHidden && phase !== 'signs' && (
          <LayersPanel
            project={project}
            selectedLayerId={selectedLayerId}
            onSelectLayer={setSelectedLayerId}
            onToggleLayerVisible={(layerId) =>
              editLayer(layerId, (l) => ({ ...l, isVisible: !l.isVisible }))
            }
            onRenameLayer={(layerId, name) => editLayer(layerId, (l) => ({ ...l, name }))}
            onAddLayer={(kind: LayerKind) => {
              let createdId: string | null = null;
              editProject((p) => {
                const { project: next, layer } = addProjectLayer(p, kind);
                createdId = layer.id;
                return next;
              });
              if (createdId) setSelectedLayerId(createdId);
            }}
            onRemoveLayer={(layerId) => {
              editProject((p) => removeProjectLayer(p, layerId));
              if (selectedLayerId === layerId) setSelectedLayerId(null);
            }}
            onMoveLayer={(fromIndex, toIndex) => {
              editProject((p) => moveProjectLayer(p, fromIndex, toIndex));
            }}
            labelFits={labelFits}
            fontRequests={requests}
            fontEntries={fontEntries}
            fontsBusy={busy}
            onFindInstalledFonts={() => void findInstalledFonts()}
            onChooseFontFile={(request, chosen) => void chooseFontFile(request, chosen)}
            onRemoveFontFile={(entry) => void removeFontFile(entry)}
            schemeActions={schemeActions}
            onDeleteTextStyle={handleDeleteTextStyle}
          />
        )}

        <div className="workspace-map">
          <MapCanvas
            project={project}
            projectSession={projectSession}
            fonts={fontEntries}
            onCameraChange={handleCameraChange}
            onLabelFitsChange={setLabelFits}
            exporterRef={exporterRef}
            mapApiRef={mapApiRef}
            showArea={phase === 'area'}
            placing={placing}
            onPlaceAt={placeSign}
          />
          {project && phase === 'signs' && (
            <>
              <SignMarkers
                project={project}
                signs={signs}
                selectedId={selectedSignId}
                camera={liveCamera}
                onSelect={setSelectedSignId}
                onEditProject={editProject}
              />
              {(placing || selectedSign) && (
                <p className="map-hint-pill" role="status">
                  <Icon name="info" size={14} />
                  {placing
                    ? 'Click the map to place a sign · Esc to cancel'
                    : 'Drag the marker to move · drag the needle to rotate'}
                </p>
              )}
            </>
          )}
          {!project && (
            <div className="empty-state" role="region" aria-label="Get started">
              <h2>Start a map</h2>
              <p>Make a new project and download an area, or open one you saved.</p>
              <div className="empty-actions">
                <button type="button" className="primary" onClick={newProject}>
                  <Icon name="plus" size={14} /> New project
                </button>
                <button type="button" onClick={() => void openProject()}>
                  <Icon name="folder-open" size={14} /> Open project…
                </button>
              </div>
            </div>
          )}
          {showPreview && project && (
            <SamplePreview
              project={project}
              fonts={fontEntries}
              viewZoom={liveCamera?.zoom ?? project.baseZoom}
              onClose={closePreview}
            />
          )}
          {showSpike && (
            <div className="spike-overlay" role="dialog" aria-label="Text-engine sample">
              <TextSpike />
            </div>
          )}
        </div>

        {!panelsHidden && phase === 'area' && (
          <AreaInspector
            project={project}
            mapApiRef={mapApiRef}
            progress={fetchProgress}
            areaCounts={areaCounts}
            onSetArea={setArea}
            onFetch={(kinds) => void startFetch(kinds)}
            onCancel={cancelFetch}
            fetchKindsRef={fetchKindsRef}
          />
        )}
        {!panelsHidden && phase === 'signs' && (
          <SignInspector
            project={project}
            selectedSignId={selectedSignId}
            onEditProject={editProject}
            onRemoveField={removeField}
            onEditBaseZoom={() => {
              setSelectedLayerId(null);
              setPhase('style');
            }}
            renderPreview={(sign) =>
              project && (
                <SignPreview
                  project={project}
                  sign={sign}
                  fonts={fontEntries}
                  onEditSign={(updater, key) =>
                    editProject((p) => updateSign(p, sign.id, updater), key)
                  }
                />
              )
            }
          />
        )}
        {!panelsHidden && phase === 'style' && (
          <StyleInspector
            project={project}
            selectedLayerId={selectedLayerId}
            liveZoom={liveCamera?.zoom ?? project?.baseZoom ?? 15}
            liveRotation={liveCamera?.rotation ?? project?.artboardRotation ?? 0}
            labelFits={labelFits}
            colorLibrary={colorLibrary}
            onEditProject={editProject}
            onEditLayer={editLayer}
            onSaveTextStyle={handleSaveTextStyle}
          />
        )}
      </main>

      {/* Bottom statusbar (24 px) */}
      <footer className="statusbar" aria-label="Status bar">
        <div className="statusbar-left">
          {project && summary ? (
            <span>
              Zoom {(liveCamera?.zoom ?? project.baseZoom).toFixed(1)} ·{' '}
              {phase === 'signs'
                ? `${signs.length.toLocaleString()} ${signs.length === 1 ? 'sign' : 'signs'}`
                : roadFeatures !== undefined
                ? `${roadFeatures.toLocaleString()} ${roadFeatures === 1 ? 'road' : 'roads'}`
                : `${summary.featureCount.toLocaleString()} ${summary.featureCount === 1 ? 'feature' : 'features'}`}
            </span>
          ) : (
            <span>No project open</span>
          )}
        </div>
        <div className="statusbar-right">
          {notice && (
            <span
              className={`notice ${notice.kind}`}
              role={notice.kind === 'error' ? 'alert' : 'status'}
            >
              {notice.text}
              {notice.action && (
                <button
                  type="button"
                  className="link-button notice-action"
                  onClick={() => {
                    notice.action?.run();
                  }}
                >
                  {notice.action.label}
                </button>
              )}
            </span>
          )}
        </div>
      </footer>

      {exportOpen && (
        <ExportDialog
          project={project}
          fonts={fontEntries}
          initialTab={exportTab}
          onTabChange={setExportTab}
          initialSigns={exportPreselect}
          rotation={liveCamera?.rotation}
          fileName={file?.name}
          onEditProject={editProject}
          onClose={closeExport}
        />
      )}
    </div>
  );
}
