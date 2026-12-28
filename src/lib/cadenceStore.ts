import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from './firebase';
import {
  BLUEPRINT_LIMITS,
  BUILT_IN_CATEGORIES,
  clampInt,
  DEFAULT_SETTINGS,
  type FocusSession,
  type FocusTask,
  getLocalDateKey,
  type TaskCategory,
  type TimerMode,
  type TimerPreset,
  type UserSettings,
} from '../types/cadence';

const LOCAL_KEY = 'cadence_local_workspace_v1';

interface LocalWorkspaceSnapshot {
  settings: UserSettings;
  presets: TimerPreset[];
  categories: TaskCategory[];
  tasks: FocusTask[];
  sessions: FocusSession[];
}

export function loadLocalWorkspace(): LocalWorkspaceSnapshot {
  try {
    const raw = window.localStorage.getItem(LOCAL_KEY);
    if (!raw) {
      return {
        settings: DEFAULT_SETTINGS,
        presets: [],
        categories: [],
        tasks: [],
        sessions: [],
      };
    }
    const parsed = JSON.parse(raw) as Partial<LocalWorkspaceSnapshot>;
    return {
      settings: { ...DEFAULT_SETTINGS, ...(parsed.settings ?? {}) },
      presets: Array.isArray(parsed.presets) ? parsed.presets : [],
      categories: Array.isArray(parsed.categories) ? parsed.categories : [],
      tasks: Array.isArray(parsed.tasks) ? parsed.tasks : [],
      sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    };
  } catch {
    return {
      settings: DEFAULT_SETTINGS,
      presets: [],
      categories: [],
      tasks: [],
      sessions: [],
    };
  }
}

export function saveLocalWorkspace(snapshot: LocalWorkspaceSnapshot): void {
  try {
    window.localStorage.setItem(LOCAL_KEY, JSON.stringify(snapshot));
  } catch {
    // Ignore quota errors in private mode
  }
}

