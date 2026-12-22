import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { LongevityItem } from '../types.ts';

export function LongevityView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [items, setItems] = useState<LongevityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<LongevityItem['category']>('screening');
  const [dueDate, setDueDate] = useState('');
  const [notes, setNotes] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/health/longevity');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load longevity plan.');
      setItems(data.items ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load items.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authFetch('/api/health/longevity', {
        method: 'POST',
        body: JSON.stringify({ title: title.trim(), category, dueDate: dueDate || null, status: 'scheduled', notes: notes.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save item.');
      setItems((prev) => [data.item, ...prev]);
      setTitle('');
      setDueDate('');
      setNotes('');
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Preventive item added.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatus = async (item: LongevityItem, status: LongevityItem['status']) => {
    setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status } : i)));
    try {
      const res = await authFetch(`/api/health/longevity/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      if (!res.ok) throw new Error('Could not update status.');
    } catch (err) {
      setItems((prev) => prev.map((i) => (i.id === item.id ? { ...i, status: item.status } : i)));
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/health/longevity/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete item.');
      setItems((prev) => prev.filter((i) => i.id !== id));
      onDataChanged();
      onToast('info', 'Item removed.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#14532D] mb-1.5">04 · Health Intelligence · Prevention</p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">Longevity & Prevention</h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Schedule routine screenings, immunizations, wellness targets, and sustainable habits over the long horizon.
          </p>
        </div>
        <button type="button" onClick={() => setShowForm((s) => !s)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md shrink-0 whitespace-nowrap">
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'Add Preventive Item'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Title</label>
              <input type="text" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Annual dental & eye exam" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as LongevityItem['category'])} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md">
                <option value="screening">Screening</option>
                <option value="immunization">Immunization</option>
                <option value="goal">Wellness Goal</option>
                <option value="habit">Habit</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Target Date (optional)</label>
              <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Notes (optional)</label>
            <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Frequency, clinic, or milestone target" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md disabled:opacity-60">
              {submitting ? 'Saving...' : 'Save Item'}
            </button>
          </div>
        </form>
      )}

      <section className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
        {loading ? (
          <div className="h-36 bg-[#F3EFE8]/60 animate-pulse" />
        ) : items.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm text-[#4A443D] mb-4">No preventive screenings or longevity goals added yet.</p>
            <button type="button" onClick={() => setShowForm(true)} className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md">
              Add First Item
            </button>
          </div>
        ) : (
          <ul className="divide-y divide-[#E5DFD5]">
            {items.map((item) => (
              <li key={item.id} className="px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-[#FBF9F5]">
                <div>
                  <p className="text-xs font-mono text-[#6E655B]">
                    <span className="capitalize text-[#14532D] font-medium">{item.category}</span>
                    {item.dueDate ? ` · Due ${item.dueDate}` : ''}
                  </p>
                  <p className={`text-sm font-medium mt-0.5 ${item.status === 'completed' ? 'line-through text-[#6E655B]' : 'text-[#1C1917]'}`}>
                    {item.title}
                  </p>
                  {item.notes && <p className="text-xs text-[#6E655B] mt-0.5">{item.notes}</p>}
                </div>
                <div className="flex items-center gap-3 shrink-0">
                  <select
                    value={item.status}
                    onChange={(e) => handleStatus(item, e.target.value as LongevityItem['status'])}
                    className="px-2.5 py-1 text-xs font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded"
                  >
                    <option value="scheduled">Scheduled</option>
                    <option value="completed">Completed</option>
                    <option value="deferred">Deferred</option>
                  </select>
                  <button type="button" onClick={() => handleDelete(item.id)} aria-label={`Delete ${item.title}`} className="text-[#6E655B] hover:text-[#991B1B]">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
