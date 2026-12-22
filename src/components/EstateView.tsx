import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { EstateAsset } from '../types.ts';

export function EstateView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [assets, setAssets] = useState<EstateAsset[]>([]);
  const [loading, setLoading] = useState(true);
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [name, setName] = useState('');
  const [category, setCategory] = useState<EstateAsset['category']>('domain');
  const [provider, setProvider] = useState('');
  const [accessLocationHint, setAccessLocationHint] = useState('');
  const [dispositionWish, setDispositionWish] = useState<EstateAsset['dispositionWish']>('transfer_to_steward');
  const [notes, setNotes] = useState('');

  const load = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/legacy/estate');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load estate inventory.');
      setAssets(data.assets ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load estate.');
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
      const res = await authFetch('/api/legacy/estate', {
        method: 'POST',
        body: JSON.stringify({
          name: name.trim(),
          category,
          provider: provider.trim() || null,
          accessLocationHint: accessLocationHint.trim() || null,
          dispositionWish,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save asset.');
      setAssets((prev) => [data.asset, ...prev]);
      setName(''); setProvider(''); setAccessLocationHint(''); setNotes('');
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Digital estate item cataloged safely.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/legacy/estate/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not remove item.');
      setAssets((prev) => prev.filter((a) => a.id !== id));
      onDataChanged();
      onToast('info', 'Estate item removed.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#78350F] mb-1.5">10 · Identity & Digital Legacy · Zero Passwords Stored</p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">Digital Estate Inventory</h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Catalog accounts, domains, devices, and subscriptions with disposition wishes and recovery location references. Raw passwords and private keys are strictly blocked.
          </p>
        </div>
        <button type="button" onClick={() => setShowForm((s) => !s)} className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md shrink-0 whitespace-nowrap">
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'Add Estate Item'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Account / Asset Name</label>
              <input type="text" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Personal domain arks.family" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Category</label>
              <select value={category} onChange={(e) => setCategory(e.target.value as EstateAsset['category'])} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md">
                <option value="domain">Domain</option>
                <option value="financial_account">Financial Account</option>
                <option value="cloud_storage">Cloud Storage</option>
                <option value="subscription">Subscription</option>
                <option value="device">Device</option>
                <option value="legal_doc">Legal Document</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Disposition Wish</label>
              <select value={dispositionWish} onChange={(e) => setDispositionWish(e.target.value as EstateAsset['dispositionWish'])} className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md">
                <option value="transfer_to_steward">Transfer to steward</option>
                <option value="archive">Archive</option>
                <option value="close_account">Close account</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Provider (optional)</label>
              <input type="text" value={provider} onChange={(e) => setProvider(e.target.value)} placeholder="Cloudflare, Bank, Apple" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Access Location Hint (no password)</label>
              <input type="text" value={accessLocationHint} onChange={(e) => setAccessLocationHint(e.target.value)} placeholder="Family password manager · shared folder" className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
            </div>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Steward instructions (encrypted at rest)</label>
            <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="How to locate documentation or close billing..." className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md" />
          </div>
          <div className="flex justify-end">
            <button type="submit" disabled={submitting} className="px-5 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md disabled:opacity-60">
              {submitting ? 'Saving...' : 'Save Item'}
            </button>
          </div>
        </form>
      )}

      <section className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
        {loading ? (
          <div className="h-40 bg-[#F3EFE8]/60 animate-pulse" />
        ) : assets.length === 0 ? (
          <div className="py-14 px-6 text-center">
            <p className="text-sm text-[#4A443D] mb-4">No digital estate assets cataloged yet.</p>
            <button type="button" onClick={() => setShowForm(true)} className="px-4 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md">
              Add First Asset
            </button>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-xs text-[#6E655B]">
                  <th className="py-2.5 px-5 font-medium">Asset</th>
                  <th className="py-2.5 px-3 font-medium">Category</th>
                  <th className="py-2.5 px-3 font-medium">Location Hint</th>
                  <th className="py-2.5 px-3 font-medium">Disposition</th>
                  <th className="py-2.5 px-5 font-medium text-right">Remove</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {assets.map((a) => (
                  <tr key={a.id} className="hover:bg-[#FBF9F5]">
                    <td className="py-3 px-5">
                      <p className="font-medium text-[#1C1917]">{a.name}</p>
                      {a.provider && <p className="text-xs text-[#6E655B]">{a.provider}</p>}
                    </td>
                    <td className="py-3 px-3 text-xs capitalize text-[#4A443D]">{a.category.replace(/_/g, ' ')}</td>
                    <td className="py-3 px-3 text-xs text-[#4A443D]">{a.accessLocationHint || '—'}</td>
                    <td className="py-3 px-3 text-xs font-mono text-[#78350F] capitalize">{a.dispositionWish.replace(/_/g, ' ')}</td>
                    <td className="py-3 px-5 text-right">
                      <button type="button" onClick={() => handleDelete(a.id)} aria-label={`Delete ${a.name}`} className="text-[#6E655B] hover:text-[#991B1B]">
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
