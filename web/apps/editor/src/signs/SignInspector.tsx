import type { ProjectSnapshot } from '@nolli/core';
import { useId, useState, type ReactNode } from 'react';
import { CollapsibleSection, NumberInput, PropRow, SliderNumberRow, SwitchToggle } from '../style/Controls';
import { Icon } from '../style/Icon';
import {
  addSignField,
  defaultBackFacing,
  normalizeDegrees,
  renameSignField,
  signFieldsOf,
  signsOf,
  updateSign,
  usedTypes,
  type SignRecord,
} from './signModel';

type EditProject = (updater: (p: ProjectSnapshot) => ProjectSnapshot, coalesceKey?: string) => void;

/** The Signs phase's right panel: the selected sign's settings, or the settings shared by all signs. */
export function SignInspector({
  project,
  selectedSignId,
  onEditProject,
  onRemoveField,
  renderPreview,
  onEditBaseZoom,
}: {
  project: ProjectSnapshot | null;
  selectedSignId: string | null;
  onEditProject: EditProject;
  /** Removes a custom field name. The caller says so and offers Undo. */
  onRemoveField: (name: string) => void;
  /** Draws the live preview of a sign inside the preview slot. */
  renderPreview?: (sign: SignRecord) => ReactNode;
  /** Goes to Style with the Map row selected, where the base zoom is set. */
  onEditBaseZoom?: () => void;
}) {
  const typesListId = useId();
  if (!project) {
    return (
      <aside className="right-panel" aria-label="Sign inspector">
        <div className="panel-empty">
          <p className="hint">No project open.</p>
        </div>
      </aside>
    );
  }

  const signs = signsOf(project);
  const index = signs.findIndex((sign) => sign.id === selectedSignId);
  const sign = index >= 0 ? signs[index] : undefined;

  const edit = (patch: Partial<SignRecord>, key?: string) => {
    if (!sign) return;
    onEditProject((p) => updateSign(p, sign.id, patch), key ? `sign.${sign.id}.${key}` : undefined);
  };

  const sharedSections = (
    <>
      <CollapsibleSection title="Sign zoom (all signs)" defaultOpen={true}>
        <SliderNumberRow
          label="Sign zoom"
          value={project.signArtworkScale}
          min={0.1}
          max={5}
          hardMin={0.05}
          hardMax={20}
          step={0.05}
          digits={2}
          onChange={(signArtworkScale) =>
            onEditProject((p) => ({ ...p, signArtworkScale }), 'signs.zoom')
          }
        />
        <p className="hint">Applies to every sign.</p>
        <div className="sign-base-zoom">
          <span>Base zoom {project.baseZoom.toFixed(1)}</span>
          {onEditBaseZoom && (
            <button type="button" className="link-button nbtn" onClick={onEditBaseZoom}>
              Change in Style
            </button>
          )}
        </div>
      </CollapsibleSection>
    </>
  );

  if (!sign) {
    return (
      <aside className="right-panel" aria-label="Sign inspector">
        <header className="inspector-header">
          <div className="inspector-title-row">
            <span className="inspector-icon" aria-hidden="true">
              <Icon name="signpost" size={16} />
            </span>
            <div className="inspector-titles">
              <h2>Signs</h2>
              <p className="inspector-subtitle">
                {signs.length === 0 ? 'No signs yet' : `${signs.length} ${signs.length === 1 ? 'sign' : 'signs'}`}
              </p>
            </div>
          </div>
        </header>
        <div className="inspector-scroll">
          <div className="sign-empty">
            <p>
              {signs.length === 0
                ? 'A sign is a framed, print-ready face of this map at one spot.'
                : 'Select a sign in the list or on the map to edit it.'}
            </p>
            <p className="hint">
              To add one, choose <strong>+</strong> in the list, then click the map. The map inside the sign turns to
              face the way the sign faces.
            </p>
          </div>
          {sharedSections}
          <CollapsibleSection title="New sign size" defaultOpen={true}>
            <PropRow label="Size">
              <NumberInput
                prefix="W"
                ariaLabel="New sign width (mm)"
                value={project.settings.defaultWidthMM}
                min={10}
                max={5000}
                step={10}
                onChange={(defaultWidthMM) =>
                  onEditProject((p) => ({ ...p, settings: { ...p.settings, defaultWidthMM } }), 'signs.newW')
                }
              />
              <NumberInput
                prefix="H"
                ariaLabel="New sign height (mm)"
                value={project.settings.defaultHeightMM}
                min={10}
                max={5000}
                step={10}
                onChange={(defaultHeightMM) =>
                  onEditProject((p) => ({ ...p, settings: { ...p.settings, defaultHeightMM } }), 'signs.newH')
                }
              />
            </PropRow>
            <PropRow label="Resolution">
              <NumberInput
                ariaLabel="New sign resolution (DPI)"
                value={project.settings.defaultDPI}
                min={36}
                max={1200}
                step={10}
                unit="DPI"
                onChange={(defaultDPI) =>
                  onEditProject((p) => ({ ...p, settings: { ...p.settings, defaultDPI } }), 'signs.newDPI')
                }
              />
            </PropRow>
            <p className="hint">Used for signs you place from now on.</p>
          </CollapsibleSection>
        </div>
      </aside>
    );
  }

  const fieldNames = signFieldsOf(project);
  const setField = (name: string, value: string) =>
    onEditProject(
      (p) =>
        updateSign(p, sign.id, (current) => ({
          ...current,
          fields: { ...(current.fields ?? {}), [name]: value },
        })),
      `sign.${sign.id}.field.${name}`,
    );

  return (
    <aside className="right-panel" aria-label="Sign inspector">
      <header className="inspector-header">
        <div className="inspector-title-row">
          <span className="inspector-icon" aria-hidden="true">
            <Icon name="signpost" size={16} />
          </span>
          <div className="inspector-titles">
            <h2>{sign.name || 'Untitled sign'}</h2>
            <p className="inspector-subtitle">
              Sign {index + 1} of {signs.length}
            </p>
          </div>
        </div>
      </header>

      <div className="inspector-scroll">
        {/* Live preview. Another component fills this slot through `renderPreview`. */}
        <div className="sign-preview-block">
          <div className="sign-preview-slot" data-sign-id={sign.id}>
            {renderPreview ? (
              renderPreview(sign)
            ) : (
              <span className="sign-preview-empty">Preview not available yet</span>
            )}
          </div>
          <p className="sign-preview-caption">
            <span>Live preview · drag to reframe</span>
            <span>
              {Number(sign.widthMM.toFixed(1))} × {Number(sign.heightMM.toFixed(1))} mm
            </span>
          </p>
        </div>

        <CollapsibleSection title="Details" defaultOpen={true}>
          <PropRow label="Name">
            <TextField
              label="Name"
              value={sign.name}
              onChange={(name) => edit({ name }, 'name')}
            />
          </PropRow>
          <PropRow label="Code">
            <TextField label="Code" value={sign.code ?? ''} onChange={(code) => edit({ code }, 'code')} />
          </PropRow>
          <PropRow label="Type">
            <TextField
              label="Type"
              value={sign.type ?? ''}
              listId={typesListId}
              onChange={(type) => edit({ type }, 'type')}
            />
            <datalist id={typesListId}>
              {usedTypes(signs).map((type) => (
                <option key={type} value={type} />
              ))}
            </datalist>
          </PropRow>
          {fieldNames.map((name) => (
            <PropRow key={name} label={name}>
              <TextField
                label={name}
                value={sign.fields?.[name] ?? ''}
                onChange={(value) => setField(name, value)}
              />
            </PropRow>
          ))}
          <ManageFields
            names={fieldNames}
            onAdd={(name) => onEditProject((p) => addSignField(p, name))}
            onRename={(from, to) => onEditProject((p) => renameSignField(p, from, to))}
            onRemove={onRemoveField}
          />
        </CollapsibleSection>

        <CollapsibleSection title="Placement" defaultOpen={true}>
          <SliderNumberRow
            label="Facing"
            value={Math.round(normalizeDegrees(sign.rotation))}
            min={0}
            max={359}
            step={1}
            unit="°"
            onChange={(rotation) => edit({ rotation: Math.round(rotation) }, 'rotation')}
          />
          <PropRow label="Two-sided">
            <SwitchToggle
              checked={sign.isDoubleSided}
              ariaLabel="Two-sided"
              onChange={(isDoubleSided) =>
                edit(
                  isDoubleSided
                    ? { isDoubleSided, backRotation: defaultBackFacing(sign.rotation) }
                    : { isDoubleSided },
                )
              }
            />
          </PropRow>
          {sign.isDoubleSided && (
            <SliderNumberRow
              label="Back facing"
              value={Math.round(normalizeDegrees(sign.backRotation))}
              min={0}
              max={359}
              step={1}
              unit="°"
              onChange={(backRotation) => edit({ backRotation: Math.round(backRotation) }, 'backRotation')}
            />
          )}
        </CollapsibleSection>

        <CollapsibleSection title="Size" defaultOpen={true}>
          <PropRow label="Width">
            <NumberInput
              ariaLabel="Width (mm)"
              value={sign.widthMM}
              min={10}
              max={5000}
              step={10}
              unit="mm"
              onChange={(widthMM) => edit({ widthMM }, 'width')}
            />
          </PropRow>
          <PropRow label="Height">
            <NumberInput
              ariaLabel="Height (mm)"
              value={sign.heightMM}
              min={10}
              max={5000}
              step={10}
              unit="mm"
              onChange={(heightMM) => edit({ heightMM }, 'height')}
            />
          </PropRow>
          <PropRow label="Resolution">
            <NumberInput
              ariaLabel="Resolution (DPI)"
              value={sign.dpi}
              min={36}
              max={1200}
              step={10}
              unit="DPI"
              onChange={(dpi) => edit({ dpi }, 'dpi')}
            />
          </PropRow>
        </CollapsibleSection>

        <CollapsibleSection title="Artwork" defaultOpen={true}>
          <SliderNumberRow
            label="Label size"
            unit="×"
            value={sign.labelScale}
            min={0.25}
            max={4}
            hardMin={0.05}
            hardMax={20}
            step={0.05}
            digits={2}
            onChange={(labelScale) => edit({ labelScale }, 'labelScale')}
          />
          <SliderNumberRow
            label="Icon size"
            unit="×"
            value={sign.iconScale}
            min={0.25}
            max={4}
            hardMin={0.05}
            hardMax={20}
            step={0.05}
            digits={2}
            onChange={(iconScale) => edit({ iconScale }, 'iconScale')}
          />
        </CollapsibleSection>

        {sharedSections}
      </div>
    </aside>
  );
}

