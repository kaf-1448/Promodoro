import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, type User } from 'firebase/auth';
import {
  BarChart3,
  CheckSquare,
  Clock,
  History,
  LogIn,
  LogOut,
  Menu,
  Moon,
  Sun,
  X,
} from 'lucide-react';
import { auth, googleProvider } from './lib/firebase';
import { ambientAudio, INITIAL_AMBIENT_TRACKS } from './lib/ambientAudio';
import {
  buildSampleWeekSessions,
  completeCloudTask,
  createCloudCategory,
  createCloudPreset,
  createCloudSession,
  createCloudTask,
  deleteCloudCategory,
  deleteCloudPreset,
  deleteCloudSession,
  deleteCloudTask,
  fetchUserWorkspace,
  incrementCloudTaskPomodoro,
  loadLocalWorkspace,
  saveLocalWorkspace,
  seedSampleSessionsCloud,
  updateCloudSettings,
  updateCloudTaskDetails,
} from './lib/cadenceStore';
import {
  type AmbientTrackConfig,
  type AmbientTrackId,
  BUILT_IN_CATEGORIES,
  BUILT_IN_PRESETS,
  DEFAULT_SETTINGS,
  type FocusSession,
  type FocusTask,
  formatMinutesHuman,
  getLocalDateKey,
  type NavView,
  type TaskCategory,
  type TimerMode,
  type TimerPreset,
  type UserSettings,
} from './types/cadence';
import { FocusStudio } from './components/FocusStudio';
import { TasksView } from './components/TasksView';
import { AnalyticsView } from './components/AnalyticsView';
import { HistoryView } from './components/HistoryView';
import { PWAInstallButton } from './components/PWAInstallButton';
import { OfflineIndicator } from './components/OfflineIndicator';

const NAV_ITEMS: Array<{
  id: NavView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'focus', label: 'Focus Studio', shortLabel: 'Focus', icon: Clock },
  { id: 'tasks', label: 'Tasks', shortLabel: 'Tasks', icon: CheckSquare },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Analytics', icon: BarChart3 },
  { id: 'history', label: 'History', shortLabel: 'History', icon: History },
];

const VIEW_TITLES: Record<NavView, string> = {
  focus: 'Focus Studio',
  tasks: 'Task Queue & Categories',
  analytics: 'Daily Productivity Analytics',
  history: 'Session History',
};

