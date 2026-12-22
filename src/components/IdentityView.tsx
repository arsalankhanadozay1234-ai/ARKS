import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { IdentityRecord, LifeChapter } from '../types.ts';

export function IdentityView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [records, setRecords] = useState<IdentityRecord[]>([]);
  const [chapters, setChapters] = useState<LifeChapter[]>([]);
  const [tab, setTab] = useState<'chapters' | 'records'>('chapters');
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);

  // Chapter form
  const [chTitle, setChTitle] = useState('');
  const [chStart, setChStart] = useState('');
  const [chEnd, setChEnd] = useState('');
  const [chLocation, setChLocation] = useState('');
  const [chSummary, setChSummary] = useState('');

  // Identity metadata form
  const [recType, setRecType] = useState<IdentityRecord['recordType']>('vital_record_meta');
  const [recLabel, setRecLabel] = useState('');
  const [recIssuer, setRecIssuer] = useState('');
  const [recLocation, setRecLocation] = useState('');
  const [recExpiry, setRecExpiry] = useState('');
  const [recNotes, setRecNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/legacy/identity');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load identity profile.');
      setRecords(data.records ?? []);
      setChapters(data.chapters ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load identity.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void load();
  }, []);

  const handleAddChapter = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/legacy/identity/chapters', {
        method: 'POST',
        body: JSON.stringify({
          title: chTitle.trim(),
          startDate: chStart,
          endDate: chEnd || null,
          location: chLocation.trim() || null,
          summary: chSummary.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save chapter.');
      setChapters((prev) => [data.chapter, ...prev]);
      setChTitle(''); setChStart(''); setChEnd(''); setChLocation(''); setChSummary('');
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Life chapter recorded.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const handleAddRecord = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/legacy/identity/records', {
        method: 'POST',
        body: JSON.stringify({
          recordType: recType,
          label: recLabel.trim(),
          issuer: recIssuer.trim() || null,
          locationHint: recLocation.trim() || null,
          expiryDate: recExpiry || null,
          notes: recNotes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save record.');
      setRecords((prev) => [data.record, ...prev]);
      setRecLabel(''); setRecIssuer(''); setRecLocation(''); setRecExpiry(''); setRecNotes('');
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Identity metadata record saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSaving(false);
    }
  };

  const deleteChapter = async (id: number) => {
    const res = await authFetch(`/api/legacy/identity/chapters/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setChapters((prev) => prev.filter((c) => c.id !== id));
      onDataChanged();
      onToast('info', 'Life chapter removed.');
    }
  };

  const deleteRecord = async (id: number) => {
    const res = await authFetch(`/api/legacy/identity/records/${id}`, { method: 'DELETE' });
    if (res.ok) {
      setRecords((prev) => prev.filter((r) => r.id !== id));
      onDataChanged();
      onToast('info', 'Identity record removed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#78350F] mb-1.5">09 · Identity & Digital Legacy · Biography & Metadata</p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">Verified Identity Profile</h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Chronicle life chapters and record non-sensitive references to vital documents (issuer, expiry, and physical storage location — never raw government numbers or passwords).
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          <div className="flex items-center gap-1 p-1 bg-[#F3EFE8] rounded-md">
            <button type="button" onClick={() => { setTab('chapters'); setShowForm(false); }} className={`px-3 py-1.5 text-xs rounded ${tab === 'chapters' ? 'bg-white text-[#1C1917] font-medium shadow-xs' : 'text-[#6E655B]'}`}>
              Chapters ({chapters.length})
            </button>
            <button type="button" onClick={() => { setTab('records'); setShowForm(false); }} className={`px-3 py-1.5 text-xs rounded ${tab === 'records' ? 'bg-white text-[#1C1917] font-medium shadow-xs' : 'text-[#6E655B]'}`}>
              Records ({records.length})
            </button>
          </div>
          <button type="button" onClick={() => setShowForm((s) => !s)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md whitespace-nowrap">
            <Plus className="w-3.5 h-3.5" />
            {showForm ? 'Close' : tab === 'chapters' ? 'Add Chapter' : 'Add Record'}
          </button>
        </div>
      </div>

      {showForm && tab === 'chapters' && (
        <form onSubmit={handleAddChapter} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Chapter Title</label>
              <input type="text" required value={chTitle} onChange={(e) => setChTitle(e.target.value)} placeholder="University Years in Lahore" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Start Date</label>
              <input type="date" required value={chStart} onChange={(e) => setChStart(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">End Date (optional)</label>
              <input type="date" value={chEnd} onChange={(e) => setChEnd(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Location (optional)</label>
            <input type="text" value={chLocation} onChange={(e) => setChLocation(e.target.value)} placeholder="City, Country" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Summary (encrypted at rest)</label>
            <textarea rows={3} value={chSummary} onChange={(e) => setChSummary(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="px-5 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md disabled:opacity-60">Save Chapter</button>
          </div>
        </form>
      )}

      {showForm && tab === 'records' && (
        <form onSubmit={handleAddRecord} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Record Label</label>
              <input type="text" required value={recLabel} onChange={(e) => setRecLabel(e.target.value)} placeholder="Passport (Primary)" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Type</label>
              <select value={recType} onChange={(e) => setRecType(e.target.value as IdentityRecord['recordType'])} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md">
                <option value="vital_record_meta">Vital Record Metadata</option>
                <option value="citizenship_meta">Citizenship Metadata</option>
                <option value="address_history">Address History</option>
                <option value="biography">Biography Note</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Expiry Date (optional)</label>
              <input type="date" value={recExpiry} onChange={(e) => setRecExpiry(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Issuing Authority</label>
              <input type="text" value={recIssuer} onChange={(e) => setRecIssuer(e.target.value)} placeholder="Authority or office" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Physical Storage Location Hint</label>
              <input type="text" value={recLocation} onChange={(e) => setRecLocation(e.target.value)} placeholder="Home fireproof safe, folder B" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Notes (no raw ID numbers or passwords)</label>
            <textarea rows={2} value={recNotes} onChange={(e) => setRecNotes(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={saving} className="px-5 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md disabled:opacity-60">Save Record</button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-40 bg-[#EBE6DF]/70 rounded-md animate-pulse" />
      ) : tab === 'chapters' ? (
        chapters.length === 0 ? (
          <div className="border border-dashed border-[#D6CEBE] bg-white rounded-md py-14 text-center text-sm text-[#4A443D]">
            No life chapters recorded yet. Document key eras of your story.
          </div>
        ) : (
          <div className="space-y-4">
            {chapters.map((ch) => (
              <article key={ch.id} className="border border-[#E5DFD5] bg-white rounded-md p-5 flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-[#78350F]">
                    {ch.startDate} → {ch.endDate || 'Present'} {ch.location ? `· ${ch.location}` : ''}
                  </p>
                  <h2 className="font-display text-xl font-medium text-[#1C1917] mt-0.5">{ch.title}</h2>
                  {ch.summary && <p className="text-sm text-[#4A443D] mt-2 leading-relaxed">{ch.summary}</p>}
                </div>
                <button type="button" onClick={() => deleteChapter(ch.id)} aria-label="Delete chapter" className="text-[#6E655B] hover:text-[#991B1B]">
                  <Trash2 className="w-4 h-4" />
                </button>
              </article>
            ))}
          </div>
        )
      ) : records.length === 0 ? (
        <div className="border border-dashed border-[#D6CEBE] bg-white rounded-md py-14 text-center text-sm text-[#4A443D]">
          No vital document metadata stored yet.
        </div>
      ) : (
        <div className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-xs text-[#6E655B]">
                <th className="py-2.5 px-5 font-medium">Label</th>
                <th className="py-2.5 px-3 font-medium">Issuer</th>
                <th className="py-2.5 px-3 font-medium">Location Hint</th>
                <th className="py-2.5 px-3 font-medium">Expiry</th>
                <th className="py-2.5 px-5 font-medium text-right">Remove</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5]">
              {records.map((r) => (
                <tr key={r.id} className="hover:bg-[#FBF9F5]">
                  <td className="py-3 px-5">
                    <p className="font-medium text-[#1C1917]">{r.label}</p>
                    <p className="text-xs text-[#6E655B] capitalize">{r.recordType.replace(/_/g, ' ')}</p>
                  </td>
                  <td className="py-3 px-3 text-xs text-[#4A443D]">{r.issuer || '—'}</td>
                  <td className="py-3 px-3 text-xs text-[#4A443D]">{r.locationHint || '—'}</td>
                  <td className="py-3 px-3 font-mono text-xs text-[#4A443D]">{r.expiryDate || '—'}</td>
                  <td className="py-3 px-5 text-right">
                    <button type="button" onClick={() => deleteRecord(r.id)} aria-label="Delete record" className="text-[#6E655B] hover:text-[#991B1B]">
                      <Trash2 className="w-4 h-4 inline" />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