function sanitizeText(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

function sanitizeColor(value: string): string {
  return BLUEPRINT_LIMITS.HEX_COLOR_PATTERN.test(value) ? value : '#2563EB';
}

function sanitizeId(value: string, fallback: string): string {
  return BLUEPRINT_LIMITS.ID_PATTERN.test(value) ? value : fallback;
}

function sanitizeOptionalDate(value: unknown): string {
  if (typeof value !== 'string') return '';
  const trimmed = value.trim();
  return BLUEPRINT_LIMITS.DATE_KEY_PATTERN.test(trimmed) ? trimmed : '';
}

function normalizeDateRange(start: unknown, end: unknown): { startDate: string; endDate: string } {
  const startDate = sanitizeOptionalDate(start);
  let endDate = sanitizeOptionalDate(end);
  if (startDate && endDate && endDate < startDate) {
    endDate = startDate;
  }
  return { startDate, endDate };
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

export async function ensureUserSettingsDoc(uid: string): Promise<UserSettings> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const data = snap.data();
      return {
        ownerId: uid,
        focusMinutes: clampInt(Number(data.focusMinutes), BLUEPRINT_LIMITS.FOCUS_MIN, BLUEPRINT_LIMITS.FOCUS_MAX),
        shortBreakMinutes: clampInt(Number(data.shortBreakMinutes), BLUEPRINT_LIMITS.SHORT_BREAK_MIN, BLUEPRINT_LIMITS.SHORT_BREAK_MAX),
        longBreakMinutes: clampInt(Number(data.longBreakMinutes), BLUEPRINT_LIMITS.LONG_BREAK_MIN, BLUEPRINT_LIMITS.LONG_BREAK_MAX),
        cyclesBeforeLongBreak: clampInt(Number(data.cyclesBeforeLongBreak), BLUEPRINT_LIMITS.CYCLES_MIN, BLUEPRINT_LIMITS.CYCLES_MAX),
        dailyGoalMinutes: clampInt(Number(data.dailyGoalMinutes), BLUEPRINT_LIMITS.GOAL_MIN, BLUEPRINT_LIMITS.GOAL_MAX),
        autoStartBreak: Boolean(data.autoStartBreak),
        autoStartFocus: Boolean(data.autoStartFocus),
        soundOnComplete: Boolean(data.soundOnComplete),
      };
    }

    const initialPayload = {
      ownerId: uid,
      focusMinutes: DEFAULT_SETTINGS.focusMinutes,
      shortBreakMinutes: DEFAULT_SETTINGS.shortBreakMinutes,
      longBreakMinutes: DEFAULT_SETTINGS.longBreakMinutes,
      cyclesBeforeLongBreak: DEFAULT_SETTINGS.cyclesBeforeLongBreak,
      dailyGoalMinutes: DEFAULT_SETTINGS.dailyGoalMinutes,
      autoStartBreak: DEFAULT_SETTINGS.autoStartBreak,
      autoStartFocus: DEFAULT_SETTINGS.autoStartFocus,
      soundOnComplete: DEFAULT_SETTINGS.soundOnComplete,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, initialPayload);
    return { ...DEFAULT_SETTINGS, ownerId: uid };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function updateCloudSettings(uid: string, next: UserSettings): Promise<UserSettings> {
  const path = `users/${uid}`;
  const sanitized: UserSettings = {
    ownerId: uid,
    focusMinutes: clampInt(next.focusMinutes, BLUEPRINT_LIMITS.FOCUS_MIN, BLUEPRINT_LIMITS.FOCUS_MAX),
    shortBreakMinutes: clampInt(next.shortBreakMinutes, BLUEPRINT_LIMITS.SHORT_BREAK_MIN, BLUEPRINT_LIMITS.SHORT_BREAK_MAX),
    longBreakMinutes: clampInt(next.longBreakMinutes, BLUEPRINT_LIMITS.LONG_BREAK_MIN, BLUEPRINT_LIMITS.LONG_BREAK_MAX),
    cyclesBeforeLongBreak: clampInt(next.cyclesBeforeLongBreak, BLUEPRINT_LIMITS.CYCLES_MIN, BLUEPRINT_LIMITS.CYCLES_MAX),
    dailyGoalMinutes: clampInt(next.dailyGoalMinutes, BLUEPRINT_LIMITS.GOAL_MIN, BLUEPRINT_LIMITS.GOAL_MAX),
    autoStartBreak: Boolean(next.autoStartBreak),
    autoStartFocus: Boolean(next.autoStartFocus),
    soundOnComplete: Boolean(next.soundOnComplete),
  };

  try {
    await updateDoc(doc(db, 'users', uid), {
      focusMinutes: sanitized.focusMinutes,
      shortBreakMinutes: sanitized.shortBreakMinutes,
      longBreakMinutes: sanitized.longBreakMinutes,
      cyclesBeforeLongBreak: sanitized.cyclesBeforeLongBreak,
      dailyGoalMinutes: sanitized.dailyGoalMinutes,
      autoStartBreak: sanitized.autoStartBreak,
      autoStartFocus: sanitized.autoStartFocus,
      soundOnComplete: sanitized.soundOnComplete,
      updatedAt: serverTimestamp(),
    });
    return sanitized;
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function fetchUserWorkspace(uid: string): Promise<{
  settings: UserSettings;
  presets: TimerPreset[];
  categories: TaskCategory[];
  tasks: FocusTask[];
  sessions: FocusSession[];
}> {
  const settings = await ensureUserSettingsDoc(uid);

  const presetsPath = `users/${uid}/presets`;
  const categoriesPath = `users/${uid}/categories`;
  const tasksPath = `users/${uid}/tasks`;
  const sessionsPath = `users/${uid}/sessions`;

  const [presetsSnap, categoriesSnap, tasksSnap, sessionsSnap] = await Promise.all([
    getDocs(query(collection(db, presetsPath), where('ownerId', '==', uid), limit(30))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, presetsPath),
    ),
    getDocs(query(collection(db, categoriesPath), where('ownerId', '==', uid), limit(30))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, categoriesPath),
    ),
    getDocs(query(collection(db, tasksPath), where('ownerId', '==', uid), limit(150))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, tasksPath),
    ),
    getDocs(query(collection(db, sessionsPath), where('ownerId', '==', uid), limit(300))).catch((err) =>
      handleFirestoreError(err, OperationType.LIST, sessionsPath),
    ),
  ]);

  const presets: TimerPreset[] = presetsSnap.docs.map((d) => {
    const v = d.data();
    return {
      id: d.id,
      ownerId: uid,
      name: String(v.name ?? 'Custom'),
      focusMinutes: Number(v.focusMinutes ?? 25),
      shortBreakMinutes: Number(v.shortBreakMinutes ?? 5),
      longBreakMinutes: Number(v.longBreakMinutes ?? 15),
      cyclesBeforeLongBreak: Number(v.cyclesBeforeLongBreak ?? 4),
    };
  });

  const categories: TaskCategory[] = categoriesSnap.docs.map((d) => {
    const v = d.data();
    return {
      id: d.id,
      ownerId: uid,
      name: String(v.name ?? 'General'),
      color: sanitizeColor(String(v.color ?? '#2563EB')),
    };
  });

  const tasks: FocusTask[] = tasksSnap.docs
    .map((d) => {
      const v = d.data();
      return {
        id: d.id,
        ownerId: uid,
        title: String(v.title ?? ''),
        notes: String(v.notes ?? ''),
        categoryId: String(v.categoryId ?? 'cat_deep_work'),
        categoryName: String(v.categoryName ?? 'Deep Work'),
        categoryColor: sanitizeColor(String(v.categoryColor ?? '#2563EB')),
        estimatedPomodoros: Number(v.estimatedPomodoros ?? 1),
        completedPomodoros: Number(v.completedPomodoros ?? 0),
        status: (v.status === 'completed' ? 'completed' : 'active') as 'active' | 'completed',
        startDate: sanitizeOptionalDate(v.startDate),
        endDate: sanitizeOptionalDate(v.endDate),
        createdAtMs: timestampToMs(v.createdAt),
        updatedAtMs: timestampToMs(v.updatedAt),
      };
    })
    .sort((a, b) => b.createdAtMs - a.createdAtMs);

  const sessions: FocusSession[] = sessionsSnap.docs
    .map((d) => {
      const v = d.data();
      return {
        id: d.id,
        ownerId: uid,
        mode: (v.mode === 'shortBreak' || v.mode === 'longBreak' ? v.mode : 'focus') as TimerMode,
        durationMinutes: Number(v.durationMinutes ?? 25),
        plannedMinutes: Number(v.plannedMinutes ?? 25),
        taskId: String(v.taskId ?? ''),
        taskTitle: String(v.taskTitle ?? ''),
        categoryId: String(v.categoryId ?? 'cat_deep_work'),
        categoryName: String(v.categoryName ?? 'Deep Work'),
        categoryColor: sanitizeColor(String(v.categoryColor ?? '#2563EB')),
        dateKey: String(v.dateKey ?? getLocalDateKey()),
        hourOfDay: Number(v.hourOfDay ?? 9),
        loggedAtMs: Number(v.loggedAtMs ?? timestampToMs(v.createdAt)),
      };
    })
    .sort((a, b) => b.loggedAtMs - a.loggedAtMs);

  return { settings, presets, categories, tasks, sessions };
}

