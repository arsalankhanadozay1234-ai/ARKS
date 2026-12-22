import { useEffect, useState, type FormEvent } from 'react';
import { Check, Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { MedicationItem } from '../types.ts';

function getLast7Days(): string[] {
  const out: string[] = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

export function MedicationsView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [items, setItems] = useState<MedicationItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [kind, setKind] = useState<MedicationItem['kind']>('supplement');
  const [dosage, setDosage] = useState('');
  const [schedule, setSchedule] = useState<MedicationItem['schedule']>('morning');
  const [notes, setNotes] = useState('');

  const days = getLast7Days();

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/health/medications');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load protocols.');
      setItems(data.medications ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load medications.');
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
      const res = await authFetch('/api/health/medications', {
        method: 'POST',
        body: JSON.stringify({ name: name.trim(), kind, dosage: dosage.trim(), schedule, notes: notes.trim() || null }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save protocol.');
      setItems((prev) => [data.medication, ...prev]);
      setName('');
      setDosage('');
      setNotes('');
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Medication / protocol added.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleDose = async (item: MedicationItem, date: string) => {
    const wasTaken = item.takenDates7d.includes(date);
    setItems((prev) =>
      prev.map((m) =>
        m.id === item.id
          ? {
              ...m,
              takenDates7d: wasTaken ? m.takenDates7d.filter((d) => d !== date) : [...m.takenDates7d, date],
            }
          : m,
      ),
    );
    try {
      const res = await authFetch(`/api/health/medications/${item.id}/toggle-dose`, {
        method: 'POST',
        body: JSON.stringify({ date }),
      });
      if (!res.ok) throw new Error('Failed to record dose.');
    } catch (err) {
      setItems((prev) =>
        prev.map((m) =>
          m.id === item.id
            ? {
                ...m,
                takenDates7d: wasTaken ? [...m.takenDates7d, date] : m.takenDates7d.filter((d) => d !== date),
              }
            : m,
        ),
      );
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleToggleActive = async (item: MedicationItem) => {
    const next = !item.active;
    setItems((prev) => prev.map((m) => (m.id === item.id ? { ...m, active: next } : m)));
    try {
      const res = await authFetch(`/api/health/medications/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: next }),
      });
      if (!res.ok) throw new Error('Could not update status.');
    } catch (err) {
      setItems((prev) => prev.map((m) => (m.id === item.id ? { ...m, active: !next } : m)));
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/health/medications/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete protocol.');
      setItems((prev) => prev.filter((m) => m.id !== id));
      onDataChanged();
      onToast('info', 'Protocol removed.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#14532D] mb-1.5">03 · Health Intelligence · Adherence</p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">Medications & Protocols</h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Keep an accurate ledger of prescriptions, supplements, and daily routines with 7-day adherence check-offs persisted in PostgreSQL.
          </p>
        </div>
        <button type="button" onClick={() => setShowForm((s) => !s)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md shrink-0 whitespace-nowrap">
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'Add Protocol'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Vitamin D3" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Kind</label>
              <select value={kind} onChange={(e) => setKind(e.target.value as MedicationItem['kind'])} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md">
                <option value="supplement">Supplement</option>
                <option value="prescription">Prescription</option>
                <option value="protocol">Protocol</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Dosage</label>
              <input type="text" required value={dosage} onChange={(e) => setDosage(e.target.value)} placeholder="2000 IU" className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Schedule</label>
              <select value={schedule} onChange={(e) => setSchedule(e.target.value as MedicationItem['schedule'])} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md">
                <option value="morning">Morning</option>
                <option value="evening">Evening</option>
                <option value="twice_daily">Twice daily</option>
                <option value="weekly">Weekly</option>
                <option value="as_needed">As needed</option>
              </select>
            </div>
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Notes (optional)</label>
              <input type="text" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Take with breakfast" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md disabled:opacity-60">
              {submitting ? 'Saving...' : 'Save Protocol'}
            </button>
          </div>
        </form>
      )}

      <section className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
        {loading ? (
          <div className="h-40 bg-[#F3EFE8]/60 animate-pulse" />
        ) : items.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm text-[#4A443D] mb-4">No medications or protocols logged yet.</p>
            <button type="button" onClick={() => setShowForm(true)} className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md">
              Add First Protocol
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-[#6E655B]">
                  <th className="py-3 px-5 font-medium">Protocol</th>
                  <th className="py-3 px-3 font-medium">Schedule</th>
                  {days.map((d) => (
                    <th key={d} className="py-3 px-2 font-mono text-center">{d.slice(5)}</th>
                  ))}
                  <th className="py-3 px-3 font-medium text-right">Status</th>
                  <th className="py-3 px-4 font-medium text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {items.map((item) => (
                  <tr key={item.id} className={item.active ? 'hover:bg-[#FBF9F5]' : 'opacity-60'}>
                    <td className="py-3 px-5">
                      <p className="text-sm font-medium text-[#1C1917]">{item.name}</p>
                      <p className="font-mono text-[11px] text-[#6E655B]">{item.dosage} · {item.kind}</p>
                    </td>
                    <td className="py-3 px-3 capitalize text-[#4A443D] whitespace-nowrap">{item.schedule.replace('_', ' ')}</td>
                    {days.map((d) => {
                      const taken = item.takenDates7d.includes(d);
                      return (
                        <td key={d} className="py-3 px-2 text-center">
                          <button
                            type="button"
                            onClick={() => handleToggleDose(item, d)}
                            aria-label={`Mark ${item.name} on ${d}`}
                            className={`w-7 h-7 rounded border inline-flex items-center justify-center transition-colors ${
                              taken ? 'bg-[#14532D] border-[#14532D] text-white' : 'bg-white border-[#D6CEBE] text-transparent hover:border-[#14532D]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      );
                    })}
                    <td className="py-3 px-3 text-right">
                      <button type="button" onClick={() => handleToggleActive(item)} className="font-mono underline-offset-2 hover:underline text-[#4A443D]">
                        {item.active ? 'Active' : 'Paused'}
                      </button>
                    </td>
                    <td className="py-3 px-4 text-right">
                      <button type="button" onClick={() => handleDelete(item.id)} aria-label={`Delete ${item.name}`} className="text-[#6E655B] hover:text-[#991B1B]">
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
