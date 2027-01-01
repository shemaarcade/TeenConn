import React, { useEffect, useRef, useState } from 'react';
import { Bot, Send, Trash2, Sparkles, ExternalLink, Globe, Image as ImageIcon, Mic, MicOff, History, X, AlertCircle, RotateCcw } from 'lucide-react';
import { apiFetch } from '../lib/api';
import { useApp } from '../contexts/AppContext';
import { safeUrl } from '../lib/utils';
import type { AiChatMessage } from '../types';

interface ThreadSummary {
  id: string;
  title: string;
  mode: string;
  messages: AiChatMessage[];
  updatedAt: string;
}

const MODES = [
  { id: 'general', label: 'General' },
  { id: 'study', label: 'Study Help' },
  { id: 'caption', label: 'Captions' },
  { id: 'creative', label: 'Creative' },
  { id: 'translate', label: 'Translate' },
] as const;

export function AskVoxPage() {
  const { showToast, setVoxPending } = useApp();
  const [mode, setMode] = useState<'general' | 'study' | 'caption' | 'creative' | 'translate'>('general');
  const [threads, setThreads] = useState<ThreadSummary[]>([]);
  const [activeThreadId, setActiveThreadId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<AiChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [listening, setListening] = useState(false);
  const [lastError, setLastError] = useState<{ prompt: string; message: string } | null>(null);
  const recognitionRef = useRef<any>(null);

  const loadThreads = () => {
    apiFetch<{ threads: ThreadSummary[] }>('/api/ai-threads')
      .then((res) => setThreads(res.threads || []))
      .catch(() => {});
  };

  useEffect(() => {
    loadThreads();
    return () => {
      try {
        recognitionRef.current?.stop?.();
      } catch {
        // ignore
      }
    };
  }, []);

  const toggleVoiceInput = () => {
    const SpeechRec = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRec) {
      showToast('Voice recognition is not supported on this browser.', 'info');
      return;
    }
    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
      return;
    }
    try {
      const rec = new SpeechRec();
      rec.lang = 'en-US';
      rec.interimResults = true;
      rec.continuous = false;
      const base = input ? `${input} ` : '';
      rec.onresult = (event: any) => {
        let transcript = '';
        for (let i = 0; i < event.results.length; i++) {
          transcript += event.results[i][0].transcript;
        }
        setInput(base + transcript);
      };
      rec.onerror = () => {
        setListening(false);
        showToast('Could not capture voice. Check microphone permission.', 'error');
      };
      rec.onend = () => {
        setListening(false);
      };
      recognitionRef.current = rec;
      setListening(true);
      rec.start();
    } catch {
      setListening(false);
      showToast('Could not start voice input.', 'error');
    }
  };

  const sendPrompt = async (promptText: string) => {
    if (!promptText.trim() || sending) return;
    if (listening) {
      recognitionRef.current?.stop?.();
      setListening(false);
    }
    const text = promptText.trim();
    const userMsg: AiChatMessage = { role: 'user', text, ts: new Date().toISOString() };
    setLastError(null);
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setSending(true);
    setVoxPending(true);
    try {
      const res = await apiFetch<{
        reply: string;
        threadId?: string;
        sources?: Array<{ title: string; url: string }>;
        images?: Array<{ title: string; url: string; sourceUrl?: string }>;
      }>('/api/ask-vox', {
        method: 'POST',
        body: JSON.stringify({
          message: text,
          threadId: activeThreadId,
          mode,
          history: messages.slice(-10).map((m) => ({ role: m.role, text: m.text })),
        }),
      });
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          sources: res.sources || [],
          images: res.images || [],
          ts: new Date().toISOString(),
        },
      ]);
      if (res.threadId) setActiveThreadId(res.threadId);
      loadThreads();
    } catch (err: any) {
      const errMsg = err?.message || 'Ask Vox is temporarily unavailable. Please try again in a moment.';
      setLastError({ prompt: text, message: errMsg });
      showToast(errMsg, 'error');
    } finally {
      setSending(false);
      setVoxPending(false);
    }
  };

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendPrompt(input);
  };

  const deleteThread = async (id: string) => {
    try {
      await apiFetch(`/api/ai-threads/${id}`, { method: 'DELETE' });
      setThreads((prev) => prev.filter((t) => t.id !== id));
      if (activeThreadId === id) {
        setActiveThreadId(undefined);
        setMessages([]);
      }
    } catch {
      // ignore
    }
  };

  return (
    <div className="max-w-4xl mx-auto space-y-5 relative">
      <div className="relative tc-card overflow-hidden p-5">
        <img
          src="/src/assets/images/tc_ask_vox_prism_1798472117762.jpg"
          alt=""
          className="absolute inset-0 w-full h-full object-cover opacity-20 pointer-events-none"
        />
        <div className="relative z-10 flex items-center justify-between gap-4 flex-wrap">
          <div>
            <div className="flex items-center gap-2 text-[var(--tc-accent)] text-xs font-bold uppercase tracking-wider mb-1">
              <Bot className="w-4 h-4" /> AI Assistant
            </div>
            <h1 className="font-display text-2xl font-extrabold">Ask Vox</h1>
            <p className="text-xs text-[var(--tc-muted)]">Voice or text questions with live web search, sources, and images.</p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-xs font-bold"
              title="Chat history"
            >
              <History className="w-4 h-4 text-[var(--tc-accent)]" />
              <span>History ({threads.length})</span>
            </button>
            <button
              type="button"
              onClick={() => {
                setActiveThreadId(undefined);
                setMessages([]);
              }}
              className="tc-btn-primary px-3 py-1.5 text-xs font-bold flex items-center gap-1.5"
            >
              <Sparkles className="w-3.5 h-3.5" /> New
            </button>
          </div>
        </div>

        <div className="relative z-10 flex flex-wrap gap-1.5 mt-3">
          {MODES.map((m) => (
            <button
              key={m.id}
              onClick={() => setMode(m.id)}
              className={`px-3 py-1 rounded-full text-[11px] font-bold ${
                mode === m.id
                  ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)]'
                  : 'bg-[var(--tc-surface-muted)] text-[var(--tc-muted)]'
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Chat Area */}
      <div className="tc-card flex flex-col min-h-[460px]">
        <div className="flex-1 overflow-y-auto p-4 space-y-3 max-h-[460px]">
          {messages.length === 0 ? (
            <div className="text-center py-14 text-xs text-[var(--tc-muted)] space-y-2">
              <Bot className="w-10 h-10 mx-auto text-[var(--tc-accent)]" />
              <p className="font-semibold text-[var(--tc-ink)]">Ask Vox anything by typing or using your voice</p>
              <p>You can even switch pages while Vox searches — we&apos;ll keep a live pill on screen.</p>
            </div>
          ) : (
            messages.map((m, i) => (
              <div key={i} className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'} gap-2`}>
                <div
                  className={`max-w-[86%] rounded-2xl px-4 py-2.5 text-xs whitespace-pre-wrap leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] font-medium'
                      : 'bg-[var(--tc-surface-muted)] text-[var(--tc-ink)] border border-[var(--tc-border)]'
                  }`}
                >
                  {m.text}
                </div>

                {m.role === 'assistant' && m.images && m.images.length > 0 && (
                  <div className="max-w-[86%] space-y-1.5">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)] px-1">
                      <ImageIcon className="w-3 h-3 text-[var(--tc-accent)]" /> Visual Results
                    </div>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {m.images.map((img, idx) => {
                        const imgSrc = safeUrl(img.url);
                        const linkHref = safeUrl(img.sourceUrl || img.url);
                        if (!imgSrc) return null;
                        return (
                          <a
                            key={idx}
                            href={linkHref || '#'}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="group relative rounded-xl overflow-hidden border border-[var(--tc-border)] hover:border-[var(--tc-accent)] aspect-[4/3] bg-black/40 block transition"
                            title={img.title}
                          >
                            <img
                              src={imgSrc}
                              alt={img.title || 'Web image'}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                              loading="lazy"
                            />
                            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-1.5">
                              <p className="text-[10px] text-white/95 line-clamp-1 font-medium">{img.title}</p>
                            </div>
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}

                {m.role === 'assistant' && m.sources && m.sources.length > 0 && (
                  <div className="max-w-[86%] space-y-1">
                    <div className="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[var(--tc-muted)] px-1">
                      <Globe className="w-3 h-3 text-[var(--tc-accent)]" /> Web Sources
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {m.sources.map((src, idx) => {
                        const href = safeUrl(src.url);
                        if (!href) return null;
                        return (
                          <a
                            key={idx}
                            href={href}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-xl bg-[var(--tc-surface)] border border-[var(--tc-border)] hover:border-[var(--tc-accent)] text-[10px] font-semibold text-[var(--tc-ink)] hover:text-[var(--tc-accent)] transition max-w-[220px]"
                          >
                            <span className="truncate">{src.title || href}</span>
                            <ExternalLink className="w-2.5 h-2.5 shrink-0 opacity-70" />
                          </a>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ))
          )}
          {sending && (
            <div className="flex items-center gap-2 text-xs text-[var(--tc-accent)] animate-pulse px-1">
              <Globe className="w-3.5 h-3.5" /> Searching web &amp; preparing answer...
            </div>
          )}
          {lastError && !sending && (
            <div className="max-w-[90%] rounded-2xl border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-300 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-400" />
                <div className="space-y-1">
                  <div className="font-bold text-red-200">Ask Vox could not reply</div>
                  <p className="leading-relaxed">{lastError.message}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => void sendPrompt(lastError.prompt)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-500/20 hover:bg-red-500/30 text-red-100 font-bold transition"
              >
                <RotateCcw className="w-3.5 h-3.5" /> Retry question
              </button>
            </div>
          )}
        </div>

        <form onSubmit={handleSend} className="p-3 border-t border-[var(--tc-border)] flex items-center gap-2">
          <button
            type="button"
            onClick={toggleVoiceInput}
            className={`p-2.5 rounded-xl border transition shrink-0 ${
              listening
                ? 'border-red-500 bg-red-500/20 text-red-400 animate-pulse'
                : 'border-[var(--tc-border)] bg-[var(--tc-surface-muted)] text-[var(--tc-muted)] hover:text-[var(--tc-accent)]'
            }`}
            title={listening ? 'Stop listening' : 'Speak your question'}
            aria-label={listening ? 'Stop voice input' : 'Start voice input'}
          >
            {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={listening ? 'Listening... speak now' : 'Ask Vox anything...'}
            className="tc-input flex-1 px-3.5 py-2.5 text-xs"
          />
          <button type="submit" disabled={sending || !input.trim()} className="tc-btn-primary px-4 py-2.5 text-xs font-bold disabled:opacity-50">
            <Send className="w-4 h-4" />
          </button>
        </form>
      </div>

      {/* History Drawer */}
      {historyOpen && (
        <div
          className="fixed inset-0 z-[90] bg-black/70 backdrop-blur-sm flex justify-end"
          onClick={() => setHistoryOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-xs h-full bg-[var(--tc-surface)] border-l border-[var(--tc-border)] flex flex-col shadow-2xl"
          >
            <div className="flex items-center justify-between px-4 py-3.5 border-b border-[var(--tc-border)]">
              <div className="flex items-center gap-2 font-display font-bold text-sm">
                <History className="w-4 h-4 text-[var(--tc-accent)]" /> Vox History
              </div>
              <button
                type="button"
                onClick={() => setHistoryOpen(false)}
                className="p-1.5 rounded-lg hover:bg-[var(--tc-surface-muted)]"
                aria-label="Close history"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-3 space-y-1.5">
              {threads.length === 0 ? (
                <p className="text-center text-xs text-[var(--tc-muted)] py-10">No saved conversations yet.</p>
              ) : (
                threads.map((t) => (
                  <div
                    key={t.id}
                    className={`flex items-center justify-between gap-2 px-3 py-2.5 rounded-xl text-xs ${
                      activeThreadId === t.id
                        ? 'bg-[var(--tc-accent-soft)] text-[var(--tc-accent)] font-bold'
                        : 'hover:bg-[var(--tc-surface-muted)]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        setActiveThreadId(t.id);
                        setMessages(t.messages || []);
                        setHistoryOpen(false);
                      }}
                      className="flex-1 text-left truncate"
                    >
                      {t.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteThread(t.id)}
                      className="text-[var(--tc-muted)] hover:text-red-400"
                      aria-label="Delete thread"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
