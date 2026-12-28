import React, { useState } from 'react';
import {
  Check,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Save,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  type AmbientTrackConfig,
  type AmbientTrackId,
  BLUEPRINT_LIMITS,
  clampInt,
  type FocusTask,
  formatMinutesHuman,
  type TaskCategory,
  type TimerMode,
  type TimerPreset,
  type UserSettings,
} from '../types/cadence';

interface FocusStudioProps {
  mode: TimerMode;
  secondsLeft: number;
  totalSeconds: number;
  isRunning: boolean;
  cycleCount: number;
  settings: UserSettings;
  presets: TimerPreset[];
  categories: TaskCategory[];
  activeTasks: FocusTask[];
  selectedTaskId: string;
  fallbackCategoryId: string;
  ambientTracks: AmbientTrackConfig[];
  masterVolume: number;
  ambientMuted: boolean;
  playOnlyWhileRunning: boolean;
  todayFocusMinutes: number;
  todaySessionsCount: number;
  onSelectMode: (mode: TimerMode) => void;
  onToggleRun: () => void;
  onReset: () => void;
  onSkip: () => void;
  onExtendFiveMin: () => void;
  onLogEarlySession: () => void;
  onUpdateSettings: (next: UserSettings) => void;
  onApplyPreset: (preset: TimerPreset) => void;
  onSavePreset: (name: string) => void;
  onDeletePreset: (id: string) => void;
  onSelectTask: (taskId: string) => void;
  onSelectFallbackCategory: (catId: string) => void;
  onToggleAmbientTrack: (id: AmbientTrackId) => void;
  onChangeAmbientVolume: (id: AmbientTrackId, volume: number) => void;
  onChangeMasterVolume: (volume: number) => void;
  onToggleMute: () => void;
  onTogglePlayOnlyWhileRunning: () => void;
  onGoToTasks: () => void;
}

const MODE_META: Record<TimerMode, { label: string; shortLabel: string; accentStroke: string }> = {
  focus: { label: 'Focus Session', shortLabel: 'Focus', accentStroke: '#2563EB' },
  shortBreak: { label: 'Short Break', shortLabel: 'Short Break', accentStroke: '#059669' },
  longBreak: { label: 'Long Break', shortLabel: 'Long Break', accentStroke: '#0D9488' },
};

