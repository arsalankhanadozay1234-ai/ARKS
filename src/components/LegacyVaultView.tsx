import { useEffect, useState, type FormEvent } from 'react';
import { Download, Lock, Plus, Trash2, Upload } from 'lucide-react';
import { auth, authFetch } from '../lib/firebase.ts';
import type { LegacyLetter, VaultAttachment } from '../types.ts';

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function LegacyVaultView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [tab, setTab] = useState<'letters' | 'attachments'>('letters');
  const [letters, setLetters] = useState<LegacyLetter[]>([]);
  const [attachments, setAttachments] = useState<VaultAttachment[]>([]);
  const [loading, setLoading] = useState(true);

  // Letter composer state
  const [showLetterForm, setShowLetterForm] = useState(false);
  const [letterTitle, setLetterTitle] = useState('');
  const [recipientName, setRecipientName] = useState('');
  const [recipientEmail, setRecipientEmail] = useState('');
  const [unlockRule, setUnlockRule] = useState<LegacyLetter['unlockRule']>('on_release');
  const [unlockDate, setUnlockDate] = useState('');
  const [letterBody, setLetterBody] = useState('');
  const [sealed, setSealed] = useState(false);
  const [savingLetter, setSavingLetter] = useState(false);

  // Attachment upload state
  const [showUploadForm, setShowUploadForm] = useState(false);
  const [attTitle, setAttTitle] = useState('');
  const [attPillar, setAttPillar] = useState<'legacy' | 'health' | 'twin'>('legacy');
  const [attVisibility, setAttVisibility] = useState<'private' | 'steward_viewable' | 'legacy_release'>('private');
  const [attNotes, setAttNotes] = useState('');
  const [attFile, setAttFile] = useState<File | null>(null);
  const [uploading, setUploading] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const loadAll = async () => {
    setLoading(true);
    try {
      const [lRes, aRes] = await Promise.all([
        authFetch('/api/legacy/letters'),
        authFetch('/api/legacy/attachments'),
      ]);
      const lData = await lRes.json();
      const aData = await aRes.json();
      if (!lRes.ok) throw new Error(lData.error || 'Could not load legacy letters.');
      if (!aRes.ok) throw new Error(aData.error || 'Could not load vault attachments.');
      setLetters(lData.letters ?? []);
      setAttachments(aData.attachments ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load legacy vault.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadAll();
  }, []);

  const handleSaveLetter = async (e: FormEvent) => {
    e.preventDefault();
    setSavingLetter(true);
    try {
      const res = await authFetch('/api/legacy/letters', {
        method: 'POST',
        body: JSON.stringify({
          title: letterTitle.trim(),
          recipientName: recipientName.trim(),
          recipientEmail: recipientEmail.trim() || null,
          unlockRule,
          unlockDate: unlockRule === 'specific_date' && unlockDate ? unlockDate : null,
          body: letterBody.trim(),
          sealed,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save legacy letter.');
      setLetters((prev) => [data.letter, ...prev]);
      setLetterTitle('');
      setRecipientName('');
      setRecipientEmail('');
      setUnlockDate('');
      setLetterBody('');
      setSealed(false);
      setShowLetterForm(false);
      onDataChanged();
      onToast('success', sealed ? 'Legacy letter sealed and encrypted.' : 'Draft legacy letter saved.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save letter.');
    } finally {
      setSavingLetter(false);
    }
  };

  const handleToggleSeal = async (letter: LegacyLetter) => {
    const nextSealed = !letter.sealed;
    try {
      const res = await authFetch(`/api/legacy/letters/${letter.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ sealed: nextSealed }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not update seal status.');
      setLetters((prev) => prev.map((l) => (l.id === letter.id ? data.letter : l)));
      onToast('info', nextSealed ? 'Letter sealed.' : 'Letter reopened as draft.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDeleteLetter = async (id: number) => {
    try {
      const res = await authFetch(`/api/legacy/letters/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete letter.');
      setLetters((prev) => prev.filter((l) => l.id !== id));
      onDataChanged();
      onToast('info', 'Legacy letter deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  const handleUploadAttachment = async (e: FormEvent) => {
    e.preventDefault();
    if (!attFile) {
      setUploadError('Select a file to encrypt and store.');
      return;
    }
    setUploadError(null);
    setUploading(true);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Please sign in first.');
      const token = await user.getIdToken();

      const fd = new FormData();
      fd.append('file', attFile);
      fd.append('title', attTitle.trim());
      fd.append('pillar', attPillar);
      fd.append('submodule', attPillar === 'health' ? 'clinical_records' : 'legacy_letters');
      fd.append('visibilityTier', attVisibility);
      if (attNotes.trim()) fd.append('notes', attNotes.trim());

      const res = await fetch('/api/legacy/attachments', {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
        body: fd,
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Upload rejected.');

      setAttachments((prev) => [data.attachment, ...prev]);
      setAttTitle('');
      setAttNotes('');
      setAttFile(null);
      setShowUploadForm(false);
      onDataChanged();
      onToast('success', 'Encrypted non-genetic artifact stored in vault.');
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      setUploadError(message);
      onToast('error', message);
    } finally {
      setUploading(false);
    }
  };

  const handleDownloadAttachment = async (att: VaultAttachment) => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Please sign in first.');
      const token = await user.getIdToken();
      const res = await fetch(`/api/legacy/attachments/${att.id}/download`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({ error: 'Download failed.' }));
        throw new Error(errData.error || 'Download failed.');
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = att.originalFilename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onToast('success', `Downloaded "${att.originalFilename}".`);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not download file.');
    }
  };

  const handleDeleteAttachment = async (id: number) => {
    try {
      const res = await authFetch(`/api/legacy/attachments/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete artifact.');
      setAttachments((prev) => prev.filter((a) => a.id !== id));
      onDataChanged();
      onToast('info', 'Encrypted artifact deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Delete failed.');
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Split Banner */}
      <div className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
        <div className="lg:col-span-8 p-6 lg:p-7 flex flex-col justify-between gap-4">
          <div>
            <p className="text-xs font-mono text-[#78350F] mb-1.5">
              11 · Identity & Digital Legacy · Encrypted Keepsakes
            </p>
            <h1 className="font-display text-3xl font-medium text-[#1C1917]">
              Legacy Letters & Artifacts
            </h1>
            <p className="text-sm text-[#4A443D] mt-2 max-w-xl leading-relaxed">
              Draft letters assigned to loved ones and upload non-genetic keepsakes or documents (PDF, PNG, JPEG, WEBP, TXT, CSV up to 5 MB). Every payload is encrypted with AES-256-GCM before storage.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-[#F3EFE8] rounded-md">
              <button
                type="button"
                onClick={() => setTab('letters')}
                className={`px-3 py-1.5 text-xs rounded transition-colors ${
                  tab === 'letters' ? 'bg-white text-[#1C1917] font-medium shadow-xs' : 'text-[#6E655B]'
                }`}
              >
                Letters ({letters.length})
              </button>
              <button
                type="button"
                onClick={() => setTab('attachments')}
                className={`px-3 py-1.5 text-xs rounded transition-colors ${
                  tab === 'attachments' ? 'bg-white text-[#1C1917] font-medium shadow-xs' : 'text-[#6E655B]'
                }`}
              >
                Artifacts ({attachments.length})
              </button>
            </div>

            {tab === 'letters' ? (
              <button
                type="button"
                onClick={() => setShowLetterForm((s) => !s)}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#78350F] hover:opacity-90 rounded-md whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                {showLetterForm ? 'Close Composer' : 'Write Letter'}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setUploadError(null);
                  setShowUploadForm((s) => !s);
                }}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#78350F] hover:opacity-90 rounded-md whitespace-nowrap"
              >
                <Upload className="w-3.5 h-3.5" />
                {showUploadForm ? 'Close Uploader' : 'Upload Artifact'}
              </button>
            )}
          </div>
        </div>
        <div className="lg:col-span-4 relative min-h-[160px] bg-[#EBE6DF] border-t lg:border-t-0 lg:border-l border-[#E5DFD5]">
          <img
            src="/src/assets/images/arks_legacy_archive_1797927788670.jpg"
            alt="Linen-bound journals and wax-sealed envelopes on pale oak desk"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </div>

      {/* Letters Tab */}
      {tab === 'letters' && (
        <>
          {showLetterForm && (
            <form onSubmit={handleSaveLetter} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A443D] mb-1">Letter title</label>
                  <input
                    type="text"
                    required
                    value={letterTitle}
                    onChange={(e) => setLetterTitle(e.target.value)}
                    placeholder="For your 30th birthday"
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A443D] mb-1">Recipient name</label>
                  <input
                    type="text"
                    required
                    value={recipientName}
                    onChange={(e) => setRecipientName(e.target.value)}
                    placeholder="Full name"
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A443D] mb-1">Recipient email (optional)</label>
                  <input
                    type="email"
                    value={recipientEmail}
                    onChange={(e) => setRecipientEmail(e.target.value)}
                    placeholder="recipient@example.com"
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A443D] mb-1">Release condition</label>
                  <select
                    value={unlockRule}
                    onChange={(e) => setUnlockRule(e.target.value as LegacyLetter['unlockRule'])}
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                  >
                    <option value="on_release">On verified continuity release</option>
                    <option value="specific_date">On a specific calendar date</option>
                    <option value="immediate_steward">Available to designated executor</option>
                  </select>
                </div>
                {unlockRule === 'specific_date' && (
                  <div>
                    <label className="block text-xs font-medium text-[#4A443D] mb-1">Unlock date</label>
                    <input
                      type="date"
                      value={unlockDate}
                      onChange={(e) => setUnlockDate(e.target.value)}
                      className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4A443D] mb-1">Letter body (encrypted at rest)</label>
                <textarea
                  required
                  rows={6}
                  value={letterBody}
                  onChange={(e) => setLetterBody(e.target.value)}
                  placeholder="Write your message. Do not include raw account passwords or private keys."
                  className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
                <label className="inline-flex items-center gap-2 text-xs text-[#4A443D] cursor-pointer">
                  <input
                    type="checkbox"
                    checked={sealed}
                    onChange={(e) => setSealed(e.target.checked)}
                    className="accent-[#78350F]"
                  />
                  Mark as sealed (masks body text in timeline previews)
                </label>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowLetterForm(false)}
                    className="px-4 py-2 text-xs text-[#4A443D] hover:bg-[#F3EFE8] rounded-md"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={savingLetter}
                    className="px-5 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md disabled:opacity-60"
                  >
                    {savingLetter ? 'Encrypting...' : 'Save Letter'}
                  </button>
                </div>
              </div>
            </form>
          )}

          {loading ? (
            <div className="h-40 bg-[#EBE6DF]/70 rounded-md animate-pulse" />
          ) : letters.length === 0 ? (
            <div className="border border-dashed border-[#D6CEBE] bg-white rounded-md py-14 px-6 text-center">
              <p className="text-sm text-[#4A443D] mb-4">
                No legacy letters composed yet. Create a personal letter encrypted inside your vault for future release.
              </p>
              <button
                type="button"
                onClick={() => setShowLetterForm(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md"
              >
                Write First Letter
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {letters.map((letter) => (
                <article key={letter.id} className="border border-[#E5DFD5] bg-white rounded-md p-5 flex flex-col justify-between gap-4">
                  <div>
                    <div className="flex items-center justify-between gap-2 text-xs text-[#6E655B] mb-2">
                      <span className="font-mono text-[#78350F]">
                        {letter.sealed ? 'Sealed' : 'Draft'} · {letter.unlockRule.replace('_', ' ')}
                        {letter.unlockDate ? ` (${letter.unlockDate})` : ''}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleDeleteLetter(letter.id)}
                        aria-label={`Delete letter ${letter.title}`}
                        className="text-[#6E655B] hover:text-[#991B1B]"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <h2 className="font-display text-lg font-medium text-[#1C1917]">{letter.title}</h2>
                    <p className="text-xs text-[#6E655B] mb-3">
                      To: {letter.recipientName}
                      {letter.recipientEmail ? ` · ${letter.recipientEmail}` : ''}
                    </p>
                    <p className="text-sm text-[#4A443D] leading-relaxed whitespace-pre-wrap line-clamp-4">
                      {letter.sealed ? 'Body masked while sealed. Click "Reopen Draft" below to read or edit.' : letter.body}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#E5DFD5] flex items-center justify-between text-xs">
                    <span className="inline-flex items-center gap-1 text-[#6E655B] font-mono">
                      <Lock className="w-3 h-3" /> AES-256-GCM
                    </span>
                    <button
                      type="button"
                      onClick={() => handleToggleSeal(letter)}
                      className="font-medium text-[#78350F] hover:underline"
                    >
                      {letter.sealed ? 'Reopen Draft' : 'Seal Letter'}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {/* Attachments Tab */}
      {tab === 'attachments' && (
        <>
          {showUploadForm && (
            <form onSubmit={handleUploadAttachment} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E5DFD5] pb-3">
                <h2 className="font-display text-lg font-medium text-[#1C1917]">Upload Encrypted Artifact</h2>
                <span className="text-xs font-mono text-[#14532D]">
                  Max 5 MB · DNA/genomic formats (.vcf, .fastq, .bam, etc.) blocked
                </span>
              </div>

              {uploadError && (
                <div className="border border-[#D9A7A7] bg-[#F9EFEF] text-[#7F1D1D] text-xs px-4 py-3 rounded-md">
                  {uploadError}
                </div>
              )}

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-medium text-[#4A443D] mb-1">Artifact title</label>
                  <input
                    type="text"
                    required
                    value={attTitle}
                    onChange={(e) => setAttTitle(e.target.value)}
                    placeholder="Property deed scan or family photo"
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A443D] mb-1">Pillar</label>
                  <select
                    value={attPillar}
                    onChange={(e) => setAttPillar(e.target.value as 'legacy' | 'health' | 'twin')}
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                  >
                    <option value="legacy">Identity & Digital Legacy</option>
                    <option value="health">Health Intelligence (non-genetic)</option>
                    <option value="twin">Personal AI & Twin</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#4A443D] mb-1">Visibility</label>
                  <select
                    value={attVisibility}
                    onChange={(e) => setAttVisibility(e.target.value as 'private' | 'steward_viewable' | 'legacy_release')}
                    className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
                  >
                    <option value="private">Private (owner only)</option>
                    <option value="steward_viewable">Steward-viewable</option>
                    <option value="legacy_release">Legacy release only</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4A443D] mb-1">Select file (PDF, PNG, JPEG, WEBP, TXT, CSV)</label>
                <input
                  type="file"
                  required
                  onChange={(e) => setAttFile(e.target.files?.[0] ?? null)}
                  className="block w-full text-xs text-[#4A443D] file:mr-4 file:py-2 file:px-4 file:rounded-md file:border file:border-[#D6CEBE] file:bg-[#FBF9F5] file:text-xs file:font-medium file:text-[#1C1917] hover:file:bg-[#F3EFE8]"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-[#4A443D] mb-1">Description / provenance note (optional)</label>
                <textarea
                  rows={2}
                  value={attNotes}
                  onChange={(e) => setAttNotes(e.target.value)}
                  placeholder="Context, date created, or instructions..."
                  className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md resize-none"
                />
              </div>

              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setShowUploadForm(false)}
                  className="px-4 py-2 text-xs text-[#4A443D] hover:bg-[#F3EFE8] rounded-md"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  className="px-5 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md disabled:opacity-60"
                >
                  {uploading ? 'Encrypting & Uploading...' : 'Encrypt & Store'}
                </button>
              </div>
            </form>
          )}

          {loading ? (
            <div className="h-40 bg-[#EBE6DF]/70 rounded-md animate-pulse" />
          ) : attachments.length === 0 ? (
            <div className="border border-dashed border-[#D6CEBE] bg-white rounded-md py-14 px-6 text-center">
              <p className="text-sm text-[#4A443D] mb-4">
                No encrypted artifacts stored yet. Upload non-genetic documents, scans, or keepsakes up to 5 MB.
              </p>
              <button
                type="button"
                onClick={() => setShowUploadForm(true)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#78350F] rounded-md"
              >
                Upload First Artifact
              </button>
            </div>
          ) : (
            <div className="border border-[#E5DFD5] bg-white rounded-md overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-[#E5DFD5] bg-[#FBF9F5] text-left text-xs text-[#6E655B]">
                      <th className="py-2.5 px-6 font-medium">Artifact</th>
                      <th className="py-2.5 px-3 font-medium">Pillar</th>
                      <th className="py-2.5 px-3 font-medium">Visibility</th>
                      <th className="py-2.5 px-3 font-medium text-right">Size</th>
                      <th className="py-2.5 px-3 font-medium">Checksum</th>
                      <th className="py-2.5 px-6 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E5DFD5]">
                    {attachments.map((att) => (
                      <tr key={att.id} className="hover:bg-[#FBF9F5]">
                        <td className="py-3 px-6">
                          <p className="font-medium text-[#1C1917]">{att.title}</p>
                          <p className="text-xs font-mono text-[#6E655B]">{att.originalFilename}</p>
                        </td>
                        <td className="py-3 px-3 text-xs capitalize text-[#4A443D]">{att.pillar}</td>
                        <td className="py-3 px-3 text-xs text-[#4A443D]">{att.visibilityTier.replace('_', ' ')}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-xs text-[#4A443D]">
                          {formatBytes(att.sizeBytes)}
                        </td>
                        <td className="py-3 px-3 font-mono text-[11px] text-[#6E655B]">
                          {att.sha256Checksum.slice(0, 12)}…
                        </td>
                        <td className="py-3 px-6 text-right whitespace-nowrap space-x-3">
                          <button
                            type="button"
                            onClick={() => handleDownloadAttachment(att)}
                            aria-label={`Download ${att.title}`}
                            className="text-[#1E3A8A] hover:underline text-xs inline-flex items-center gap-1"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Download
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteAttachment(att.id)}
                            aria-label={`Delete ${att.title}`}
                            className="text-[#6E655B] hover:text-[#991B1B]"
                          >
                            <Trash2 className="w-3.5 h-3.5 inline" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
