import {
  cssColor,
  LAYER_CATEGORIES,
  LAYER_KIND_META,
  paletteSample,
  type FontRequest,
  type LayerKind,
  type LayerLabelFit,
  type LayerSnapshot,
  type MapColorScheme,
  type ProjectSnapshot,
} from '@nolli/core';
import { useState } from 'react';
import { FontPanel } from '../FontPanel';
import type { FontEntry } from '../fontStore';
import { Icon, layerKindIcon } from './Icon';

function featureTotal(layer: LayerSnapshot): number {
  return (
    layer.lineFeatures.length + layer.polygonFeatures.length + layer.pointFeatures.length
  );
}

export function LayersPanel({
  project,
  selectedLayerId,
  onSelectLayer,
  onToggleLayerVisible,
  onRenameLayer,
  onAddLayer,
  onRemoveLayer,
  onMoveLayer,
  labelFits,
  fontRequests,
  fontEntries,
  fontsBusy,
  onFindInstalledFonts,
  onChooseFontFile,
  onRemoveFontFile,
  onSaveScheme,
  onApplyScheme,
  onDeleteScheme,
  onDeleteTextStyle,
}: {
  project: ProjectSnapshot | null;
  selectedLayerId: string | null;
  onSelectLayer: (layerId: string | null) => void;
  onToggleLayerVisible: (layerId: string) => void;
  onRenameLayer: (layerId: string, name: string) => void;
  onAddLayer: (kind: LayerKind) => void;
  onRemoveLayer: (layerId: string) => void;
  onMoveLayer: (fromIndex: number, toIndex: number) => void;
  labelFits: Readonly<Record<string, LayerLabelFit>>;
  fontRequests: readonly FontRequest[];
  fontEntries: readonly FontEntry[];
  fontsBusy: boolean;
  onFindInstalledFonts: () => void;
  onChooseFontFile: (request: FontRequest, file: File) => void;
  onRemoveFontFile: (entry: FontEntry) => void;
  onSaveScheme: (name: string) => void;
  onApplyScheme: (scheme: MapColorScheme) => void;
  onDeleteScheme: (id: string) => void;
  onDeleteTextStyle: (id: string) => void;
}) {
  const [tab, setTab] = useState<'layers' | 'library'>('layers');
  const [showAddMenu, setShowAddMenu] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [nameDraft, setNameDraft] = useState('');
  const [dragIndex, setDragIndex] = useState<number | null>(null);
  const [dropIndex, setDropIndex] = useState<number | null>(null);
  const [schemeDraft, setSchemeDraft] = useState('');

  return (
    <aside className="left-panel" aria-label="Layers and library">
      <div className="panel-tabs" role="tablist" aria-label="Left panel">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'layers'}
          className={`panel-tab${tab === 'layers' ? ' active' : ''}`}
          onClick={() => setTab('layers')}
        >
          <Icon name="layers" size={14} />
          Layers
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'library'}
          className={`panel-tab${tab === 'library' ? ' active' : ''}`}
          onClick={() => setTab('library')}
        >
          <Icon name="shapes" size={14} />
          Library
        </button>
      </div>

      {!project ? (
        <div className="panel-empty">
          <p className="hint">Open a project to inspect and style its layers.</p>
        </div>
      ) : tab === 'layers' ? (
        <div className="layers-view">
          <div className="layers-scroll">
            <div
              role="button"
              tabIndex={0}
              aria-pressed={selectedLayerId === null}
              data-testid="layer-row-map"
              className={`layer-row map-settings-row${selectedLayerId === null ? ' selected' : ''}`}
              onClick={() => onSelectLayer(null)}
              onKeyDown={(event) => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault();
                  onSelectLayer(null);
                }
              }}
            >
              <span className="layer-icon" aria-hidden="true">
                <Icon name="map" size={16} />
              </span>
              <span className="layer-name">Map</span>
              <span className="layer-count" title="Base zoom of the project">
                Z {project.baseZoom.toFixed(1)}
              </span>
            </div>

            <div className="layers-overline">MAP LAYERS</div>

            <ul className="layer-list" aria-label="Map layers">
              {project.layers.map((layer, index) => {
                const selected = selectedLayerId === layer.id;
                const count = featureTotal(layer);
                const fit = labelFits[layer.id];
                const hasDroppedLabels =
                  layer.isVisible &&
                  layer.labelStyle.enabled &&
                  fit !== undefined &&
                  fit.totalNames > 0 &&
                  fit.placedNames < fit.totalNames;

                return (
                  <li
                    key={layer.id}
                    draggable={editingId !== layer.id}
                    tabIndex={0}
                    aria-current={selected ? 'true' : undefined}
                    aria-label={`${layer.name}, ${count.toLocaleString()} features${
                      layer.isVisible ? '' : ', hidden'
                    }`}
                    data-testid={`layer-row-${layer.kind}`}
                    className={`layer-row${selected ? ' selected' : ''}${
                      !layer.isVisible ? ' is-hidden' : ''
                    }${dropIndex === index ? ' drop-target' : ''}`}
                    onClick={() => onSelectLayer(layer.id)}
                    onKeyDown={(event) => {
                      if (event.target !== event.currentTarget) return;
                      if (event.key === 'Enter' || event.key === ' ') {
                        event.preventDefault();
                        onSelectLayer(layer.id);
                      } else if (event.key === 'F2') {
                        event.preventDefault();
                        setEditingId(layer.id);
                        setNameDraft(layer.name);
                      }
                    }}
                    onDoubleClick={() => {
                      setEditingId(layer.id);
                      setNameDraft(layer.name);
                    }}
                    onDragStart={(event) => {
                      setDragIndex(index);
                      event.dataTransfer.effectAllowed = 'move';
                    }}
                    onDragOver={(event) => {
                      event.preventDefault();
                      if (dragIndex !== null && dragIndex !== index) {
                        setDropIndex(index);
                      }
                    }}
                    onDragLeave={() => {
                      if (dropIndex === index) setDropIndex(null);
                    }}
                    onDrop={(event) => {
                      event.preventDefault();
                      if (dragIndex !== null && dragIndex !== index) {
                        onMoveLayer(dragIndex, index);
                      }
                      setDragIndex(null);
                      setDropIndex(null);
                    }}
                    onDragEnd={() => {
                      setDragIndex(null);
                      setDropIndex(null);
                    }}
                  >
                    <span className="layer-icon" aria-hidden="true">
                      <Icon name={layerKindIcon(layer.kind)} size={16} />
                    </span>

                    {editingId === layer.id ? (
                      <input
                        type="text"
                        className="layer-rename-input"
                        aria-label="Layer name"
                        value={nameDraft}
                        autoFocus
                        onClick={(event) => event.stopPropagation()}
                        onChange={(event) => setNameDraft(event.target.value)}
                        onBlur={() => {
                          const trimmed = nameDraft.trim();
                          if (trimmed) onRenameLayer(layer.id, trimmed);
                          setEditingId(null);
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            const trimmed = nameDraft.trim();
                            if (trimmed) onRenameLayer(layer.id, trimmed);
                            setEditingId(null);
                          } else if (event.key === 'Escape') {
                            setEditingId(null);
                          }
                        }}
                      />
                    ) : (
                      <span className="layer-name" title={layer.name}>
                        {layer.name}
                      </span>
                    )}

                    {hasDroppedLabels && fit && (
                      <span
                        className="layer-warn"
                        title={`${fit.placedNames} of ${fit.totalNames} names fit on the map`}
                        aria-label={`${fit.placedNames} of ${fit.totalNames} names fit`}
                      >
                        <Icon name="triangle-alert" size={14} />
                      </span>
                    )}

                    <span className="layer-count">{count.toLocaleString()}</span>

                    <div className="layer-row-actions" onClick={(event) => event.stopPropagation()}>
                      <button
                        type="button"
                        className="layer-action-btn layer-action-eye"
                        title={layer.isVisible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                        aria-label={layer.isVisible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                        onClick={() => onToggleLayerVisible(layer.id)}
                      >
                        <Icon name={layer.isVisible ? 'eye' : 'eye-off'} size={14} />
                      </button>
                      {index > 0 && (
                        <button
                          type="button"
                          className="layer-action-btn"
                          title={`Move ${layer.name} up`}
                          aria-label={`Move ${layer.name} up`}
                          onClick={() => onMoveLayer(index, index - 1)}
                        >
                          <Icon name="arrow-up" size={14} />
                        </button>
                      )}
                      <button
                        type="button"
                        className="layer-action-btn danger"
                        title={`Delete ${layer.name}`}
                        aria-label={`Delete ${layer.name}`}
                        onClick={() => onRemoveLayer(layer.id)}
                      >
                        <Icon name="x" size={14} />
                      </button>
                    </div>
                  </li>
                );
              })}
            </ul>
          </div>

          <div className="layers-footer">
            <p className="reorder-hint">
              <Icon name="grip-vertical" size={12} />
              Drag to reorder · top draws on top
            </p>
            <div className="add-layer-wrap">
              <button
                type="button"
                className="nbtn add-layer-btn"
                aria-expanded={showAddMenu}
                onClick={() => setShowAddMenu((current) => !current)}
              >
                <Icon name="plus" size={14} />
                Add layer
              </button>
              {showAddMenu && (
                <div className="add-layer-menu" role="menu" aria-label="Add layer">
                  {LAYER_CATEGORIES.map((category) => (
                    <div key={category.id} role="group" aria-label={category.displayName}>
                      <p className="add-layer-group" aria-hidden="true">
                        {category.displayName}
                      </p>
                      {category.kinds.map((kind) => (
                        <button
                          key={kind}
                          type="button"
                          role="menuitem"
                          className="add-layer-item"
                          onClick={() => {
                            onAddLayer(kind);
                            setShowAddMenu(false);
                          }}
                        >
                          <span aria-hidden="true">
                            <Icon name={layerKindIcon(kind)} size={16} />
                          </span>
                          <span>{LAYER_KIND_META[kind].displayName}</span>
                        </button>
                      ))}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="library-view">
          <FontPanel
            requests={fontRequests}
            entries={fontEntries}
            busy={fontsBusy}
            onFindInstalled={onFindInstalledFonts}
            onChooseFile={onChooseFontFile}
            onRemove={onRemoveFontFile}
          />

          <section className="library-section" aria-label="Text styles">
            <h2>Text styles</h2>
            {project.textStyles.length === 0 ? (
              <p className="hint">Save reusable typography presets from a layer’s Labels tab.</p>
            ) : (
              <ul className="library-list">
                {project.textStyles.map((ts) => (
                  <li key={ts.id} className="library-item">
                    <div>
                      <strong>{ts.name}</strong>
                      <div className="hint">
                        {ts.fontName} {ts.fontWeight} · {ts.fontSize} pt
                      </div>
                    </div>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete text style ${ts.name}`}
                      onClick={() => onDeleteTextStyle(ts.id)}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="library-section" aria-label="Colour schemes">
            <h2>Colour schemes</h2>
            <div className="scheme-save-row">
              <input
                type="text"
                placeholder="Scheme name"
                aria-label="New scheme name"
                value={schemeDraft}
                onChange={(event) => setSchemeDraft(event.target.value)}
              />
              <button
                type="button"
                onClick={() => {
                  onSaveScheme(
                    schemeDraft.trim() || `Scheme ${(project.colorSchemes?.length ?? 0) + 1}`,
                  );
                  setSchemeDraft('');
                }}
              >
                Save
              </button>
            </div>
            {(project.colorSchemes?.length ?? 0) === 0 ? (
              <p className="hint">No colour schemes saved yet.</p>
            ) : (
              <ul className="scheme-list">
                {(project.colorSchemes ?? []).map((scheme) => (
                  <li key={scheme.id} className="scheme-row">
                    <span className="scheme-palette" aria-hidden="true">
                      {paletteSample(scheme).map((sample, idx) => (
                        <span
                          key={idx}
                          className="scheme-chip"
                          style={{ background: cssColor(sample) }}
                        />
                      ))}
                    </span>
                    <span className="scheme-name">{scheme.name}</span>
                    <button type="button" onClick={() => onApplyScheme(scheme)}>
                      Apply
                    </button>
                    <button
                      type="button"
                      className="icon-btn"
                      aria-label={`Delete scheme ${scheme.name}`}
                      onClick={() => onDeleteScheme(scheme.id)}
                    >
                      <Icon name="x" size={14} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </aside>
  );
}
