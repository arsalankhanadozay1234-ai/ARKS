import { useEffect, useState, type FormEvent } from 'react';
import { BookOpen, Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ReflectionItem } from '../types.ts';

const GUIDED_PROMPTS = [
  'What decision this week felt most aligned with my core values?',
  'What quiet moment do I want to remember ten years from now?',
  'Where did my energy rise or drain, and what pattern does it show?',
  'What belief have I refined or outgrown recently?',
];

export function ReflectionsView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [items, setItems] = useState<ReflectionItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [synthesizingId, setSynthesizingId] = useState<number | null>(null);

  const [reflectionDate, setReflectionDate] = useState(new Date().toISOString().slice(0, 10));
  const [prompt, setPrompt] = useState(GUIDED_PROMPTS[0]);
  const [entry, setEntry] = useState('');
  const [allowAiContext, setAllowAiContext] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/twin/reflections');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load reflections.');
      setItems(data.reflections ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load reflections.');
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
      const res = await authFetch('/api/twin/reflections', {
        method: 'POST',
        body: JSON.stringify({ reflectionDate, prompt: prompt.trim(), entry: entry.trim(), allowAiContext }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save reflection.');
      setItems((prev) => [data.reflection, ...prev]);
      setEntry('');
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Reflection journal entry encrypted and saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSynthesize = async (id: number) => {
    setSynthesizingId(id);
    try {
      const res = await authFetch(`/api/twin/reflections/${id}/synthesize`, { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not synthesize reflection.');
      setItems((prev) => prev.map((r) => (r.id === id ? data.reflection : r)));
      onToast('success', 'AI synthesis digest added.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Synthesis failed.');
    } finally {
      setSynthesizingId(null);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/twin/reflections/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete reflection.');
      setItems((prev) => prev.filter((r) => r.id !== id));
      onDataChanged();
      onToast('info', 'Reflection deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#1E3A8A] mb-1.5">08 · Personal AI & Twin · Journal & Synthesis</p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">Reflection & Synthesis</h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Write encrypted journal reflections from guided prompts, and invoke server-side AI synthesis to distill lasting patterns into your personal record.
          </p>
        </div>
        <button type="button" onClick={() => setShowForm((s) => !s)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-md shrink-0 whitespace-nowrap">
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'New Reflection'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="flex flex-wrap gap-2">
            {GUIDED_PROMPTS.map((gp) => (
              <button key={gp} type="button" onClick={() => setPrompt(gp)} className="text-xs px-2.5 py-1 border border-[#D6CEBE] bg-[#FBF9F5] hover:bg-[#F3EFE8] rounded text-[#4A443D] text-left">
                {gp}
              </button>
            ))}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="md:col-span-3">
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Prompt</label>
              <input type="text" required value={prompt} onChange={(e) => setPrompt(e.target.value)} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Date</label>
              <input type="date" required value={reflectionDate} onChange={(e) => setReflectionDate(e.target.value)} className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Journal prose (encrypted at rest)</label>
            <textarea required rows={5} value={entry} onChange={(e) => setEntry(e.target.value)} placeholder="Write honestly for your future self..." className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed" />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <label className="inline-flex items-center gap-2 text-xs text-[#4A443D] cursor-pointer">
              <input type="checkbox" checked={allowAiContext} onChange={(e) => setAllowAiContext(e.target.checked)} className="accent-[#1E3A8A]" />
              Allow this reflection in AI Twin context
            </label>
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-md disabled:opacity-60">
              {submitting ? 'Saving...' : 'Save Reflection'}
            </button>
          </div>
        </form>
      )}

      {loading ? (
        <div className="h-40 bg-[#EBE6DF]/70 rounded-md animate-pulse" />
      ) : items.length === 0 ? (
        <div className="border border-dashed border-[#D6CEBE] bg-white rounded-md py-14 px-6 text-center">
          <p className="text-sm text-[#4A443D] mb-4">No journal reflections written yet.</p>
          <button type="button" onClick={() => setShowForm(true)} className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-md">
            Write First Reflection
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <article key={item.id} className="border border-[#E5DFD5] bg-white rounded-md p-6 space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-[#6E655B]">{item.reflectionDate} · {item.allowAiContext ? 'AI Context On' : 'Private Only'}</p>
                  <h2 className="font-display text-lg font-medium text-[#1C1917] mt-1">{item.prompt}</h2>
                </div>
                <button type="button" onClick={() => handleDelete(item.id)} aria-label="Delete reflection" className="text-[#6E655B] hover:text-[#991B1B]">
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
              <p className="text-sm text-[#4A443D] leading-relaxed whitespace-pre-wrap">{item.entry}</p>

              {item.synthesisText ? (
                <div className="border-t border-[#E5DFD5] pt-4 bg-[#FBF9F5] -mx-6 -mb-6 px-6 pb-5 rounded-b-md">
                  <p className="text-xs font-mono text-[#1E3A8A] mb-1.5 inline-flex items-center gap-1.5">
                    <BookOpen className="w-3.5 h-3.5" /> Archival Synthesis Digest
                  </p>
                  <p className="text-sm text-[#1C1917] leading-relaxed italic font-display">{item.synthesisText}</p>
                </div>
              ) : (
                <div className="pt-2 border-t border-[#E5DFD5] flex justify-end">
                  <button
                    type="button"
                    disabled={synthesizingId === item.id}
                    onClick={() => handleSynthesize(item.id)}
                    className="px-3.5 py-1.5 text-xs font-medium text-[#1E3A8A] border border-[#C9D3EC] bg-[#EEF2FA] hover:bg-[#E0E7F7] rounded-md disabled:opacity-60"
                  >
                    {synthesizingId === item.id ? 'Synthesizing...' : 'Generate AI Synthesis'}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
