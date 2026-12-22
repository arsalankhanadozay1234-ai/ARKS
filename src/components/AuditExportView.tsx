import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { auth, authFetch } from '../lib/firebase.ts';
import type { AuditLogRow } from '../types.ts';

const MODULES = [
  { key: 'all', label: 'All' },
  { key: 'overview', label: 'Overview' },
  { key: 'health', label: 'Health' },
  { key: 'twin', label: 'AI & Twin' },
  { key: 'legacy', label: 'Legacy' },
  { key: 'vault', label: 'Vault' },
];

export function AuditExportView({
  onToast,
  onExportJson,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onExportJson: () => void;
}) {
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [moduleFilter, setModuleFilter] = useState('all');
  const [loading, setLoading] = useState(true);

  const loadLogs = async (mod: string) => {
    setLoading(true);
    try {
      const qs = mod !== 'all' ? `?module=${encodeURIComponent(mod)}` : '';
      const res = await authFetch(`/api/vault/audit${qs}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load activity log.');
      setLogs(data.logs ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load audit log.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadLogs(moduleFilter);
  }, [moduleFilter]);

  const handleExportCsv = async () => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Please sign in first.');
      const token = await user.getIdToken();
      const res = await fetch('/api/health/biometrics/export.csv', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('CSV export failed.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'arks-biometrics.csv';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('success', 'Downloaded biometrics CSV.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Export failed.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#6E655B] mb-1.5">
            Shared Engine 08 · Audit & Integrity
          </p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">
            Vault Activity Log & Archive Export
          </h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Immutable history of sign-ins, uploads, AI context reads, steward changes, and exports. Download a complete decrypted copy of your archive anytime.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#D6CEBE] hover:bg-[#F3EFE8] rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Biometrics CSV
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Full JSON Archive
          </button>
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3EFE8] rounded-md w-fit">
        {MODULES.map((m) => (
          <button
            key={m.key}
            type="button"
            onClick={() => setModuleFilter(m.key)}
            className={`px-3 py-1.5 text-xs rounded transition-colors ${
              moduleFilter === m.key ? 'bg-white text-[#1C1917] font-medium shadow-xs' : 'text-[#6E655B] hover:text-[#1C1917]'
            }`}
          >
            {m.label}
          </button>
        ))}
      </div>

      {/* Table */}
      <section className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
        {loading ? (
          <div className="p-6 space-y-3 animate-pulse">
            {[1, 2, 3, 4].map((i) => (
              <div key={i} className="h-10 bg-[#F3EFE8] rounded" />
            ))}
          </div>
        ) : logs.length === 0 ? (
          <p className="p-10 text-center text-sm text-[#6E655B]">
            No activity records match this module filter yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-xs text-[#6E655B]">
                  <th className="py-2.5 px-6 font-medium">Timestamp</th>
                  <th className="py-2.5 px-3 font-medium">Module</th>
                  <th className="py-2.5 px-3 font-medium">Action</th>
                  <th className="py-2.5 px-6 font-medium">Event Summary</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E5DFD5]">
                {logs.map((row) => (
                  <tr key={row.id} className="hover:bg-[#FBF9F5]">
                    <td className="py-3 px-6 font-mono tabular-nums text-xs text-[#6E655B] whitespace-nowrap">
                      {new Date(row.createdAt).toLocaleString()}
                    </td>
                    <td className="py-3 px-3 text-xs capitalize text-[#4A443D] whitespace-nowrap">
                      {row.module}
                    </td>
                    <td className="py-3 px-3 font-mono text-xs text-[#1C1917] whitespace-nowrap">
                      {row.action.replace(/_/g, ' ')}
                    </td>
                    <td className="py-3 px-6 text-xs text-[#4A443D]">
                      {row.summary}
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
