import { useRef } from 'react';
import { useDialogFocus } from '../hooks/useDialogFocus';
import { GAME_MODES, type GameMode } from '../utils/gameModes';
import type { AnalysisEngineMode, AssistMode, ThemeChoice } from '../utils/preferences';
import type { EngineBootConfig } from '../utils/analysisProfile';
import type { AiSpeed } from './Controls/WatchControls';
import type { BoardOrientation } from './Board/Board';
import { PIECE_STYLES, PIECE_STYLE_LABELS, type PieceStyle } from '../utils/pieceStyle';
import { BOARD_THEMES, MOVE_ANIMATIONS, PIECE_SETS, type BoardLook, type BoardTheme, type PieceSet } from '../utils/boardLook';
import { isLocale, LOCALES, type Locale, type MessageKey } from '../i18n/core';
import { useI18n } from '../i18n/react';
import { NOTATION_STYLES, NOTATION_STYLE_LABELS, type NotationChoice, type XiangqiNotationStyle } from '../utils/xiangqiNotation';
import { writeStorage } from '../utils/storage';
import { BEGINNER_GUIDE_STORAGE_KEY } from '../utils/storageKeys';
import { IconX, IconCheck, IconLink, IconRefresh } from './icons';
import './SettingsLook.css';
import '../i18n/messages/en/dialogs';

const ANALYSIS_ENGINE_MODE_COPY: Record<AnalysisEngineMode, { ariaLabel: MessageKey; title: MessageKey }> = {
  stable: {
    ariaLabel: 'dlg.settings.stableLabel',
    title: 'dlg.settings.stableTitle',
  },
  optimized: {
    ariaLabel: 'dlg.settings.optimizedLabel',
    title: 'dlg.settings.optimizedTitle',
  },
};
const ASSIST_MODE_COPY: Record<AssistMode, { ariaLabel: MessageKey; title: MessageKey }> = {
  coach: {
    ariaLabel: 'dlg.settings.coachLabel',
    title: 'dlg.settings.coachTitle',
  },
  pro: {
    ariaLabel: 'dlg.settings.proLabel',
    title: 'dlg.settings.proTitle',
  },
};
/** Colour chips drawn in CSS, so the choices show without loading any art. */
const BOARD_SWATCHES: Record<BoardTheme, string> = {
  wood: 'linear-gradient(160deg, #dda050, #ad6520)',
  playok: 'linear-gradient(#906b33, #906b33) 50% 50% / 100% 1px no-repeat, #e0b562',
  ccbridge: 'linear-gradient(#000, #000) 50% 50% / 100% 1px no-repeat, #f3ce9a',
  paper: 'linear-gradient(#000, #000) 50% 50% / 100% 1px no-repeat, #fff',
};
const PIECE_SWATCHES: Record<PieceSet, string> = {
  classic: 'radial-gradient(circle, #fdf8e6 0 45%, #b81515 46% 58%, #edd898 59%)',
  playok: 'radial-gradient(circle at 35% 30%, #ff8a80, #c62828 60%, #7f1010)',
  ccbridge: 'radial-gradient(circle, #fff 0 30%, #f00 31%)',
  retro: 'radial-gradient(circle, #000 0 30%, #fff 31% 78%, #000 79%)',
};
const prefersReducedMotion = () => typeof window !== 'undefined' && typeof window.matchMedia === 'function'
  && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const THEMES = [['dark', 'settings.themeDark'], ['light', 'settings.themeLight'], ['system', 'settings.themeSystem']] as const;
const THIRD_PARTY_NOTICES_HREF = `${import.meta.env.BASE_URL}THIRD_PARTY_NOTICES.md`;
/** Where to report a wrong or awkward translation: the translations are machine-drafted. */
const TRANSLATION_ISSUES_URL = 'https://github.com/Sir-Teo/web-xiangqi/issues';