export async function createCloudPreset(
  uid: string,
  input: Omit<TimerPreset, 'id' | 'ownerId' | 'isBuiltIn'>,
): Promise<TimerPreset> {
  const colPath = `users/${uid}/presets`;
  const ref = doc(collection(db, colPath));
  const payload = {
    ownerId: uid,
    name: sanitizeText(input.name, BLUEPRINT_LIMITS.PRESET_NAME_MAX) || 'Custom Preset',
    focusMinutes: clampInt(input.focusMinutes, BLUEPRINT_LIMITS.FOCUS_MIN, BLUEPRINT_LIMITS.FOCUS_MAX),
    shortBreakMinutes: clampInt(input.shortBreakMinutes, BLUEPRINT_LIMITS.SHORT_BREAK_MIN, BLUEPRINT_LIMITS.SHORT_BREAK_MAX),
    longBreakMinutes: clampInt(input.longBreakMinutes, BLUEPRINT_LIMITS.LONG_BREAK_MIN, BLUEPRINT_LIMITS.LONG_BREAK_MAX),
    cyclesBeforeLongBreak: clampInt(input.cyclesBeforeLongBreak, BLUEPRINT_LIMITS.CYCLES_MIN, BLUEPRINT_LIMITS.CYCLES_MAX),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: ref.id,
      ownerId: uid,
      name: payload.name,
      focusMinutes: payload.focusMinutes,
      shortBreakMinutes: payload.shortBreakMinutes,
      longBreakMinutes: payload.longBreakMinutes,
      cyclesBeforeLongBreak: payload.cyclesBeforeLongBreak,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${ref.id}`);
  }
}

export async function deleteCloudPreset(uid: string, presetId: string): Promise<void> {
  const path = `users/${uid}/presets/${presetId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCloudCategory(
  uid: string,
  name: string,
  color: string,
): Promise<TaskCategory> {
  const colPath = `users/${uid}/categories`;
  const ref = doc(collection(db, colPath));
  const payload = {
    ownerId: uid,
    name: sanitizeText(name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX) || 'Category',
    color: sanitizeColor(color),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: ref.id,
      ownerId: uid,
      name: payload.name,
      color: payload.color,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${ref.id}`);
  }
}

export async function deleteCloudCategory(uid: string, categoryId: string): Promise<void> {
  const path = `users/${uid}/categories/${categoryId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCloudTask(
  uid: string,
  input: {
    title: string;
    notes: string;
    category: TaskCategory;
    estimatedPomodoros: number;
    startDate: string;
    endDate: string;
  },
): Promise<FocusTask> {
  const colPath = `users/${uid}/tasks`;
  const ref = doc(collection(db, colPath));
  const now = Date.now();
  const { startDate, endDate } = normalizeDateRange(input.startDate, input.endDate);
  const payload = {
    ownerId: uid,
    title: sanitizeText(input.title, BLUEPRINT_LIMITS.TASK_TITLE_MAX) || 'Untitled task',
    notes: sanitizeText(input.notes, BLUEPRINT_LIMITS.TASK_NOTES_MAX),
    categoryId: sanitizeId(input.category.id, 'cat_deep_work'),
    categoryName: sanitizeText(input.category.name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX) || 'Deep Work',
    categoryColor: sanitizeColor(input.category.color),
    estimatedPomodoros: clampInt(input.estimatedPomodoros, BLUEPRINT_LIMITS.EST_POMO_MIN, BLUEPRINT_LIMITS.EST_POMO_MAX),
    completedPomodoros: 0,
    status: 'active' as const,
    startDate,
    endDate,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: ref.id,
      ownerId: uid,
      title: payload.title,
      notes: payload.notes,
      categoryId: payload.categoryId,
      categoryName: payload.categoryName,
      categoryColor: payload.categoryColor,
      estimatedPomodoros: payload.estimatedPomodoros,
      completedPomodoros: 0,
      status: 'active',
      startDate: payload.startDate,
      endDate: payload.endDate,
      createdAtMs: now,
      updatedAtMs: now,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${ref.id}`);
  }
}

export async function updateCloudTaskDetails(
  uid: string,
  taskId: string,
  updates: {
    title: string;
    notes: string;
    category: TaskCategory;
    estimatedPomodoros: number;
    startDate: string;
    endDate: string;
  },
): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  const { startDate, endDate } = normalizeDateRange(updates.startDate, updates.endDate);
  try {
    await updateDoc(doc(db, path), {
      title: sanitizeText(updates.title, BLUEPRINT_LIMITS.TASK_TITLE_MAX) || 'Untitled task',
      notes: sanitizeText(updates.notes, BLUEPRINT_LIMITS.TASK_NOTES_MAX),
      categoryId: sanitizeId(updates.category.id, 'cat_deep_work'),
      categoryName: sanitizeText(updates.category.name, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX) || 'Deep Work',
      categoryColor: sanitizeColor(updates.category.color),
      estimatedPomodoros: clampInt(updates.estimatedPomodoros, BLUEPRINT_LIMITS.EST_POMO_MIN, BLUEPRINT_LIMITS.EST_POMO_MAX),
      startDate,
      endDate,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function incrementCloudTaskPomodoro(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      completedPomodoros: increment(1),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function completeCloudTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await updateDoc(doc(db, path), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCloudTask(uid: string, taskId: string): Promise<void> {
  const path = `users/${uid}/tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function createCloudSession(
  uid: string,
  input: Omit<FocusSession, 'id' | 'ownerId'>,
): Promise<FocusSession> {
  const colPath = `users/${uid}/sessions`;
  const ref = doc(collection(db, colPath));
  const payload = {
    ownerId: uid,
    mode: input.mode,
    durationMinutes: clampInt(input.durationMinutes, 1, 180),
    plannedMinutes: clampInt(input.plannedMinutes, 1, 180),
    taskId: input.taskId ? sanitizeId(input.taskId, '') : '',
    taskTitle: sanitizeText(input.taskTitle, BLUEPRINT_LIMITS.TASK_TITLE_MAX),
    categoryId: sanitizeId(input.categoryId, 'cat_deep_work'),
    categoryName: sanitizeText(input.categoryName, BLUEPRINT_LIMITS.CATEGORY_NAME_MAX) || 'Deep Work',
    categoryColor: sanitizeColor(input.categoryColor),
    dateKey: BLUEPRINT_LIMITS.DATE_KEY_PATTERN.test(input.dateKey) ? input.dateKey : getLocalDateKey(),
    hourOfDay: clampInt(input.hourOfDay, 0, 23),
    loggedAtMs: Math.round(input.loggedAtMs),
    createdAt: serverTimestamp(),
  };

  try {
    await setDoc(ref, payload);
    return {
      id: ref.id,
      ownerId: uid,
      mode: payload.mode,
      durationMinutes: payload.durationMinutes,
      plannedMinutes: payload.plannedMinutes,
      taskId: payload.taskId,
      taskTitle: payload.taskTitle,
      categoryId: payload.categoryId,
      categoryName: payload.categoryName,
      categoryColor: payload.categoryColor,
      dateKey: payload.dateKey,
      hourOfDay: payload.hourOfDay,
      loggedAtMs: payload.loggedAtMs,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${colPath}/${ref.id}`);
  }
}

export async function deleteCloudSession(uid: string, sessionId: string): Promise<void> {
  const path = `users/${uid}/sessions/${sessionId}`;
  try {
    await deleteDoc(doc(db, path));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function buildSampleWeekSessions(ownerId: string): Omit<FocusSession, 'id'>[] {
  const now = new Date();
  const samplePlan = [
    { daysAgo: 6, hour: 9, mins: 50, cat: BUILT_IN_CATEGORIES[1], title: 'API rate limiter design' },
    { daysAgo: 5, hour: 10, mins: 25, cat: BUILT_IN_CATEGORIES[0], title: 'Quarterly roadmap outline' },
    { daysAgo: 5, hour: 14, mins: 50, cat: BUILT_IN_CATEGORIES[2], title: 'Component spacing audit' },
    { daysAgo: 4, hour: 9, mins: 50, cat: BUILT_IN_CATEGORIES[1], title: 'Refactor timer state hook' },
    { daysAgo: 3, hour: 11, mins: 25, cat: BUILT_IN_CATEGORIES[3], title: 'Architecture decision record' },
    { daysAgo: 2, hour: 10, mins: 50, cat: BUILT_IN_CATEGORIES[0], title: 'Deep study: Web Audio API' },
    { daysAgo: 1, hour: 9, mins: 50, cat: BUILT_IN_CATEGORIES[1], title: 'Analytics chart aggregation' },
    { daysAgo: 1, hour: 15, mins: 25, cat: BUILT_IN_CATEGORIES[4], title: 'TypeScript generics notes' },
    { daysAgo: 0, hour: Math.max(8, now.getHours() - 1), mins: 25, cat: BUILT_IN_CATEGORIES[0], title: 'Morning planning sprint' },
  ];

  return samplePlan.map((item) => {
    const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - item.daysAgo, item.hour, 15, 0);
    return {
      ownerId,
      mode: 'focus',
      durationMinutes: item.mins,
      plannedMinutes: item.mins,
      taskId: '',
      taskTitle: item.title,
      categoryId: item.cat.id,
      categoryName: item.cat.name,
      categoryColor: item.cat.color,
      dateKey: getLocalDateKey(dt),
      hourOfDay: dt.getHours(),
      loggedAtMs: dt.getTime(),
    };
  });
}

export async function seedSampleSessionsCloud(uid: string): Promise<FocusSession[]> {
  const colPath = `users/${uid}/sessions`;
  const samples = buildSampleWeekSessions(uid);
  const batch = writeBatch(db);
  const created: FocusSession[] = [];

  for (const s of samples) {
    const ref = doc(collection(db, colPath));
    batch.set(ref, {
      ...s,
      createdAt: serverTimestamp(),
    });
    created.push({ ...s, id: ref.id });
  }

  try {
    await batch.commit();
    return created;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, colPath);
  }
}
