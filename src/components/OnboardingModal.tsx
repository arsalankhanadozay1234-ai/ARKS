import { useState, type FormEvent } from 'react';
import { authFetch } from '../lib/firebase.ts';
import type { UserProfile } from '../types.ts';

const COMMON_TIMEZONES = [
  'UTC',
  'Asia/Kolkata',
  'Asia/Singapore',
  'Asia/Tokyo',
  'Europe/London',
  'Europe/Berlin',
  'America/New_York',
  'America/Chicago',
  'America/Los_Angeles',
  'Australia/Sydney',
];

export function OnboardingModal({
  profile,
  onComplete,
  onError,
}: {
  profile: UserProfile;
  onComplete: (updated: UserProfile) => void;
  onError: (msg: string) => void;
}) {
  const detectedTz = (() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    } catch {
      return 'UTC';
    }
  })();

  const [displayName, setDisplayName] = useState(profile.displayName || '');
  const [timezone, setTimezone] = useState(
    profile.timezone && profile.timezone !== 'UTC' ? profile.timezone : detectedTz,
  );
  const [lifeStatement, setLifeStatement] = useState(profile.lifeStatement || '');
  const [defaultAiOptIn, setDefaultAiOptIn] = useState(profile.defaultAiContextOptIn ?? false);
  const [saving, setSaving] = useState(false);

  const tzOptions = COMMON_TIMEZONES.includes(timezone)
    ? COMMON_TIMEZONES
    : [timezone, ...COMMON_TIMEZONES];

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      onError('Please enter the name your vault should address you by.');
      return;
    }
    setSaving(true);
    try {
      const res = await authFetch('/api/profile', {
        method: 'PUT',
        body: JSON.stringify({
          displayName: displayName.trim(),
          timezone,
          lifeStatement: lifeStatement.trim() || null,
          defaultAiContextOptIn: defaultAiOptIn,
          onboardingCompleted: true,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save onboarding settings.');
      onComplete(data.profile);
    } catch (error) {
      onError(error instanceof Error ? error.message : 'Could not save profile.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-[#1C1917]/40 backdrop-blur-[2px] flex items-center justify-center p-4">
      <div className="w-full max-w-lg bg-[#FBF9F5] border border-[#D6CEBE] rounded-lg p-7 shadow-lg">
        <p className="text-xs font-mono text-[#6E655B] mb-2">Initial Vault Setup</p>
        <h2 className="font-display text-2xl font-medium text-[#1C1917] mb-2">
          Configure your ARKS workspace
        </h2>
        <p className="text-sm text-[#4A443D] leading-relaxed mb-6">
          These preferences initialize your profile, AI consent stance, and timeline clock. You can change them anytime.
        </p>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="onboard-name" className="block text-xs font-medium text-[#4A443D] mb-1.5">
              Display name
            </label>
            <input
              id="onboard-name"
              type="text"
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Your name"
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6CEBE] rounded-md text-[#1C1917] focus:border-[#1E3A8A]"
            />
          </div>

          <div>
            <label htmlFor="onboard-tz" className="block text-xs font-medium text-[#4A443D] mb-1.5">
              Primary timezone
            </label>
            <select
              id="onboard-tz"
              value={timezone}
              onChange={(e) => setTimezone(e.target.value)}
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6CEBE] rounded-md text-[#1C1917] focus:border-[#1E3A8A]"
            >
              {tzOptions.map((tz) => (
                <option key={tz} value={tz}>
                  {tz}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="onboard-statement" className="block text-xs font-medium text-[#4A443D] mb-1.5">
              Guiding life intention (optional)
            </label>
            <textarea
              id="onboard-statement"
              rows={2}
              value={lifeStatement}
              onChange={(e) => setLifeStatement(e.target.value)}
              placeholder="A brief note on what matters most to preserve..."
              className="w-full px-3.5 py-2.5 text-sm bg-white border border-[#D6CEBE] rounded-md text-[#1C1917] focus:border-[#1E3A8A] resize-none"
            />
          </div>

          <label className="flex items-start gap-3 p-3.5 border border-[#E5DFD5] bg-white rounded-md cursor-pointer">
            <input
              type="checkbox"
              checked={defaultAiOptIn}
              onChange={(e) => setDefaultAiOptIn(e.target.checked)}
              className="mt-0.5 accent-[#1E3A8A]"
            />
            <span className="text-xs leading-relaxed text-[#4A443D]">
              <span className="font-medium text-[#1C1917] block">Allow new memories in AI Twin context by default</span>
              You can toggle AI visibility per individual record anytime. ARKS never stores DNA or raw passwords.
            </span>
          </label>

          <div className="pt-2 flex justify-end">
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2.5 text-sm font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md transition-colors disabled:opacity-60"
            >
              {saving ? 'Saving...' : 'Enter ARKS Vault'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
