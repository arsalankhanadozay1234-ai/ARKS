import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Circle, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { ReleaseReadiness, StewardRecord, StewardScope } from '../types.ts';

export function StewardsView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [stewards, setStewards] = useState<StewardRecord[]>([]);
  const [scopes, setScopes] = useState<StewardScope[]>([]);
  const [readiness, setReadiness] = useState<ReleaseReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [showAdd, setShowAdd] = useState(false);

  const [fullName, setFullName] = useState('');
  const [relationship, setRelationship] = useState('');
  const [email, setEmail] = useState('');
  const [role, setRole] = useState<StewardRecord['role']>('executor');
  const [notes, setNotes] = useState('');
  const [adding, setAdding] = useState(false);

  // Release policy editor state
  const [inactivityDays, setInactivityDays] = useState(90);
  const [gracePeriodDays, setGracePeriodDays] = useState(14);
  const [requireDualExecutor, setRequireDualExecutor] = useState(false);
  const [releaseInstructions, setReleaseInstructions] = useState('');
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [checkingIn, setCheckingIn] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/legacy/stewards');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load steward rules.');
      setStewards(data.stewards ?? []);
      setScopes(data.scopes ?? []);
      setReadiness(data.readiness ?? null);
      if (data.readiness?.policy) {
        setInactivityDays(data.readiness.policy.inactivityDays);
        setGracePeriodDays(data.readiness.policy.gracePeriodDays);
        setRequireDualExecutor(Boolean(data.readiness.policy.requireDualExecutor));
        setReleaseInstructions(data.readiness.policy.releaseInstructions || '');
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load stewards.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadData();
  }, []);

  const handleAddSteward = async (e: FormEvent) => {
    e.preventDefault();
    setAdding(true);
    try {
      const res = await authFetch('/api/legacy/stewards', {
        method: 'POST',
        body: JSON.stringify({
          fullName: fullName.trim(),
          relationship: relationship.trim(),
          email: email.trim(),
          role,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not nominate steward.');
      setFullName('');
      setRelationship('');
      setEmail('');
      setNotes('');
      setShowAdd(false);
      await loadData();
      onDataChanged();
      onToast('success', 'Trusted steward nominated.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to add steward.');
    } finally {
      setAdding(false);
    }
  };

  const handleDeleteSteward = async (id: number) => {
    try {
      const res = await authFetch(`/api/legacy/stewards/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not remove steward.');
      await loadData();
      onDataChanged();
      onToast('info', 'Steward removed and grants revoked.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleToggleGrant = async (steward: StewardRecord, scopeKey: string) => {
    const nextGranted = !steward.grants[scopeKey];
    setStewards((prev) =>
      prev.map((s) =>
        s.id === steward.id ? { ...s, grants: { ...s.grants, [scopeKey]: nextGranted } } : s,
      ),
    );
    try {
      const res = await authFetch(`/api/legacy/stewards/${steward.id}/grants`, {
        method: 'PUT',
        body: JSON.stringify({ scopeKey, granted: nextGranted }),
      });
      if (!res.ok) throw new Error('Could not update permission.');
      onDataChanged();
    } catch (err) {
      setStewards((prev) =>
        prev.map((s) =>
          s.id === steward.id ? { ...s, grants: { ...s.grants, [scopeKey]: !nextGranted } } : s,
        ),
      );
      onToast('error', err instanceof Error ? err.message : 'Permission update failed.');
    }
  };

  const handleSavePolicy = async (e: FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    try {
      const res = await authFetch('/api/legacy/release-policy', {
        method: 'PUT',
        body: JSON.stringify({
          inactivityDays: Number(inactivityDays),
          gracePeriodDays: Number(gracePeriodDays),
          requireDualExecutor,
          releaseInstructions: releaseInstructions.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update policy.');
      setReadiness(data.readiness);
      onDataChanged();
      onToast('success', 'Continuity release policy saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleCheckIn = async () => {
    setCheckingIn(true);
    try {
      const res = await authFetch('/api/legacy/release-policy/check-in', { method: 'POST' });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not record check-in.');
      setReadiness(data.readiness);
      onDataChanged();
      onToast('success', 'Owner check-in recorded. Release timer reset.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Check-in failed.');
    } finally {
      setCheckingIn(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#78350F] mb-1.5">
            12 · Identity & Digital Legacy · Consent & Release Policy
          </p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">
            Stewards & Release Rules
          </h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Nominate trusted contacts or executors, toggle granular scope permissions per submodule, and maintain your inactivity check-in policy.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleCheckIn}
            disabled={checkingIn}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#14532D] bg-[#EDF4EF] border border-[#B6D0BE] hover:opacity-90 rounded-md whitespace-nowrap"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            {checkingIn ? 'Recording...' : 'Record Check-In Now'}
          </button>
          <button
            type="button"
            onClick={() => setShowAdd((s) => !s)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#78350F] hover:opacity-90 rounded-md whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            {showAdd ? 'Close Form' : 'Nominate Steward'}
          </button>
        </div>
      </div>

      {/* Add Steward Form */}
      {showAdd && (
        <form onSubmit={handleAddSteward} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Full name</label>
              <input
                type="text"
                required
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder="Full name"
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Relationship</label>
              <input
                type="text"
                required
                value={relationship}
                onChange={(e) => setRelationship(e.target.value)}
                placeholder="Spouse, sibling, attorney"
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Email</label>
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="name@example.com"
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Role</label>
              <select
                value={role}
                onChange={(e) => setRole(e.target.value as StewardRecord['role'])}
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              >
                <option value="executor">Executor</option>
                <option value="trusted_contact">Trusted Contact</option>
                <option value="viewer">Viewer</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Instructions / context (optional)</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Role responsibilities (never include passwords)"
              className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
            />
          </div>

          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowAdd(false)}
              className="px-4 py-2 text-xs text-[#4A443D] hover:bg-[#F3EFE8] rounded-md"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={adding}
              className="px-5 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md disabled:opacity-60"
            >
              {adding ? 'Saving...' : 'Save Steward'}
            </button>
          </div>
        </form>
      )}

      {/* Main Split: Stewards Permission Matrix + Policy & Readiness */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-8 border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
          <div className="px-6 py-4 border-b border-[#E5DFD5]">
            <h2 className="font-display text-lg font-medium text-[#1C1917]">
              Granular Access Grant Matrix
            </h2>
            <p className="text-xs text-[#6E655B]">
              Checkboxes persist immediately and log every change in the audit trail.
            </p>
          </div>

          {loading ? (
            <div className="p-6 h-48 animate-pulse bg-[#F3EFE8]/60" />
          ) : stewards.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-[#4A443D] mb-4">
                No stewards nominated yet. Add at least one trusted executor or contact to configure continuity permissions.
              </p>
              <button
                type="button"
                onClick={() => setShowAdd(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md"
              >
                Nominate First Steward
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-[#6E655B]">
                    <th className="py-3 px-5 font-medium">Steward</th>
                    {scopes.map((sc) => (
                      <th key={sc.key} className="py-3 px-2 font-medium text-center leading-tight min-w-[90px]">
                        {sc.label.split(' ')[0]}
                        <span className="block text-[10px] font-normal text-[#6E655B]">
                          {sc.label.split(' ').slice(1).join(' ')}
                        </span>
                      </th>
                    ))}
                    <th className="py-3 px-4 font-medium text-right">Remove</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#E5DFD5]">
                  {stewards.map((st) => (
                    <tr key={st.id} className="hover:bg-[#FBF9F5]">
                      <td className="py-3.5 px-5">
                        <p className="font-medium text-sm text-[#1C1917]">{st.fullName}</p>
                        <p className="text-[11px] text-[#6E655B]">
                          {st.relationship} · {st.role.replace('_', ' ')}
                        </p>
                        <p className="text-[11px] font-mono text-[#6E655B]">{st.email}</p>
                      </td>
                      {scopes.map((sc) => (
                        <td key={sc.key} className="py-3.5 px-2 text-center">
                          <input
                            type="checkbox"
                            checked={Boolean(st.grants[sc.key])}
                            onChange={() => handleToggleGrant(st, sc.key)}
                            aria-label={`${st.fullName} access to ${sc.label}`}
                            className="w-4 h-4 accent-[#78350F] cursor-pointer"
                          />
                        </td>
                      ))}
                      <td className="py-3.5 px-4 text-right">
                        <button
                          type="button"
                          onClick={() => handleDeleteSteward(st.id)}
                          aria-label={`Remove ${st.fullName}`}
                          className="text-[#6E655B] hover:text-[#991B1B]"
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

        <div className="xl:col-span-4 space-y-6">
          {/* Readiness */}
          {readiness && (
            <section className="border border-[#E5DFD5] bg-white rounded-md">
              <div className="px-5 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
                <h2 className="font-display text-lg font-medium text-[#1C1917]">Check-In Timer</h2>
                <span className="font-mono tabular-nums text-xs text-[#14532D] font-medium">
                  {readiness.daysRemaining} days left
                </span>
              </div>
              <ul className="divide-y divide-[#E5DFD5]">
                {readiness.checks.map((c) => (
                  <li key={c.id} className="px-5 py-3 flex items-center gap-2.5 text-xs">
                    {c.passed ? (
                      <CheckCircle2 className="w-4 h-4 text-[#14532D] shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-[#B8AEA0] shrink-0" />
                    )}
                    <span className={c.passed ? 'text-[#1C1917]' : 'text-[#6E655B]'}>{c.label}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {/* Policy Form */}
          <form onSubmit={handleSavePolicy} className="border border-[#E5DFD5] bg-white rounded-md p-5 space-y-4">
            <h2 className="font-display text-lg font-medium text-[#1C1917]">Release Rules</h2>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-xs text-[#4A443D] mb-1">Inactivity (days)</label>
                <input
                  type="number"
                  min={14}
                  max={365}
                  value={inactivityDays}
                  onChange={(e) => setInactivityDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                />
              </div>
              <div>
                <label className="block text-xs text-[#4A443D] mb-1">Grace window (days)</label>
                <input
                  type="number"
                  min={3}
                  max={90}
                  value={gracePeriodDays}
                  onChange={(e) => setGracePeriodDays(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                />
              </div>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#4A443D] cursor-pointer">
              <input
                type="checkbox"
                checked={requireDualExecutor}
                onChange={(e) => setRequireDualExecutor(e.target.checked)}
                className="mt-0.5 accent-[#78350F]"
              />
              Require 2 designated executors to approve release
            </label>

            <div>
              <label className="block text-xs text-[#4A443D] mb-1">Instructions for executors</label>
              <textarea
                rows={3}
                value={releaseInstructions}
                onChange={(e) => setReleaseInstructions(e.target.value)}
                placeholder="Where physical documents live or preferred first steps..."
                className="w-full px-3 py-2 text-xs bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>

            <button
              type="submit"
              disabled={savingPolicy}
              className="w-full py-2 text-xs font-medium text-white bg-[#1C1917] hover:opacity-90 rounded-md disabled:opacity-60"
            >
              {savingPolicy ? 'Saving...' : 'Save Release Policy'}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
