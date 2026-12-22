import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { BiomarkerEntry, ClinicalRecord } from '../types.ts';

const TYPES: Array<{ value: ClinicalRecord['recordType']; label: string }> = [
  { value: 'visit', label: 'Doctor Visit' },
  { value: 'lab_panel', label: 'Lab Panel' },
  { value: 'diagnosis', label: 'Diagnosis' },
  { value: 'imaging_summary', label: 'Imaging Summary' },
];

export function ClinicalRecordsView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [records, setRecords] = useState<ClinicalRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [recordDate, setRecordDate] = useState(new Date().toISOString().slice(0, 10));
  const [recordType, setRecordType] = useState<ClinicalRecord['recordType']>('lab_panel');
  const [title, setTitle] = useState('');
  const [providerName, setProviderName] = useState('');
  const [summary, setSummary] = useState('');
  const [allowAiContext, setAllowAiContext] = useState(false);
  const [biomarkers, setBiomarkers] = useState<BiomarkerEntry[]>([]);
  const [bmName, setBmName] = useState('');
  const [bmVal, setBmVal] = useState('');
  const [bmUnit, setBmUnit] = useState('');
  const [bmRef, setBmRef] = useState('');

  const loadRecords = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/health/clinical');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load clinical records.');
      setRecords(data.records ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load clinical records.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadRecords();
  }, []);

  const addBiomarker = () => {
    if (!bmName.trim() || !bmVal.trim()) return;
    setBiomarkers((prev) => [
      ...prev,
      { name: bmName.trim(), value: bmVal.trim(), unit: bmUnit.trim(), referenceRange: bmRef.trim() || undefined },
    ]);
    setBmName('');
    setBmVal('');
    setBmUnit('');
    setBmRef('');
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authFetch('/api/health/clinical', {
        method: 'POST',
        body: JSON.stringify({
          recordDate,
          recordType,
          providerName: providerName.trim() || null,
          title: title.trim(),
          summary: summary.trim() || null,
          biomarkers,
          allowAiContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save clinical record.');
      setRecords((prev) => [data.record, ...prev]);
      setTitle('');
      setProviderName('');
      setSummary('');
      setBiomarkers([]);
      setAllowAiContext(false);
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Clinical record encrypted and saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAi = async (rec: ClinicalRecord) => {
    const next = !rec.allowAiContext;
    setRecords((prev) => prev.map((r) => (r.id === rec.id ? { ...r, allowAiContext: next } : r)));
    try {
      const res = await authFetch(`/api/health/clinical/${rec.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ allowAiContext: next }),
      });
      if (!res.ok) throw new Error('Could not update AI consent.');
    } catch (err) {
      setRecords((prev) => prev.map((r) => (r.id === rec.id ? { ...r, allowAiContext: !next } : r)));
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/health/clinical/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete record.');
      setRecords((prev) => prev.filter((r) => r.id !== id));
      onDataChanged();
      onToast('info', 'Clinical record deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#14532D] mb-1.5">
            02 · Health Intelligence · Non-Genetic Only
          </p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">Clinical Records Vault</h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Archive doctor visits, lab panels, structured biomarkers, and summaries with server-side encryption. DNA and genomic sequencing records are excluded.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'Add Record'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-2">
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Annual lipid & metabolic panel"
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Type</label>
              <select
                value={recordType}
                onChange={(e) => setRecordType(e.target.value as ClinicalRecord['recordType'])}
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              >
                {TYPES.map((t) => (
                  <option key={t.value} value={t.value}>{t.label}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Date</label>
              <input
                type="date"
                required
                value={recordDate}
                onChange={(e) => setRecordDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Clinic / Physician (optional)</label>
            <input
              type="text"
              value={providerName}
              onChange={(e) => setProviderName(e.target.value)}
              placeholder="Dr. Nair · City Health Clinic"
              className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
            />
          </div>

          <div className="border-t border-[#E5DFD5] pt-4 space-y-3">
            <p className="text-xs font-medium text-[#4A443D]">Structured Biomarkers (optional)</p>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
              <input type="text" placeholder="Marker (e.g. ApoB)" value={bmName} onChange={(e) => setBmName(e.target.value)} className="px-2.5 py-1.5 text-xs bg-[#FBF9F5] border border-[#D6CEBE] rounded" />
              <input type="text" placeholder="Value (e.g. 74)" value={bmVal} onChange={(e) => setBmVal(e.target.value)} className="px-2.5 py-1.5 text-xs font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded" />
              <input type="text" placeholder="Unit (mg/dL)" value={bmUnit} onChange={(e) => setBmUnit(e.target.value)} className="px-2.5 py-1.5 text-xs font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded" />
              <input type="text" placeholder="Ref (< 90)" value={bmRef} onChange={(e) => setBmRef(e.target.value)} className="px-2.5 py-1.5 text-xs font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded" />
              <button type="button" onClick={addBiomarker} className="px-3 py-1.5 text-xs font-medium border border-[#D6CEBE] bg-[#F3EFE8] hover:bg-[#EBE6DF] rounded">
                Add Marker
              </button>
            </div>
            {biomarkers.length > 0 && (
              <ul className="divide-y divide-[#E5DFD5] border border-[#E5DFD5] rounded text-xs">
                {biomarkers.map((b, i) => (
                  <li key={i} className="px-3 py-1.5 flex items-center justify-between">
                    <span className="font-mono">{b.name}: <strong>{b.value}</strong> {b.unit} {b.referenceRange ? `(ref ${b.referenceRange})` : ''}</span>
                    <button type="button" onClick={() => setBiomarkers((p) => p.filter((_, idx) => idx !== i))} className="text-[#991B1B]">Remove</button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Summary notes (encrypted at rest)</label>
            <textarea
              rows={3}
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              placeholder="Physician takeaways, follow-up steps, or observation notes..."
              className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
            />
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-[#4A443D] cursor-pointer">
              <input type="checkbox" checked={allowAiContext} onChange={(e) => setAllowAiContext(e.target.checked)} className="accent-[#14532D]" />
              Opt in for AI Twin reflective context (off by default)
            </label>
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md disabled:opacity-60">
              {submitting ? 'Saving...' : 'Save Record'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-40 bg-[#EBE6DF]/70 rounded-md animate-pulse" />
      ) : records.length === 0 ? (
        <div className="border border-dashed border-[#D6CEBE] bg-white rounded-md py-14 px-6 text-center">
          <p className="text-sm text-[#4A443D] mb-4">No clinical records stored yet. Archive your first lab panel or visit summary.</p>
          <button type="button" onClick={() => setShowForm(true)} className="px-4 py-2 text-xs font-medium text-white bg-[#14532D] rounded-md">
            Add First Record
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {records.map((rec) => (
            <article key={rec.id} className="border border-[#E5DFD5] bg-white rounded-md p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-[#6E655B]">
                    <span className="text-[#14532D] font-medium capitalize">{rec.recordType.replace('_', ' ')}</span> · {rec.recordDate}
                    {rec.providerName ? ` · ${rec.providerName}` : ''}
                  </p>
                  <h2 className="font-display text-lg font-medium text-[#1C1917] mt-0.5">{rec.title}</h2>
                </div>
                <button type="button" onClick={() => handleDelete(rec.id)} aria-label={`Delete ${rec.title}`} className="text-[#6E655B] hover:text-[#991B1B]">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              {rec.biomarkers.length > 0 && (
                <div className="overflow-x-auto border-t border-[#E5DFD5] pt-3">
                  <table className="w-full text-xs">
                    <tbody>
                      {rec.biomarkers.map((b, i) => (
                        <tr key={i} className="border-b last:border-b-0 border-[#E5DFD5]">
                          <td className="py-1.5 font-medium text-[#1C1917]">{b.name}</td>
                          <td className="py-1.5 font-mono tabular-nums text-right">{b.value} {b.unit}</td>
                          <td className="py-1.5 font-mono text-[#6E655B] text-right">{b.referenceRange ? `Ref ${b.referenceRange}` : ''}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              {rec.summary && <p className="text-sm text-[#4A443D] leading-relaxed">{rec.summary}</p>}
              <div className="pt-2 border-t border-[#E5DFD5] flex justify-end text-xs">
                <button type="button" onClick={() => handleToggleAi(rec)} className={`font-mono hover:underline ${rec.allowAiContext ? 'text-[#1E3A8A]' : 'text-[#6E655B]'}`}>
                  {rec.allowAiContext ? 'AI Context On' : 'Private Only'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
