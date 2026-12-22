import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User as FirebaseUser } from 'firebase/auth';
import { LogOut, Menu, X } from 'lucide-react';
import { auth, authFetch, logOut } from './lib/firebase.ts';
import type { OverviewPayload, SessionUser, UserProfile, ViewId } from './types.ts';
import { AuthGate } from './components/AuthGate.tsx';
import { OnboardingModal } from './components/OnboardingModal.tsx';
import { OverviewView } from './components/OverviewView.tsx';
import { BiometricsView } from './components/BiometricsView.tsx';
import { ClinicalRecordsView } from './components/ClinicalRecordsView.tsx';
import { MedicationsView } from './components/MedicationsView.tsx';
import { LongevityView } from './components/LongevityView.tsx';
import { TwinPersonaView } from './components/TwinPersonaView.tsx';
import { MemoriesView } from './components/MemoriesView.tsx';
import { TwinDialogueView } from './components/TwinDialogueView.tsx';
import { ReflectionsView } from './components/ReflectionsView.tsx';
import { IdentityView } from './components/IdentityView.tsx';
import { EstateView } from './components/EstateView.tsx';
import { LegacyVaultView } from './components/LegacyVaultView.tsx';
import { StewardsView } from './components/StewardsView.tsx';
import { AuditExportView } from './components/AuditExportView.tsx';
import { ToastStack, type ToastNotice } from './components/Toast.tsx';

interface NavGroup {
  label: string;
  items: Array<{ id: ViewId; num?: string; title: string }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    label: 'Workspace',
    items: [{ id: 'overview', title: 'Overview' }],
  },
  {
    label: 'Health Intelligence',
    items: [
      { id: 'biometrics', num: '01', title: 'Biometric Log' },
      { id: 'clinical', num: '02', title: 'Clinical Records' },
      { id: 'medications', num: '03', title: 'Medications' },
      { id: 'longevity', num: '04', title: 'Longevity Plan' },
    ],
  },
  {
    label: 'Personal AI & Twin',
    items: [
      { id: 'persona', num: '05', title: 'Twin Persona' },
      { id: 'memories', num: '06', title: 'Memory Graph' },
      { id: 'dialogue', num: '07', title: 'Dialogue Studio' },
      { id: 'reflections', num: '08', title: 'Reflections' },
    ],
  },
  {
    label: 'Identity & Legacy',
    items: [
      { id: 'identity', num: '09', title: 'Identity Profile' },
      { id: 'estate', num: '10', title: 'Digital Estate' },
      { id: 'legacy-vault', num: '11', title: 'Letters & Artifacts' },
      { id: 'stewards', num: '12', title: 'Stewards & Rules' },
    ],
  },
  {
    label: 'Vault Integrity',
    items: [{ id: 'audit', title: 'Audit & Export' }],
  },
];

const VIEW_BREADCRUMBS: Record<ViewId, string> = {
  overview: 'Workspace / Overview',
  biometrics: 'Health Intelligence / 01. Biometric Log & Trends',
  clinical: 'Health Intelligence / 02. Clinical Records Vault',
  medications: 'Health Intelligence / 03. Medications & Protocols',
  longevity: 'Health Intelligence / 04. Longevity & Prevention',
  persona: 'Personal AI & Twin / 05. Persona Profile',
  memories: 'Personal AI & Twin / 06. Living Memory Graph',
  dialogue: 'Personal AI & Twin / 07. Dialogue Studio',
  reflections: 'Personal AI & Twin / 08. Reflection & Synthesis',
  identity: 'Identity & Legacy / 09. Verified Identity Profile',
  estate: 'Identity & Legacy / 10. Digital Estate Inventory',
  'legacy-vault': 'Identity & Legacy / 11. Letters & Artifacts',
  stewards: 'Identity & Legacy / 12. Stewards & Release Rules',
  audit: 'Vault Integrity / Audit Log & Export',
};

