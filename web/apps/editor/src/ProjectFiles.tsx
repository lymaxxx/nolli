import {
  addProjectLayer,
  applyColorScheme,
  applyDocumentEdit,
  applyFetchedLayer,
  applyTextStyleToLabel,
  captureColorScheme,
  captureTextStyleFromLabel,
  createDocumentHistory,
  createEmptyProject,
  fetchLayerCounts,
  fetchLayerData,
  fontsUsed,
  hasManualEdits,
  LAYER_CATEGORIES,
  loadProject,
  markDocumentSaved,
  moveProjectLayer,
  redoDocument,
  removeProjectLayer,
  serializeProject,
  setProjectArea,
  syncSubLabelStyles,
  undoDocument,
  updateProjectLayer,
  type BoundingBox,
  type CameraPose,
  type CodableColor,
  type DocumentHistory,
  type FontRequest,
  type LayerKind,
  type LayerLabelFit,
  type LayerSnapshot,
  type MapColorScheme,
  type ProjectSnapshot,
  type SvgExportOptions,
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
  downloadFile,
  openProjectFile,
  saveProjectFile,
  type OpenedProjectFile,
  type SavedProjectFile,
} from './platform';
import { summarizeProject } from './projectSummary';
import type { ColorLibraryActions } from './style/ColorWell';
import { LayersPanel } from './style/LayersPanel';
import { ExportInspector } from './export/ExportInspector';
import { Icon } from './style/Icon';
import { StyleInspector } from './style/StyleInspector';
import { SamplePreview } from './map/SamplePreview';
import { TextSpike } from './TextSpike';
import { useTheme } from './theme';

interface Notice {
  kind: 'ok' | 'error';
  text: string;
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
  const [phase, setPhase] = useState<'area' | 'style' | 'export'>('style');
  const [fetchProgress, setFetchProgress] = useState<FetchProgress>(IDLE_PROGRESS);
  const fetchAbortRef = useRef<AbortController | null>(null);
  const [countResult, setCountResult] = useState<{ key: string; failed: boolean; counts: AreaCounts['counts'] }>();
  const mapApiRef = useRef<MapApi | null>(null);
  const { preference: themePreference, cycle: cycleTheme } = useTheme();
  const exporterRef = useRef<SvgExporter | null>(null);

  const project = history?.present ?? null;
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

  const loadFile = useCallback(async (next: OpenedProjectFile) => {
    const loaded = loadProject(next.content);
    cameraRef.current = null;
    setLiveCamera(null);
    setLabelFits({});
    const nextHistory = createDocumentHistory(loaded);
    setHistory(nextHistory);
    setProjectSession((s) => s + 1);
    const defaultLayer =
      nextHistory.present.layers.find((l) => l.kind === 'roads') ??
      nextHistory.present.layers[0];
    setSelectedLayerId(defaultLayer?.id ?? null);
    setFile({ name: next.name, path: next.path, handle: next.handle });
    setNotice({ kind: 'ok', text: `Opened ${next.name}.` });
  }, []);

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

  /** Closes the open project, asking first if it has changes that were not saved. */
  const closeProject = useCallback(() => {
    if (history?.isDirty && !window.confirm('This project has unsaved changes. Close it anyway?')) return;
    setHistory(null);
    setFile(undefined);
    setSelectedLayerId(null);
    setLabelFits({});
    setLiveCamera(null);
    cameraRef.current = null;
    setProjectSession((session) => session + 1);
  }, [history?.isDirty]);

