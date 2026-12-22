import { useEffect, useState, type FormEvent } from 'react';
import { Save } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { TwinPersona } from '../types.ts';

const EMPTY_PERSONA: TwinPersona = {
  twinName: 'My ARKS Twin',
  toneStyle: 'thoughtful, calm, direct, warm',
  coreValues: '',
  worldview: '',
  decisionPrinciples: '',
  communicationNotes: '',
  boundaryRules:
    'Never invent facts absent from my archive. Never give medical diagnoses. Cite memories clearly when referenced.',
  includeHealthContext: true,
};

export function TwinPersonaView({
  onToast,
  onDataChanged,
  onOpenDialogue,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
  onOpenDialogue: () => void;
}) {
  const [form, setForm] = useState<TwinPersona>(EMPTY_PERSONA);
  const [initialJson, setInitialJson] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const load = async () => {
      setLoading(true);
      try {
        const res = await authFetch('/api/twin/persona');
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load persona profile.');
        if (data.persona) {
          const next: TwinPersona = {
            twinName: data.persona.twinName || 'My ARKS Twin',
            toneStyle: data.persona.toneStyle || '',
            coreValues: data.persona.coreValues || '',
            worldview: data.persona.worldview || '',
            decisionPrinciples: data.persona.decisionPrinciples || '',
            communicationNotes: data.persona.communicationNotes || '',
            boundaryRules: data.persona.boundaryRules || '',
            includeHealthContext: Boolean(data.persona.includeHealthContext),
          };
          setForm(next);
          setInitialJson(JSON.stringify(next));
        }
      } catch (err) {
        onToast('error', err instanceof Error ? err.message : 'Failed to load persona profile.');
      } finally {
        setLoading(false);
      }
    };
    void load();
  }, [onToast]);

  const isDirty = initialJson !== '' && JSON.stringify(form) !== initialJson;

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await authFetch('/api/twin/persona', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save persona profile.');
      const saved: TwinPersona = {
        twinName: data.persona.twinName,
        toneStyle: data.persona.toneStyle,
        coreValues: data.persona.coreValues,
        worldview: data.persona.worldview,
        decisionPrinciples: data.persona.decisionPrinciples,
        communicationNotes: data.persona.communicationNotes,
        boundaryRules: data.persona.boundaryRules,
        includeHealthContext: Boolean(data.persona.includeHealthContext),
      };
      setForm(saved);
      setInitialJson(JSON.stringify(saved));
      onDataChanged();
      onToast('success', 'Twin persona profile saved and applied to future dialogue turns.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to save persona.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4 animate-pulse">
        <div className="h-20 bg-[#EBE6DF]/70 rounded-md" />
        <div className="h-96 bg-[#EBE6DF]/70 rounded-md" />
      </div>
    );
  }

  return (
    <form onSubmit={handleSave} className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#1E3A8A] mb-1.5">
            05 · Personal AI & Twin · Persona Charter
          </p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">
            Twin Persona Profile
          </h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Shape how your AI Twin reasons, speaks, and honors your boundaries. Everything here is injected strictly server-side into your private Twin Dialogue sessions.
          </p>
        </div>
        <div className="flex items-center gap-3 shrink-0">
          {isDirty && (
            <span className="text-xs font-mono text-[#78350F]">Unsaved changes</span>
          )}
          <button
            type="button"
            onClick={onOpenDialogue}
            className="px-4 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#D6CEBE] hover:bg-[#F3EFE8] rounded-md whitespace-nowrap"
          >
            Test in Dialogue
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md disabled:opacity-60 whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            {saving ? 'Saving...' : 'Save Persona'}
          </button>
        </div>
      </div>

      <div className="border border-[#E5DFD5] bg-white rounded-md p-6 lg:p-7 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1.5">Twin name</label>
            <input
              type="text"
              required
              value={form.twinName}
              onChange={(e) => setForm((f) => ({ ...f, twinName: e.target.value }))}
              className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1.5">Tone & speaking style</label>
            <input
              type="text"
              required
              value={form.toneStyle}
              onChange={(e) => setForm((f) => ({ ...f, toneStyle: e.target.value }))}
              placeholder="thoughtful, calm, direct, warm"
              className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#4A443D] mb-1.5">Core values</label>
          <textarea
            rows={3}
            value={form.coreValues}
            onChange={(e) => setForm((f) => ({ ...f, coreValues: e.target.value }))}
            placeholder="List the non-negotiable values that anchor your choices and relationships..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#4A443D] mb-1.5">Worldview & philosophy</label>
          <textarea
            rows={3}
            value={form.worldview}
            onChange={(e) => setForm((f) => ({ ...f, worldview: e.target.value }))}
            placeholder="How do you think about time, craft, purpose, community, and uncertainty?"
            className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#4A443D] mb-1.5">Decision-making principles</label>
          <textarea
            rows={3}
            value={form.decisionPrinciples}
            onChange={(e) => setForm((f) => ({ ...f, decisionPrinciples: e.target.value }))}
            placeholder="Heuristics you rely on when facing hard trade-offs..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#4A443D] mb-1.5">Communication nuances</label>
          <textarea
            rows={2}
            value={form.communicationNotes}
            onChange={(e) => setForm((f) => ({ ...f, communicationNotes: e.target.value }))}
            placeholder="Phrases you like or avoid, preferred conciseness, humor level..."
            className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed"
          />
        </div>

        <div>
          <label className="block text-xs font-medium text-[#4A443D] mb-1.5">Hard boundary rules</label>
          <textarea
            rows={2}
            value={form.boundaryRules}
            onChange={(e) => setForm((f) => ({ ...f, boundaryRules: e.target.value }))}
            className="w-full px-3.5 py-2.5 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed"
          />
        </div>

        <label className="flex items-start gap-3 p-4 border border-[#E5DFD5] bg-[#FBF9F5] rounded-md cursor-pointer">
          <input
            type="checkbox"
            checked={form.includeHealthContext}
            onChange={(e) => setForm((f) => ({ ...f, includeHealthContext: e.target.checked }))}
            className="mt-0.5 accent-[#1E3A8A]"
          />
          <span className="text-xs text-[#4A443D] leading-relaxed">
            <span className="font-medium text-[#1C1917] block">Allow opted-in biometric averages in Twin Dialogue</span>
            When enabled, your Twin may reflect on recent 14-day sleep, HRV, resting HR, and energy summaries for entries you explicitly mark as AI-eligible.
          </span>
        </label>
      </div>
    </form>
  );
}