function TextField({
  label,
  value,
  onChange,
  listId,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  listId?: string;
}) {
  return (
    <input
      type="text"
      className="sign-text-input"
      aria-label={label}
      list={listId}
      value={value}
      onChange={(event) => onChange(event.target.value)}
    />
  );
}

/** Add, rename and delete the project's custom field names. */
function ManageFields({
  names,
  onAdd,
  onRename,
  onRemove,
}: {
  names: readonly string[];
  onAdd: (name: string) => void;
  onRename: (from: string, to: string) => void;
  onRemove: (name: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const panelId = useId();
  const taken = draft.trim() !== '' && names.includes(draft.trim());
  const add = () => {
    if (!draft.trim() || taken) return;
    onAdd(draft);
    setDraft('');
  };
  return (
    <div className="sign-manage">
      <button
        type="button"
        className="link-button sign-manage-toggle"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((current) => !current)}
      >
        <Icon name={open ? 'chevron-down' : 'chevron-right'} size={12} />
        Manage fields
      </button>
      {open && (
        <div id={panelId} className="sign-manage-body">
          <p className="hint">Custom fields appear on every sign, for room numbers, levels and similar.</p>
          {names.map((name) => (
            <FieldNameRow key={name} name={name} names={names} onRename={onRename} onRemove={onRemove} />
          ))}
          <div className="sign-manage-row">
            <input
              type="text"
              className="sign-text-input"
              aria-label="New field name"
              placeholder="New field name"
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') {
                  event.preventDefault();
                  add();
                }
              }}
            />
            <button
              type="button"
              className="secondary-btn"
              disabled={!draft.trim() || taken}
              title={taken ? 'A field with this name already exists' : !draft.trim() ? 'Type a name first' : undefined}
              onClick={add}
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

function FieldNameRow({
  name,
  names,
  onRename,
  onRemove,
}: {
  name: string;
  names: readonly string[];
  onRename: (from: string, to: string) => void;
  onRemove: (name: string) => void;
}) {
  const [draft, setDraft] = useState(name);
  const clash = draft.trim() !== name && names.includes(draft.trim());
  const commit = () => {
    const next = draft.trim();
    if (!next || clash) setDraft(name);
    else if (next !== name) onRename(name, next);
  };
  return (
    <div className="sign-manage-row">
      <input
        type="text"
        className="sign-text-input"
        aria-label={`Rename field ${name}`}
        aria-invalid={clash || undefined}
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
        onBlur={commit}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            event.preventDefault();
            commit();
          } else if (event.key === 'Escape') {
            setDraft(name);
          }
        }}
      />
      <button
        type="button"
        className="layer-action-btn danger sign-field-delete"
        title={`Delete field ${name}`}
        aria-label={`Delete field ${name}`}
        onClick={() => onRemove(name)}
      >
        <Icon name="trash" size={14} />
      </button>
    </div>
  );
}
