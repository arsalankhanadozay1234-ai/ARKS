import { useState } from 'react';
import { ArrowRight, Lock, ShieldCheck, BookOpen } from 'lucide-react';
import { signInWithGoogle } from '../lib/firebase.ts';

export function AuthGate({ onAuthError }: { onAuthError: (msg: string) => void }) {
  const [signingIn, setSigningIn] = useState(false);

  const handleSignIn = async () => {
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error) {
      console.error('Sign-in failed:', error);
      onAuthError(
        error instanceof Error
          ? error.message
          : 'Unable to complete sign-in. Please allow the sign-in popup and try again.',
      );
    } finally {
      setSigningIn(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FBF9F5] text-[#1C1917] flex flex-col">
      {/* Top Bar Contract: 1-line wordmark, clean anchors, 1 primary action */}
      <header className="flex items-center justify-between gap-8 px-6 lg:px-12 h-16 border-b border-[#E5DFD5]">
        <span className="font-display text-xl font-medium tracking-tight text-[#1C1917] whitespace-nowrap shrink-0">
          ARKS
        </span>
        <nav className="hidden md:flex items-center gap-7 text-sm text-[#6E655B]">
          <a href="#pillars" className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0">
            Three Pillars
          </a>
          <a href="#safeguards" className="hover:text-[#1C1917] transition-colors whitespace-nowrap shrink-0">
            Privacy Scope
          </a>
        </nav>
        <button
          type="button"
          onClick={handleSignIn}
          disabled={signingIn}
          className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {signingIn ? 'Signing in...' : 'Open Vault'}
        </button>
      </header>

      {/* Main Split Editorial Presentation */}
      <main className="flex-1 flex flex-col">
        <section className="grid grid-cols-1 lg:grid-cols-12 items-stretch border-b border-[#E5DFD5] flex-1">
          <div className="lg:col-span-6 flex flex-col justify-center px-6 py-14 lg:px-16 lg:py-20">
            <p className="text-xs font-mono tracking-wider uppercase text-[#6E655B] mb-5">
              Human Life · Intelligence · Digital Legacy
            </p>
            <h1 className="font-display text-4xl sm:text-5xl lg:text-[3.5rem] leading-[1.08] font-medium text-[#1C1917] max-w-xl mb-6">
              A quiet, enduring archive for the continuity of a life.
            </h1>
            <p className="text-base leading-relaxed text-[#4A443D] max-w-lg mb-8">
              ARKS unites non-genetic health intelligence, a private Personal AI Twin grounded strictly in your own words, and an encrypted legacy vault governed by explicit steward permissions.
            </p>
            <div className="flex flex-wrap items-center gap-4">
              <button
                type="button"
                onClick={handleSignIn}
                disabled={signingIn}
                className="inline-flex items-center gap-2.5 px-6 py-3 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
              >
                <span>{signingIn ? 'Connecting your vault...' : 'Continue with Google'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
              <span className="text-xs text-[#6E655B]">
                Private PostgreSQL vault · Zero DNA storage
              </span>
            </div>
          </div>

          <div className="lg:col-span-6 relative min-h-[320px] lg:min-h-full bg-[#EBE6DF] overflow-hidden border-t lg:border-t-0 lg:border-l border-[#E5DFD5]">
            <img
              src="/src/assets/images/arks_vault_architecture_1797927788599.jpg"
              alt="Quiet limestone museum archive gallery illuminated by soft morning daylight"
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover object-center"
            />
            <div className="absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-black/60 via-black/25 to-transparent flex items-end p-6">
              <p className="text-xs font-mono text-white/90 tracking-wide">
                Private Vault Architecture · Encrypted at rest · Server-verified access
              </p>
            </div>
          </div>
        </section>

        {/* Three Pillars Overview Row */}
        <section id="pillars" className="grid grid-cols-1 md:grid-cols-3 border-b border-[#E5DFD5] bg-white">
          <div className="px-6 py-9 lg:px-10 border-b md:border-b-0 md:border-r border-[#E5DFD5]">
            <p className="text-xs font-mono text-[#14532D] mb-2">01 · Health Intelligence</p>
            <h2 className="font-display text-xl font-medium mb-2.5 text-[#1C1917]">Biometrics without DNA</h2>
            <p className="text-sm leading-relaxed text-[#4A443D]">
              Track daily sleep, HRV, resting heart rate, energy, and clinical records over decades—explicitly excluding genetic sequencing files by design.
            </p>
          </div>
          <div className="px-6 py-9 lg:px-10 border-b md:border-b-0 md:border-r border-[#E5DFD5]">
            <p className="text-xs font-mono text-[#1E3A8A] mb-2">02 · Personal AI & Twin</p>
            <h2 className="font-display text-xl font-medium mb-2.5 text-[#1C1917]">Memory-grounded dialogue</h2>
            <p className="text-sm leading-relaxed text-[#4A443D]">
              Define your values, tone, and boundaries. Converse with a private server-side AI Twin that draws strictly from records you opt in and cites every source.
            </p>
          </div>
          <div className="px-6 py-9 lg:px-10">
            <p className="text-xs font-mono text-[#78350F] mb-2">03 · Identity & Digital Legacy</p>
            <h2 className="font-display text-xl font-medium mb-2.5 text-[#1C1917]">Letters & steward control</h2>
            <p className="text-sm leading-relaxed text-[#4A443D]">
              Encrypt keepsakes and time-locked letters, nominate trusted stewards with per-module permissions, manage inactivity check-ins, and export everything anytime.
            </p>
          </div>
        </section>

        {/* Safeguards Strip */}
        <footer id="safeguards" className="px-6 lg:px-12 py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4 text-xs text-[#6E655B]">
          <div className="flex flex-wrap items-center gap-6">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#14532D]" />
              DNA & genomic uploads blocked at API level
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Lock className="w-3.5 h-3.5 text-[#1E3A8A]" />
              AES-256-GCM server envelope encryption
            </span>
            <span className="inline-flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-[#78350F]" />
              Full JSON & CSV portable export
            </span>
          </div>
          <span className="font-mono whitespace-nowrap">ARKS Ecosystem</span>
        </footer>
      </main>
    </div>
  );
}