  /** Starts a project with no layers and no area, looking at what the map shows now. */
  const newProject = useCallback(() => {
    if (history?.isDirty && !window.confirm('This project has unsaved changes. Start a new one anyway?')) return;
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
    setFile({ name: 'Untitled.nolli' });
    setFetchProgress(IDLE_PROGRESS);
    setPhase('area');
  }, [history?.isDirty]);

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
      if (
        project.layers.some(hasManualEdits) &&
        !window.confirm('Downloading again replaces the layers it fetches, and any hand edits on them. Continue?')
      ) {
        return;
      }
      const wasEmpty = project.layers.length === 0;
      const endpoint = project.settings.overpassEndpoint;
      const controller = new AbortController();
      fetchAbortRef.current = controller;
      const errors: FetchProgress['errors'] = {};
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
      },
      onDeleteScheme: (id: string) => {
        editProject((p) => ({
          ...p,
          colorSchemes: (p.colorSchemes ?? []).filter((scheme) => scheme.id !== id),
        }));
      },
    }),
    [editProject, project?.colorSchemes, project?.colorSwatches],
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

  const exportSvg = useCallback(
    async (options: SvgExportOptions) => {
      const exporter = exporterRef.current;
      if (!project || !exporter) throw new Error('The map is not ready yet.');
      // Export what is on screen: the map's current rotation, as saving does.
      const rotation = cameraRef.current?.rotation ?? project.artboardRotation;
      const svg = await exporter({ ...project, artboardRotation: rotation }, options);
      const base = (file?.name ?? 'Nolli map').replace(/\.[^.]*$/, '');
      downloadFile(`${base}.svg`, svg, 'image/svg+xml');
      setNotice({ kind: 'ok', text: `Exported ${base}.svg.` });
    },
    [project, file],
  );

  const summary = useMemo(() => (project ? summarizeProject(project) : null), [project]);
  const canUndo = (history?.undoStack.length ?? 0) > 0;
  const canRedo = (history?.redoStack.length ?? 0) > 0;
  const isDirty = history?.isDirty ?? false;

  return (
    <div className="app-shell">
      {/* Tier 1: Titlebar (40 px) */}
      <header className="titlebar" aria-label="Application bar">
        <div className="titlebar-left">
          <div className="nolli-brand">
            <span className="nolli-monogram" aria-hidden="true">
              N
            </span>
            <h1 className="nolli-wordmark">Nolli</h1>
          </div>

          <div className="project-tabs" role="tablist" aria-label="Open projects">
            <div
              role="tab"
              aria-selected="true"
              className="project-tab active"
              title={file?.path ?? file?.name ?? 'Untitled project'}
            >
              <Icon name="map" size={14} />
              <span className="project-tab-name">{file?.name ?? 'No project open'}</span>
              {project && (
                <span
                  className={`dirty-dot${isDirty ? ' edited' : ' saved'}`}
                  role="img"
                  aria-label={isDirty ? 'Unsaved changes' : 'All changes saved'}
                  title={isDirty ? 'Edited (unsaved changes)' : 'Saved'}
                  data-testid="project-status-dot"
                />
              )}
              {project && (
                <button
                  type="button"
                  className="tab-close"
                  aria-label="Close project"
                  title="Close project"
                  onClick={closeProject}
                >
                  <Icon name="x" size={12} />
                </button>
              )}
            </div>
          </div>
          <button
            type="button"
            className="tab-add"
            aria-label="New project"
            title="New project"
            onClick={newProject}
          >
            <Icon name="plus" size={14} />
          </button>
        </div>

        <div className="titlebar-right">
          <button
            type="button"
            className="toolbar-icon-btn titlebar-btn"
            onClick={cycleTheme}
            aria-label={`Theme: ${themePreference}. Change theme`}
            title={`Theme: ${themePreference === 'system' ? 'follows the system' : themePreference}. Click to change`}
          >
            <Icon name={themePreference === 'system' ? 'monitor' : themePreference === 'light' ? 'sun' : 'moon'} size={16} />
          </button>
          <button
            type="button"
            className="link-button titlebar-btn"
            onClick={() => setShowSpike((current) => !current)}
          >
            {showSpike ? 'Hide' : 'Show'} text-engine sample
          </button>
        </div>
      </header>

      {/* Tier 2: Toolbar (52 px) */}
      <div className="toolbar" role="region" aria-label="Map toolbar">
        <div className="toolbar-zone toolbar-left">
          <button
            type="button"
            className="toolbar-icon-btn"
            aria-pressed={panelsHidden}
            aria-label={panelsHidden ? 'Show panels' : 'Hide panels'}
            title={panelsHidden ? 'Show side panels' : 'Hide side panels'}
            onClick={() => setPanelsHidden((current) => !current)}
          >
            <Icon name="panel-left" size={16} />
          </button>
          <button
            type="button"
            className="toolbar-icon-btn"
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo (⌘Z)"
            onClick={handleUndo}
          >
            <Icon name="undo-2" size={16} />
          </button>
          <button
            type="button"
            className="toolbar-icon-btn"
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo (⌘⇧Z)"
            onClick={handleRedo}
          >
            <Icon name="redo-2" size={16} />
          </button>
          <button
            type="button"
            className="toolbar-icon-btn"
            disabled={!project}
            aria-pressed={showPreview && !!project}
            aria-label="1:1 style preview"
            title="1:1 style preview (Esc closes)"
            onClick={() => setShowPreview((current) => !current)}
          >
            <Icon name="scan-eye" size={16} />
          </button>
        </div>

        <div className="toolbar-zone toolbar-center">
          <nav className="phase-tabs" aria-label="Workflow phases">
            <button
              type="button"
              className={`phase-tab${phase === 'area' ? ' active' : ''}`}
              aria-current={phase === 'area' ? 'page' : undefined}
              disabled={!project}
              onClick={() => setPhase('area')}
            >
              <Icon name="square-dashed" size={14} /> Area
            </button>
            <button
              type="button"
              className={`phase-tab${phase === 'style' ? ' active' : ''}`}
              aria-current={phase === 'style' ? 'page' : undefined}
              disabled={!project}
              onClick={() => setPhase('style')}
            >
              <Icon name="sliders-horizontal" size={14} /> Style
            </button>
            <button type="button" className="phase-tab" disabled title="Signs are not available yet">
              <Icon name="signpost" size={14} /> Signs
            </button>
            <button
              type="button"
              className={`phase-tab${phase === 'export' ? ' active' : ''}`}
              aria-current={phase === 'export' ? 'page' : undefined}
              disabled={!project}
              onClick={() => setPhase('export')}
            >
              <Icon name="share" size={14} /> Export
            </button>
          </nav>
        </div>

        <div className="toolbar-zone toolbar-right">
          <button
            type="button"
            className="primary"
            onClick={() => void openProject()}
            disabled={busy}
            title="Open project…"
          >
            <Icon name="folder-open" size={14} /> <span className="btn-label">Open project…</span>
          </button>
          <button
            type="button"
            onClick={() => void saveProject()}
            disabled={busy || !project}
            title="Save as .nolli"
          >
            <Icon name="save" size={14} /> <span className="btn-label">Save as .nolli</span>
          </button>
        </div>
      </div>

      {/* Main 3-column workspace */}
      <main className={`workspace${panelsHidden ? ' panels-hidden' : ''}`}>
        {!panelsHidden && (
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
            onSaveScheme={colorLibrary.onSaveScheme}
            onApplyScheme={colorLibrary.onApplyScheme}
            onDeleteScheme={colorLibrary.onDeleteScheme}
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
          />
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
          />
        )}
        {!panelsHidden && phase === 'export' && (
          <ExportInspector project={project} onExport={exportSvg} />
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
              {summary.layerCount} layers · {summary.featureCount.toLocaleString()} features
              {summary.bounds ? ` · Bounds ${summary.bounds}` : ''}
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
            </span>
          )}
        </div>
      </footer>
    </div>
  );
}
