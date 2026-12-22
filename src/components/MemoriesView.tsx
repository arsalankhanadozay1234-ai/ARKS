import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Plus, Search, Trash2 } from 'lucide-react';
import { authFetch } from '../lib/firebase.ts';
import type { MemoryItem } from '../types.ts';

const CATEGORIES: Array<{ value: MemoryItem['category']; label: string }> = [
  { value: 'lesson', label: 'Lesson' },
  { value: 'anecdote', label: 'Anecdote' },
  { value: 'value', label: 'Value' },
  { value: 'relationship', label: 'Relationship' },
  { value: 'milestone', label: 'Milestone' },
  { value: 'principle', label: 'Principle' },
];

export function MemoriesView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<MemoryItem['category']>('lesson');
  const [memoryDate, setMemoryDate] = useState('');
  const [content, setContent] = useState('');
  const [peopleInput, setPeopleInput] = useState('');
  const [topicsInput, setTopicsInput] = useState('');
  const [allowAiContext, setAllowAiContext] = useState(true);

  const loadMemories = async () => {
    setLoading(true);
    try {
      const res = await authFetch('/api/twin/memories');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load memories.');
      setMemories(data.memories ?? []);
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load memories.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void loadMemories();
  }, []);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (!q) return true;
      const haystack = `${m.title} ${m.content} ${m.peopleTags.join(' ')} ${m.topicTags.join(' ')}`.toLowerCase();
      return haystack.includes(q);
    });
  }, [memories, categoryFilter, searchQuery]);

  const parseTags = (raw: string) =>
    raw
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .slice(0, 20);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      const res = await authFetch('/api/twin/memories', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          category,
          memoryDate: memoryDate || null,
          content: content.trim(),
          peopleTags: parseTags(peopleInput),
          topicTags: parseTags(topicsInput),
          visibilityTier: allowAiContext ? 'ai_eligible' : 'private',
          allowAiContext,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not save memory.');
      setMemories((prev) => [data.memory, ...prev]);
      setTitle('');
      setMemoryDate('');
      setContent('');
      setPeopleInput('');
      setTopicsInput('');
      setAllowAiContext(true);
      setShowForm(false);
      onDataChanged();
      onToast('success', 'Memory archived and encrypted in your vault.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not save memory.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAi = async (mem: MemoryItem) => {
    const next = !mem.allowAiContext;
    setMemories((prev) => prev.map((m) => (m.id === mem.id ? { ...m, allowAiContext: next } : m)));
    try {
      const res = await authFetch(`/api/twin/memories/${mem.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          allowAiContext: next,
          visibilityTier: next ? 'ai_eligible' : 'private',
        }),
      });
      if (!res.ok) throw new Error('Could not update AI context setting.');
      onDataChanged();
    } catch (err) {
      setMemories((prev) => prev.map((m) => (m.id === mem.id ? { ...m, allowAiContext: !next } : m)));
      onToast('error', err instanceof Error ? err.message : 'Failed to update consent.');
    }
  };

  const handleDelete = async (id: number) => {
    try {
      const res = await authFetch(`/api/twin/memories/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete memory.');
      setMemories((prev) => prev.filter((m) => m.id !== id));
      onDataChanged();
      onToast('info', 'Memory deleted from archive.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not delete memory.');
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#1E3A8A] mb-1.5">
            06 · Personal AI & Twin · Memory Graph
          </p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">
            Living Memory Graph
          </h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Store stories, turning points, people, and hard-won lessons with server-side encryption. Memories marked AI-eligible are retrieved and cited by your Twin during conversation.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          {showForm ? 'Close Form' : 'Add Memory'}
        </button>
      </div>

      {showForm && (
        <form onSubmit={handleSubmit} className="border border-[#D6CEBE] bg-white rounded-md p-6 space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-1">
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Title</label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="What this memory captures"
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Category</label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as MemoryItem['category'])}
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              >
                {CATEGORIES.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Approximate date (optional)</label>
              <input
                type="date"
                value={memoryDate}
                onChange={(e) => setMemoryDate(e.target.value)}
                className="w-full px-3 py-2 text-sm font-mono bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#4A443D] mb-1">Memory prose (encrypted at rest)</label>
            <textarea
              required
              rows={4}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Write the story, lesson, or context in your own voice..."
              className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">People (comma-separated)</label>
              <input
                type="text"
                value={peopleInput}
                onChange={(e) => setPeopleInput(e.target.value)}
                placeholder="Ananya, Mentor Rao"
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-[#4A443D] mb-1">Topics (comma-separated)</label>
              <input
                type="text"
                value={topicsInput}
                onChange={(e) => setTopicsInput(e.target.value)}
                placeholder="patience, career, family"
                className="w-full px-3 py-2 text-sm bg-[#FBF9F5] border border-[#D6CEBE] rounded-md"
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <label className="inline-flex items-center gap-2 text-xs text-[#4A443D] cursor-pointer">
              <input
                type="checkbox"
                checked={allowAiContext}
                onChange={(e) => setAllowAiContext(e.target.checked)}
                className="accent-[#1E3A8A]"
              />
              Allow my AI Twin to cite this memory
            </label>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setShowForm(false)}
                className="px-4 py-2 text-xs text-[#4A443D] hover:bg-[#F3EFE8] rounded-md"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={submitting}
                className="px-5 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-md disabled:opacity-60"
              >
                {submitting ? 'Archiving...' : 'Save Memory'}
              </button>
            </div>
          </div>
        </form>
      )}

      {/* Search & Category Segmented Filter */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-1 p-1 bg-[#F3EFE8] rounded-md w-fit">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-3 py-1 text-xs rounded transition-colors ${
              categoryFilter === 'all' ? 'bg-white text-[#1C1917] font-medium shadow-xs' : 'text-[#6E655B] hover:text-[#1C1917]'
            }`}
          >
            All
          </button>
          {CATEGORIES.map((c) => (
            <button
              key={c.value}
              type="button"
              onClick={() => setCategoryFilter(c.value)}
              className={`px-3 py-1 text-xs rounded transition-colors ${
                categoryFilter === c.value ? 'bg-white text-[#1C1917] font-medium shadow-xs' : 'text-[#6E655B] hover:text-[#1C1917]'
              }`}
            >
              {c.label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-72">
          <Search className="w-4 h-4 text-[#6E655B] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search memories, people, topics..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-[#D6CEBE] rounded-md"
          />
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 animate-pulse">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-36 bg-[#EBE6DF]/70 rounded-md" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="border border-dashed border-[#D6CEBE] bg-white rounded-md py-14 px-6 text-center">
          <p className="text-sm text-[#4A443D] mb-4">
            {memories.length === 0
              ? 'No memories archived yet. Start with one lesson, anecdote, or core principle you want your Twin to remember.'
              : 'No memories match the active filter or search term.'}
          </p>
          {memories.length === 0 && (
            <button
              type="button"
              onClick={() => setShowForm(true)}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] rounded-md"
            >
              Archive First Memory
            </button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filtered.map((mem) => (
            <article key={mem.id} className="border border-[#E5DFD5] bg-white rounded-md p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-[#6E655B] mb-2">
                  <span>
                    <span className="capitalize text-[#1E3A8A] font-medium">{mem.category}</span>
                    {mem.memoryDate ? ` · ${mem.memoryDate}` : ''}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleDelete(mem.id)}
                    aria-label={`Delete memory ${mem.title}`}
                    className="text-[#6E655B] hover:text-[#991B1B] transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
                <h2 className="font-display text-lg font-medium text-[#1C1917] mb-2">{mem.title}</h2>
                <p className="text-sm text-[#4A443D] leading-relaxed whitespace-pre-wrap line-clamp-4">
                  {mem.content}
                </p>
              </div>

              <div className="pt-3 border-t border-[#E5DFD5] flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-[#6E655B] truncate max-w-[65%]">
                  {[
                    ...mem.peopleTags,
                    ...mem.topicTags.map((t) => `#${t}`),
                  ].join(' · ') || 'No tags'}
                </div>
                <button
                  type="button"
                  onClick={() => handleToggleAi(mem)}
                  className={`font-mono underline-offset-2 hover:underline shrink-0 ${
                    mem.allowAiContext ? 'text-[#1E3A8A]' : 'text-[#6E655B]'
                  }`}
                >
                  {mem.allowAiContext ? 'AI Context On' : 'Private Only'}
                </button>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
