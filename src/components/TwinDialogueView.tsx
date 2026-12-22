import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Plus, Send, Trash2 } from 'lucide-react';
import { auth, authFetch } from '../lib/firebase.ts';
import type { CitationItem, TwinConversation, TwinMessage } from '../types.ts';

export function TwinDialogueView({
  onToast,
  onDataChanged,
}: {
  onToast: (tone: 'success' | 'error' | 'info', message: string) => void;
  onDataChanged: () => void;
}) {
  const [conversations, setConversations] = useState<TwinConversation[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [messages, setMessages] = useState<TwinMessage[]>([]);
  const [loadingThreads, setLoadingThreads] = useState(true);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [streaming, setStreaming] = useState(false);
  const [streamDraft, setStreamDraft] = useState('');
  const [streamCitations, setStreamCitations] = useState<CitationItem[]>([]);
  const [streamError, setStreamError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const loadConversations = async (selectFirst = true) => {
    setLoadingThreads(true);
    try {
      const res = await authFetch('/api/twin/conversations');
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not load dialogues.');
      const list: TwinConversation[] = data.conversations ?? [];
      setConversations(list);
      if (selectFirst && list.length > 0 && activeId === null) {
        setActiveId(list[0].id);
      }
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to load conversations.');
    } finally {
      setLoadingThreads(false);
    }
  };

  useEffect(() => {
    void loadConversations(true);
  }, []);

  useEffect(() => {
    if (activeId === null) {
      setMessages([]);
      return;
    }
    const loadMessages = async () => {
      setLoadingMessages(true);
      setStreamError(null);
      try {
        const res = await authFetch(`/api/twin/conversations/${activeId}/messages`);
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Could not load messages.');
        setMessages(data.messages ?? []);
      } catch (err) {
        setStreamError(err instanceof Error ? err.message : 'Failed to load messages.');
      } finally {
        setLoadingMessages(false);
      }
    };
    void loadMessages();
  }, [activeId]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamDraft]);

  const createConversation = async (): Promise<number | null> => {
    try {
      const res = await authFetch('/api/twin/conversations', {
        method: 'POST',
        body: JSON.stringify({ title: 'New Reflection Dialogue' }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not start dialogue.');
      const created: TwinConversation = data.conversation;
      setConversations((prev) => [created, ...prev]);
      setActiveId(created.id);
      setMessages([]);
      onDataChanged();
      return created.id;
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Failed to start conversation.');
      return null;
    }
  };

  const handleDeleteConversation = async (id: number) => {
    try {
      const res = await authFetch(`/api/twin/conversations/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Could not delete conversation.');
      setConversations((prev) => {
        const next = prev.filter((c) => c.id !== id);
        if (activeId === id) setActiveId(next[0]?.id ?? null);
        return next;
      });
      onDataChanged();
      onToast('info', 'Dialogue deleted.');
    } catch (err) {
      onToast('error', err instanceof Error ? err.message : 'Could not delete conversation.');
    }
  };

  const handleSend = async (e: FormEvent) => {
    e.preventDefault();
    const text = prompt.trim();
    if (!text || streaming) return;

    let convId = activeId;
    if (convId === null) {
      convId = await createConversation();
      if (convId === null) return;
    }

    setPrompt('');
    setStreamError(null);
    setStreaming(true);
    setStreamDraft('');
    setStreamCitations([]);

    const tempUserMsg: TwinMessage = {
      id: -Date.now(),
      conversationId: convId,
      role: 'user',
      content: text,
      citationsJson: [],
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUserMsg]);

    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Please sign in to talk with your AI Twin.');
      const token = await user.getIdToken();

      const res = await fetch(`/api/twin/conversations/${convId}/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ prompt: text }),
      });

      const contentType = res.headers.get('content-type') || '';
      if (!res.ok || !contentType.includes('text/event-stream')) {
        const data = await res.json().catch(() => ({ error: 'Unable to reach AI Twin service.' }));
        throw new Error(data.error || 'AI Twin request failed.');
      }

      const reader = res.body?.getReader();
      if (!reader) throw new Error('Streaming connection unavailable.');

      const decoder = new TextDecoder();
      let buffer = '';
      let accumulated = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const chunks = buffer.split('\n\n');
        buffer = chunks.pop() ?? '';

        for (const chunk of chunks) {
          const line = chunk
            .split('\n')
            .find((l) => l.startsWith('data: '));
          if (!line) continue;
          const payload = JSON.parse(line.slice(6));

          if (payload.type === 'citations') {
            setStreamCitations(payload.citations ?? []);
            if (payload.title) {
              setConversations((prev) =>
                prev.map((c) => (c.id === convId ? { ...c, title: payload.title } : c)),
              );
            }
          } else if (payload.type === 'delta') {
            accumulated += payload.text;
            setStreamDraft(accumulated);
          } else if (payload.type === 'error') {
            throw new Error(payload.error || 'AI Twin encountered an upstream error.');
          } else if (payload.type === 'done' && payload.message) {
            setMessages((prev) => [...prev, payload.message]);
            setStreamDraft('');
            setStreamCitations([]);
          }
        }
      }
      onDataChanged();
    } catch (err) {
      setStreamError(err instanceof Error ? err.message : 'Unable to complete Twin reply.');
      setStreamDraft('');
    } finally {
      setStreaming(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#E5DFD5]">
        <div>
          <p className="text-xs font-mono text-[#1E3A8A] mb-1.5">
            07 · Personal AI & Twin · Live Server-Side Dialogue
          </p>
          <h1 className="font-display text-3xl font-medium text-[#1C1917]">
            Twin Dialogue Studio
          </h1>
          <p className="text-sm text-[#4A443D] mt-1.5 max-w-2xl leading-relaxed">
            Every reply is generated server-side and grounded solely in your persona charter, memories flagged AI-eligible, and opted-in biometric averages.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void createConversation()}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          New Dialogue
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 border border-[#E5DFD5] bg-white rounded-md overflow-hidden min-h-[560px]">
        {/* Thread Sidebar */}
        <aside className="lg:col-span-3 border-b lg:border-b-0 lg:border-r border-[#E5DFD5] bg-[#FBF9F5] flex flex-col">
          <div className="px-4 py-3 border-b border-[#E5DFD5] text-xs font-medium text-[#6E655B]">
            Saved Dialogues
          </div>
          {loadingThreads ? (
            <div className="p-4 space-y-2 animate-pulse">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-9 bg-[#EBE6DF] rounded" />
              ))}
            </div>
          ) : conversations.length === 0 ? (
            <p className="p-4 text-xs text-[#6E655B] leading-relaxed">
              Start a new dialogue to begin a persistent multi-turn session with your Twin.
            </p>
          ) : (
            <ul className="divide-y divide-[#E5DFD5] overflow-y-auto max-h-60 lg:max-h-[500px] arks-scroll">
              {conversations.map((conv) => (
                <li
                  key={conv.id}
                  className={`flex items-center justify-between gap-2 px-4 py-3 text-xs transition-colors ${
                    conv.id === activeId ? 'bg-white text-[#1C1917] font-medium' : 'text-[#4A443D] hover:bg-[#F3EFE8]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setActiveId(conv.id)}
                    className="flex-1 text-left truncate"
                  >
                    {conv.title}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteConversation(conv.id)}
                    aria-label={`Delete dialogue ${conv.title}`}
                    className="text-[#6E655B] hover:text-[#991B1B] shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>

        {/* Active Conversation Pane */}
        <section className="lg:col-span-9 flex flex-col bg-white">
          <div className="flex-1 overflow-y-auto p-6 space-y-5 max-h-[460px] arks-scroll">
            {loadingMessages ? (
              <div className="space-y-3 animate-pulse">
                <div className="h-14 bg-[#F3EFE8] rounded-md w-2/3" />
                <div className="h-20 bg-[#F3EFE8] rounded-md w-5/6" />
              </div>
            ) : messages.length === 0 && !streamDraft ? (
              <div className="h-full flex flex-col items-center justify-center text-center py-14 px-4">
                <h2 className="font-display text-xl text-[#1C1917] mb-2">
                  Reflect with your grounded archive
                </h2>
                <p className="text-sm text-[#6E655B] max-w-md mb-6 leading-relaxed">
                  Ask how a decision aligns with your stated values, revisit archived memories, or review recent energy and sleep patterns.
                </p>
                <div className="flex flex-wrap justify-center gap-2 max-w-lg">
                  {[
                    'Summarize the core principles I have recorded so far.',
                    'What patterns appear in my recent biometric check-ins?',
                    'Help me frame a tough decision using my stated values.',
                  ].map((sample) => (
                    <button
                      key={sample}
                      type="button"
                      onClick={() => setPrompt(sample)}
                      className="text-xs text-[#4A443D] border border-[#D6CEBE] bg-[#FBF9F5] hover:bg-[#F3EFE8] px-3 py-1.5 rounded-md transition-colors text-left"
                    >
                      {sample}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              <>
                {messages.map((msg) => (
                  <div
                    key={msg.id}
                    className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                  >
                    <div
                      className={`max-w-[85%] rounded-md px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                        msg.role === 'user'
                          ? 'bg-[#1E3A8A] text-white'
                          : 'bg-[#FBF9F5] border border-[#E5DFD5] text-[#1C1917]'
                      }`}
                    >
                      {msg.content}
                    </div>
                    {msg.role === 'assistant' && msg.citationsJson?.length > 0 && (
                      <div className="mt-2 max-w-[85%] text-[11px] text-[#6E655B] flex flex-wrap gap-x-2 gap-y-1">
                        <span className="font-mono text-[#1E3A8A]">Sources:</span>
                        {msg.citationsJson.map((c, idx) => (
                          <span key={`${c.sourceType}-${c.sourceId}-${idx}`} title={c.excerpt}>
                            {c.label}
                            {idx < msg.citationsJson.length - 1 ? ' ·' : ''}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                ))}

                {streaming && (
                  <div className="flex flex-col items-start">
                    <div className="max-w-[85%] rounded-md px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap bg-[#FBF9F5] border border-[#E5DFD5] text-[#1C1917]">
                      {streamDraft || 'Reading consented vault context...'}
                    </div>
                    {streamCitations.length > 0 && (
                      <p className="mt-2 text-[11px] font-mono text-[#6E655B]">
                        Consulting: {streamCitations.map((c) => c.label).join(' · ')}
                      </p>
                    )}
                  </div>
                )}
              </>
            )}

            {streamError && (
              <div className="border border-[#D9A7A7] bg-[#F9EFEF] text-[#7F1D1D] text-xs px-4 py-3 rounded-md">
                {streamError}
              </div>
            )}
            <div ref={endRef} />
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSend} className="p-4 border-t border-[#E5DFD5] bg-[#FBF9F5] flex items-end gap-3">
            <textarea
              rows={2}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  void handleSend(e);
                }
              }}
              placeholder="Ask your Twin a question or reflect aloud... (Shift+Enter for new line)"
              className="flex-1 px-3.5 py-2.5 text-sm bg-white border border-[#D6CEBE] rounded-md resize-none"
            />
            <button
              type="submit"
              disabled={streaming || !prompt.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-medium text-white bg-[#1E3A8A] hover:bg-[#172E6E] rounded-md disabled:opacity-50 whitespace-nowrap"
            >
              <Send className="w-3.5 h-3.5" />
              {streaming ? 'Thinking...' : 'Send'}
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