export interface SettingsDialogProps {
  closeSettings: () => void;
  setLocale: (locale: Locale) => void;
  theme: ThemeChoice;
  setTheme: (theme: ThemeChoice) => void;
  workspaceMode: 'play' | 'analysis';
  startEngineAnalysis: () => void;
  setWorkspaceMode: (mode: 'play' | 'analysis') => void;
  assistMode: AssistMode;
  setAssistMode: (mode: AssistMode) => void;
  guideDismissed: boolean;
  setGuideDismissed: (dismissed: boolean) => void;
  /** The reader's choice; Simplified Chinese readers see it written in simplified characters. */
  notationStyle: NotationChoice;
  setNotationStyle: (style: XiangqiNotationStyle) => void;
  pieceStyle: PieceStyle;
  setPieceStyle: (style: PieceStyle) => void;
  boardLook: BoardLook;
  setBoardLook: (change: Partial<BoardLook>) => void;
  gameMode: GameMode;
  applyMode: (mode: GameMode) => void;
  orientation: BoardOrientation;
  setOrientation: (orientation: BoardOrientation) => void;
  uiDensity: 'comfortable' | 'compact';
  setUiDensity: (density: 'comfortable' | 'compact') => void;
  leftPanelOpen: boolean;
  rightPanelOpen: boolean;
  onToggleLeftPanel: () => void;
  onToggleRightPanel: () => void;
  analysisEngineMode: AnalysisEngineMode;
  setAnalysisEngineMode: (mode: AnalysisEngineMode) => void;
  searchDepth: number;
  setSearchDepth: (depth: number) => void;
  liveAnalysisDepth: number;
  engineThreadChoices: readonly number[];
  engineHashChoices: readonly number[];
  engineBootConfig: Pick<EngineBootConfig, 'threads' | 'hashMB'>;
  setEngineThreads: (threads: number | undefined) => void;
  setEngineHashMB: (hashMB: number | undefined) => void;
  aiSpeed: AiSpeed;
  handleSpeedChange: (speed: AiSpeed) => void;
  soundEnabled: boolean;
  handleSoundToggle: (enabled: boolean) => void;
  resetPreferences: () => void;
  openNewGameMenu: () => void;
}

