import { Icon } from '../style/Icon';
import type { ThemePreference } from '../theme';
import { usePopover } from './usePopover';

export const HELP_URL = 'https://github.com/lymaxxx/nolli#readme';

const THEMES: readonly { value: ThemePreference; label: string }[] = [
  { value: 'system', label: 'System' },
  { value: 'light', label: 'Light' },
  { value: 'dark', label: 'Dark' },
];

interface Props {
  /** The open file's name, if any. */
  fileName?: string;
  /** The open file's full path or name, shown as a tooltip. */
  fileTitle?: string;
  hasProject: boolean;
  isDirty: boolean;
  onNewProject: () => void;
  onCloseProject: () => void;
  theme: ThemePreference;
  onThemeChange: (theme: ThemePreference) => void;
  showTextSample: boolean;
  onShowTextSampleChange: (show: boolean) => void;
}

/** The title bar: app mark, project tab, and the Help and Settings buttons. */
export function Titlebar({
  fileName,
  fileTitle,
  hasProject,
  isDirty,
  onNewProject,
  onCloseProject,
  theme,
  onThemeChange,
  showTextSample,
  onShowTextSampleChange,
}: Props) {
  const { open: settingsOpen, setOpen: setSettingsOpen, rootRef: settingsRef, triggerRef: settingsTriggerRef } = usePopover();

  return (
    <header className="titlebar" aria-label="Application bar">
      <div className="titlebar-left">
        <div className="nolli-brand">
          <span className="nolli-monogram" aria-hidden="true">
            N
          </span>
          <h1 className="nolli-wordmark">Nolli</h1>
        </div>

        <div className="project-tabs">
          <div role="tablist" aria-label="Open projects" className="project-tablist">
            <div
              role="tab"
              aria-selected="true"
              className="project-tab active"
              title={fileTitle ?? fileName ?? 'No project open'}
            >
              <Icon name="map" size={14} />
              <span className="project-tab-name">{fileName ?? 'No project open'}</span>
              {hasProject && (
                <span
                  className={`dirty-dot${isDirty ? ' edited' : ' saved'}`}
                  role="img"
                  aria-label={isDirty ? 'Unsaved changes' : 'All changes saved'}
                  title={isDirty ? 'Edited (unsaved changes)' : 'Saved'}
                  data-testid="project-status-dot"
                />
              )}
              {hasProject && (
                <button
                  type="button"
                  className="tab-close"
                  aria-label="Close project"
                  title="Close project"
                  onClick={onCloseProject}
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
            onClick={onNewProject}
          >
            <Icon name="plus" size={14} />
          </button>
        </div>
      </div>

      <div className="titlebar-right">
        <a
          className="toolbar-icon-btn titlebar-btn"
          href={HELP_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="Help (opens in a new tab)"
          title="Help (opens in a new tab)"
        >
          <Icon name="circle-question-mark" size={16} />
        </a>
        <div className="popover-host" ref={settingsRef}>
          <button
            type="button"
            className="toolbar-icon-btn titlebar-btn"
            ref={settingsTriggerRef}
            aria-label="Settings"
            title="Settings"
            aria-haspopup="dialog"
            aria-expanded={settingsOpen}
            onClick={() => setSettingsOpen((open) => !open)}
          >
            <Icon name="settings" size={16} />
          </button>
          {settingsOpen && (
            <div className="popover popover-right" role="dialog" aria-label="Settings">
              <fieldset className="popover-group">
                <legend>Theme</legend>
                {THEMES.map((option) => (
                  <label key={option.value} className="popover-choice">
                    <input
                      type="radio"
                      name="nolli-theme"
                      value={option.value}
                      checked={theme === option.value}
                      onChange={() => onThemeChange(option.value)}
                    />
                    <span>{option.label}</span>
                  </label>
                ))}
              </fieldset>
              <div className="popover-group">
                <label className="popover-choice">
                  <input
                    type="checkbox"
                    checked={showTextSample}
                    onChange={(event) => onShowTextSampleChange(event.target.checked)}
                  />
                  <span>Show text-engine sample</span>
                </label>
                <p className="popover-hint">For developers. Shows the text engine drawing a test string over the map.</p>
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