export default function App() {
  // Theme state (persisted in localStorage, synced with html.dark)
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = window.localStorage.getItem('cadence_theme');
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', darkMode);
    try {
      window.localStorage.setItem('cadence_theme', darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  // Auth & workspace sync state
  const [authReady, setAuthReady] = useState(false);
  const [user, setUser] = useState<User | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  // Navigation & mobile drawer
  const [activeView, setActiveView] = useState<NavView>('focus');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Domain data
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [customPresets, setCustomPresets] = useState<TimerPreset[]>([]);
  const [customCategories, setCustomCategories] = useState<TaskCategory[]>([]);
  const [tasks, setTasks] = useState<FocusTask[]>([]);
  const [sessions, setSessions] = useState<FocusSession[]>([]);
  const [hasSeededSample, setHasSeededSample] = useState(false);

  // Timer state
  const [mode, setMode] = useState<TimerMode>('focus');
  const [secondsLeft, setSecondsLeft] = useState<number>(DEFAULT_SETTINGS.focusMinutes * 60);
  const [totalSeconds, setTotalSeconds] = useState<number>(DEFAULT_SETTINGS.focusMinutes * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [cycleCount, setCycleCount] = useState(0);
  const [selectedTaskId, setSelectedTaskId] = useState('');
  const [fallbackCategoryId, setFallbackCategoryId] = useState(BUILT_IN_CATEGORIES[0].id);

  // Ambient soundscape state
  const [ambientTracks, setAmbientTracks] = useState<AmbientTrackConfig[]>(INITIAL_AMBIENT_TRACKS);
  const [masterVolume, setMasterVolume] = useState(0.7);
  const [ambientMuted, setAmbientMuted] = useState(false);
  const [playOnlyWhileRunning, setPlayOnlyWhileRunning] = useState(false);

  // Merged presets & categories
  const allPresets = useMemo(() => [...BUILT_IN_PRESETS, ...customPresets], [customPresets]);
  const allCategories = useMemo(() => [...BUILT_IN_CATEGORIES, ...customCategories], [customCategories]);
  const activeTasks = useMemo(() => tasks.filter((t) => t.status === 'active'), [tasks]);

  // Ref for accurate completion handling without stale closures
  const completionGuardRef = useRef(false);

  const durationForMode = useCallback(
    (m: TimerMode, cfg: UserSettings): number => {
      if (m === 'focus') return cfg.focusMinutes * 60;
      if (m === 'shortBreak') return cfg.shortBreakMinutes * 60;
      return cfg.longBreakMinutes * 60;
    },
    [],
  );

  // Persist local workspace whenever signed out
  const persistLocal = useCallback(
    (next: {
      settings?: UserSettings;
      presets?: TimerPreset[];
      categories?: TaskCategory[];
      tasks?: FocusTask[];
      sessions?: FocusSession[];
    }) => {
      if (user) return;
      saveLocalWorkspace({
        settings: next.settings ?? settings,
        presets: next.presets ?? customPresets,
        categories: next.categories ?? customCategories,
        tasks: next.tasks ?? tasks,
        sessions: next.sessions ?? sessions,
      });
    },
    [user, settings, customPresets, customCategories, tasks, sessions],
  );

  // Subscribe to Firebase Auth
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);
    });
    return unsub;
  }, []);

  // Load workspace data when auth state resolves
  useEffect(() => {
    if (!authReady) return;
    let cancelled = false;

    const load = async () => {
      setLoadingData(true);
      try {
        if (user) {
          const data = await fetchUserWorkspace(user.uid);
          if (cancelled) return;
          setSettings(data.settings);
          setCustomPresets(data.presets);
          setCustomCategories(data.categories);
          setTasks(data.tasks);
          setSessions(data.sessions);
          if (!isRunning) {
            const nextSecs = durationForMode(mode, data.settings);
            setSecondsLeft(nextSecs);
            setTotalSeconds(nextSecs);
          }
        } else {
          const local = loadLocalWorkspace();
          if (cancelled) return;
          setSettings(local.settings);
          setCustomPresets(local.presets);
          setCustomCategories(local.categories);
          setTasks(local.tasks);
          setSessions(local.sessions);
          if (!isRunning) {
            const nextSecs = durationForMode(mode, local.settings);
            setSecondsLeft(nextSecs);
            setTotalSeconds(nextSecs);
          }
        }
      } catch (err) {
        if (!cancelled) {
          console.error(err);
          setStatusBanner('Could not sync cloud data. Please check your connection or sign in again.');
        }
      } finally {
        if (!cancelled) setLoadingData(false);
      }
    };

    void load();
    return () => {
      cancelled = true;
    };
    // Intentionally scoped to authReady & user?.uid to avoid refetch loops on timer ticks
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authReady, user?.uid]);

  // Sync procedural ambient audio engine
  useEffect(() => {
    const shouldPlay = playOnlyWhileRunning ? isRunning : true;
    ambientAudio.sync(ambientTracks, masterVolume, ambientMuted, shouldPlay);
  }, [ambientTracks, masterVolume, ambientMuted, playOnlyWhileRunning, isRunning]);

  useEffect(() => {
    return () => {
      ambientAudio.stopAll();
    };
  }, []);

  // Live document title while running
  useEffect(() => {
    if (isRunning) {
      const m = String(Math.floor(secondsLeft / 60)).padStart(2, '0');
      const s = String(secondsLeft % 60).padStart(2, '0');
      const phaseLabel = mode === 'focus' ? 'Focus' : mode === 'shortBreak' ? 'Short Break' : 'Long Break';
      document.title = `${m}:${s} · ${phaseLabel} — Cadence`;
    } else {
      document.title = 'Cadence — Focus Timer & Productivity Studio';
    }
  }, [isRunning, secondsLeft, mode]);

  // Helper to record a completed session
  const recordSession = useCallback(
    async (sessionMode: TimerMode, durationMinutes: number, plannedMinutes: number) => {
      const activeTask = tasks.find((t) => t.id === selectedTaskId && t.status === 'active') ?? null;
      const category = activeTask
        ? { id: activeTask.categoryId, name: activeTask.categoryName, color: activeTask.categoryColor }
        : allCategories.find((c) => c.id === fallbackCategoryId) ?? BUILT_IN_CATEGORIES[0];

      const now = new Date();
      const input: Omit<FocusSession, 'id' | 'ownerId'> = {
        mode: sessionMode,
        durationMinutes: Math.max(1, Math.round(durationMinutes)),
        plannedMinutes: Math.max(1, Math.round(plannedMinutes)),
        taskId: sessionMode === 'focus' && activeTask ? activeTask.id : '',
        taskTitle: sessionMode === 'focus' && activeTask ? activeTask.title : '',
        categoryId: category.id,
        categoryName: category.name,
        categoryColor: category.color,
        dateKey: getLocalDateKey(now),
        hourOfDay: now.getHours(),
        loggedAtMs: now.getTime(),
      };

      if (user) {
        const saved = await createCloudSession(user.uid, input);
        setSessions((prev) => [saved, ...prev]);
        if (sessionMode === 'focus' && activeTask) {
          await incrementCloudTaskPomodoro(user.uid, activeTask.id);
          setTasks((prev) =>
            prev.map((t) =>
              t.id === activeTask.id ? { ...t, completedPomodoros: t.completedPomodoros + 1 } : t,
            ),
          );
        }
      } else {
        const localSession: FocusSession = {
          ...input,
          id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          ownerId: 'local',
        };
        const nextSessions = [localSession, ...sessions];
        setSessions(nextSessions);
        let nextTasks = tasks;
        if (sessionMode === 'focus' && activeTask) {
          nextTasks = tasks.map((t) =>
            t.id === activeTask.id ? { ...t, completedPomodoros: t.completedPomodoros + 1 } : t,
          );
          setTasks(nextTasks);
        }
        persistLocal({ sessions: nextSessions, tasks: nextTasks });
      }
    },
    [tasks, selectedTaskId, allCategories, fallbackCategoryId, user, sessions, persistLocal],
  );

  // Advance timer phase upon completion
  const handlePhaseComplete = useCallback(async () => {
    if (completionGuardRef.current) return;
    completionGuardRef.current = true;

    const plannedMins = Math.max(1, Math.round(totalSeconds / 60));
    if (settings.soundOnComplete) {
      ambientAudio.playCompletionChime(mode === 'focus' ? 'focus' : 'break');
    }

    await recordSession(mode, plannedMins, plannedMins);

    if (mode === 'focus') {
      const nextCycle = cycleCount + 1;
      setCycleCount(nextCycle);
      const nextMode: TimerMode =
        nextCycle % settings.cyclesBeforeLongBreak === 0 ? 'longBreak' : 'shortBreak';
      const nextSecs = durationForMode(nextMode, settings);
      setMode(nextMode);
      setSecondsLeft(nextSecs);
      setTotalSeconds(nextSecs);
      setIsRunning(settings.autoStartBreak);
      setStatusBanner(
        `Focus session logged (${plannedMins}m). Time for a ${nextMode === 'longBreak' ? 'long' : 'short'} break.`,
      );
    } else {
      const nextSecs = durationForMode('focus', settings);
      setMode('focus');
      setSecondsLeft(nextSecs);
      setTotalSeconds(nextSecs);
      setIsRunning(settings.autoStartFocus);
      setStatusBanner('Break complete. Ready for your next focus interval.');
    }

    window.setTimeout(() => {
      completionGuardRef.current = false;
    }, 500);
  }, [totalSeconds, settings, mode, recordSession, cycleCount, durationForMode]);

  // Countdown interval
  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void handlePhaseComplete();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [isRunning, handlePhaseComplete]);

  // Auto-dismiss transient status banner after 5s
  useEffect(() => {
    if (!statusBanner) return;
    const t = window.setTimeout(() => setStatusBanner(null), 5000);
    return () => window.clearTimeout(t);
  }, [statusBanner]);

  // Keyboard shortcuts when on Focus Studio (Space = toggle, R = reset, S = skip)
  useEffect(() => {
    if (activeView !== 'focus') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.code === 'Space') {
        e.preventDefault();
        setIsRunning((prev) => !prev);
      } else if (e.key === 'r' || e.key === 'R') {
        e.preventDefault();
        setIsRunning(false);
        const s = durationForMode(mode, settings);
        setSecondsLeft(s);
        setTotalSeconds(s);
      } else if (e.key === 's' || e.key === 'S') {
        e.preventDefault();
        const nextMode: TimerMode = mode === 'focus' ? 'shortBreak' : 'focus';
        const s = durationForMode(nextMode, settings);
        setIsRunning(false);
        setMode(nextMode);
        setSecondsLeft(s);
        setTotalSeconds(s);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [activeView, mode, settings, durationForMode]);

  // Timer handlers
  const handleSelectMode = (nextMode: TimerMode) => {
    setIsRunning(false);
    setMode(nextMode);
    const secs = durationForMode(nextMode, settings);
    setSecondsLeft(secs);
    setTotalSeconds(secs);
  };

  const handleReset = () => {
    setIsRunning(false);
    const secs = durationForMode(mode, settings);
    setSecondsLeft(secs);
    setTotalSeconds(secs);
  };

  const handleSkip = () => {
    setIsRunning(false);
    const nextMode: TimerMode =
      mode === 'focus'
        ? (cycleCount + 1) % settings.cyclesBeforeLongBreak === 0
          ? 'longBreak'
          : 'shortBreak'
        : 'focus';
    const secs = durationForMode(nextMode, settings);
    setMode(nextMode);
    setSecondsLeft(secs);
    setTotalSeconds(secs);
  };

  const handleExtendFiveMin = () => {
    setSecondsLeft((prev) => prev + 300);
    setTotalSeconds((prev) => prev + 300);
  };

  const handleLogEarlySession = async () => {
    const elapsedMins = Math.max(1, Math.floor((totalSeconds - secondsLeft) / 60));
    const plannedMins = Math.max(1, Math.round(totalSeconds / 60));
    setIsRunning(false);
    await recordSession('focus', elapsedMins, plannedMins);
    const nextCycle = cycleCount + 1;
    setCycleCount(nextCycle);
    const nextMode: TimerMode =
      nextCycle % settings.cyclesBeforeLongBreak === 0 ? 'longBreak' : 'shortBreak';
    const nextSecs = durationForMode(nextMode, settings);
    setMode(nextMode);
    setSecondsLeft(nextSecs);
    setTotalSeconds(nextSecs);
    setStatusBanner(`Logged ${elapsedMins}m focus session.`);
  };

  // Settings & Preset handlers
  const handleUpdateSettings = async (next: UserSettings) => {
    let saved = next;
    if (user) {
      saved = await updateCloudSettings(user.uid, next);
    } else {
      persistLocal({ settings: next });
    }
    setSettings(saved);
    if (!isRunning) {
      const secs = durationForMode(mode, saved);
      setSecondsLeft(secs);
      setTotalSeconds(secs);
    }
    setStatusBanner('Timer lengths updated.');
  };

  const handleApplyPreset = (preset: TimerPreset) => {
    const next: UserSettings = {
      ...settings,
      focusMinutes: preset.focusMinutes,
      shortBreakMinutes: preset.shortBreakMinutes,
      longBreakMinutes: preset.longBreakMinutes,
      cyclesBeforeLongBreak: preset.cyclesBeforeLongBreak,
    };
    void handleUpdateSettings(next);
  };

  const handleSavePreset = async (name: string) => {
    if (user) {
      const created = await createCloudPreset(user.uid, {
        name,
        focusMinutes: settings.focusMinutes,
        shortBreakMinutes: settings.shortBreakMinutes,
        longBreakMinutes: settings.longBreakMinutes,
        cyclesBeforeLongBreak: settings.cyclesBeforeLongBreak,
      });
      setCustomPresets((prev) => [...prev, created]);
    } else {
      const localPreset: TimerPreset = {
        id: `preset_${Date.now()}`,
        ownerId: 'local',
        name,
        focusMinutes: settings.focusMinutes,
        shortBreakMinutes: settings.shortBreakMinutes,
        longBreakMinutes: settings.longBreakMinutes,
        cyclesBeforeLongBreak: settings.cyclesBeforeLongBreak,
      };
      const next = [...customPresets, localPreset];
      setCustomPresets(next);
      persistLocal({ presets: next });
    }
    setStatusBanner(`Saved preset "${name}".`);
  };

  const handleDeletePreset = async (presetId: string) => {
    if (user) {
      await deleteCloudPreset(user.uid, presetId);
      setCustomPresets((prev) => prev.filter((p) => p.id !== presetId));
    } else {
      const next = customPresets.filter((p) => p.id !== presetId);
      setCustomPresets(next);
      persistLocal({ presets: next });
    }
  };

  // Category & Task handlers
  const handleAddCategory = async (name: string, color: string) => {
    if (user) {
      const created = await createCloudCategory(user.uid, name, color);
      setCustomCategories((prev) => [...prev, created]);
    } else {
      const localCat: TaskCategory = {
        id: `cat_${Date.now()}`,
        ownerId: 'local',
        name,
        color,
      };
      const next = [...customCategories, localCat];
      setCustomCategories(next);
      persistLocal({ categories: next });
    }
  };

  const handleDeleteCategory = async (categoryId: string) => {
    if (user) {
      await deleteCloudCategory(user.uid, categoryId);
      setCustomCategories((prev) => prev.filter((c) => c.id !== categoryId));
    } else {
      const next = customCategories.filter((c) => c.id !== categoryId);
      setCustomCategories(next);
      persistLocal({ categories: next });
    }
  };

  const handleAddTask = async (input: {
    title: string;
    notes: string;
    category: TaskCategory;
    estimatedPomodoros: number;
    startDate: string;
    endDate: string;
  }) => {
    if (user) {
      const created = await createCloudTask(user.uid, input);
      setTasks((prev) => [created, ...prev]);
    } else {
      const now = Date.now();
      const localTask: FocusTask = {
        id: `task_${now}`,
        ownerId: 'local',
        title: input.title,
        notes: input.notes,
        categoryId: input.category.id,
        categoryName: input.category.name,
        categoryColor: input.category.color,
        estimatedPomodoros: input.estimatedPomodoros,
        completedPomodoros: 0,
        status: 'active',
        startDate: input.startDate,
        endDate: input.endDate,
        createdAtMs: now,
        updatedAtMs: now,
      };
      const next = [localTask, ...tasks];
      setTasks(next);
      persistLocal({ tasks: next });
    }
  };

  const handleEditTask = async (
    taskId: string,
    updates: {
      title: string;
      notes: string;
      category: TaskCategory;
      estimatedPomodoros: number;
      startDate: string;
      endDate: string;
    },
  ) => {
    if (user) {
      await updateCloudTaskDetails(user.uid, taskId, updates);
    }
    const next = tasks.map((t) =>
      t.id === taskId
        ? {
            ...t,
            title: updates.title,
            notes: updates.notes,
            categoryId: updates.category.id,
            categoryName: updates.category.name,
            categoryColor: updates.category.color,
            estimatedPomodoros: updates.estimatedPomodoros,
            startDate: updates.startDate,
            endDate: updates.endDate,
            updatedAtMs: Date.now(),
          }
        : t,
    );
    setTasks(next);
    if (!user) persistLocal({ tasks: next });
  };

  const handleCompleteTask = async (taskId: string) => {
    if (user) {
      await completeCloudTask(user.uid, taskId);
    }
    const next = tasks.map((t) =>
      t.id === taskId ? { ...t, status: 'completed' as const, updatedAtMs: Date.now() } : t,
    );
    setTasks(next);
    if (selectedTaskId === taskId) setSelectedTaskId('');
    if (!user) persistLocal({ tasks: next });
  };

  const handleDeleteTask = async (taskId: string) => {
    if (user) {
      await deleteCloudTask(user.uid, taskId);
    }
    const next = tasks.filter((t) => t.id !== taskId);
    setTasks(next);
    if (selectedTaskId === taskId) setSelectedTaskId('');
    if (!user) persistLocal({ tasks: next });
  };

  const handleFocusTask = (taskId: string) => {
    setSelectedTaskId(taskId);
    setActiveView('focus');
  };

  // Session history & sample handlers
  const handleDeleteSession = async (sessionId: string) => {
    if (user) {
      await deleteCloudSession(user.uid, sessionId);
    }
    const next = sessions.filter((s) => s.id !== sessionId);
    setSessions(next);
    if (!user) persistLocal({ sessions: next });
  };

  const handleLogManualSession = async (input: {
    durationMinutes: number;
    category: TaskCategory;
    taskTitle: string;
    dateKey: string;
    hourOfDay: number;
  }) => {
    const [y, m, d] = input.dateKey.split('-').map(Number);
    const loggedAtMs = new Date(y, m - 1, d, input.hourOfDay, 0, 0).getTime();

    const payload: Omit<FocusSession, 'id' | 'ownerId'> = {
      mode: 'focus',
      durationMinutes: input.durationMinutes,
      plannedMinutes: input.durationMinutes,
      taskId: '',
      taskTitle: input.taskTitle,
      categoryId: input.category.id,
      categoryName: input.category.name,
      categoryColor: input.category.color,
      dateKey: input.dateKey,
      hourOfDay: input.hourOfDay,
      loggedAtMs,
    };

    if (user) {
      const saved = await createCloudSession(user.uid, payload);
      setSessions((prev) => [saved, ...prev].sort((a, b) => b.loggedAtMs - a.loggedAtMs));
    } else {
      const localSession: FocusSession = {
        ...payload,
        id: `manual_${Date.now()}`,
        ownerId: 'local',
      };
      const next = [localSession, ...sessions].sort((a, b) => b.loggedAtMs - a.loggedAtMs);
      setSessions(next);
      persistLocal({ sessions: next });
    }
    setStatusBanner(`Logged ${input.durationMinutes}m offline focus session.`);
  };

  const handleLoadSampleWeek = async () => {
    if (hasSeededSample) return;
    if (user) {
      const created = await seedSampleSessionsCloud(user.uid);
      setSessions((prev) => [...created, ...prev].sort((a, b) => b.loggedAtMs - a.loggedAtMs));
    } else {
      const built = buildSampleWeekSessions('local').map((s, idx) => ({
        ...s,
        id: `sample_${Date.now()}_${idx}`,
      }));
      const next = [...built, ...sessions].sort((a, b) => b.loggedAtMs - a.loggedAtMs);
      setSessions(next);
      persistLocal({ sessions: next });
    }
    setHasSeededSample(true);
    setStatusBanner('Loaded 9 sample focus sessions across the past week.');
  };

  // Ambient mixer handlers
  const handleToggleAmbientTrack = (id: AmbientTrackId) => {
    setAmbientTracks((prev) => prev.map((t) => (t.id === id ? { ...t, active: !t.active } : t)));
  };

  const handleChangeAmbientVolume = (id: AmbientTrackId, volume: number) => {
    setAmbientTracks((prev) => prev.map((t) => (t.id === id ? { ...t, volume } : t)));
  };

  // Auth handlers
  const handleGoogleSignIn = async () => {
    setAuthNotice(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setStatusBanner('Signed in with Google. Your workspace is synced to the cloud.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Sign-in cancelled.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthNotice('Unable to complete Google sign-in. Please allow popups and try again.');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
    setHasSeededSample(false);
    setStatusBanner('Signed out. Switched to local browser workspace.');
  };

  // Today aggregates for sidebar & timer
  const todayKey = getLocalDateKey();
  const todayFocusSessions = useMemo(
    () => sessions.filter((s) => s.mode === 'focus' && s.dateKey === todayKey),
    [sessions, todayKey],
  );
  const todayFocusMinutes = useMemo(
    () => todayFocusSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
    [todayFocusSessions],
  );
  const goalPct = Math.min(100, Math.round((todayFocusMinutes / Math.max(1, settings.dailyGoalMinutes)) * 100));

  const sidebarContent = (
    <div className="h-full flex flex-col justify-between p-5">
      <div className="space-y-8">
        {/* Brand Wordmark (single line, zero descriptors) */}
        <div className="flex items-center justify-between">
          <button
            type="button"
            onClick={() => {
              setActiveView('focus');
              setMobileMenuOpen(false);
            }}
            className="font-display text-xl font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            Cadence
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation menu"
            className="lg:hidden p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Navigation Links */}
        <nav aria-label="Primary navigation" className="space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setActiveView(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center justify-between px-3 py-2.5 text-sm font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-slate-900 dark:bg-slate-800 text-white'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800/60'
                }`}
              >
                <span className="inline-flex items-center gap-2.5">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </span>
                {item.id === 'tasks' && activeTasks.length > 0 && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-slate-300' : 'text-slate-400 dark:text-slate-500'
                    }`}
                  >
                    {activeTasks.length}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Daily Goal Progress */}
        <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">Daily Focus Goal</span>
            <span className="font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
              {formatMinutesHuman(todayFocusMinutes)} / {formatMinutesHuman(settings.dailyGoalMinutes)}
            </span>
          </div>
          <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
            <div
              className="h-full bg-blue-600 rounded-full transition-all duration-300"
              style={{ width: `${goalPct}%` }}
            />
          </div>
        </div>
      </div>

      {/* Account / Cloud Sync & Mobile App Install */}
      <div className="pt-5 border-t border-slate-200 dark:border-slate-800 space-y-3">
        <PWAInstallButton variant="sidebar" />
        {user ? (
          <div className="space-y-3">
            <div className="min-w-0">
              <div className="text-xs font-medium text-slate-900 dark:text-slate-100 truncate">
                {user.displayName || 'Signed-in User'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                {user.email} · Cloud synced
              </div>
            </div>
            <button
              type="button"
              onClick={handleSignOut}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          </div>
        ) : (
          <div className="space-y-2.5">
            <p className="text-[11px] text-slate-500 dark:text-slate-400 leading-relaxed">
              Sign in with Google to sync your timer presets, tasks, and daily history across devices.
            </p>
            {authNotice && (
              <p className="text-[11px] text-red-600 dark:text-red-400">{authNotice}</p>
            )}
            <button
              type="button"
              onClick={handleGoogleSignIn}
              className="w-full min-h-[44px] inline-flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign In with Google</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer Overlay */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/50"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative z-10 w-64 max-w-[80vw] bg-white dark:bg-slate-900 border-r border-slate-200 dark:border-slate-800 h-full">
            {sidebarContent}
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Top Bar Contract: Breadcrumb on left, 1-2 controls on right (non-sticky on mobile so fixed bottom nav stays under 15% cap) */}
        <header className="h-14 px-4 sm:px-8 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4 lg:sticky lg:top-0 z-30">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open account and menu"
              className="lg:hidden min-h-[44px] min-w-[44px] -ml-2 flex items-center justify-center text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm truncate">
              <span className="text-slate-400 dark:text-slate-500 hidden sm:inline">Cadence</span>
              <span className="text-slate-300 dark:text-slate-700 hidden sm:inline" aria-hidden="true">/</span>
              <h1 className="font-semibold text-slate-900 dark:text-slate-100 truncate">
                {VIEW_TITLES[activeView]}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton variant="compact" />
            <button
              type="button"
              onClick={() => setDarkMode((prev) => !prev)}
              aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
              className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
            >
              {darkMode ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {activeView !== 'focus' ? (
              <button
                type="button"
                onClick={() => setActiveView('focus')}
                className="hidden sm:inline-flex items-center px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer"
              >
                {isRunning
                  ? `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')} · Timer`
                  : 'Open Timer'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setActiveView('analytics')}
                className="hidden sm:inline-flex items-center px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                View Analytics
              </button>
            )}
          </div>
        </header>

        {/* Main Viewport (extra bottom clearance on mobile for fixed thumb tab bar) */}
        <main className="flex-1 w-full max-w-[1200px] mx-auto px-4 sm:px-8 pt-5 pb-24 lg:py-8">
          {statusBanner && (
            <div
              role="status"
              className="mb-6 px-4 py-2.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between gap-4 text-xs text-slate-700 dark:text-slate-200"
            >
              <span>{statusBanner}</span>
              <button
                type="button"
                onClick={() => setStatusBanner(null)}
                aria-label="Dismiss message"
                className="text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {activeView === 'focus' && (
            <FocusStudio
              mode={mode}
              secondsLeft={secondsLeft}
              totalSeconds={totalSeconds}
              isRunning={isRunning}
              cycleCount={cycleCount}
              settings={settings}
              presets={allPresets}
              categories={allCategories}
              activeTasks={activeTasks}
              selectedTaskId={selectedTaskId}
              fallbackCategoryId={fallbackCategoryId}
              ambientTracks={ambientTracks}
              masterVolume={masterVolume}
              ambientMuted={ambientMuted}
              playOnlyWhileRunning={playOnlyWhileRunning}
              todayFocusMinutes={todayFocusMinutes}
              todaySessionsCount={todayFocusSessions.length}
              onSelectMode={handleSelectMode}
              onToggleRun={() => setIsRunning((prev) => !prev)}
              onReset={handleReset}
              onSkip={handleSkip}
              onExtendFiveMin={handleExtendFiveMin}
              onLogEarlySession={() => void handleLogEarlySession()}
              onUpdateSettings={(next) => void handleUpdateSettings(next)}
              onApplyPreset={handleApplyPreset}
              onSavePreset={(name) => void handleSavePreset(name)}
              onDeletePreset={(id) => void handleDeletePreset(id)}
              onSelectTask={setSelectedTaskId}
              onSelectFallbackCategory={setFallbackCategoryId}
              onToggleAmbientTrack={handleToggleAmbientTrack}
              onChangeAmbientVolume={handleChangeAmbientVolume}
              onChangeMasterVolume={setMasterVolume}
              onToggleMute={() => setAmbientMuted((prev) => !prev)}
              onTogglePlayOnlyWhileRunning={() => setPlayOnlyWhileRunning((prev) => !prev)}
              onGoToTasks={() => setActiveView('tasks')}
            />
          )}

          {activeView === 'tasks' && (
            <TasksView
              tasks={tasks}
              categories={allCategories}
              selectedTaskId={selectedTaskId}
              focusMinutes={settings.focusMinutes}
              dailyGoalMinutes={settings.dailyGoalMinutes}
              loading={loadingData}
              onAddTask={handleAddTask}
              onEditTask={handleEditTask}
              onCompleteTask={handleCompleteTask}
              onDeleteTask={handleDeleteTask}
              onFocusTask={handleFocusTask}
              onAddCategory={handleAddCategory}
              onDeleteCategory={handleDeleteCategory}
            />
          )}

          {activeView === 'analytics' && (
            <AnalyticsView
              sessions={sessions}
              categories={allCategories}
              dailyGoalMinutes={settings.dailyGoalMinutes}
              loading={loadingData}
              hasSeededSample={hasSeededSample}
              onLoadSampleWeek={handleLoadSampleWeek}
              onLogManualSession={handleLogManualSession}
              onStartFocus={() => setActiveView('focus')}
            />
          )}

          {activeView === 'history' && (
            <HistoryView
              sessions={sessions}
              categories={allCategories}
              loading={loadingData}
              onDeleteSession={handleDeleteSession}
              onStartFocus={() => setActiveView('focus')}
            />
          )}
        </main>
      </div>

      {/* Mobile Fixed Bottom Thumb Navigation Bar */}
      <nav
        aria-label="Mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md border-t border-slate-200 dark:border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-4 h-14">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            const showLiveTime = item.id === 'focus' && isRunning;
            const labelText = showLiveTime
              ? `${String(Math.floor(secondsLeft / 60)).padStart(2, '0')}:${String(secondsLeft % 60).padStart(2, '0')}`
              : item.shortLabel;

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveView(item.id)}
                aria-current={active ? 'page' : undefined}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 transition-colors cursor-pointer ${
                  active
                    ? 'text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                }`}
              >
                <Icon className="w-5 h-5 shrink-0" />
                <span className={`text-[10px] font-medium tracking-tight leading-none ${showLiveTime ? 'font-mono tabular-nums' : ''}`}>
                  {labelText}
                </span>
              </button>
            );
          })}
        </div>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
