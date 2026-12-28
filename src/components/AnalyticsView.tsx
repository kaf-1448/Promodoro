import React, { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { CalendarPlus, Database } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  clampInt,
  type FocusSession,
  formatMinutesHuman,
  getLocalDateKey,
  type TaskCategory,
} from '../types/cadence';

interface AnalyticsViewProps {
  sessions: FocusSession[];
  categories: TaskCategory[];
  dailyGoalMinutes: number;
  loading: boolean;
  hasSeededSample: boolean;
  onLoadSampleWeek: () => Promise<void>;
  onLogManualSession: (input: {
    durationMinutes: number;
    category: TaskCategory;
    taskTitle: string;
    dateKey: string;
    hourOfDay: number;
  }) => Promise<void>;
  onStartFocus: () => void;
}

type RangeDays = 7 | 14 | 30;

function formatShortDayLabel(dateKey: string, range: RangeDays): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  if (range === 7) {
    return dt.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric' });
  }
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function computeStreaks(focusSessions: FocusSession[]): { current: number; best: number } {
  const uniqueDates = new Set(focusSessions.map((s) => s.dateKey));
  if (uniqueDates.size === 0) return { current: 0, best: 0 };

  const sorted = Array.from(uniqueDates).sort();
  let best = 1;
  let running = 1;
  for (let i = 1; i < sorted.length; i++) {
    const prev = new Date(`${sorted[i - 1]}T00:00:00`);
    const curr = new Date(`${sorted[i]}T00:00:00`);
    const diffDays = Math.round((curr.getTime() - prev.getTime()) / 86400000);
    if (diffDays === 1) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 1;
    }
  }

  const today = new Date();
  let current = 0;
  for (let offset = 0; offset < 365; offset++) {
    const dt = new Date(today.getFullYear(), today.getMonth(), today.getDate() - offset);
    const key = getLocalDateKey(dt);
    if (uniqueDates.has(key)) {
      current += 1;
    } else if (offset === 0) {
      // Allow streak to stay alive if user hasn't focused yet today, as long as yesterday had a session
      continue;
    } else {
      break;
    }
  }

  return { current, best };
}

