export type TimerMode = 'focus' | 'shortBreak' | 'longBreak';

export type NavView = 'focus' | 'tasks' | 'analytics' | 'history';

export interface UserSettings {
  ownerId: string;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
  dailyGoalMinutes: number;
  autoStartBreak: boolean;
  autoStartFocus: boolean;
  soundOnComplete: boolean;
}

export interface TimerPreset {
  id: string;
  ownerId: string;
  name: string;
  focusMinutes: number;
  shortBreakMinutes: number;
  longBreakMinutes: number;
  cyclesBeforeLongBreak: number;
  isBuiltIn?: boolean;
}

export interface TaskCategory {
  id: string;
  ownerId: string;
  name: string;
  color: string;
  isBuiltIn?: boolean;
}

export interface FocusTask {
  id: string;
  ownerId: string;
  title: string;
  notes: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  estimatedPomodoros: number;
  completedPomodoros: number;
  status: 'active' | 'completed';
  startDate: string; // YYYY-MM-DD or ''
  endDate: string; // YYYY-MM-DD or ''
  createdAtMs: number;
  updatedAtMs: number;
}

export interface FocusSession {
  id: string;
  ownerId: string;
  mode: TimerMode;
  durationMinutes: number;
  plannedMinutes: number;
  taskId: string;
  taskTitle: string;
  categoryId: string;
  categoryName: string;
  categoryColor: string;
  dateKey: string; // YYYY-MM-DD (local date)
  hourOfDay: number; // 0..23
  loggedAtMs: number;
}

export type AmbientTrackId =
  | 'rain'
  | 'fireplace'
  | 'cafe'
  | 'brownNoise'
  | 'forestWind'
  | 'binaural';

export interface AmbientTrackConfig {
  id: AmbientTrackId;
  label: string;
  description: string;
  active: boolean;
  volume: number; // 0..1
}

export const DEFAULT_SETTINGS: UserSettings = {
  ownerId: 'local',
  focusMinutes: 25,
  shortBreakMinutes: 5,
  longBreakMinutes: 15,
  cyclesBeforeLongBreak: 4,
  dailyGoalMinutes: 120,
  autoStartBreak: false,
  autoStartFocus: false,
  soundOnComplete: true,
};

export const BUILT_IN_PRESETS: TimerPreset[] = [
  {
    id: 'builtin_classic',
    ownerId: 'system',
    name: 'Classic 25 / 5',
    focusMinutes: 25,
    shortBreakMinutes: 5,
    longBreakMinutes: 15,
    cyclesBeforeLongBreak: 4,
    isBuiltIn: true,
  },
  {
    id: 'builtin_deep',
    ownerId: 'system',
    name: 'Deep Work 50 / 10',
    focusMinutes: 50,
    shortBreakMinutes: 10,
    longBreakMinutes: 25,
    cyclesBeforeLongBreak: 3,
    isBuiltIn: true,
  },
  {
    id: 'builtin_sprint',
    ownerId: 'system',
    name: 'Sprint 15 / 3',
    focusMinutes: 15,
    shortBreakMinutes: 3,
    longBreakMinutes: 10,
    cyclesBeforeLongBreak: 4,
    isBuiltIn: true,
  },
  {
    id: 'builtin_ultradian',
    ownerId: 'system',
    name: 'Ultradian 90 / 20',
    focusMinutes: 90,
    shortBreakMinutes: 20,
    longBreakMinutes: 30,
    cyclesBeforeLongBreak: 2,
    isBuiltIn: true,
  },
];

export const BUILT_IN_CATEGORIES: TaskCategory[] = [
  { id: 'cat_deep_work', ownerId: 'system', name: 'Deep Work', color: '#2563EB', isBuiltIn: true },
  { id: 'cat_engineering', ownerId: 'system', name: 'Engineering', color: '#0F766E', isBuiltIn: true },
  { id: 'cat_design', ownerId: 'system', name: 'Design', color: '#7C3AED', isBuiltIn: true },
  { id: 'cat_writing', ownerId: 'system', name: 'Writing', color: '#D97706', isBuiltIn: true },
  { id: 'cat_learning', ownerId: 'system', name: 'Learning', color: '#0284C7', isBuiltIn: true },
  { id: 'cat_admin', ownerId: 'system', name: 'Operations', color: '#475569', isBuiltIn: true },
];

export const CATEGORY_COLOR_PALETTE: string[] = [
  '#2563EB',
  '#0F766E',
  '#7C3AED',
  '#D97706',
  '#0284C7',
  '#DC2626',
  '#059669',
  '#475569',
];

// Blueprint validation constants mirrored verbatim from firebase-blueprint.json
export const BLUEPRINT_LIMITS = {
  ID_PATTERN: /^[a-zA-Z0-9_-]{1,128}$/,
  HEX_COLOR_PATTERN: /^#[0-9a-fA-F]{6}$/,
  DATE_KEY_PATTERN: /^[0-9]{4}-[0-9]{2}-[0-9]{2}$/,
  PRESET_NAME_MAX: 50,
  CATEGORY_NAME_MAX: 40,
  TASK_TITLE_MAX: 160,
  TASK_NOTES_MAX: 500,
  FOCUS_MIN: 1,
  FOCUS_MAX: 120,
  SHORT_BREAK_MIN: 1,
  SHORT_BREAK_MAX: 30,
  LONG_BREAK_MIN: 5,
  LONG_BREAK_MAX: 60,
  CYCLES_MIN: 2,
  CYCLES_MAX: 8,
  GOAL_MIN: 15,
  GOAL_MAX: 720,
  EST_POMO_MIN: 0,
  EST_POMO_MAX: 10000,
} as const;

export function getLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function clampInt(value: number, min: number, max: number): number {
  const rounded = Math.round(Number.isFinite(value) ? value : min);
  return Math.max(min, Math.min(max, rounded));
}

export function formatMinutesHuman(totalMinutes: number): string {
  const mins = Math.max(0, Math.round(totalMinutes));
  const hours = Math.floor(mins / 60);
  const rem = mins % 60;
  if (hours === 0) return `${rem}m`;
  if (rem === 0) return `${hours}h`;
  return `${hours}h ${rem}m`;
}
