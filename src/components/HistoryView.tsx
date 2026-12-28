import React, { useMemo, useState } from 'react';
import { Download, Search, Trash2 } from 'lucide-react';
import { type FocusSession, formatMinutesHuman, type TaskCategory } from '../types/cadence';

interface HistoryViewProps {
  sessions: FocusSession[];
  categories: TaskCategory[];
  loading: boolean;
  onDeleteSession: (sessionId: string) => Promise<void>;
  onStartFocus: () => void;
}

const MODE_LABELS: Record<FocusSession['mode'], string> = {
  focus: 'Focus',
  shortBreak: 'Short Break',
  longBreak: 'Long Break',
};

function formatDateTime(ms: number): { date: string; time: string } {
  const dt = new Date(ms);
  return {
    date: dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' }),
    time: dt.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' }),
  };
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  categories,
  loading,
  onDeleteSession,
  onStartFocus,
}) => {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [modeFilter, setModeFilter] = useState<'all' | 'focus' | 'breaks'>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return sessions.filter((s) => {
      if (modeFilter === 'focus' && s.mode !== 'focus') return false;
      if (modeFilter === 'breaks' && s.mode === 'focus') return false;
      if (categoryFilter !== 'all' && s.categoryId !== categoryFilter) return false;
      if (q && !s.taskTitle.toLowerCase().includes(q) && !s.categoryName.toLowerCase().includes(q) && !s.dateKey.includes(q)) {
        return false;
      }
      return true;
    });
  }, [sessions, search, categoryFilter, modeFilter]);

  const totalFilteredMins = useMemo(
    () => filtered.reduce((sum, s) => sum + s.durationMinutes, 0),
    [filtered],
  );

  const handleExportCsv = () => {
    const header = ['Date', 'Hour', 'Mode', 'Category', 'Task', 'Duration (min)', 'Planned (min)'];
    const rows = filtered.map((s) => [
      s.dateKey,
      String(s.hourOfDay),
      MODE_LABELS[s.mode],
      `"${s.categoryName.replace(/"/g, '""')}"`,
      `"${(s.taskTitle || 'Open focus').replace(/"/g, '""')}"`,
      String(s.durationMinutes),
      String(s.plannedMinutes),
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `cadence-sessions-${new Date().toISOString().slice(0, 10)}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
      {/* Toolbar */}
      <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
            {([
              { key: 'all', label: 'All' },
              { key: 'focus', label: 'Focus' },
              { key: 'breaks', label: 'Breaks' },
            ] as const).map((item) => (
              <button
                key={item.key}
                type="button"
                onClick={() => setModeFilter(item.key)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  modeFilter === item.key
                    ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>

          <select
            aria-label="Filter history by category"
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>

          <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {filtered.length} entries · {formatMinutesHuman(totalFilteredMins)}
          </span>
        </div>

        <div className="flex items-center gap-2.5 w-full sm:w-auto">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Search sessions..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-40 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Table */}
      {loading ? (
        <div className="divide-y divide-slate-100 dark:divide-slate-800">
          {[1, 2, 3, 4].map((n) => (
            <div key={n} className="px-5 py-3.5 flex items-center justify-between gap-4 animate-pulse">
              <div className="h-3.5 w-32 bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-3.5 w-48 bg-slate-100 dark:bg-slate-800 rounded" />
              <div className="h-3.5 w-16 bg-slate-100 dark:bg-slate-800 rounded" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="py-16 px-6 text-center space-y-3">
          <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
            {sessions.length === 0 ? 'No session history yet' : 'No sessions match your filters'}
          </p>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Every completed Pomodoro focus block and break is logged here with its task and category attribution.
          </p>
          {sessions.length === 0 && (
            <button
              type="button"
              onClick={onStartFocus}
              className="px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer"
            >
              Go to Focus Studio
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-500 dark:text-slate-400">
                <th className="py-3 pl-5 pr-3">Date &amp; Time</th>
                <th className="py-3 px-3">Task / Note</th>
                <th className="py-3 px-3">Category</th>
                <th className="py-3 px-3">Phase</th>
                <th className="py-3 px-3 text-right">Duration</th>
                <th className="py-3 pl-3 pr-5 text-right w-12">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80 text-xs">
              {filtered.map((s) => {
                const { date, time } = formatDateTime(s.loggedAtMs);
                return (
                  <tr
                    key={s.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/30 transition-colors"
                  >
                    <td className="py-3 pl-5 pr-3 whitespace-nowrap font-mono tabular-nums text-slate-600 dark:text-slate-300">
                      {date} · {time}
                    </td>
                    <td className="py-3 px-3 text-slate-900 dark:text-slate-100 font-medium max-w-xs truncate">
                      {s.taskTitle || 'Open focus session'}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-300">
                      <span className="inline-flex items-center gap-1.5">
                        <span
                          className="w-2 h-2 rounded-xs shrink-0"
                          style={{ backgroundColor: s.categoryColor }}
                        />
                        <span>{s.categoryName}</span>
                      </span>
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-slate-600 dark:text-slate-400">
                      {MODE_LABELS[s.mode]}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap text-right font-mono tabular-nums text-slate-900 dark:text-slate-100">
                      {s.durationMinutes}m
                      {s.durationMinutes !== s.plannedMinutes ? (
                        <span className="text-slate-400"> / {s.plannedMinutes}m</span>
                      ) : null}
                    </td>
                    <td className="py-3 pl-3 pr-5 text-right">
                      <button
                        type="button"
                        onClick={() => void onDeleteSession(s.id)}
                        aria-label={`Delete session from ${date}`}
                        className="p-1 text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
};
