import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Download, Plus, Trash2 } from 'lucide-react';
import { auth, authFetch } from '../lib/firebase.ts';
import type { BiometricEntry } from '../types.ts';

type RangeKey = '7' | '30' | '90' | 'all';

export function BiometricsView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [entries, setEntries] = useState<BiometricEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [range, setRange] = useState<RangeKey>('30');
  const [metricChart, setMetricChart] = useState<'sleepHours' | 'hrvMs' | 'restingHr' | 'energyScore'>('sleepHours');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const todayStr = new Date().toISOString().slice(0, 10);
  const [recordedDate, setRecordedDate] = useState(todayStr);
  const [sleepHours, setSleepHours] = useState('');
  const [restingHr, setRestingHr] = useState('');
  const [hrvMs, setHrvMs] = useState('');
  const [energyScore, setEnergyScore] = useState('');
  const [steps, setSteps] = useState('');
  const [weightKg, setWeightKg] = useState('');
  const [notes, setNotes] = useState('');
  const [allowAiContext, setAllowAiContext] = useState(true);

  const loadEntries = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await authFetch('/api/health/biometrics');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load biometric logs.');
      setEntries(data.entries ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load biometric logs.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadEntries();
  }, []);

  const filteredEntries = useMemo(() => {
    if (range === 'all') return entries;
    const days = Number(range);
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - days);
    const cutoffStr = cutoff.toISOString().slice(0, 10);
    return entries.filter((e) => e.recordedDate >= cutoffStr);
  }, [entries, range]);

  const chartData = useMemo(() => {
    return [...filteredEntries]
      .sort((a, b) => a.recordedDate.localeCompare(b.recordedDate))
      .map((e) => ({
        date: e.recordedDate.slice(5),
        fullDate: e.recordedDate,
        sleepHours: e.sleepHours,
        hrvMs: e.hrvMs,
        restingHr: e.restingHr,
        energyScore: e.energyScore,
      }));
  }, [filteredEntries]);

  const avgMetric = (key: keyof BiometricEntry) => {
    const vals = filteredEntries
      .map((e) => e[key])
      .filter((v): v is number => typeof v === 'number' && !Number.isNaN(v));
    if (!vals.length) return '—';
    return (vals.reduce((a, b) => a + b, 0) / vals.length).toFixed(1);
  };

  const resetForm = () => {
    setRecordedDate(todayStr);
    setSleepHours('');
    setRestingHr('');
    setHrvMs('');
    setEnergyScore('');
    setSteps('');
    setWeightKg('');
    setNotes('');
    setAllowAiContext(true);
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const toNum = (s: string) => (s.trim() === '' ? null : Number(s));
    setSubmitting(true);
    try {
      const res = await authFetch('/api/health/biometrics', {
        method: 'POST',
        body: JSON.stringify({
          recordedDate,
          sleepHours: toNum(sleepHours),
          restingHr: toNum(restingHr),
          hrvMs: toNum(hrvMs),
          energyScore: toNum(energyScore),
          steps: toNum(steps),
          weightKg: toNum(weightKg),
          notes: notes.trim() || null,
          allowAiContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save entry.');
      setEntries((prev) => [data.entry, ...prev].sort((a, b) => b.recordedDate.localeCompare(a.recordedDate)));
      resetForm();
      setShowForm(false);
      onDataChanged();
      onToast('success', `Saved biometric check-in for ${recordedDate}.`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save entry.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAi = async (entry: BiometricEntry) => {
    const next = !entry.allowAiContext;
    setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, allowAiContext: next } : e)));
    try {
      const res = await authFetch(`/api/health/biometrics/${entry.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ allowAiContext: next }),
      });
      if (!res.ok) throw new Error('Could not update consent flag.');
      onDataChanged();
    } catch (err) {
      setEntries((prev) => prev.map((e) => (e.id === entry.id ? { ...e, allowAiContext: !next } : e)));
      onToast('error', err instanceof Error ? err.message : 'Failed to update AI consent.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/health/biometrics/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete entry.');
      setEntries((prev) => prev.filter((e) => e.id !== id));
      onDataChanged();
      onToast('info', 'Biometric entry deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not delete entry.');
    }
  };

  const handleCsvDownload = async () => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Please sign in first.');
      const token = await user.getIdToken();
      const res = await fetch('/api/health/biometrics/export.csv', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not export CSV.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'arks-biometrics.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('success', 'Downloaded biometrics CSV export.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const chartMeta: Record<typeof metricChart, { label: string; unit: string; color: string }> = {
    sleepHours: { label: 'Sleep Duration', unit: 'hrs', color: '#14532D' },
    hrvMs: { label: 'Heart Rate Variability', unit: 'ms', color: '#1E3A8A' },
    restingHr: { label: 'Resting Heart Rate', unit: 'bpm', color: '#78350F' },
    energyScore: { label: 'Daily Energy', unit: '/ 10', color: '#1C1917' },
  };

  return (
    <div className="space-y-6">
      {/* Header Banner */}
      <div className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 p-6 lg:p-7 flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#14532D] mb-1.5">
              01 · Health Intelligence · Non-Genetic Biometrics
            </p>
            <h1 className="font-display text-3xl font-medium text-[#1C1917]">
              Biometric Log & Longitudinal Trends
            </h1>
            <p className="text-sm text-[#4A443D] mt-2 max-w-xl leading-relaxed">
              Record daily physiological markers over years. Toggle per-entry consent to control whether your AI Twin sees recent averages during reflection dialogue.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setShowForm((s) => !s)}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#14532D] hover:opacity-90 rounded-md transition-opacity whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              {showForm ? 'Close Form' : 'Log Check-In'}
            </button>
            <button
              type="button"
              onClick={handleCsvDownload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1C1917] bg-[#FBF9F5] border border-[#D6CEBE] hover:bg-[#F3EFE8] rounded-md transition-colors whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              Download CSV
            </button>
          </div>
        </div>
        <div className="lg:col-span-4 relative min-h-[160px] bg-[#EBE6DF] border-t lg:border-t-0 lg:border-l border-[#E5DFD5]">
          <img
            src="/src/assets/images/arks_health_still_life_1797927788563.jpg"
            alt="Glass carafe of water with olive branch on travertine stone"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Entry Form */}
      {showForm && (
        <form
          onSubmit={handleSubmit}
          className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-[#E5DFD5] pb-3">
            <h2 className="font-display text-lg font-medium text-[#1C1917]">New Biometric Entry</h2>
            <span className="text-xs text-[#6E655B]">DNA / genomic data not accepted</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Date</label>
              <input
                type="date"
                required
                value={recordedDate}
                onChange={(e) => setRecordedDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Sleep (hours)</label>
              <input
                type="number"
                step="0.1"
                min="0"
                max="24"
                placeholder="7.5"
                value={sleepHours}
                onChange={(e) => setSleepHours(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">HRV (ms)</label>
              <input
                type="number"
                min="5"
                max="250"
                placeholder="58"
                value={hrvMs}
                onChange={(e) => setHrvMs(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Resting HR (bpm)</label>
              <input
                type="number"
                min="25"
                max="220"
                placeholder="56"
                value={restingHr}
                onChange={(e) => setRestingHr(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Energy (1–10)</label>
              <input
                type="number"
                min="1"
                max="10"
                placeholder="8"
                value={energyScore}
                onChange={(e) => setEnergyScore(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Steps</label>
              <input
                type="number"
                min="0"
                max="150000"
                placeholder="8400"
                value={steps}
                onChange={(e) => setSteps(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Weight (kg)</label>
              <input
                type="number"
                step="0.1"
                min="20"
                max="400"
                placeholder="71.2"
                value={weightKg}
                onChange={(e) => setWeightKg(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Encrypted daily notes (optional)</label>
            <textarea
              rows={2}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Sleep quality, exercise context, mood, or recovery observations..."
              className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md resize-none"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[#4A443D] cursor-pointer">
              <input
                type="checkbox"
                checked={allowAiContext}
                onChange={(e) => setAllowAiContext(e.target.checked)}
                className="accent-[#14532D]"
              />
              Allow this entry in AI Twin context averages
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs font-medium text-[#4A443D] hover:bg-[#F3EFE8] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-xs font-medium text-white bg-[#14532D] hover:opacity-90 rounded-md disabled:opacity-60"
              >
                {submitting ? 'Saving...' : 'Save Entry'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Averages Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 border border-[#E5DFD5] bg-white rounded-md divide-y sm:divide-y-0 sm:divide-x divide-[#E5DFD5]">
        {(['sleepHours', 'hrvMs', 'restingHr', 'energyScore'] as const).map((key) => {
          const active = metricChart === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setMetricChart(key)}
              className={`p-4 text-left transition-colors ${active ? 'bg-[#F3EFE8]' : 'hover:bg-[#FBF9F5]'}`}
            >
              <p className="text-xs text-[#6E655B] mb-1">{chartMeta[key].label}</p>
              <p className="font-mono tabular-nums text-2xl font-medium text-[#1C1917]">
                {avgMetric(key)}
                <span className="text-xs font-normal text-[#6E655B] ml-1">{chartMeta[key].unit}</span>
              </p>
            </button>
          );
        })}
      </div>

      {/* Longitudinal Chart */}
      <section className="border border-[#E5DFD5] bg-white rounded-md p-6">
        <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
          <div>
            <h2 className="font-display text-lg font-medium text-[#1C1917]">
              {chartMeta[metricChart].label} Trend
            </h2>
            <p className="text-xs text-[#6E655B]">Select a metric card above or adjust timeframe</p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-[#F3EFE8] rounded-md">
            {([
              ['7', '7D'],
              ['30', '30D'],
              ['90', '90D'],
              ['all', 'All'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setRange(key)}
                className={`px-3 py-1 text-xs font-mono rounded transition-colors ${
                  range === key ? 'bg-white text-[#1C1917] shadow-xs font-medium' : 'text-[#6E655B] hover:text-[#1C1917]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {chartData.length < 2 ? (
          <div className="h-56 flex items-center justify-center text-sm text-[#6E655B] bg-[#FBF9F5] border border-dashed border-[#D6CEBE] rounded-md px-4 text-center">
            Log at least 2 entries in this timeframe to render a longitudinal trend line.
          </div>
        ) : (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={chartData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                <CartesianGrid stroke="#E5DFD5" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="date" tick={{ fill: '#6E655B', fontSize: 11, fontFamily: 'IBM Plex Mono' }} stroke="#D6CEBE" />
                <YAxis tick={{ fill: '#6E655B', fontSize: 11, fontFamily: 'IBM Plex Mono' }} stroke="#D6CEBE" />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#FFFFFF',
                    border: '1px solid #D6CEBE',
                    borderRadius: 6,
                    fontSize: 12,
                    fontFamily: 'IBM Plex Mono',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey={metricChart}
                  name={`${chartMeta[metricChart].label} (${chartMeta[metricChart].unit})`}
                  stroke={chartMeta[metricChart].color}
                  strokeWidth={2}
                  dot={{ r: 3.5, fill: chartMeta[metricChart].color }}
                  connectNulls
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        )}
      </section>

      {/* Error State */}
      {error && (
        <div className="border border-[#D9A7A7] bg-[#F9EFEF] p-4 rounded-md text-sm text-[#7F1D1D]">
          {error}
        </div>
      )}

      {/* Records Table */}
      <section className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
          <h2 className="font-display text-lg font-medium text-[#1C1917]">Logged History</h2>
          <span className="text-xs font-mono tabular-nums text-[#6E655B]">
            {filteredEntries.length} entries
          </span>
        </div>

        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 bg-[#F3EFE8] rounded" />
            ))}
          </div>
        ) : filteredEntries.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <p className="text-sm text-[#4A443D] mb-4">No biometric check-ins logged for this range yet.</p>
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md"
            >
              Log First Entry
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-xs text-[#6E655B]">
                  <th className="py-2.5 px-6 font-medium">Date</th>
                  <th className="py-2.5 px-3 font-medium text-right">Sleep</th>
                  <th className="py-2.5 px-3 font-medium text-right">HRV</th>
                  <th className="py-2.5 px-3 font-medium text-right">RHR</th>
                  <th className="py-2.5 px-3 font-medium text-right">Energy</th>
                  <th className="py-2.5 px-3 font-medium">AI Context</th>
                  <th className="py-2.5 px-3 font-medium">Notes</th>
                  <th className="py-2.5 px-6 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {filteredEntries.map((entry) => (
                  <tr key={entry.id} className="hover:bg-[#FBF9F5] transition-colors">
                    <td className="py-3 px-6 font-mono tabular-nums text-xs text-[#1C1917] whitespace-nowrap">
                      {entry.recordedDate}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                      {entry.sleepHours !== null ? `${entry.sleepHours}h` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                      {entry.hrvMs !== null ? `${entry.hrvMs}ms` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                      {entry.restingHr !== null ? `${entry.restingHr}` : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-xs">
                      {entry.energyScore !== null ? `${entry.energyScore}/10` : '—'}
                    </td>
                    <td className="py-3 px-3 text-xs">
                      <button
                        type="button"
                        onClick={() => handleToggleAi(entry)}
                        className={`font-mono underline-offset-2 hover:underline ${
                          entry.allowAiContext ? 'text-[#1E3A8A]' : 'text-[#6E655B]'
                        }`}
                      >
                        {entry.allowAiContext ? 'Included' : 'Excluded'}
                      </button>
                    </td>
                    <td className="py-3 px-3 text-xs text-[#4A443D] max-w-[220px] truncate">
                      {entry.notes || '—'}
                    </td>
                    <td className="py-3 px-6 text-right">
                      <button
                        type="button"
                        onClick={() => handleDelete(entry.id)}
                        aria-label={`Delete entry from ${entry.recordedDate}`}
                        className="text-[#6E655B] hover:text-[#991B1B] transition-colors"
                      >
                        <Trash2 className="w-4 h-4 inline" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