export default function App() {
  const [fbUser, setFbUser] = useState<FirebaseUser | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [sessionUser, setSessionUser] = useState<SessionUser | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [overview, setOverview] = useState<OverviewPayload | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(false);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [activeView, setActiveView] = useState<ViewId>('overview');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [toasts, setToasts] = useState<ToastNotice[]>([]);

  const pushToast = useCallback((tone: ToastNotice['tone'], message: string) => {
    const id = Date.now() + Math.floor(Math.random() * 1000);
    setToasts((prev) => [...prev, { id, tone, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const res = await authFetch('/api/overview');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load vault overview.');
      setOverview(data);
      if (data.profile) setProfile(data.profile);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Unable to reach vault server.');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  const loadSession = useCallback(async () => {
    try {
      const res = await authFetch('/api/session');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Session initialization failed.');
      setSessionUser(data.user);
      setProfile(data.profile);
      await loadOverview();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Could not verify session.');
    }
  }, [loadOverview, pushToast]);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setFbUser(user);
      setAuthReady(true);
      if (user) {
        void loadSession();
      } else {
        setSessionUser(null);
        setProfile(null);
        setOverview(null);
      }
    });
    return () => unsub();
  }, [loadSession]);

  const handleExportJson = useCallback(async () => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Please sign in first.');
      const token = await user.getIdToken();
      const res = await fetch('/api/vault/export', {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) throw new Error('Could not generate archive export.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `arks-vault-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      pushToast('success', 'Full portable JSON archive downloaded.');
      void loadOverview();
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Archive export failed.');
    }
  }, [loadOverview, pushToast]);

  const handleNavigate = (view: ViewId) => {
    setActiveView(view);
    setMobileMenuOpen(false);
    if (view === 'overview') void loadOverview();
  };

  const handleSignOut = async () => {
    try {
      await logOut();
      setActiveView('overview');
    } catch (err) {
      pushToast('error', err instanceof Error ? err.message : 'Sign-out failed.');
    }
  };

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#FBF9F5] flex items-center justify-center">
        <p className="font-mono text-xs text-[#6E655B]">Preparing ARKS workspace...</p>
      </div>
    );
  }

  if (!fbUser) {
    return (
      <>
        <AuthGate onAuthError={(msg) => pushToast('error', msg)} />
        <ToastStack toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  const sidebarContent = (
    <div className="flex flex-col h-full justify-between bg-[#F3EFE8] border-r border-[#E5DFD5]">
      <div>
        <div className="h-16 px-6 flex items-center justify-between border-b border-[#E5DFD5]">
          <button
            type="button"
            onClick={() => handleNavigate('overview')}
            className="font-display text-xl font-medium tracking-tight text-[#1C1917] whitespace-nowrap"
          >
            ARKS
          </button>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation"
            className="lg:hidden text-[#4A443D]"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <nav className="py-5 px-3 space-y-6 overflow-y-auto max-h-[calc(100vh-150px)] arks-scroll">
          {NAV_GROUPS.map((group) => (
            <div key={group.label}>
              <p className="px-3 mb-2 text-[11px] font-medium text-[#6E655B] tracking-wide">
                {group.label}
              </p>
              <ul className="space-y-0.5">
                {group.items.map((item) => {
                  const active = activeView === item.id;
                  return (
                    <li key={item.id}>
                      <button
                        type="button"
                        onClick={() => handleNavigate(item.id)}
                        className={`w-full text-left px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap truncate flex items-center gap-2 ${
                          active
                            ? 'bg-white text-[#1C1917] font-medium border border-[#D6CEBE]'
                            : 'text-[#4A443D] hover:bg-[#EBE6DF] border border-transparent'
                        }`}
                      >
                        {item.num && (
                          <span className="font-mono text-[11px] text-[#6E655B] w-5 shrink-0">
                            {item.num}
                          </span>
                        )}
                        <span className="truncate">{item.title}</span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </nav>
      </div>

      {/* Owner Account Footer */}
      <div className="p-4 border-t border-[#E5DFD5] bg-[#EBE6DF]/50">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs font-medium text-[#1C1917] truncate">
              {profile?.displayName || sessionUser?.displayName || fbUser.email}
            </p>
            <p className="text-[11px] font-mono text-[#6E655B] truncate">
              {sessionUser?.email || fbUser.email}
            </p>
          </div>
          <button
            type="button"
            onClick={handleSignOut}
            aria-label="Sign out"
            title="Sign out"
            className="p-2 text-[#4A443D] hover:text-[#991B1B] rounded-md hover:bg-white/60 transition-colors shrink-0"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-64 shrink-0 sticky top-0 h-screen">
        {sidebarContent}
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="w-64 h-full shadow-xl">{sidebarContent}</div>
          <button
            type="button"
            onClick={() => setMobileMenuOpen(false)}
            aria-label="Close navigation backdrop"
            className="flex-1 bg-[#1C1917]/30"
          />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="sticky top-0 z-30 h-16 bg-[#FBF9F5]/95 backdrop-blur-xs border-b border-[#E5DFD5] px-4 sm:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation"
              className="lg:hidden p-1.5 text-[#4A443D] hover:bg-[#F3EFE8] rounded-md"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="text-xs font-mono text-[#6E655B] truncate">
              {VIEW_BREADCRUMBS[activeView]}
            </span>
          </div>

          <button
            type="button"
            onClick={() => handleNavigate(activeView === 'dialogue' ? 'memories' : 'dialogue')}
            className="px-3.5 py-1.5 text-xs font-medium text-[#1E3A8A] border border-[#C9D3EC] bg-[#EEF2FA] hover:bg-[#E0E7F7] rounded-md transition-colors whitespace-nowrap shrink-0"
          >
            {activeView === 'dialogue' ? 'Open Memory Graph' : 'Open Twin Studio'}
          </button>
        </header>

        <main className="flex-1 p-5 sm:p-8 lg:p-10 max-w-6xl w-full mx-auto">
          {activeView === 'overview' && (
            <OverviewView
              data={overview}
              loading={overviewLoading}
              error={overviewError}
              onRetry={() => void loadOverview()}
              onNavigate={handleNavigate}
              onExportJson={() => void handleExportJson()}
            />
          )}
          {activeView === 'biometrics' && (
            <BiometricsView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'clinical' && (
            <ClinicalRecordsView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'medications' && (
            <MedicationsView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'longevity' && (
            <LongevityView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'persona' && (
            <TwinPersonaView
              onToast={pushToast}
              onDataChanged={() => void loadOverview()}
              onOpenDialogue={() => handleNavigate('dialogue')}
            />
          )}
          {activeView === 'memories' && (
            <MemoriesView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'dialogue' && (
            <TwinDialogueView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'reflections' && (
            <ReflectionsView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'identity' && (
            <IdentityView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'estate' && (
            <EstateView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'legacy-vault' && (
            <LegacyVaultView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'stewards' && (
            <StewardsView onToast={pushToast} onDataChanged={() => void loadOverview()} />
          )}
          {activeView === 'audit' && (
            <AuditExportView onToast={pushToast} onExportJson={() => void handleExportJson()} />
          )}
        </main>
      </div>

      {/* First-run onboarding modal */}
      {profile && !profile.onboardingCompleted && (
        <OnboardingModal
          profile={profile}
          onComplete={(updated) => {
            setProfile(updated);
            pushToast('success', 'Your ARKS vault preferences are saved.');
            void loadOverview();
          }}
          onError={(msg) => pushToast('error', msg)}
        />
      )}

      <ToastStack toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
