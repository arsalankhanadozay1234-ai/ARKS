import { ArrowUpRight, CheckCircle2, Circle, Download } from 'lucide-react';
import type { OverviewPayload, ViewId } from '../types.ts';

interface SubmoduleCatalogItem {
  num: string;
  title: string;
  pillar: 'Health Intelligence' | 'Personal AI & Twin' | 'Identity & Digital Legacy';
  countKey: string;
  phase: 'Live';
  view: ViewId;
}

const SUBMODULE_CATALOG: SubmoduleCatalogItem[] = [
  { num: '01', title: 'Biometric Log & Trends', pillar: 'Health Intelligence', countKey: 'biometrics', phase: 'Live', view: 'biometrics' },
  { num: '02', title: 'Clinical Records Vault', pillar: 'Health Intelligence', countKey: 'clinical', phase: 'Live', view: 'clinical' },
  { num: '03', title: 'Medications & Protocols', pillar: 'Health Intelligence', countKey: 'medications', phase: 'Live', view: 'medications' },
  { num: '04', title: 'Longevity & Prevention', pillar: 'Health Intelligence', countKey: 'longevity', phase: 'Live', view: 'longevity' },
  { num: '05', title: 'Twin Persona Profile', pillar: 'Personal AI & Twin', countKey: 'persona', phase: 'Live', view: 'persona' },
  { num: '06', title: 'Living Memory Graph', pillar: 'Personal AI & Twin', countKey: 'memories', phase: 'Live', view: 'memories' },
  { num: '07', title: 'Twin Dialogue Studio', pillar: 'Personal AI & Twin', countKey: 'dialogue', phase: 'Live', view: 'dialogue' },
  { num: '08', title: 'Reflection & Synthesis', pillar: 'Personal AI & Twin', countKey: 'reflections', phase: 'Live', view: 'reflections' },
  { num: '09', title: 'Verified Identity Profile', pillar: 'Identity & Digital Legacy', countKey: 'identity', phase: 'Live', view: 'identity' },
  { num: '10', title: 'Digital Estate Inventory', pillar: 'Identity & Digital Legacy', countKey: 'estate', phase: 'Live', view: 'estate' },
  { num: '11', title: 'Legacy Letters & Artifacts', pillar: 'Identity & Digital Legacy', countKey: 'letters', phase: 'Live', view: 'legacy-vault' },
  { num: '12', title: 'Stewards & Release Rules', pillar: 'Identity & Digital Legacy', countKey: 'stewards', phase: 'Live', view: 'stewards' },
];

