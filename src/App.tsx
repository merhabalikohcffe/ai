import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Bot, User, Plus, Trash2, Copy, Check, Send, Loader2,
  Sun, Moon, PanelLeftClose, PanelLeftOpen, Sparkles, Cpu, Settings2,
  TerminalSquare, Globe, Search, X, ChevronRight, Wrench,
} from 'lucide-react';
import Markdown from '@/components/Markdown';
import { supabase } from '@/lib/supabase';
import { getDeviceSpec, deviceSummary, DeviceSpec } from '@/lib/device';
import { askAI, ChatMessage as AiChatMessage, EngineResult, ToolCall } from '@/lib/aiEngine';
import { runTerminalCommand, TERMINAL_SUGGESTIONS } from '@/lib/terminal';

interface ChatSession {
  id: string;
  title: string;
  created_at: string;
}

interface UiMessage {
  role: 'user' | 'assistant';
  content: string;
  engine?: string;
  isError?: boolean;
  toolCalls?: ToolCall[];
}

interface TermLine {
  cmd?: string;
  text: string;
}

export default function App() {
  const [spec, setSpec] = useState<DeviceSpec | null>(null);
  const [sessions, setSessions] = useState<ChatSession[]>([]);
  const [activeSession, setActiveSession] = useState<string | null>(null);
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [input, setInput] = useState('');
  const [thinking, setThinking] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [copiedIdx, setCopiedIdx] = useState<number | null>(null);
  const [dark, setDark] = useState(() => localStorage.getItem('nora-theme') === 'dark');
  const [sidebarOpen, setSidebarOpen] = useState(() => window.innerWidth >= 768);
  const [termOpen, setTermOpen] = useState(false);
  const [termLines, setTermLines] = useState<TermLine[]>([
    { text: 'NORA korumalı terminali. Komutlar için: help' },
  ]);
  const [termInput, setTermInput] = useState('');
  const [activity, setActivity] = useState<string | null>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const termEndRef = useRef<HTMLDivElement>(null);
  const termInputRef = useRef<HTMLInputElement>(null);

  const specRef = useRef<DeviceSpec | null>(null);
  const summaryRef = useRef<string>('');

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    localStorage.setItem('nora-theme', dark ? 'dark' : 'light');
  }, [dark]);

  useEffect(() => {
    getDeviceSpec().then((s) => {
      setSpec(s);
      specRef.current = s;
      summaryRef.current = deviceSummary(s);
    });
  }, []);

  const loadSessions = useCallback(async () => {
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('id, title, created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error && data) setSessions(data as ChatSession[]);
    setHistoryLoading(false);
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  const loadMessages = useCallback(async (sessionId: string) => {
    const { data, error } = await supabase
      .from('chat_messages')
      .select('role, content, meta, created_at')
      .eq('session_id', sessionId)
      .order('created_at', { ascending: true });
    if (!error && data) {
      setMessages(
        data.map((m) => ({
          role: m.role as 'user' | 'assistant',
          content: m.content,
          engine: (m.meta as { engine?: string; toolCalls?: ToolCall[] } | null)?.engine,
          toolCalls: (m.meta as { toolCalls?: ToolCall[] } | null)?.toolCalls ?? undefined,
        })),
      );
    } else {
      setMessages([]);
    }
  }, []);

  useEffect(() => {
    if (activeSession) loadMessages(activeSession);
    else setMessages([]);
  }, [activeSession, loadMessages]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

  useEffect(() => {
    termEndRef.current?.scrollIntoView({ block: 'end' });
  }, [termLines, termOpen]);

  const runTermCommand = useCallback(() => {
    const cmd = termInput.trim();
    if (!cmd) return;
    setTermInput('');
    if (cmd.toLowerCase() === 'clear') {
      setTermLines([]);
      return;
    }
    const { output } = runTerminalCommand(cmd, specRef.current, summaryRef.current);
    setTermLines((prev) => [...prev, { cmd, text: '' }, { text: output || '(çıktı yok)' }]);
  }, [termInput]);

  const handleTermKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      runTermCommand();
    }
  };

  const newChat = useCallback(() => {
    setActiveSession(null);
    setMessages([]);
    setInput('');
    if (window.innerWidth < 768) setSidebarOpen(false);
  }, []);

  const send = useCallback(async () => {
    const text = input.trim();
    if (!text || thinking) return;
    setInput('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';

    const userMsg: UiMessage = { role: 'user', content: text };
    setMessages((prev) => [...prev, userMsg]);
    setThinking(true);

    try {
      let sessionId = activeSession;

      if (!sessionId) {
        const title = text.split(/\s+/).slice(0, 6).join(' ');
        const { data, error } = await supabase
          .from('chat_sessions')
          .insert({
            title,
            client: specRef.current ? JSON.parse(JSON.stringify(specRef.current)) : null,
          })
          .select('id')
          .single();
        if (error) throw new Error('Sohbet kaydedilemedi: ' + error.message);
        sessionId = data.id;
        setActiveSession(sessionId);
        setSessions((prev) => [
          { id: sessionId!, title, created_at: new Date().toISOString() },
          ...prev,
        ]);
      }

      const { error: insertError } = await supabase
        .from('chat_messages')
        .insert({ session_id: sessionId, role: 'user', content: text });
      if (insertError) console.error('Mesaj kaydedilemedi', insertError);

      const historyForAi: AiChatMessage[] = messages.slice(-10).map((m) => ({
        role: m.role,
        content: m.content,
      }));

      const result: EngineResult = await askAI(
        text,
        historyForAi,
        specRef.current,
        summaryRef.current,
        (call) => {
          setActivity(
            call.tool === 'search'
              ? `İnternette arıyor: “${call.summary}”`
              : call.tool === 'read'
                ? `Sayfayı okuyor: ${call.summary}`
                : `Terminalde çalıştırıyor: ${call.summary}`,
          );
        },
      );
      setActivity(null);

      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: result.text, engine: result.engine, toolCalls: result.toolCalls },
      ]);
      await supabase.from('chat_messages').insert({
        session_id: sessionId,
        role: 'assistant',
        content: result.text,
        meta: { engine: result.engine, toolCalls: result.toolCalls ?? null },
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Bilinmeyen hata';
      setMessages((prev) => [
        ...prev,
        {
          role: 'assistant',
          content: `Bir sorun oluştu: ${msg}\n\nLütfen tekrar deneyin.`,
          isError: true,
        },
      ]);
    } finally {
      setThinking(false);
    }
  }, [input, thinking, activeSession, messages]);

  const deleteSession = useCallback(
    async (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      await supabase.from('chat_sessions').delete().eq('id', id);
      setSessions((prev) => prev.filter((s) => s.id !== id));
      if (activeSession === id) newChat();
    },
    [activeSession, newChat],
  );

  const copyMessage = useCallback((text: string, idx: number) => {
    navigator.clipboard.writeText(text).then(() => {
      setCopiedIdx(idx);
      setTimeout(() => setCopiedIdx(null), 1500);
    });
  }, []);

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  };

  const handleTextareaInput = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInput(e.target.value);
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 200) + 'px';
  };

  return (
    <div className="flex h-screen bg-white text-[#1f1f1f] dark:bg-[#212121] dark:text-[#ececec]">
      {/* Sidebar */}
      <aside
        className={`${
          sidebarOpen ? 'w-52' : 'w-0'
        } shrink-0 overflow-hidden border-r border-black/[0.08] bg-[#f9f9f9] transition-all duration-300 dark:border-white/10 dark:bg-[#171717]`}
      >
        <div className="flex h-full w-52 flex-col">
          <div className="flex items-center justify-between px-3 py-3">
            <div className="flex items-center gap-2">
              <div className="flex h-7 w-7 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600">
                <Sparkles className="h-4 w-4 text-white" />
              </div>
              <span className="text-[15px] font-semibold tracking-tight">NORA</span>
            </div>
            <button
              onClick={() => setSidebarOpen(false)}
              className="rounded-lg p-1.5 text-black/55 transition hover:bg-black/5 dark:text-white/70 dark:hover:bg-white/10"
              aria-label="Kenar çubuğunu kapat"
            >
              <PanelLeftClose className="h-[18px] w-[18px]" />
            </button>
          </div>

          <button
            onClick={newChat}
            className="mx-2 flex items-center gap-2 rounded-lg px-3 py-2.5 text-[13px] font-medium transition hover:bg-black/[0.06] dark:border-white/15 dark:hover:bg-white/[0.08]"
          >
            <Plus className="h-4 w-4" /> Yeni sohbet
          </button>

          <div className="mt-2 flex-1 space-y-0.5 overflow-y-auto px-2 pb-4">
            <p className="px-3 pb-1 pt-2 text-[11px] font-medium uppercase tracking-wide text-black/40 dark:text-white/40">Sohbetler</p>
            {historyLoading && (
              <div className="flex items-center gap-2 px-3 py-2 text-sm text-black/50 dark:text-white/50">
                <Loader2 className="h-4 w-4 animate-spin" /> Yükleniyor…
              </div>
            )}
            {!historyLoading && sessions.length === 0 && (
              <p className="px-3 py-2 text-sm text-black/40 dark:text-white/40">Henüz sohbet yok.</p>
            )}
            {sessions.map((s) => (
              <div
                key={s.id}
                onClick={() => {
                  setActiveSession(s.id);
                  if (window.innerWidth < 768) setSidebarOpen(false);
                }}
                className={`group flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
                  activeSession === s.id
                    ? 'bg-black/[0.07] font-medium dark:bg-white/10'
                    : 'text-black/75 hover:bg-black/5 dark:text-white/80 dark:hover:bg-white/[0.06]'
                }`}
              >
                <span className="truncate">{s.title}</span>
                <button
                  onClick={(e) => deleteSession(s.id, e)}
                  className="ml-2 rounded p-1 text-black/40 opacity-0 transition hover:bg-red-500/10 hover:text-red-500 group-hover:opacity-100 dark:text-white/40"
                  aria-label="Sohbeti sil"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>

          <div className="border-t border-black/[0.08] px-3 py-2 dark:border-white/10">
            <button
              onClick={() => setDark(!dark)}
              className="flex w-full items-center gap-2 rounded-lg px-2 py-2 text-[13px] text-black/60 transition hover:bg-black/[0.06] dark:text-white/60 dark:hover:bg-white/[0.08]"
              aria-label={dark ? 'Açık moda geç' : 'Karanlık moda geç'}
            >
              {dark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
              {dark ? 'Açık tema' : 'Koyu tema'}
            </button>
            {spec && (
              <div className="px-2 pb-2 pt-1 text-[11px] leading-relaxed text-black/45 dark:text-white/45">
                <div className="flex items-center gap-1.5">
                  <Settings2 className="h-3 w-3" /> {spec.deviceType} · {spec.os}
                </div>
                <span>{spec.browser}{spec.battery ? ` · Pil %${spec.battery.level}` : ''}</span>
              </div>
            )}
          </div>
        </div>
      </aside>

      {/* Main area */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Header */}
        <header className="flex h-12 items-center px-3">
          {!sidebarOpen && (
            <div className="flex items-center gap-1">
              <button
                onClick={() => setSidebarOpen(true)}
                className="rounded-lg p-2 text-black/60 transition hover:bg-black/5 dark:text-white/70 dark:hover:bg-white/10"
                aria-label="Kenar çubuğunu aç"
              >
                <PanelLeftOpen className="h-5 w-5" />
              </button>
              <button
                onClick={newChat}
                className="rounded-lg p-2 text-black/60 transition hover:bg-black/5 dark:text-white/70 dark:hover:bg-white/10"
                aria-label="Yeni sohbet"
              >
                <Plus className="h-5 w-5" />
              </button>
            </div>
          )}
          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => setTermOpen(!termOpen)}
              className={`flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[12px] font-medium transition ${
                termOpen
                  ? 'bg-[#1f1f1f] text-white dark:bg-white dark:text-[#1f1f1f]'
                  : 'border border-black/10 text-black/60 hover:bg-black/5 dark:border-white/15 dark:text-white/70 dark:hover:bg-white/10'
              }`}
              aria-label="Terminal panelini aç/kapat"
            >
              <TerminalSquare className="h-3.5 w-3.5" /> Terminal
            </button>
          </div>
        </header>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto max-w-3xl px-4 pb-6 pt-4 sm:max-w-4xl">
            {messages.length === 0 && (
              <div className="flex h-full flex-col items-center justify-center py-24 text-center">
                <div className="flex h-14 w-14 items-center justify-center rounded-full bg-gradient-to-br from-emerald-500 to-teal-600 shadow-lg shadow-emerald-500/20">
                  <Sparkles className="h-7 w-7 text-white" />
                </div>
                <h2 className="mt-6 text-2xl font-medium tracking-tight sm:text-3xl">Nereden başlayalım?</h2>
                <p className="mt-3 max-w-md text-sm text-black/55 dark:text-white/55">
                  Ben NORA. Sana yardımcı olmak için buradayım.
                </p>
                <div className="mt-8 grid w-full max-w-2xl grid-cols-1 gap-2.5 sm:grid-cols-2">
                  {[
                    'Merhaba, nasılsın?',
                    'Cihazımı tanıyor musun?',
                    'Bana bir şaka yap',
                    'Yapay zeka nedir? Merak ediyorum.',
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => setInput(q)}
                      className="rounded-2xl border border-black/[0.08] px-4 py-3 text-left text-sm text-black/70 transition hover:border-black/20 hover:bg-black/[0.03] dark:border-white/10 dark:text-white/70 dark:hover:border-white/25 dark:hover:bg-white/[0.04]"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, idx) => (
              <div key={idx} className="group mb-6">
                {m.role === 'user' ? (
                  <div className="flex justify-end">
                    <div className="max-w-[80%] whitespace-pre-wrap rounded-3xl bg-[#f4f4f4] px-5 py-2.5 text-[15px] leading-relaxed dark:bg-[#303030]">
                      {m.content}
                    </div>
                  </div>
                ) : (
                  <div className="flex gap-3">
                    <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10 bg-white dark:border-white/15 dark:bg-[#303030]">
                      <Bot className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                    </div>
                    <div className="min-w-0 flex-1">
                      {m.isError ? (
                        <div className="rounded-2xl border border-red-500/30 bg-red-500/[0.07] px-4 py-3 text-red-600 dark:text-red-400">
                          <Markdown text={m.content} />
                        </div>
                      ) : (
                        <Markdown text={m.content} />
                      )}
                      <div className="mt-1.5 flex items-center gap-3">
                        {m.engine && (
                          <span className="flex items-center gap-1 text-[11px] text-black/35 dark:text-white/35">
                            <Cpu className="h-3 w-3" /> {m.engine}
                          </span>
                        )}
                        {m.toolCalls && m.toolCalls.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1.5">
                            {m.toolCalls.map((tc, i) => (
                              <span
                                key={i}
                                className="flex max-w-[280px] items-center gap-1 truncate rounded-full bg-black/[0.05] px-2 py-0.5 text-[11px] text-black/50 dark:bg-white/[0.08] dark:text-white/50"
                                title={tc.summary}
                              >
                                {tc.tool === 'search' ? (
                                  <Search className="h-3 w-3 shrink-0" />
                                ) : tc.tool === 'read' ? (
                                  <Globe className="h-3 w-3 shrink-0" />
                                ) : (
                                  <TerminalSquare className="h-3 w-3 shrink-0" />
                                )}
                                <span className="truncate">
                                  {tc.tool === 'search' ? 'Arama' : tc.tool === 'read' ? 'Sayfa' : 'Terminal'}: {tc.summary}
                                </span>
                              </span>
                            ))}
                          </div>
                        )}
                        {!m.isError && (
                          <button
                            onClick={() => copyMessage(m.content, idx)}
                            className="rounded p-1 text-black/40 opacity-0 transition hover:bg-black/5 hover:text-black/70 group-hover:opacity-100 dark:text-white/40 dark:hover:bg-white/10 dark:hover:text-white/70"
                            aria-label="Kopyala"
                          >
                            {copiedIdx === idx ? <Check className="h-3.5 w-3.5 text-emerald-500" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            ))}

            {thinking && (
              <div className="mb-6 flex gap-3">
                <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-black/10 bg-white dark:border-white/15 dark:bg-[#303030]">
                  <Bot className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
                </div>
                <div className="flex flex-col gap-1.5 pt-2">
                  <div className="flex items-center gap-1">
                    <span className="h-2 w-2 animate-bounce rounded-full bg-black/30 [animation-delay:0ms] dark:bg-white/30" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-black/30 [animation-delay:150ms] dark:bg-white/30" />
                    <span className="h-2 w-2 animate-bounce rounded-full bg-black/30 [animation-delay:300ms] dark:bg-white/30" />
                  </div>
                  {activity && (
                    <span className="flex items-center gap-1.5 text-[12px] text-black/50 dark:text-white/50">
                      <Wrench className="h-3.5 w-3.5 animate-pulse" /> {activity}
                    </span>
                  )}
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Composer */}
        <div className="bg-gradient-to-t from-white via-white to-transparent px-4 pb-4 pt-2 dark:from-[#212121] dark:via-[#212121]">
          <div className="mx-auto max-w-3xl">
            <div className="flex items-end gap-2 rounded-[28px] border border-black/10 bg-[#f4f4f4] px-4 py-2.5 shadow-sm transition focus-within:border-black/20 dark:border-white/10 dark:bg-[#303030] dark:focus-within:border-white/25">
              <textarea
                ref={textareaRef}
                value={input}
                onChange={handleTextareaInput}
                onKeyDown={handleKey}
                rows={1}
                placeholder="NORA'ya sor"
                className="max-h-48 flex-1 resize-none bg-transparent py-2.5 text-[15px] placeholder-black/40 outline-none dark:placeholder-white/40"
              />
              <button
                onClick={send}
                disabled={!input.trim() || thinking}
                className="mb-1 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#1f1f1f] text-white transition hover:opacity-80 disabled:opacity-25 dark:bg-white dark:text-[#1f1f1f]"
                aria-label="Gönder"
              >
                {thinking ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
            <p className="mt-2 text-center text-[11px] text-black/35 dark:text-white/35">
              NORA hiçbir şey indirmeden çalışır · İnternette arayabilir · Cihazın otomatik tanınır
            </p>
          </div>
        </div>
      </main>

      {/* Terminal panel */}
      <aside
        className={`${
          termOpen ? 'w-80' : 'w-0'
        } shrink-0 overflow-hidden border-l border-black/[0.08] bg-[#0d1117] transition-all duration-300 dark:border-white/10`}
      >
        <div className="flex h-full w-80 flex-col">
          <div className="flex items-center justify-between border-b border-white/10 px-3 py-2">
            <div className="flex items-center gap-2 text-white/80">
              <TerminalSquare className="h-4 w-4" />
              <span className="text-[13px] font-medium">NORA Terminali</span>
              <span className="rounded-full bg-emerald-500/20 px-2 py-0.5 text-[10px] text-emerald-400">güvenli mod</span>
            </div>
            <button
              onClick={() => setTermOpen(false)}
              className="rounded p-1 text-white/50 transition hover:bg-white/10 hover:text-white/80"
              aria-label="Terminali kapat"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto p-3 font-mono text-[12px] leading-relaxed">
            {termLines.map((l, i) => (
              <div key={i} className="whitespace-pre-wrap break-words text-white/80">
                {l.cmd !== undefined ? (
                  <span className="text-emerald-400">
                    <ChevronRight className="mr-1 inline h-3 w-3" />
                    {l.cmd}
                  </span>
                ) : (
                  <span className="text-white/70">{l.text}</span>
                )}
              </div>
            ))}
            <div ref={termEndRef} />
          </div>

          <div className="border-t border-white/10 p-2">
            <div className="flex items-center gap-2 overflow-x-auto pb-1.5">
              {TERMINAL_SUGGESTIONS.map((s) => (
                <button
                  key={s}
                  onClick={() => {
                    setTermInput(s);
                    termInputRef.current?.focus();
                  }}
                  className="shrink-0 rounded-full border border-white/15 px-2 py-0.5 font-mono text-[11px] text-white/60 transition hover:bg-white/10 hover:text-white/90"
                >
                  {s}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2 rounded-lg bg-white/[0.06] px-3 py-2">
              <ChevronRight className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
              <input
                ref={termInputRef}
                value={termInput}
                onChange={(e) => setTermInput(e.target.value)}
                onKeyDown={handleTermKey}
                placeholder="komut yaz… (help)"
                spellCheck={false}
                autoComplete="off"
                className="flex-1 bg-transparent font-mono text-[12px] text-white/90 placeholder-white/30 outline-none"
              />
            </div>
          </div>
        </div>
      </aside>
    </div>
  );
}