export function SettingsDialog({
  closeSettings,
  setLocale,
  theme,
  setTheme,
  workspaceMode,
  startEngineAnalysis,
  setWorkspaceMode,
  assistMode,
  setAssistMode,
  guideDismissed,
  setGuideDismissed,
  notationStyle,
  setNotationStyle,
  pieceStyle,
  setPieceStyle,
  boardLook,
  setBoardLook,
  gameMode,
  applyMode,
  orientation,
  setOrientation,
  uiDensity,
  setUiDensity,
  leftPanelOpen,
  rightPanelOpen,
  onToggleLeftPanel,
  onToggleRightPanel,
  analysisEngineMode,
  setAnalysisEngineMode,
  searchDepth,
  setSearchDepth,
  liveAnalysisDepth,
  engineThreadChoices,
  engineHashChoices,
  engineBootConfig,
  setEngineThreads,
  setEngineHashMB,
  aiSpeed,
  handleSpeedChange,
  soundEnabled,
  handleSoundToggle,
  resetPreferences,
  openNewGameMenu
}: SettingsDialogProps) {
  const dialog = useRef<HTMLDivElement>(null);
  useDialogFocus(dialog);
  const { t, locale } = useI18n();
  return (
    <>
      <div
        className="settings-backdrop"
        onClick={closeSettings}
        aria-hidden="true"
      />
      <div
        className="settings-body"
        role="dialog"
        aria-modal="true"
        aria-label={t('settings.title')}
        id="settings-dialog"
        data-testid="settings-dialog"
        ref={dialog}
        tabIndex={-1}
      >
        <div className="settings-header">
          <h2>{t('settings.title')}</h2>
          <button
            className="settings-close-btn"
            type="button"
            onClick={closeSettings}
            aria-label={t('settings.close')}
          >
            <IconX />
          </button>
        </div>

        <div className="settings-group">
          {/* Language names in their own language plus English, so anyone can find this control. */}
          <label htmlFor="settings-language">{t('settings.language')}{locale === 'en' ? null : ' · Language'}</label>
          <select
            id="settings-language"
            className="premium-select app-select"
            value={locale}
            onChange={(event) => { if (isLocale(event.target.value)) setLocale(event.target.value); }}
            data-testid="settings-language"
          >
            {LOCALES.map((option) => (
              <option key={option.id} value={option.id} lang={option.id}>{option.draft ?? option.name}</option>
            ))}
          </select>
          {locale === 'en' ? null : (
            <p className="settings-hint" data-testid="settings-language-hint">
              {t('settings.languageHint')}{' '}
              <a href={TRANSLATION_ISSUES_URL} target="_blank" rel="noopener noreferrer">{t('dlg.settings.translationIssues')}</a>
            </p>
          )}
        </div>

        <div className="settings-group">
          <span id="settings-theme-label" className="settings-label">{t('settings.theme')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-theme-label">
            {THEMES.map(([value, key]) => (
              <button
                key={value}
                type="button"
                className={`pill-btn ${theme === value ? 'pill-btn-active' : ''}`}
                onClick={() => setTheme(value)}
                aria-pressed={theme === value}
                data-testid={`settings-theme-${value}`}
              >
                {t(key)}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-group">
          <label htmlFor="settings-workspace-mode">{t('settings.workspace')}</label>
          <select
            id="settings-workspace-mode"
            className="premium-select app-select"
            value={workspaceMode}
            onChange={(e) => e.target.value === 'analysis' ? startEngineAnalysis() : setWorkspaceMode('play')}
          >
            <option value="analysis">{t('mode.analysis')}</option>
            <option value="play">{t('mode.play')}</option>
          </select>
        </div>

        <div className="settings-group">
          <span id="settings-interface-label" className="settings-label">{t('settings.interface')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-interface-label">
            <button
              type="button"
              className={`pill-btn ${assistMode === 'coach' ? 'pill-btn-active' : ''}`}
              onClick={() => setAssistMode('coach')}
              aria-pressed={assistMode === 'coach'}
              aria-label={t(ASSIST_MODE_COPY.coach.ariaLabel)}
              title={t(ASSIST_MODE_COPY.coach.title)}
            >
              {t('dlg.settings.coach')}
            </button>
            <button
              type="button"
              className={`pill-btn ${assistMode === 'pro' ? 'pill-btn-active' : ''}`}
              onClick={() => setAssistMode('pro')}
              aria-pressed={assistMode === 'pro'}
              aria-label={t(ASSIST_MODE_COPY.pro.ariaLabel)}
              title={t(ASSIST_MODE_COPY.pro.title)}
            >
              {t('dlg.settings.pro')}
            </button>
          </div>
          {/* Visible hint: "Coach" and "Optimized" need explaining, and `title` does not exist on touch. */}
          <p className="settings-hint">{t(ASSIST_MODE_COPY[assistMode].title)}</p>
          <button type="button" className={`chip-btn settings-guide-toggle ${!guideDismissed ? 'chip-btn-primary' : ''}`}
            aria-pressed={!guideDismissed}
            aria-describedby="settings-guide-hint"
            onClick={() => {
              const dismissed = !guideDismissed;
              setGuideDismissed(dismissed);
              writeStorage(BEGINNER_GUIDE_STORAGE_KEY, String(dismissed));
            }}>
            {!guideDismissed && <IconCheck aria-hidden="true" focusable="false" />}
            {t('dlg.settings.guide')}
          </button>
          <p className="settings-hint" id="settings-guide-hint">{t('dlg.settings.guideHint')}</p>
        </div>

        <div className="settings-group">
          <span id="settings-notation-label" className="settings-label">{t('settings.notation')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-notation-label">
            {NOTATION_STYLES.map((style) => (
              <button
                key={style}
                type="button"
                className={`pill-btn ${notationStyle === style ? 'pill-btn-active' : ''}`}
                onClick={() => setNotationStyle(style)}
                aria-pressed={notationStyle === style}
                aria-label={t('dlg.settings.notationLabel', { style: NOTATION_STYLE_LABELS[style], description: t(`dlg.notation.${style}`) })}
                title={t(`dlg.notation.${style}`)}
                data-testid={`notation-style-${style}`}
              >
                {NOTATION_STYLE_LABELS[style]}
              </button>
            ))}
          </div>
          <p className="settings-hint">{t(`dlg.notation.${notationStyle}`)}</p>
        </div>

        <div className="settings-group">
          <span id="settings-piece-style-label" className="settings-label">{t('settings.pieces')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-piece-style-label">
            {PIECE_STYLES.map((style) => (
              <button
                key={style}
                type="button"
                className={`pill-btn ${pieceStyle === style ? 'pill-btn-active' : ''}`}
                onClick={() => setPieceStyle(style)}
                aria-pressed={pieceStyle === style}
                aria-label={t(style === 'letters' ? 'dlg.settings.piecesLabelLetters' : 'dlg.settings.piecesLabelTraditional', { style: PIECE_STYLE_LABELS[style], description: t(`dlg.pieceStyle.${style}`) })}
                title={t(`dlg.pieceStyle.${style}`)}
                data-testid={`piece-style-${style}`}
              >
                {PIECE_STYLE_LABELS[style]}
              </button>
            ))}
          </div>
          <p className="settings-hint">{t(`dlg.pieceStyle.${pieceStyle}`)}</p>
        </div>

        <div className="settings-group">
          <span id="settings-board-theme-label" className="settings-label">{t('dlg.settings.board')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-board-theme-label">
            {BOARD_THEMES.map((theme) => (
              <button
                key={theme}
                type="button"
                className={`pill-btn settings-look-pill ${boardLook.boardTheme === theme ? 'pill-btn-active' : ''}`}
                onClick={() => setBoardLook({ boardTheme: theme })}
                aria-pressed={boardLook.boardTheme === theme}
                data-testid={`board-theme-${theme}`}
              >
                <span className="settings-look-swatch settings-look-swatch-board" style={{ background: BOARD_SWATCHES[theme] }} aria-hidden="true" />
                {t(`dlg.settings.boardTheme.${theme}`)}
              </button>
            ))}
          </div>
        </div>

        <div className="settings-group">
          <span id="settings-piece-set-label" className="settings-label">{t('dlg.settings.pieceSet')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-piece-set-label" aria-describedby="settings-look-hint">
            {PIECE_SETS.map((set) => (
              <button
                key={set}
                type="button"
                className={`pill-btn settings-look-pill ${boardLook.pieceSet === set ? 'pill-btn-active' : ''}`}
                onClick={() => setBoardLook({ pieceSet: set })}
                aria-pressed={boardLook.pieceSet === set}
                data-testid={`piece-set-${set}`}
              >
                <span className="settings-look-swatch" style={{ background: PIECE_SWATCHES[set] }} aria-hidden="true" />
                {t(`dlg.settings.pieceSet.${set}`)}
              </button>
            ))}
          </div>
          <p className="settings-hint" id="settings-look-hint">{t('dlg.settings.lookHint')}</p>
        </div>

        <div className="settings-group">
          <span id="settings-move-animation-label" className="settings-label">{t('dlg.settings.moveAnimation')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-move-animation-label">
            {MOVE_ANIMATIONS.map((speed) => (
              <button
                key={speed}
                type="button"
                className={`pill-btn ${boardLook.moveAnimation === speed ? 'pill-btn-active' : ''}`}
                onClick={() => setBoardLook({ moveAnimation: speed })}
                aria-pressed={boardLook.moveAnimation === speed}
                data-testid={`move-animation-${speed}`}
              >
                {t(`dlg.settings.moveAnimation.${speed}`)}
              </button>
            ))}
          </div>
          {prefersReducedMotion() ? <p className="settings-hint">{t('dlg.settings.reducedMotion')}</p> : null}
        </div>

        <div className="settings-group">
          <label htmlFor="settings-game-mode">{t('settings.gameMode')}</label>
          <select
            id="settings-game-mode"
            className="premium-select app-select"
            value={gameMode}
            onChange={(e) => {
              applyMode(e.target.value as GameMode);
              closeSettings();
            }}
          >
            {GAME_MODES.map(({ mode }) => (
              <option key={mode} value={mode}>{t(`gameModeLong.${mode}`)}</option>
            ))}
          </select>
        </div>

        <div className="settings-group">
          <span id="settings-orientation-label" className="settings-label">{t('dlg.settings.orientation')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-orientation-label">
            <button
              type="button"
              className={`pill-btn ${orientation === 'red' ? 'pill-btn-active' : ''}`}
              onClick={() => setOrientation('red')}
              aria-pressed={orientation === 'red'}
            >
              {t('dlg.settings.redBottom')}
            </button>
            <button
              type="button"
              className={`pill-btn ${orientation === 'black' ? 'pill-btn-active' : ''}`}
              onClick={() => setOrientation('black')}
              aria-pressed={orientation === 'black'}
            >
              {t('dlg.settings.blackBottom')}
            </button>
          </div>
        </div>

        <div className="settings-group">
          <label htmlFor="settings-ui-density">{t('dlg.settings.density')}</label>
          <select id="settings-ui-density" className="premium-select app-select" value={uiDensity}
            onChange={event => setUiDensity(event.target.value as 'comfortable' | 'compact')}>
            <option value="compact">{t('dlg.settings.compact')}</option>
            <option value="comfortable">{t('dlg.settings.comfortable')}</option>
          </select>
          <p className="settings-hint">{t('dlg.settings.densityHint')}</p>
        </div>

        <div className="settings-group">
          <span id="settings-layout-label" className="settings-label">{t('dlg.settings.layout')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-layout-label">
            <button
              type="button"
              className={`pill-btn ${leftPanelOpen ? 'pill-btn-active' : ''}`}
              onClick={onToggleLeftPanel}
              aria-pressed={leftPanelOpen}
            >
              {t('dlg.settings.graphPanel')}
            </button>
            <button
              type="button"
              className={`pill-btn ${rightPanelOpen ? 'pill-btn-active' : ''}`}
              onClick={onToggleRightPanel}
              aria-pressed={rightPanelOpen}
            >
              {t('dlg.settings.treePanel')}
            </button>
          </div>
        </div>

        <details className="engine-advanced settings-engine-advanced" data-testid="advanced-engine-settings">
          <summary>{t('dlg.settings.advanced')}</summary>
          <p className="settings-hint">{t('dlg.settings.advancedHint')}</p>
        <div className="settings-group">
          <span id="settings-analysis-engine-label" className="settings-label">{t('dlg.settings.analysisEngine')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-analysis-engine-label">
            <button
              type="button"
              className={`pill-btn ${analysisEngineMode === 'stable' ? 'pill-btn-active' : ''}`}
              onClick={() => setAnalysisEngineMode('stable')}
              aria-pressed={analysisEngineMode === 'stable'}
              aria-label={t(ANALYSIS_ENGINE_MODE_COPY.stable.ariaLabel)}
              title={t(ANALYSIS_ENGINE_MODE_COPY.stable.title)}
            >
              {t('dlg.settings.stable')}
            </button>
            <button
              type="button"
              className={`pill-btn ${analysisEngineMode === 'optimized' ? 'pill-btn-active' : ''}`}
              onClick={() => setAnalysisEngineMode('optimized')}
              aria-pressed={analysisEngineMode === 'optimized'}
              aria-label={t(ANALYSIS_ENGINE_MODE_COPY.optimized.ariaLabel)}
              title={t(ANALYSIS_ENGINE_MODE_COPY.optimized.title)}
            >
              {t('dlg.settings.optimized')}
            </button>
          </div>
          <p className="settings-hint">{t(ANALYSIS_ENGINE_MODE_COPY[analysisEngineMode].title)}</p>
        </div>

        <div className="settings-group">
          {/* Scope lives in the tooltip to keep this label on one line. */}
          <label
            htmlFor="settings-search-depth"
            className="settings-label-value"
            title={t('dlg.settings.depthTitle')}
          >
            <span>{t('dlg.settings.depth')}</span>
            <strong>
              {searchDepth}
              {liveAnalysisDepth < searchDepth
                ? t('dlg.settings.deviceDepth', { depth: liveAnalysisDepth })
                : ''}
            </strong>
          </label>
          <input
            id="settings-search-depth"
            type="range"
            min="1"
            max="24"
            value={searchDepth}
            onChange={(e) => setSearchDepth(Number(e.target.value))}
            className="premium-slider"
          />
        </div>

        {/* Hash size: a table that fills mid-search discards work (`hash %` in the dashboard shows
           it). Changing it reboots the engine, so the label says so. */}
        {/* Downward only: the ceiling is the shipped core's thread pool. */}
        {engineThreadChoices.length > 1 ? (
          <div className="settings-group">
            <span
              id="settings-engine-threads-label"
              className="settings-label"
              title={t('dlg.settings.threadsTitle')}
            >
              {t('dlg.settings.threads')}
            </span>
            <div className="settings-inline-toggles" role="group" aria-labelledby="settings-engine-threads-label" aria-describedby="settings-engine-threads-help">
              {engineThreadChoices.map((count) => (
                <button
                  key={count}
                  type="button"
                  className={`pill-btn ${engineBootConfig.threads === count ? 'pill-btn-active' : ''}`}
                  onClick={() => setEngineThreads(count)}
                  aria-pressed={engineBootConfig.threads === count}
                  aria-label={t('dlg.settings.threadsLabel', { count })}
                >
                  {count}
                </button>
              ))}
            </div>
            <p id="settings-engine-threads-help" className="settings-help">
              {t('dlg.settings.threadsHelp')}
            </p>
          </div>
        ) : null}

        <div className="settings-group">
          <span
            id="settings-engine-hash-label"
            className="settings-label"
            title={t('dlg.settings.hashTitle')}
          >
            {t('dlg.settings.hash')}
          </span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-engine-hash-label" aria-describedby="settings-engine-hash-help">
            {engineHashChoices.map((size) => (
              <button
                key={size}
                type="button"
                className={`pill-btn ${engineBootConfig.hashMB === size ? 'pill-btn-active' : ''}`}
                onClick={() => setEngineHashMB(size)}
                aria-pressed={engineBootConfig.hashMB === size}
                aria-label={t('dlg.settings.hashLabel', { size })}
              >
                {size}MB
              </button>
            ))}
          </div>
          <p id="settings-engine-hash-help" className="settings-help">
            {t('dlg.settings.hashHelp')}
          </p>
        </div>

        <div className="settings-group">
          <button
            type="button"
            className="pill-btn settings-resource-reset"
            aria-describedby="settings-engine-defaults-help"
            onClick={() => { setEngineThreads(undefined); setEngineHashMB(undefined); }}
          >
            {t('dlg.settings.deviceDefaults')}
          </button>
          <p id="settings-engine-defaults-help" className="settings-help">
            {t('dlg.settings.deviceDefaultsHelp')}
          </p>
        </div>

        </details>

        {gameMode !== 'PvP' && (
          <div className="settings-group">
            <span id="settings-ai-speed-label" className="settings-label">{t('dlg.settings.aiSpeed')}</span>
            <div className="settings-inline-toggles" role="group" aria-labelledby="settings-ai-speed-label">
              {(['slow', 'normal', 'fast', 'step'] as AiSpeed[]).map((s) => (
                <button
                  key={s}
                  type="button"
                  className={`pill-btn ${aiSpeed === s ? 'pill-btn-active' : ''}`}
                  onClick={() => handleSpeedChange(s)}
                  aria-pressed={aiSpeed === s}
                >
                  {t(`watch.${s}`)}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="settings-group">
          <span id="settings-sound-label" className="settings-label">{t('dlg.settings.sound')}</span>
          <div className="settings-inline-toggles" role="group" aria-labelledby="settings-sound-label">
            <button
              type="button"
              className={`pill-btn ${soundEnabled ? 'pill-btn-active' : ''}`}
              onClick={() => handleSoundToggle(true)}
              aria-pressed={soundEnabled}
            >
              {t('dlg.settings.on')}
            </button>
            <button
              type="button"
              className={`pill-btn ${!soundEnabled ? 'pill-btn-active' : ''}`}
              onClick={() => handleSoundToggle(false)}
              aria-pressed={!soundEnabled}
            >
              {t('dlg.settings.off')}
            </button>
          </div>
        </div>

        <div className="settings-group">
          <a
            className="settings-link"
            href={THIRD_PARTY_NOTICES_HREF}
            target="_blank"
            rel="noreferrer noopener"
          >
            <IconLink /> {t('dlg.settings.notices')}
          </a>
          <button
            type="button"
            className="gc-btn settings-reset-btn"
            onClick={resetPreferences}
            data-testid="reset-preferences-btn"
          >
            <IconRefresh /> {t('dlg.settings.reset')}
          </button>
          <button
            type="button"
            className="gc-btn settings-reset-btn"
            onClick={openNewGameMenu}
            data-testid="settings-new-game-btn"
          >
            <IconRefresh /> {t('game.newGame')}
          </button>
        </div>
      </div>
    </>
  );
}