export function OverviewView({
  data,
  loading,
  error,
  onRetry,
  onNavigate,
  onExportJson,
}: {
  data: OverviewPayload | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onNavigate: (view: ViewId) => void;
  onExportJson: () => void;
}) {
  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-24 bg-[#EBE6DF]/70 rounded-md" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-28 bg-[#EBE6DF]/70 rounded-md" />
          ))}
        </div>
        <div className="h-72 bg-[#EBE6DF]/70 rounded-md" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="border border-[#D9A7A7] bg-[#F9EFEF] p-6 rounded-md text-sm text-[#7F1D1D]">
        <p className="font-medium mb-2">Unable to load your vault overview</p>
        <p className="mb-4">{error}</p>
        <button
          type="button"
          onClick={onRetry}
          className="px-4 py-2 text-xs font-medium bg-[#7F1D1D] text-white rounded-md hover:opacity-90"
        >
          Retry
        </button>
      </div>
    );
  }

  if (!data) return null;

  const { metrics, readiness, timeline, submoduleCounts, recentAudit } = data;
  const passedChecks = readiness.checks.filter((c) => c.passed).length;

  return (
    <div className="space-y-8">
      {/* Opening Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#6E655B] mb-1.5">
            Vault Overview · {data.profile?.timezone || 'UTC'}
          </p>
          <h1 className="font-display text-3xl lg:text-4xl font-medium text-[#1C1917]">
            Welcome back, {data.profile?.displayName || 'Owner'}
          </h1>
          {data.profile?.lifeStatement && (
            <p className="text-sm text-[#4A443D] mt-2 max-w-2xl leading-relaxed">
              {data.profile.lifeStatement}
            </p>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('dialogue')}
            className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md transition-colors whitespace-nowrap"
          >
            Open Twin Dialogue
          </button>
          <button
            type="button"
            onClick={onExportJson}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#1C1917] bg-white border border-[#D6CEBE] hover:bg-[#F3EFE8] rounded-md transition-colors whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            Export Archive
          </button>
        </div>
      </div>

      {/* Key Metrics Row (Strict single-level borders, tabular figures) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 border border-[#E5DFD5] bg-white rounded-md divide-y sm:divide-y-0 sm:divide-x divide-[#E5DFD5]">
        <button
          type="button"
          onClick={() => onNavigate('biometrics')}
          className="p-5 text-left hover:bg-[#FBF9F5] transition-colors"
        >
          <p className="text-xs text-[#6E655B] mb-2">7-Day Average Sleep</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#14532D]">
            {metrics.avgSleep7d !== null ? `${metrics.avgSleep7d}h` : '—'}
          </p>
          <p className="text-xs text-[#6E655B] mt-2 font-mono tabular-nums">
            {metrics.avgHrv7d !== null ? `HRV ${metrics.avgHrv7d} ms` : 'Log first check-in'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('memories')}
          className="p-5 text-left hover:bg-[#FBF9F5] transition-colors"
        >
          <p className="text-xs text-[#6E655B] mb-2">Twin Memory Archive</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#1E3A8A]">
            {metrics.memoriesTotal}
          </p>
          <p className="text-xs text-[#6E655B] mt-2 font-mono tabular-nums">
            {metrics.memoriesAiEligible} opted into AI context
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('legacy-vault')}
          className="p-5 text-left hover:bg-[#FBF9F5] transition-colors"
        >
          <p className="text-xs text-[#6E655B] mb-2">Legacy Letters & Files</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#78350F]">
            {metrics.lettersTotal + metrics.attachmentsTotal}
          </p>
          <p className="text-xs text-[#6E655B] mt-2 font-mono tabular-nums">
            {metrics.lettersTotal} letters · {metrics.attachmentsTotal} artifacts
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('stewards')}
          className="p-5 text-left hover:bg-[#FBF9F5] transition-colors"
        >
          <p className="text-xs text-[#6E655B] mb-2">Continuity Check-In</p>
          <p className="font-mono tabular-nums text-3xl font-medium text-[#1C1917]">
            {readiness.daysRemaining}d
          </p>
          <p className="text-xs text-[#6E655B] mt-2 font-mono tabular-nums">
            {passedChecks}/{readiness.checks.length} readiness checks met
          </p>
        </button>
      </div>

      {/* Main Split: Unified Chronological Timeline + Release Readiness & Recent Audit */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
        {/* Timeline (Engine 6) */}
        <section className="lg:col-span-7 border border-[#E5DFD5] bg-white rounded-md">
          <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-lg font-medium text-[#1C1917]">Unified Life Timeline</h2>
              <p className="text-xs text-[#6E655B]">Recent entries across all three ARKS pillars</p>
            </div>
            <span className="text-xs font-mono tabular-nums text-[#6E655B]">
              {timeline.length} events
            </span>
          </div>

          {timeline.length === 0 ? (
            <div className="px-6 py-12 text-center">
              <p className="text-sm text-[#4A443D] mb-4">
                Your chronological archive is empty. Add your first biometric check-in, memory, or legacy letter to populate it.
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <button
                  type="button"
                  onClick={() => onNavigate('biometrics')}
                  className="px-4 py-2 text-xs font-medium bg-[#14532D] text-white rounded-md hover:opacity-90"
                >
                  Log Biometrics
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('memories')}
                  className="px-4 py-2 text-xs font-medium border border-[#D6CEBE] bg-[#FBF9F5] text-[#1C1917] rounded-md hover:bg-[#F3EFE8]"
                >
                  Record a Memory
                </button>
              </div>
            </div>
          ) : (
            <ul className="divide-y divide-[#E5DFD5]">
              {timeline.slice(0, 8).map((ev) => {
                const pillarColor =
                  ev.pillar === 'health'
                    ? 'text-[#14532D]'
                    : ev.pillar === 'twin'
                      ? 'text-[#1E3A8A]'
                      : 'text-[#78350F]';

                return (
                  <li key={ev.id}>
                    <button
                      type="button"
                      onClick={() => onNavigate(ev.targetView as ViewId)}
                      className="w-full px-6 py-3.5 text-left hover:bg-[#FBF9F5] transition-colors flex items-start justify-between gap-4"
                    >
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2 text-xs text-[#6E655B] mb-0.5">
                          <span className={`font-medium ${pillarColor}`}>{ev.kind}</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">{ev.date}</span>
                        </div>
                        <p className="text-sm font-medium text-[#1C1917] truncate">{ev.title}</p>
                        {ev.excerpt && (
                          <p className="text-xs text-[#6E655B] truncate mt-0.5">{ev.excerpt}</p>
                        )}
                      </div>
                      <ArrowUpRight className="w-4 h-4 text-[#6E655B] shrink-0 mt-1" />
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        {/* Right Rail: Continuity Readiness + Audit Feed */}
        <div className="lg:col-span-5 space-y-6">
          <section className="border border-[#E5DFD5] bg-white rounded-md">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <h2 className="font-display text-lg font-medium text-[#1C1917]">Continuity Readiness</h2>
              <button
                type="button"
                onClick={() => onNavigate('stewards')}
                className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap"
              >
                Manage rules
              </button>
            </div>
            <ul className="divide-y divide-[#E5DFD5]">
              {readiness.checks.map((check) => (
                <li key={check.id} className="px-6 py-3 flex items-center gap-3 text-sm">
                  {check.passed ? (
                    <CheckCircle2 className="w-4 h-4 text-[#14532D] shrink-0" />
                  ) : (
                    <Circle className="w-4 h-4 text-[#B8AEA0] shrink-0" />
                  )}
                  <span className={check.passed ? 'text-[#1C1917]' : 'text-[#6E655B]'}>
                    {check.label}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="border border-[#E5DFD5] bg-white rounded-md">
            <div className="px-6 py-4 border-b border-[#E5DFD5] flex items-center justify-between">
              <h2 className="font-display text-lg font-medium text-[#1C1917]">Recent Vault Activity</h2>
              <button
                type="button"
                onClick={() => onNavigate('audit')}
                className="text-xs font-medium text-[#1E3A8A] hover:underline whitespace-nowrap"
              >
                Full log
              </button>
            </div>
            {recentAudit.length === 0 ? (
              <p className="px-6 py-6 text-xs text-[#6E655B]">No activity recorded yet.</p>
            ) : (
              <ul className="divide-y divide-[#E5DFD5]">
                {recentAudit.slice(0, 5).map((item) => (
                  <li key={item.id} className="px-6 py-3">
                    <p className="text-xs text-[#1C1917] leading-snug">{item.summary}</p>
                    <p className="text-[11px] font-mono text-[#6E655B] mt-0.5 tabular-nums">
                      {item.module} · {new Date(item.createdAt).toLocaleString()}
                    </p>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {/* Transparent 12-Submodule Architecture Index with Live DB Row Counts */}
      <section className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
        <div className="px-6 py-4 border-b border-[#E5DFD5]">
          <h2 className="font-display text-lg font-medium text-[#1C1917]">
            Ecosystem Submodule Index (12 Submodules · 8 Shared Engines)
          </h2>
          <p className="text-xs text-[#6E655B] mt-0.5">
            All 12 submodules across the 3 ARKS pillars are live and connected to the 8 shared engines.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-xs text-[#6E655B]">
                <th className="py-2.5 px-6 font-medium">Module</th>
                <th className="py-2.5 px-4 font-medium">Pillar</th>
                <th className="py-2.5 px-4 font-medium text-right">Records</th>
                <th className="py-2.5 px-6 font-medium text-right">Release Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5DFD5]">
              {SUBMODULE_CATALOG.map((item) => {
                const count = submoduleCounts[item.countKey] ?? 0;
                const isLive = Boolean(item.view);
                return (
                  <tr key={item.num} className={isLive ? 'hover:bg-[#FBF9F5] transition-colors' : 'text-[#6E655B]'}>
                    <td className="py-3 px-6">
                      {isLive ? (
                        <button
                          type="button"
                          onClick={() => onNavigate(item.view!)}
                          className="font-medium text-[#1C1917] hover:text-[#1E3A8A] transition-colors text-left"
                        >
                          <span className="font-mono text-xs text-[#6E655B] mr-2">{item.num}.</span>
                          {item.title}
                        </button>
                      ) : (
                        <span>
                          <span className="font-mono text-xs text-[#B8AEA0] mr-2">{item.num}.</span>
                          {item.title}
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#6E655B]">{item.pillar}</td>
                    <td className="py-3 px-4 text-right font-mono tabular-nums text-xs">
                      {count}
                    </td>
                    <td className="py-3 px-6 text-right text-xs font-mono whitespace-nowrap">
                      {isLive ? (
                        <span className="text-[#14532D] font-medium">{item.phase}</span>
                      ) : (
                        <span className="text-[#6E655B]">Scheduled · {item.phase}</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
