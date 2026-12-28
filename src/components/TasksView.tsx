import React, { useMemo, useState } from 'react';
import { Check, Edit3, Infinity as InfinityIcon, Play, Plus, Search, Trash2, X } from 'lucide-react';
import {
  BLUEPRINT_LIMITS,
  CATEGORY_COLOR_PALETTE,
  clampInt,
  type FocusTask,
  formatMinutesHuman,
  getLocalDateKey,
  type TaskCategory,
} from '../types/cadence';

function parseDateKey(dateKey: string): Date | null {
  if (!dateKey || !BLUEPRINT_LIMITS.DATE_KEY_PATTERN.test(dateKey)) return null;
  const [y, m, d] = dateKey.split('-').map(Number);
  return new Date(y, m - 1, d);
}

function formatShortDate(dateKey: string): string {
  const dt = parseDateKey(dateKey);
  if (!dt) return '';
  return dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

function diffDaysBetween(fromKey: string, toKey: string): number {
  const from = parseDateKey(fromKey);
  const to = parseDateKey(toKey);
  if (!from || !to) return 0;
  return Math.round((to.getTime() - from.getTime()) / 86400000);
}

function addDaysToKey(dateKey: string, delta: number): string {
  const dt = parseDateKey(dateKey);
  if (!dt) return getLocalDateKey();
  return getLocalDateKey(new Date(dt.getFullYear(), dt.getMonth(), dt.getDate() + delta));
}

interface TasksViewProps {
  tasks: FocusTask[];
  categories: TaskCategory[];
  selectedTaskId: string;
  focusMinutes: number;
  dailyGoalMinutes: number;
  loading: boolean;
  onAddTask: (input: {
    title: string;
    notes: string;
    category: TaskCategory;
    estimatedPomodoros: number;
    startDate: string;
    endDate: string;
  }) => Promise<void>;
  onEditTask: (
    taskId: string,
    updates: {
      title: string;
      notes: string;
      category: TaskCategory;
      estimatedPomodoros: number;
      startDate: string;
      endDate: string;
    },
  ) => Promise<void>;
  onCompleteTask: (taskId: string) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
  onFocusTask: (taskId: string) => void;
  onAddCategory: (name: string, color: string) => Promise<void>;
  onDeleteCategory: (categoryId: string) => Promise<void>;
}

export const TasksView: React.FC<TasksViewProps> = ({
  tasks,
  categories,
  selectedTaskId,
  focusMinutes,
  dailyGoalMinutes,
  loading,
  onAddTask,
  onEditTask,
  onCompleteTask,
  onDeleteTask,
  onFocusTask,
  onAddCategory,
  onDeleteCategory,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [statusFilter, setStatusFilter] = useState<'active' | 'completed' | 'all'>('active');

  // New task form
  const [title, setTitle] = useState('');
  const [notes, setNotes] = useState('');
  const [categoryId, setCategoryId] = useState(categories[0]?.id ?? 'cat_deep_work');
  const [isUnlimited, setIsUnlimited] = useState(true);
  const [estimatedPomodoros, setEstimatedPomodoros] = useState(4);
  const [startDate, setStartDate] = useState(getLocalDateKey());
  const [endDate, setEndDate] = useState('');
  const [daysNeeded, setDaysNeeded] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);

  // Category creator
  const [showCatCreator, setShowCatCreator] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [newCatColor, setNewCatColor] = useState(CATEGORY_COLOR_PALETTE[0]);

  // Inline edit
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editCatId, setEditCatId] = useState('');
  const [editUnlimited, setEditUnlimited] = useState(false);
  const [editEst, setEditEst] = useState(4);
  const [editStartDate, setEditStartDate] = useState('');
  const [editEndDate, setEditEndDate] = useState('');
  const [editDaysNeeded, setEditDaysNeeded] = useState<string>('');

  const todayKey = getLocalDateKey();

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (statusFilter !== 'all' && t.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && t.categoryId !== categoryFilter) return false;
      if (q && !t.title.toLowerCase().includes(q) && !t.notes.toLowerCase().includes(q) && !t.categoryName.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [tasks, searchQuery, categoryFilter, statusFilter]);

  const activeCount = tasks.filter((t) => t.status === 'active').length;
  const completedCount = tasks.filter((t) => t.status === 'completed').length;

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (!cleanTitle || submitting) return;
    const cat = categories.find((c) => c.id === categoryId) ?? categories[0];
    setSubmitting(true);
    try {
      const normalizedEnd = startDate && endDate && endDate < startDate ? startDate : endDate;
      const targetPomos = isUnlimited
        ? 0
        : clampInt(estimatedPomodoros, 1, BLUEPRINT_LIMITS.EST_POMO_MAX);
      await onAddTask({
        title: cleanTitle,
        notes: notes.trim(),
        category: cat,
        estimatedPomodoros: targetPomos,
        startDate,
        endDate: normalizedEnd,
      });
      setTitle('');
      setNotes('');
      setStartDate(getLocalDateKey());
      setEndDate('');
      setDaysNeeded('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleCreateCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newCatName.trim();
    if (!clean) return;
    await onAddCategory(clean, newCatColor);
    setNewCatName('');
    setShowCatCreator(false);
  };

  const beginEdit = (task: FocusTask) => {
    setEditingId(task.id);
    setEditTitle(task.title);
    setEditNotes(task.notes);
    setEditCatId(task.categoryId);
    setEditUnlimited(task.estimatedPomodoros === 0);
    setEditEst(task.estimatedPomodoros > 0 ? task.estimatedPomodoros : 4);
    const s = task.startDate || '';
    const e = task.endDate || '';
    setEditStartDate(s);
    setEditEndDate(e);
    setEditDaysNeeded(s && e ? String(Math.max(1, diffDaysBetween(s, e) + 1)) : '');
  };

  const saveEdit = async (taskId: string) => {
    const cat = categories.find((c) => c.id === editCatId) ?? categories[0];
    const normalizedEnd = editStartDate && editEndDate && editEndDate < editStartDate ? editStartDate : editEndDate;
    const targetPomos = editUnlimited
      ? 0
      : clampInt(editEst, 1, BLUEPRINT_LIMITS.EST_POMO_MAX);
    await onEditTask(taskId, {
      title: editTitle.trim(),
      notes: editNotes.trim(),
      category: cat,
      estimatedPomodoros: targetPomos,
      startDate: editStartDate,
      endDate: normalizedEnd,
    });
    setEditingId(null);
  };

  return (
    <div className="space-y-6">
      {/* Add Task Composer */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">Plan Categorized Work</h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Assign a category and Pomodoro estimate so focus sessions automatically roll into your daily analytics.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowCatCreator((p) => !p)}
            className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0 cursor-pointer"
          >
            {showCatCreator ? 'Close Category Manager' : 'Manage Categories'}
          </button>
        </div>

        <form onSubmit={handleCreateTask} className="grid grid-cols-1 md:grid-cols-12 gap-3">
          <input
            type="text"
            required
            maxLength={BLUEPRINT_LIMITS.TASK_TITLE_MAX}
            placeholder="What are you working on?"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="md:col-span-5 px-3.5 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
          />

          <select
            aria-label="Task category"
            value={categoryId}
            onChange={(e) => setCategoryId(e.target.value)}
            className="md:col-span-3 px-3 py-2 text-sm bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100"
          >
            {categories.map((cat) => (
              <option key={cat.id} value={cat.id}>
                {cat.name}
              </option>
            ))}
          </select>

          <div className="md:col-span-2 flex items-center gap-1.5 px-2.5 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg">
            {isUnlimited ? (
              <span className="flex-1 text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                Unlimited
              </span>
            ) : (
              <input
                type="number"
                aria-label="Target Pomodoro sessions"
                min={1}
                max={BLUEPRINT_LIMITS.EST_POMO_MAX}
                value={estimatedPomodoros}
                onChange={(e) => setEstimatedPomodoros(Number(e.target.value))}
                className="w-full text-sm font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
              />
            )}
            <button
              type="button"
              onClick={() => setIsUnlimited((prev) => !prev)}
              aria-pressed={isUnlimited}
              title={isUnlimited ? 'Switch to fixed session target' : 'Set unlimited Pomodoro sessions'}
              className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                isUnlimited
                  ? 'bg-blue-600 text-white'
                  : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
              }`}
            >
              <InfinityIcon className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || !title.trim()}
            className="md:col-span-2 inline-flex items-center justify-center gap-1.5 px-4 py-2 text-sm font-semibold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-40 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Add Task</span>
          </button>

          <input
            type="text"
            maxLength={BLUEPRINT_LIMITS.TASK_NOTES_MAX}
            placeholder="Optional notes or definition of done..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="md:col-span-4 px-3.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300 placeholder:text-slate-400"
          />

          <label className="md:col-span-3 flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg">
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">Start</span>
            <input
              type="date"
              aria-label="Task start date"
              value={startDate}
              onChange={(e) => {
                const nextStart = e.target.value;
                setStartDate(nextStart);
                if (nextStart && daysNeeded && Number(daysNeeded) >= 1) {
                  setEndDate(addDaysToKey(nextStart, Number(daysNeeded) - 1));
                } else if (endDate && nextStart) {
                  if (endDate < nextStart) {
                    setEndDate(nextStart);
                    setDaysNeeded('1');
                  } else {
                    setDaysNeeded(String(diffDaysBetween(nextStart, endDate) + 1));
                  }
                }
              }}
              className="w-full text-xs font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          </label>

          <label className="md:col-span-3 flex items-center gap-2 px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg">
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">End</span>
            <input
              type="date"
              aria-label="Task end date"
              min={startDate || undefined}
              value={endDate}
              onChange={(e) => {
                const nextEnd = e.target.value;
                setEndDate(nextEnd);
                if (nextEnd && startDate) {
                  setDaysNeeded(String(Math.max(1, diffDaysBetween(startDate, nextEnd) + 1)));
                } else if (!nextEnd) {
                  setDaysNeeded('');
                }
              }}
              className="w-full text-xs font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
            />
          </label>

          <label className="md:col-span-2 flex items-center gap-1.5 px-3 py-1.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg">
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">Days</span>
            <input
              type="number"
              aria-label="Days needed to finish task"
              min={1}
              max={365}
              placeholder="e.g. 5"
              value={daysNeeded}
              onChange={(e) => {
                const raw = e.target.value;
                setDaysNeeded(raw);
                const parsed = parseInt(raw, 10);
                if (Number.isFinite(parsed) && parsed >= 1) {
                  const baseStart = startDate || todayKey;
                  if (!startDate) setStartDate(baseStart);
                  setEndDate(addDaysToKey(baseStart, Math.min(365, parsed) - 1));
                } else if (raw === '') {
                  setEndDate('');
                }
              }}
              className="w-full text-xs font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none"
            />
          </label>
        </form>

        {/* Category Manager */}
        {showCatCreator && (
          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 space-y-3">
            <form onSubmit={handleCreateCategory} className="flex flex-wrap items-center gap-3">
              <input
                type="text"
                maxLength={BLUEPRINT_LIMITS.CATEGORY_NAME_MAX}
                placeholder="New category name (e.g. Research)"
                value={newCatName}
                onChange={(e) => setNewCatName(e.target.value)}
                className="flex-1 min-w-[200px] px-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
              />
              <div className="flex items-center gap-1.5">
                {CATEGORY_COLOR_PALETTE.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    aria-label={`Select color ${hex}`}
                    onClick={() => setNewCatColor(hex)}
                    className={`w-5 h-5 rounded-sm cursor-pointer transition-transform ${
                      newCatColor === hex ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-900 scale-110' : ''
                    }`}
                    style={{ backgroundColor: hex }}
                  />
                ))}
              </div>
              <button
                type="submit"
                disabled={!newCatName.trim()}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-slate-900 dark:bg-blue-600 rounded-md hover:opacity-90 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
              >
                Create Category
              </button>
            </form>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-slate-600 dark:text-slate-300">
              {categories.map((cat) => (
                <div key={cat.id} className="inline-flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-xs shrink-0" style={{ backgroundColor: cat.color }} />
                  <span>{cat.name}</span>
                  {!cat.isBuiltIn && (
                    <button
                      type="button"
                      onClick={() => onDeleteCategory(cat.id)}
                      aria-label={`Delete category ${cat.name}`}
                      className="text-slate-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* Filter Toolbar & Task List */}
      <section className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 sm:p-5 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-4">
          {/* Status segmented control */}
          <div className="flex flex-wrap items-center gap-3">
            <div className="inline-flex items-center p-1 bg-slate-100 dark:bg-slate-800/80 rounded-lg">
              {([
                { key: 'active', label: `Active (${activeCount})` },
                { key: 'completed', label: `Completed (${completedCount})` },
                { key: 'all', label: `All (${tasks.length})` },
              ] as const).map((item) => (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setStatusFilter(item.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                    statusFilter === item.key
                      ? 'bg-white dark:bg-slate-950 text-slate-900 dark:text-slate-100 shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                  }`}
                >
                  {item.label}
                </button>
              ))}
            </div>

            {/* Category filter dropdown */}
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="px-3 py-1.5 text-xs font-medium bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-700 dark:text-slate-300"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {cat.name}
                </option>
              ))}
            </select>
          </div>

          {/* Search input */}
          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              placeholder="Search tasks..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 text-xs bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-lg text-slate-900 dark:text-slate-100 placeholder:text-slate-400"
            />
          </div>
        </div>

        {loading ? (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {[1, 2, 3].map((row) => (
              <div key={row} className="px-5 py-4 flex items-center justify-between gap-4 animate-pulse">
                <div className="space-y-2 flex-1">
                  <div className="h-4 w-56 bg-slate-100 dark:bg-slate-800 rounded" />
                  <div className="h-3 w-36 bg-slate-100 dark:bg-slate-800 rounded" />
                </div>
                <div className="h-7 w-20 bg-slate-100 dark:bg-slate-800 rounded" />
              </div>
            ))}
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="py-14 px-6 text-center space-y-2">
            <p className="text-sm font-medium text-slate-900 dark:text-slate-100">
              {tasks.length === 0 ? 'No tasks planned yet' : 'No tasks match your current filters'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {tasks.length === 0
                ? 'Add a categorized task above to link your Pomodoro intervals directly to measurable project progress.'
                : 'Try switching status or clearing the search filter.'}
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {filteredTasks.map((task) => {
              const isSelected = task.id === selectedTaskId;
              const isEditing = editingId === task.id;
              const isUnlimitedTask = task.estimatedPomodoros === 0;
              const estTotalMins = task.estimatedPomodoros * focusMinutes;
              const loggedMins = task.completedPomodoros * focusMinutes;
              const remainingPomos = Math.max(0, task.estimatedPomodoros - task.completedPomodoros);
              const focusDaysAtGoal =
                !isUnlimitedTask && remainingPomos > 0
                  ? Math.max(1, Math.ceil((remainingPomos * focusMinutes) / Math.max(1, dailyGoalMinutes)))
                  : 0;

              if (isEditing) {
                return (
                  <div key={task.id} className="p-4 sm:px-5 bg-slate-50/70 dark:bg-slate-800/30 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.TASK_TITLE_MAX}
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="sm:col-span-5 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      />
                      <select
                        value={editCatId}
                        onChange={(e) => setEditCatId(e.target.value)}
                        className="sm:col-span-4 px-3 py-1.5 text-sm bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-900 dark:text-slate-100"
                      >
                        {categories.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.name}
                          </option>
                        ))}
                      </select>
                      <div className="sm:col-span-3 flex items-center gap-1.5 px-2.5 py-1 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md">
                        {editUnlimited ? (
                          <span className="flex-1 text-xs font-medium text-slate-700 dark:text-slate-200 truncate">
                            Unlimited
                          </span>
                        ) : (
                          <input
                            type="number"
                            aria-label="Edit target Pomodoro sessions"
                            min={1}
                            max={BLUEPRINT_LIMITS.EST_POMO_MAX}
                            value={editEst}
                            onChange={(e) => setEditEst(Number(e.target.value))}
                            className="w-full text-sm font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                          />
                        )}
                        <button
                          type="button"
                          onClick={() => setEditUnlimited((prev) => !prev)}
                          aria-pressed={editUnlimited}
                          title={editUnlimited ? 'Switch to fixed session target' : 'Set unlimited Pomodoro sessions'}
                          className={`p-1 rounded transition-colors shrink-0 cursor-pointer ${
                            editUnlimited
                              ? 'bg-blue-600 text-white'
                              : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'
                          }`}
                        >
                          <InfinityIcon className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-center">
                      <input
                        type="text"
                        maxLength={BLUEPRINT_LIMITS.TASK_NOTES_MAX}
                        placeholder="Notes..."
                        value={editNotes}
                        onChange={(e) => setEditNotes(e.target.value)}
                        className="sm:col-span-3 px-3 py-1.5 text-xs bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md text-slate-700 dark:text-slate-300"
                      />
                      <label className="sm:col-span-3 flex items-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">Start</span>
                        <input
                          type="date"
                          aria-label="Edit start date"
                          value={editStartDate}
                          onChange={(e) => {
                            const nextStart = e.target.value;
                            setEditStartDate(nextStart);
                            if (nextStart && editDaysNeeded && Number(editDaysNeeded) >= 1) {
                              setEditEndDate(addDaysToKey(nextStart, Number(editDaysNeeded) - 1));
                            } else if (editEndDate && nextStart) {
                              if (editEndDate < nextStart) {
                                setEditEndDate(nextStart);
                                setEditDaysNeeded('1');
                              } else {
                                setEditDaysNeeded(String(diffDaysBetween(nextStart, editEndDate) + 1));
                              }
                            }
                          }}
                          className="w-full text-xs font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                      </label>
                      <label className="sm:col-span-3 flex items-center gap-1.5 px-2.5 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">End</span>
                        <input
                          type="date"
                          aria-label="Edit end date"
                          min={editStartDate || undefined}
                          value={editEndDate}
                          onChange={(e) => {
                            const nextEnd = e.target.value;
                            setEditEndDate(nextEnd);
                            if (nextEnd && editStartDate) {
                              setEditDaysNeeded(String(Math.max(1, diffDaysBetween(editStartDate, nextEnd) + 1)));
                            } else if (!nextEnd) {
                              setEditDaysNeeded('');
                            }
                          }}
                          className="w-full text-xs font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                      </label>
                      <label className="sm:col-span-1 flex items-center gap-1 px-2 py-1.5 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-700 rounded-md">
                        <span className="text-[11px] text-slate-500 dark:text-slate-400 shrink-0">d</span>
                        <input
                          type="number"
                          aria-label="Edit days needed"
                          min={1}
                          max={365}
                          value={editDaysNeeded}
                          onChange={(e) => {
                            const raw = e.target.value;
                            setEditDaysNeeded(raw);
                            const parsed = parseInt(raw, 10);
                            if (Number.isFinite(parsed) && parsed >= 1) {
                              const baseStart = editStartDate || todayKey;
                              if (!editStartDate) setEditStartDate(baseStart);
                              setEditEndDate(addDaysToKey(baseStart, Math.min(365, parsed) - 1));
                            } else if (raw === '') {
                              setEditEndDate('');
                            }
                          }}
                          className="w-full text-xs font-mono tabular-nums bg-transparent text-slate-900 dark:text-slate-100 focus:outline-none"
                        />
                      </label>
                      <div className="sm:col-span-2 flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setEditingId(null)}
                          className="px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 cursor-pointer"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => void saveEdit(task.id)}
                          className="px-3 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-md cursor-pointer"
                        >
                          Save
                        </button>
                      </div>
                    </div>
                  </div>
                );
              }

              // Compute schedule timeline metrics
              const hasBothDates = Boolean(task.startDate && task.endDate);
              const totalSpanDays = hasBothDates ? Math.max(1, diffDaysBetween(task.startDate, task.endDate) + 1) : 0;
              const daysUntilStart = task.startDate ? diffDaysBetween(todayKey, task.startDate) : 0;
              const daysLeftToEnd = task.endDate ? diffDaysBetween(todayKey, task.endDate) : 0;

              let timelinePct = 0;
              let timelineFillColor = task.categoryColor;
              let timelineStatusText = '';
              let timelineStatusClass = 'text-slate-500 dark:text-slate-400';

              if (hasBothDates) {
                const elapsedInclusive = diffDaysBetween(task.startDate, todayKey) + 1;
                if (task.status === 'completed') {
                  timelinePct = 100;
                  timelineFillColor = '#059669';
                  timelineStatusText = `Completed · ${totalSpanDays} ${totalSpanDays === 1 ? 'day' : 'days'} planned`;
                  timelineStatusClass = 'text-emerald-600 dark:text-emerald-400 font-medium';
                } else if (daysUntilStart > 0) {
                  timelinePct = 0;
                  timelineStatusText = `Starts in ${daysUntilStart} ${daysUntilStart === 1 ? 'day' : 'days'} · ${totalSpanDays} ${totalSpanDays === 1 ? 'day' : 'days'} needed`;
                } else if (daysLeftToEnd < 0) {
                  const overdueDays = Math.abs(daysLeftToEnd);
                  timelinePct = 100;
                  timelineFillColor = '#DC2626';
                  timelineStatusText = `Overdue by ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'} · ${totalSpanDays}-day window`;
                  timelineStatusClass = 'text-red-600 dark:text-red-400 font-medium';
                } else if (daysLeftToEnd === 0) {
                  timelinePct = 100;
                  timelineFillColor = '#D97706';
                  timelineStatusText = `Due today · Day ${totalSpanDays} of ${totalSpanDays}`;
                  timelineStatusClass = 'text-amber-600 dark:text-amber-400 font-medium';
                } else {
                  timelinePct = Math.min(100, Math.max(6, Math.round((elapsedInclusive / totalSpanDays) * 100)));
                  timelineStatusText = `${daysLeftToEnd} ${daysLeftToEnd === 1 ? 'day' : 'days'} left to finish · Day ${elapsedInclusive} of ${totalSpanDays}`;
                }
              } else if (task.endDate) {
                if (task.status === 'completed') {
                  timelinePct = 100;
                  timelineFillColor = '#059669';
                  timelineStatusText = `Completed · Due ${formatShortDate(task.endDate)}`;
                  timelineStatusClass = 'text-emerald-600 dark:text-emerald-400 font-medium';
                } else if (daysLeftToEnd < 0) {
                  const overdueDays = Math.abs(daysLeftToEnd);
                  timelinePct = 100;
                  timelineFillColor = '#DC2626';
                  timelineStatusText = `Overdue by ${overdueDays} ${overdueDays === 1 ? 'day' : 'days'}`;
                  timelineStatusClass = 'text-red-600 dark:text-red-400 font-medium';
                } else if (daysLeftToEnd === 0) {
                  timelinePct = 100;
                  timelineFillColor = '#D97706';
                  timelineStatusText = 'Due today';
                  timelineStatusClass = 'text-amber-600 dark:text-amber-400 font-medium';
                } else {
                  timelinePct = 35;
                  timelineStatusText = `${daysLeftToEnd} ${daysLeftToEnd === 1 ? 'day' : 'days'} left to finish`;
                }
              } else if (task.startDate) {
                if (daysUntilStart > 0) {
                  timelinePct = 0;
                  timelineStatusText = `Starts in ${daysUntilStart} ${daysUntilStart === 1 ? 'day' : 'days'}`;
                } else {
                  const activeDays = Math.max(1, diffDaysBetween(task.startDate, todayKey) + 1);
                  timelinePct = 28;
                  timelineStatusText = `Day ${activeDays} in progress · No end date`;
                }
              }

              const sessionPct =
                !isUnlimitedTask && task.estimatedPomodoros > 0
                  ? Math.min(100, Math.round((task.completedPomodoros / task.estimatedPomodoros) * 100))
                  : 0;

              return (
                <div
                  key={task.id}
                  className={`px-4 sm:px-5 py-4 flex flex-wrap sm:flex-nowrap items-start justify-between gap-4 transition-colors hover:bg-slate-50/70 dark:hover:bg-slate-800/30 ${
                    isSelected ? 'bg-blue-50/40 dark:bg-blue-950/20' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      disabled={task.status === 'completed'}
                      onClick={() => void onCompleteTask(task.id)}
                      aria-label={task.status === 'completed' ? 'Task completed' : `Complete task ${task.title}`}
                      className={`mt-0.5 w-5 h-5 rounded-md border flex items-center justify-center shrink-0 transition-colors ${
                        task.status === 'completed'
                          ? 'bg-emerald-600 border-emerald-600 text-white cursor-default'
                          : 'border-slate-300 dark:border-slate-600 hover:border-blue-600 text-transparent hover:text-blue-600 cursor-pointer'
                      }`}
                    >
                      <Check className="w-3.5 h-3.5" />
                    </button>

                    <div className="min-w-0 flex-1 space-y-2">
                      <div>
                        <div className="flex items-center gap-2">
                          <span
                            className={`text-sm font-medium truncate ${
                              task.status === 'completed'
                                ? 'line-through text-slate-400 dark:text-slate-500'
                                : 'text-slate-900 dark:text-slate-100'
                            }`}
                          >
                            {task.title}
                          </span>
                          {isSelected && task.status === 'active' && (
                            <span className="text-[11px] font-medium text-blue-600 dark:text-blue-400 whitespace-nowrap shrink-0">
                              · Active in timer
                            </span>
                          )}
                        </div>

                        {task.notes && (
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate mt-0.5">{task.notes}</p>
                        )}

                        <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          <span className="inline-flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-xs shrink-0" style={{ backgroundColor: task.categoryColor }} />
                            <span>{task.categoryName}</span>
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isUnlimitedTask
                              ? `${task.completedPomodoros} ${task.completedPomodoros === 1 ? 'session' : 'sessions'} logged · Unlimited`
                              : `${task.completedPomodoros} / ${task.estimatedPomodoros} sessions (${sessionPct}%)`}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {isUnlimitedTask
                              ? `${formatMinutesHuman(loggedMins)} focused`
                              : `${formatMinutesHuman(loggedMins)} / ${formatMinutesHuman(estTotalMins)}`}
                          </span>
                          {!isUnlimitedTask && focusDaysAtGoal > 0 && task.status === 'active' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>
                                ~{focusDaysAtGoal} {focusDaysAtGoal === 1 ? 'day' : 'days'} at daily goal
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {/* Visual Task Timeline Line */}
                      {(task.startDate || task.endDate || !isUnlimitedTask) && (
                        <div className="pt-1 max-w-2xl space-y-1.5">
                          {(task.startDate || task.endDate) ? (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums">
                                <span className="text-slate-500 dark:text-slate-400 shrink-0">
                                  {task.startDate ? formatShortDate(task.startDate) : 'Open start'}
                                </span>
                                <span className={`truncate ${timelineStatusClass}`}>{timelineStatusText}</span>
                                <span className="text-slate-500 dark:text-slate-400 shrink-0">
                                  {task.endDate ? formatShortDate(task.endDate) : 'Open end'}
                                </span>
                              </div>
                              <div className="relative h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${timelinePct}%`,
                                    backgroundColor: timelineFillColor,
                                  }}
                                />
                              </div>
                            </div>
                          ) : (
                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400">
                                <span>Session progress</span>
                                <span>
                                  {task.completedPomodoros} / {task.estimatedPomodoros} ({sessionPct}%)
                                </span>
                              </div>
                              <div className="h-1.5 w-full bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
                                <div
                                  className="h-full rounded-full transition-all duration-300"
                                  style={{
                                    width: `${Math.max(task.completedPomodoros > 0 ? 4 : 0, sessionPct)}%`,
                                    backgroundColor: task.status === 'completed' ? '#059669' : task.categoryColor,
                                  }}
                                />
                              </div>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {task.status === 'active' && (
                      <>
                        <button
                          type="button"
                          onClick={() => onFocusTask(task.id)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-slate-700 hover:border-blue-600 hover:text-blue-600 dark:hover:text-blue-400 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          <span>Focus</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => beginEdit(task)}
                          aria-label={`Edit ${task.title}`}
                          className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 rounded-md cursor-pointer"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void onDeleteTask(task.id)}
                      aria-label={`Delete ${task.title}`}
                      className="p-1.5 text-slate-400 hover:text-red-600 dark:hover:text-red-400 rounded-md cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};