export const FocusStudio: React.FC<FocusStudioProps> = ({
  mode,
  secondsLeft,
  totalSeconds,
  isRunning,
  cycleCount,
  settings,
  presets,
  categories,
  activeTasks,
  selectedTaskId,
  fallbackCategoryId,
  ambientTracks,
  masterVolume,
  ambientMuted,
  playOnlyWhileRunning,
  todayFocusMinutes,
  todaySessionsCount,
  onSelectMode,
  onToggleRun,
  onReset,
  onSkip,
  onExtendFiveMin,
  onLogEarlySession,
  onUpdateSettings,
  onApplyPreset,
  onSavePreset,
  onDeletePreset,
  onSelectTask,
  onSelectFallbackCategory,
  onToggleAmbientTrack,
  onChangeAmbientVolume,
  onChangeMasterVolume,
  onToggleMute,
  onTogglePlayOnlyWhileRunning,
  onGoToTasks,
}) => {
  const [showCustomLengths, setShowCustomLengths] = useState(false);
  const [presetName, setPresetName] = useState('');
  const [draftSettings, setDraftSettings] = useState<UserSettings>(settings);

  // Sync draft when external settings change (e.g. applying a preset or cloud load)
  React.useEffect(() => {
    setDraftSettings(settings);
  }, [settings]);

  const mins = Math.floor(secondsLeft / 60);
  const secs = secondsLeft % 60;
  const timeFormatted = `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;

  const progress = totalSeconds > 0 ? Math.min(1, Math.max(0, (totalSeconds - secondsLeft) / totalSeconds)) : 0;
  const elapsedSeconds = Math.max(0, totalSeconds - secondsLeft);
  const canLogEarly = mode === 'focus' && elapsedSeconds >= 60;

  const radius = 124;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progress);

  const selectedTask = activeTasks.find((t) => t.id === selectedTaskId) ?? null;
  const activeCategory =
    selectedTask
      ? { id: selectedTask.categoryId, name: selectedTask.categoryName, color: selectedTask.categoryColor }
      : categories.find((c) => c.id === fallbackCategoryId) ?? categories[0];

  const activeSoundsCount = ambientTracks.filter((t) => t.active).length;

  const handleSaveCustomDurations = (e: React.FormEvent) => {
    e.preventDefault();
    onUpdateSettings({
      ...draftSettings,
      focusMinutes: clampInt(draftSettings.focusMinutes, BLUEPRINT_LIMITS.FOCUS_MIN, BLUEPRINT_LIMITS.FOCUS_MAX),
      shortBreakMinutes: clampInt(draftSettings.shortBreakMinutes, BLUEPRINT_LIMITS.SHORT_BREAK_MIN, BLUEPRINT_LIMITS.SHORT_BREAK_MAX),
      longBreakMinutes: clampInt(draftSettings.longBreakMinutes, BLUEPRINT_LIMITS.LONG_BREAK_MIN, BLUEPRINT_LIMITS.LONG_BREAK_MAX),
      cyclesBeforeLongBreak: clampInt(draftSettings.cyclesBeforeLongBreak, BLUEPRINT_LIMITS.CYCLES_MIN, BLUEPRINT_LIMITS.CYCLES_MAX),
      dailyGoalMinutes: clampInt(draftSettings.dailyGoalMinutes, BLUEPRINT_LIMITS.GOAL_MIN, BLUEPRINT_LIMITS.GOAL_MAX),
    });
  };

  const handleCreatePreset = () => {
    const trimmed = presetName.trim();
    if (!trimmed) return;
    onUpdateSettings(draftSettings);
    onSavePreset(trimmed);
    setPresetName('');
  };

  const isFocus = mode === 'focus';
  const currentCycleIndex = (cycleCount % settings.cyclesBeforeLongBreak) + 1;
  const goalPct = Math.min(100, Math.round((todayFocusMinutes / Math.max(1, settings.dailyGoalMinutes)) * 100));

  return (
    <div className="space-y-8">
      {/* Main 12-col split: Timer Stage (7) + Ambient Mixer & Focus Target (5) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left 7 cols: Focal Timer Stage */}
        <section className="xl:col-span-7 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 sm:p-8 flex flex-col justify-between">
          {/* Phase Switcher & Cycle Context */}
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div
              role="tablist"
              aria-label="Timer phase"
              className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg"
            >
              {(['focus', 'shortBreak', 'longBreak'] as TimerMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  role="tab"
                  aria-selected={mode === m}
                  onClick={() => onSelectMode(m)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    mode === m
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {MODE_META[m].shortLabel}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              <span>Cycle {currentCycleIndex} of {settings.cyclesBeforeLongBreak}</span>
              <span aria-hidden="true">·</span>
              <span>Today {formatMinutesHuman(todayFocusMinutes)} ({goalPct}%)</span>
            </div>
          </div>

          {/* Center Precision Dial */}
          <div className="my-8 flex flex-col items-center justify-center">
            <div className="relative w-[276px] h-[276px] flex items-center justify-center">
              <svg
                className="w-full h-full -rotate-90"
                viewBox="0 0 276 276"
                aria-hidden="true"
              >
                <circle
                  cx="138"
                  cy="138"
                  r={radius}
                  fill="none"
                  strokeWidth="6"
                  className="stroke-slate-100 dark:stroke-slate-800"
                />
                <circle
                  cx="138"
                  cy="138"
                  r={radius}
                  fill="none"
                  strokeWidth="6"
                  strokeLinecap="round"
                  stroke={MODE_META[mode].accentStroke}
                  strokeDasharray={circumference}
                  strokeDashoffset={dashOffset}
                  className="transition-[stroke-dashoffset] duration-300 ease-out"
                />
              </svg>

              <div className="absolute inset-0 flex flex-col items-center justify-center text-center px-6">
                <span className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                  {MODE_META[mode].label}
                </span>
                <div
                  aria-live="off"
                  className="font-mono text-6xl font-medium tracking-tight text-slate-900 dark:text-slate-50 tabular-nums select-none"
                >
                  {timeFormatted}
                </div>
                <div className="mt-3 flex items-center gap-1.5 max-w-[200px] text-xs text-slate-500 dark:text-slate-400">
                  <span
                    className="w-2 h-2 rounded-xs shrink-0"
                    style={{ backgroundColor: activeCategory?.color ?? '#2563EB' }}
                  />
                  <span className="truncate">
                    {selectedTask ? selectedTask.title : activeCategory?.name ?? 'Deep Work'}
                  </span>
                </div>
              </div>
            </div>

            {/* Primary & Secondary Action Bar */}
            <div className="mt-7 flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={onToggleRun}
                className={`inline-flex items-center gap-2 px-7 py-2.5 text-sm font-semibold text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600 ${
                  isFocus
                    ? 'bg-blue-600 hover:bg-blue-700'
                    : 'bg-emerald-600 hover:bg-emerald-700'
                }`}
              >
                {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                <span>{isRunning ? 'Pause' : isFocus ? 'Start Focus' : 'Start Break'}</span>
              </button>

              <button
                type="button"
                onClick={onReset}
                title="Reset timer (R)"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Reset</span>
              </button>

              <button
                type="button"
                onClick={onExtendFiveMin}
                className="px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors tabular-nums whitespace-nowrap shrink-0 cursor-pointer"
              >
                +5 min
              </button>

              <button
                type="button"
                onClick={onSkip}
                title="Skip to next phase (S)"
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SkipForward className="w-4 h-4" />
                <span>Skip</span>
              </button>

              {canLogEarly && (
                <button
                  type="button"
                  onClick={onLogEarlySession}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 text-sm font-medium text-blue-700 dark:text-blue-400 border border-blue-200 dark:border-blue-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>Complete &amp; Log ({Math.floor(elapsedSeconds / 60)}m)</span>
                </button>
              )}
            </div>
          </div>

          {/* Preset Bar & Custom Timer Lengths Toggle */}
          <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {presets.map((preset) => {
                  const isCurrent =
                    settings.focusMinutes === preset.focusMinutes &&
                    settings.shortBreakMinutes === preset.shortBreakMinutes &&
                    settings.longBreakMinutes === preset.longBreakMinutes &&
                    settings.cyclesBeforeLongBreak === preset.cyclesBeforeLongBreak;

                  return (
                    <div key={preset.id} className="inline-flex items-center">
                      <button
                        type="button"
                        onClick={() => onApplyPreset(preset)}
                        className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                          isCurrent
                            ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                            : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:border-slate-300 dark:hover:border-slate-600'
                        }`}
                      >
                        {preset.name}
                      </button>
                      {!preset.isBuiltIn && (
                        <button
                          type="button"
                          onClick={() => onDeletePreset(preset.id)}
                          aria-label={`Delete preset ${preset.name}`}
                          className="ml-0.5 p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <button
                type="button"
                onClick={() => setShowCustomLengths((prev) => !prev)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white whitespace-nowrap shrink-0 cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>{showCustomLengths ? 'Hide Timer Lengths' : 'Customize Lengths'}</span>
              </button>
            </div>

            {showCustomLengths && (
              <form
                onSubmit={handleSaveCustomDurations}
                className="pt-4 border-t border-slate-100 dark:border-slate-800/80 space-y-4"
              >
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                  <label className="block">
                    <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Focus (min)</span>
                    <input
                      type="number"
                      min={BLUEPRINT_LIMITS.FOCUS_MIN}
                      max={BLUEPRINT_LIMITS.FOCUS_MAX}
                      value={draftSettings.focusMinutes}
                      onChange={(e) => setDraftSettings({ ...draftSettings, focusMinutes: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Short break</span>
                    <input
                      type="number"
                      min={BLUEPRINT_LIMITS.SHORT_BREAK_MIN}
                      max={BLUEPRINT_LIMITS.SHORT_BREAK_MAX}
                      value={draftSettings.shortBreakMinutes}
                      onChange={(e) => setDraftSettings({ ...draftSettings, shortBreakMinutes: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Long break</span>
                    <input
                      type="number"
                      min={BLUEPRINT_LIMITS.LONG_BREAK_MIN}
                      max={BLUEPRINT_LIMITS.LONG_BREAK_MAX}
                      value={draftSettings.longBreakMinutes}
                      onChange={(e) => setDraftSettings({ ...draftSettings, longBreakMinutes: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Cycles</span>
                    <input
                      type="number"
                      min={BLUEPRINT_LIMITS.CYCLES_MIN}
                      max={BLUEPRINT_LIMITS.CYCLES_MAX}
                      value={draftSettings.cyclesBeforeLongBreak}
                      onChange={(e) => setDraftSettings({ ...draftSettings, cyclesBeforeLongBreak: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                  </label>
                  <label className="block">
                    <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Daily goal (m)</span>
                    <input
                      type="number"
                      min={BLUEPRINT_LIMITS.GOAL_MIN}
                      max={BLUEPRINT_LIMITS.GOAL_MAX}
                      step={15}
                      value={draftSettings.dailyGoalMinutes}
                      onChange={(e) => setDraftSettings({ ...draftSettings, dailyGoalMinutes: Number(e.target.value) })}
                      className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center gap-5 text-xs text-slate-600 dark:text-slate-300">
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftSettings.autoStartBreak}
                      onChange={(e) => setDraftSettings({ ...draftSettings, autoStartBreak: e.target.checked })}
                      className="rounded border-slate-300"
                    />
                    <span>Auto-start breaks</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftSettings.autoStartFocus}
                      onChange={(e) => setDraftSettings({ ...draftSettings, autoStartFocus: e.target.checked })}
                      className="rounded border-slate-300"
                    />
                    <span>Auto-start next focus</span>
                  </label>
                  <label className="inline-flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={draftSettings.soundOnComplete}
                      onChange={(e) => setDraftSettings({ ...draftSettings, soundOnComplete: e.target.checked })}
                      className="rounded border-slate-300"
                    />
                    <span>Completion chime</span>
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <div className="flex items-center gap-2 flex-1 min-w-[220px]">
                    <input
                      type="text"
                      maxLength={BLUEPRINT_LIMITS.PRESET_NAME_MAX}
                      placeholder="Save as preset name..."
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      className="flex-1 px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
                    />
                    <button
                      type="button"
                      onClick={handleCreatePreset}
                      disabled={!presetName.trim()}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-md hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Save className="w-3.5 h-3.5" />
                      <span>Save Preset</span>
                    </button>
                  </div>

                  <button
                    type="submit"
                    className="px-4 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Apply Lengths
                  </button>
                </div>
              </form>
            )}
          </div>
        </section>

        {/* Right 5 cols: Active Focus Target + Ambient Soundscape Mixer */}
        <section className="xl:col-span-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 flex flex-col justify-between gap-6">
          {/* Active Focus Target */}
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Active Focus Target</h2>
              <button
                type="button"
                onClick={onGoToTasks}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Manage Tasks</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <label className="block">
                <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Linked Task</span>
                <select
                  value={selectedTaskId}
                  onChange={(e) => onSelectTask(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
                >
                  <option value="">Open focus (no specific task)</option>
                  {activeTasks.map((task) => (
                    <option key={task.id} value={task.id}>
                      {task.title} ({task.estimatedPomodoros === 0 ? `${task.completedPomodoros} · Unlimited` : `${task.completedPomodoros}/${task.estimatedPomodoros}`})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Category</span>
                <select
                  value={selectedTask ? selectedTask.categoryId : fallbackCategoryId}
                  disabled={Boolean(selectedTask)}
                  onChange={(e) => onSelectFallbackCategory(e.target.value)}
                  className="w-full px-3 py-2 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 disabled:opacity-60"
                >
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400 pt-1 tabular-nums">
              <span>
                {selectedTask
                  ? selectedTask.estimatedPomodoros === 0
                    ? `${selectedTask.completedPomodoros} ${selectedTask.completedPomodoros === 1 ? 'pomodoro' : 'pomodoros'} logged · Unlimited sessions`
                    : `${selectedTask.completedPomodoros} of ${selectedTask.estimatedPomodoros} pomodoros logged`
                  : `${todaySessionsCount} sessions completed today`}
              </span>
              <span>Space to start · R to reset</span>
            </div>
          </div>

          <hr className="border-slate-200 dark:border-slate-800" />

          {/* Procedural Ambient Soundscape Mixer */}
          <div className="space-y-4 flex-1 flex flex-col">
            <div className="flex items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Ambient Soundscape</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {activeSoundsCount === 0
                    ? 'Layer procedural audio for deeper focus'
                    : `${activeSoundsCount} active ${activeSoundsCount === 1 ? 'layer' : 'layers'}${playOnlyWhileRunning && !isRunning ? ' · waits for timer' : ''}`}
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={onToggleMute}
                  aria-label={ambientMuted ? 'Unmute ambient audio' : 'Mute ambient audio'}
                  className="p-2 rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                >
                  {ambientMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <input
                  type="range"
                  aria-label="Master ambient volume"
                  min={0}
                  max={1}
                  step={0.05}
                  value={ambientMuted ? 0 : masterVolume}
                  onChange={(e) => onChangeMasterVolume(Number(e.target.value))}
                  className="w-20 cursor-pointer"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800/80 border-y border-slate-100 dark:border-slate-800/80">
              {ambientTracks.map((track) => (
                <div key={track.id} className="py-2.5 flex items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={() => onToggleAmbientTrack(track.id)}
                    aria-pressed={track.active}
                    className="flex items-center gap-3 text-left min-w-0 flex-1 group cursor-pointer"
                  >
                    <span
                      className={`w-8 h-5 rounded-md flex items-center transition-colors p-0.5 shrink-0 ${
                        track.active
                          ? 'bg-blue-600 justify-end'
                          : 'bg-slate-200 dark:bg-slate-700 justify-start'
                      }`}
                    >
                      <span className="w-4 h-4 rounded-sm bg-white shadow-xs" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                        {track.label}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                        {track.description}
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-2 shrink-0">
                    <input
                      type="range"
                      aria-label={`${track.label} volume`}
                      min={0}
                      max={1}
                      step={0.05}
                      value={track.volume}
                      disabled={!track.active}
                      onChange={(e) => onChangeAmbientVolume(track.id, Number(e.target.value))}
                      className="w-20 disabled:opacity-35 cursor-pointer"
                    />
                    <span className="w-8 text-right text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                      {Math.round(track.volume * 100)}%
                    </span>
                  </div>
                </div>
              ))}
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-slate-600 dark:text-slate-400 cursor-pointer pt-1">
              <input
                type="checkbox"
                checked={playOnlyWhileRunning}
                onChange={onTogglePlayOnlyWhileRunning}
                className="rounded border-slate-300"
              />
              <span>Play soundscape only while timer is running</span>
            </label>
          </div>
        </section>
      </div>
    </div>
  );
};