export const AnalyticsView: React.FC<AnalyticsViewProps> = ({
  sessions,
  categories,
  dailyGoalMinutes,
  loading,
  hasSeededSample,
  onLoadSampleWeek,
  onLogManualSession,
  onStartFocus,
}) => {
  const [rangeDays, setRangeDays] = useState<RangeDays>(7);
  const [seeding, setSeeding] = useState(false);
  const [showManualForm, setShowManualForm] = useState(false);

  // Manual log state
  const [manualTitle, setManualTitle] = useState('');
  const [manualMinutes, setManualMinutes] = useState(25);
  const [manualCatId, setManualCatId] = useState(categories[0]?.id ?? 'cat_deep_work');
  const [manualDate, setManualDate] = useState(getLocalDateKey());
  const [manualHour, setManualHour] = useState(new Date().getHours());
  const [savingManual, setSavingManual] = useState(false);

  const focusSessions = useMemo(
    () => sessions.filter((s) => s.mode === 'focus'),
    [sessions],
  );

  const todayKey = getLocalDateKey();

  const dateKeysInRange = useMemo(() => {
    const keys: string[] = [];
    const now = new Date();
    for (let i = rangeDays - 1; i >= 0; i--) {
      const dt = new Date(now.getFullYear(), now.getMonth(), now.getDate() - i);
      keys.push(getLocalDateKey(dt));
    }
    return keys;
  }, [rangeDays]);

  const rangeDateSet = useMemo(() => new Set(dateKeysInRange), [dateKeysInRange]);

  const rangeSessions = useMemo(
    () => focusSessions.filter((s) => rangeDateSet.has(s.dateKey)),
    [focusSessions, rangeDateSet],
  );

  const todayMinutes = useMemo(
    () => focusSessions.filter((s) => s.dateKey === todayKey).reduce((sum, s) => sum + s.durationMinutes, 0),
    [focusSessions, todayKey],
  );

  const rangeTotalMinutes = useMemo(
    () => rangeSessions.reduce((sum, s) => sum + s.durationMinutes, 0),
    [rangeSessions],
  );

  const streaks = useMemo(() => computeStreaks(focusSessions), [focusSessions]);

  // Distinct categories present in range
  const activeChartCategories = useMemo(() => {
    const map = new Map<string, { id: string; name: string; color: string; minutes: number; count: number }>();
    for (const s of rangeSessions) {
      const existing = map.get(s.categoryId);
      if (existing) {
        existing.minutes += s.durationMinutes;
        existing.count += 1;
      } else {
        map.set(s.categoryId, {
          id: s.categoryId,
          name: s.categoryName,
          color: s.categoryColor,
          minutes: s.durationMinutes,
          count: 1,
        });
      }
    }
    return Array.from(map.values()).sort((a, b) => b.minutes - a.minutes);
  }, [rangeSessions]);

  const topCategory = activeChartCategories[0] ?? null;

  // Daily stacked bar chart data
  const dailyChartData = useMemo(() => {
    return dateKeysInRange.map((dateKey) => {
      const row: Record<string, string | number> = {
        dateKey,
        label: formatShortDayLabel(dateKey, rangeDays),
        total: 0,
      };
      for (const cat of activeChartCategories) {
        row[cat.id] = 0;
      }
      for (const s of rangeSessions) {
        if (s.dateKey === dateKey) {
          row[s.categoryId] = Number(row[s.categoryId] ?? 0) + s.durationMinutes;
          row.total = Number(row.total) + s.durationMinutes;
        }
      }
      return row;
    });
  }, [dateKeysInRange, rangeDays, activeChartCategories, rangeSessions]);

  // Hourly productivity rhythm (6 AM to 11 PM)
  const hourlyData = useMemo(() => {
    const buckets = new Map<number, number>();
    for (let h = 6; h <= 23; h++) buckets.set(h, 0);
    for (const s of rangeSessions) {
      const clampedHour = Math.max(6, Math.min(23, s.hourOfDay));
      buckets.set(clampedHour, (buckets.get(clampedHour) ?? 0) + s.durationMinutes);
    }
    return Array.from(buckets.entries()).map(([hour, minutes]) => ({
      hour,
      label: hour === 12 ? '12p' : hour > 12 ? `${hour - 12}p` : `${hour}a`,
      minutes,
    }));
  }, [rangeSessions]);

  const goalPct = Math.round((todayMinutes / Math.max(1, dailyGoalMinutes)) * 100);
  const activeDaysCount = useMemo(
    () => new Set(rangeSessions.map((s) => s.dateKey)).size,
    [rangeSessions],
  );
  const avgMinutesPerActiveDay = activeDaysCount > 0 ? Math.round(rangeTotalMinutes / activeDaysCount) : 0;

  const handleSeed = async () => {
    setSeeding(true);
    try {
      await onLoadSampleWeek();
    } finally {
      setSeeding(false);
    }
  };

  const handleManualSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingManual) return;
    const cat = categories.find((c) => c.id === manualCatId) ?? categories[0];
    setSavingManual(true);
    try {
      await onLogManualSession({
        durationMinutes: clampInt(manualMinutes, 1, 180),
        category: cat,
        taskTitle: manualTitle.trim().slice(0, BLUEPRINT_LIMITS.TASK_TITLE_MAX),
        dateKey: manualDate,
        hourOfDay: clampInt(manualHour, 0, 23),
      });
      setManualTitle('');
      setShowManualForm(false);
    } finally {
      setSavingManual(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
          {([7, 14, 30] as RangeDays[]).map((days) => (
            <button
              key={days}
              type="button"
              onClick={() => setRangeDays(days)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                rangeDays === days
                  ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
              }`}
            >
              Last {days} Days
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {!hasSeededSample && focusSessions.length === 0 && (
            <button
              type="button"
              onClick={handleSeed}
              disabled={seeding}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 hover:border-slate-300 dark:hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{seeding ? 'Loading sample...' : 'Load Sample Week'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowManualForm((p) => !p)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 hover:bg-slate-800 dark:hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <CalendarPlus className="w-3.5 h-3.5" />
            <span>{showManualForm ? 'Close Log Form' : 'Log Offline Session'}</span>
          </button>
        </div>
      </div>

      {/* Optional Manual Session Form */}
      {showManualForm && (
        <form
          onSubmit={handleManualSubmit}
          className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 grid grid-cols-1 sm:grid-cols-12 gap-3 items-end"
        >
          <label className="sm:col-span-3 block">
            <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Session note / task</span>
            <input
              type="text"
              maxLength={BLUEPRINT_LIMITS.TASK_TITLE_MAX}
              placeholder="e.g. Offline reading block"
              value={manualTitle}
              onChange={(e) => setManualTitle(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="sm:col-span-3 block">
            <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Category</span>
            <select
              value={manualCatId}
              onChange={(e) => setManualCatId(e.target.value)}
              className="w-full px-3 py-1.5 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </label>
          <label className="sm:col-span-2 block">
            <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Minutes</span>
            <input
              type="number"
              min={1}
              max={180}
              value={manualMinutes}
              onChange={(e) => setManualMinutes(Number(e.target.value))}
              className="w-full px-3 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="sm:col-span-2 block">
            <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Date</span>
            <input
              type="date"
              value={manualDate}
              onChange={(e) => setManualDate(e.target.value)}
              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            />
          </label>
          <label className="sm:col-span-1 block">
            <span className="block text-xs text-slate-500 dark:text-slate-400 mb-1">Hour</span>
            <input
              type="number"
              min={0}
              max={23}
              value={manualHour}
              onChange={(e) => setManualHour(Number(e.target.value))}
              className="w-full px-2.5 py-1.5 text-sm font-mono tabular-nums bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
            />
          </label>
          <button
            type="submit"
            disabled={savingManual}
            className="sm:col-span-1 px-3 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md whitespace-nowrap cursor-pointer"
          >
            {savingManual ? '...' : 'Save'}
          </button>
        </form>
      )}

      {/* 4-Column Full-Width KPI Strip */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200 dark:divide-slate-800">
        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Today&apos;s Focus</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {formatMinutesHuman(todayMinutes)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {goalPct}% of {formatMinutesHuman(dailyGoalMinutes)} daily goal
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">{rangeDays}-Day Focus Total</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {formatMinutesHuman(rangeTotalMinutes)}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {rangeSessions.length} sessions · avg {formatMinutesHuman(avgMinutesPerActiveDay)}/active day
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Daily Streak</div>
          <div className="text-2xl font-semibold font-mono tabular-nums text-slate-900 dark:text-slate-50">
            {streaks.current} {streaks.current === 1 ? 'day' : 'days'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Longest recorded: {streaks.best} {streaks.best === 1 ? 'day' : 'days'}
          </div>
        </div>

        <div className="p-5 space-y-1">
          <div className="text-xs text-slate-500 dark:text-slate-400">Primary Category</div>
          <div className="text-2xl font-semibold text-slate-900 dark:text-slate-50 truncate">
            {topCategory ? topCategory.name : 'None yet'}
          </div>
          <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {topCategory && rangeTotalMinutes > 0
              ? `${formatMinutesHuman(topCategory.minutes)} · ${Math.round((topCategory.minutes / rangeTotalMinutes) * 100)}% of focus time`
              : 'Complete a session to track categories'}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-6 h-80 animate-pulse" />
      ) : rangeSessions.length === 0 ? (
        <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl py-16 px-6 text-center space-y-3">
          <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100">
            No focus sessions recorded in the last {rangeDays} days
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto leading-relaxed">
            Complete a Pomodoro interval in Focus Studio, log an offline focus block, or load a sample week to preview your daily category charts.
          </p>
          <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={onStartFocus}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              Start Focus Session
            </button>
            {!hasSeededSample && (
              <button
                type="button"
                onClick={handleSeed}
                disabled={seeding}
                className="px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800 cursor-pointer"
              >
                {seeding ? 'Loading...' : 'Load Sample Week'}
              </button>
            )}
          </div>
        </section>
      ) : (
        <>
          {/* Daily Focus by Category Stacked Bar Chart */}
          <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
                  Daily Focus by Category
                </h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Minutes logged per day against your {formatMinutesHuman(dailyGoalMinutes)} daily target
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {activeChartCategories.map((cat) => (
                  <span key={cat.id} className="inline-flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-xs" style={{ backgroundColor: cat.color }} />
                    <span>{cat.name}</span>
                  </span>
                ))}
              </div>
            </div>

            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={dailyChartData} margin={{ top: 10, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.2} />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <YAxis
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    unit="m"
                  />
                  <Tooltip
                    cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      border: '1px solid #334155',
                      borderRadius: '8px',
                      color: '#f8fafc',
                      fontSize: '12px',
                    }}
                    formatter={(value: unknown, name: unknown) => {
                      const cat = activeChartCategories.find((c) => c.id === String(name));
                      return [`${Number(value)} min`, cat ? cat.name : String(name)];
                    }}
                  />
                  <ReferenceLine
                    y={dailyGoalMinutes}
                    stroke="#2563EB"
                    strokeDasharray="4 4"
                    strokeOpacity={0.65}
                  />
                  {activeChartCategories.map((cat, idx) => (
                    <Bar
                      key={cat.id}
                      dataKey={cat.id}
                      stackId="focus"
                      fill={cat.color}
                      radius={idx === activeChartCategories.length - 1 ? [4, 4, 0, 0] : [0, 0, 0, 0]}
                      maxBarSize={36}
                    />
                  ))}
                </BarChart>
              </ResponsiveContainer>
            </div>
          </section>

          {/* 2-Col Breakdown: Time by Category + Peak Focus Hours */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Category Distribution</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Where your deep work hours went over the last {rangeDays} days
                </p>
              </div>

              <div className="space-y-4 flex-1">
                {activeChartCategories.map((cat) => {
                  const share = rangeTotalMinutes > 0 ? Math.round((cat.minutes / rangeTotalMinutes) * 100) : 0;
                  return (
                    <div key={cat.id} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs gap-3">
                        <span className="inline-flex items-center gap-2 font-medium text-slate-900 dark:text-slate-100 truncate">
                          <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: cat.color }} />
                          <span className="truncate">{cat.name}</span>
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                          {formatMinutesHuman(cat.minutes)} · {cat.count} {cat.count === 1 ? 'session' : 'sessions'} · {share}%
                        </span>
                      </div>
                      <div className="h-2 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                        <div
                          className="h-full rounded-full transition-all duration-300"
                          style={{ width: `${Math.max(2, share)}%`, backgroundColor: cat.color }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>

            <section className="lg:col-span-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Peak Focus Rhythm</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Focus minutes grouped by hour of day (6 AM – 11 PM)
                </p>
              </div>

              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={hourlyData} margin={{ top: 8, right: 6, left: -18, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#94a3b8" strokeOpacity={0.2} />
                    <XAxis
                      dataKey="label"
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      interval={2}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 10, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip
                      cursor={{ fill: 'rgba(148, 163, 184, 0.08)' }}
                      contentStyle={{
                        backgroundColor: '#0f172a',
                        border: '1px solid #334155',
                        borderRadius: '8px',
                        color: '#f8fafc',
                        fontSize: '12px',
                      }}
                      formatter={(value: unknown) => [`${Number(value)} min`, 'Focus time']}
                    />
                    <Bar dataKey="minutes" fill="#2563EB" radius={[3, 3, 0, 0]} maxBarSize={22} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </section>
          </div>
        </>
      )}
    </div>
  );
};
