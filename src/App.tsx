import { useEffect, useRef, useState, useCallback } from 'react';
import {
  Sparkles, Send, Loader2, Trash2, Bot, User, Cpu,
  MonitorSmartphone, BrainCircuit, AlertTriangle, Plus, Copy, Check,
} from 'lucide-react';
import Markdown from '@/components/Markdown';
import { supabase } from '@/lib/supabase';
import { getDeviceSpec, deviceSummary, DeviceSpec } from '@/lib/device';
import { askAI, ChatMessage as AiChatMessage, EngineResult } from '@/lib/aiEngine';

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
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const specRef = useRef<DeviceSpec | null>(null);
  const summaryRef = useRef<string>('');

  // 1. Cihaz taraması (Kural 7)
  useEffect(() => {
    getDeviceSpec().then((s) => {
      setSpec(s);
      specRef.current = s;
      summaryRef.current = deviceSummary(s);
    });
  }, []);

  // 2. Geçmiş sohbetleri yükle
  const loadSessions = useCallback(async () => {
    const { data, error } = await supabase
      .from('chat_sessions')
      .select('id, title, created_at')
      .order('created_at', { ascending: false })
      .limit(50);
    if (!error && data) {
      setSessions(data as ChatSession[]);
    }
    setHistoryLoading(false);
  }, []);

  useEffect(() => {
    loadSessions();
  }, [loadSessions]);

  // 3. Mesajları yükle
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
          engine: (m.meta as { engine?: string } | null)?.engine,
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

  // 4. Otomatik kaydırma
  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, thinking]);

  // 5. Yeni sohbet
  const newChat = useCallback(() => {
    setActiveSession(null);
    setMessages([]);
    setInput('');
  }, []);

  // 6. Mesaj gönder + çok katmanlı motoru çalıştır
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

      const result: EngineResult = await askAI(text, historyForAi, specRef.current, summaryRef.current);

      setMessages((prev) => [
        ...prev,
        { role: 'assistant', content: result.text, engine: result.engine },
      ]);
      await supabase.from('chat_messages').insert({
        session_id: sessionId,
        role: 'assistant',
        content: result.text,
        meta: { engine: result.engine },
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

  // 7. Sohbet sil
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
    e.target.style.height = Math.min(e.target.scrollHeight, 160) + 'px';
  };

  return (
    <div className="flex h-screen bg-slate-950 text-slate-100">
      {/* Sidebar */}
      <aside className="hidden md:flex w-72 shrink-0 flex-col border-r border-slate-800/70 bg-slate-900/60 backdrop-blur">
        <div className="flex items-center gap-2 px-4 py-5">
          <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-cyan-500 to-blue-600 shadow-lg shadow-cyan-500/20">
            <Sparkles className="h-5 w-5 text-white" />
          </div>
          <div>
            <h1 className="text-lg font-bold tracking-tight text-white">NORA</h1>
            <p className="text-xs text-slate-400">Türkçe Yapay Zeka</p>
          </div>
        </div>

        <button
          onClick={newChat}
          className="mx-4 flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2.5 text-sm font-medium text-white shadow-md shadow-cyan-900/30 transition hover:from-cyan-500 hover:to-blue-500 active:scale-[0.98]"
        >
          <Plus className="h-4 w-4" /> Yeni Sohbet
        </button>

        <div className="mt-4 flex-1 space-y-1 overflow-y-auto px-2 pb-4">
          <p className="px-2 py-1 text-xs font-medium uppercase tracking-wider text-slate-500">Geçmiş</p>
          {historyLoading && (
            <div className="flex items-center gap-2 px-3 py-2 text-sm text-slate-500">
              <Loader2 className="h-4 w-4 animate-spin" /> Yükleniyor…
            </div>
          )}
          {!historyLoading && sessions.length === 0 && (
            <p className="px-3 py-2 text-sm text-slate-500">Henüz sohbet yok.</p>
          )}
          {sessions.map((s) => (
            <div
              key={s.id}
              onClick={() => setActiveSession(s.id)}
              className={`group flex cursor-pointer items-center justify-between rounded-lg px-3 py-2 text-sm transition ${
                activeSession === s.id
                  ? 'bg-cyan-600/20 text-cyan-200'
                  : 'text-slate-300 hover:bg-slate-800/70'
              }`}
            >
              <span className="truncate">{s.title}</span>
              <button
                onClick={(e) => deleteSession(s.id, e)}
                className="ml-2 rounded p-1 text-slate-500 opacity-0 transition hover:bg-red-500/20 hover:text-red-400 group-hover:opacity-100"
                aria-label="Sohbeti sil"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          ))}
        </div>

        {spec && (
          <div className="border-t border-slate-800/70 px-4 py-3 text-xs text-slate-400">
            <div className="flex items-center gap-1.5 pb-1 font-medium text-slate-300">
              <MonitorSmartphone className="h-3.5 w-3.5 text-cyan-500" /> Cihazın
            </div>
            <p className="leading-relaxed">
              {spec.deviceType} · {spec.os}
              <br />
              {spec.browser}
              {spec.cores ? ` · ${spec.cores} çekirdek` : ''}
              {spec.battery ? ` · Pil %${spec.battery.level}` : ''}
            </p>
          </div>
        )}
      </aside>

      {/* Main chat area */}
      <main className="flex flex-1 flex-col">
        <header className="flex items-center justify-between border-b border-slate-800/70 bg-slate-900/60 px-4 py-3 backdrop-blur">
          <div className="flex items-center gap-2">
            <BrainCircuit className="h-5 w-5 text-cyan-500" />
            <h2 className="text-sm font-semibold text-white">
              {thinking ? 'NORA düşünüyor…' : 'NORA ile sohbet'}
            </h2>
          </div>
          <div className="flex items-center gap-2 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-3 py-1 text-xs font-medium text-emerald-400">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
            </span>
            Çevrimiçi
          </div>
        </header>

        <div className="flex-1 overflow-y-auto px-4 py-6 md:px-8">
          <div className="mx-auto max-w-3xl space-y-4">
            {messages.length === 0 && (
              <div className="flex flex-col items-center justify-center py-20 text-center">
                <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 shadow-xl shadow-cyan-500/20">
                  <Sparkles className="h-8 w-8 text-white" />
                </div>
                <h3 className="mt-6 text-2xl font-bold text-white">Merhaba, ben NORA</h3>
                <p className="mt-2 max-w-md text-sm text-slate-400">
                  Hiçbir şey indirmeden, doğrudan tarayıcında çalışan yapay zekan. Cihazını otomatik tanıdım,
                  sohbet etmekten hesap yapmaya kadar buradayım.
                </p>
                <div className="mt-8 grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    'Merhaba, nasılsın?',
                    'Cihazımı tanıyor musun?',
                    'Bana bir şaka yap',
                    '1453 + 2024 kaç eder?',
                    'Saat kaç?',
                    'Yapay zeka nedir? Merak ediyorum.',
                  ].map((q) => (
                    <button
                      key={q}
                      onClick={() => setInput(q)}
                      className="rounded-xl border border-slate-700/70 bg-slate-800/40 px-4 py-2.5 text-left text-sm text-slate-300 transition hover:border-cyan-600/50 hover:bg-slate-800 hover:text-white"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((m, idx) => (
              <div key={idx} className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                {m.role === 'assistant' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600">
                    <Bot className="h-4 w-4 text-white" />
                  </div>
                )}
                <div
                  className={`group relative max-w-[85%] rounded-2xl px-4 py-3 ${
                    m.role === 'user'
                      ? 'bg-gradient-to-br from-blue-600 to-cyan-600 text-white'
                      : m.isError
                        ? 'border border-red-500/40 bg-red-500/10 text-red-200'
                        : 'border border-slate-700/60 bg-slate-800/60'
                  }`}
                >
                  {m.isError && <AlertTriangle className="mb-1 h-4 w-4 text-red-400" />}
                  {m.role === 'user' ? (
                    <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{m.content}</p>
                  ) : (
                    <Markdown text={m.content} />
                  )}
                  {m.role === 'assistant' && m.engine && (
                    <div className="mt-2 flex items-center gap-1 text-[11px] text-slate-500">
                      <Cpu className="h-3 w-3" /> {m.engine}
                    </div>
                  )}
                  {m.role === 'assistant' && !m.isError && (
                    <button
                      onClick={() => copyMessage(m.content, idx)}
                      className="absolute -top-2 right-2 rounded-md border border-slate-700 bg-slate-900 p-1 text-slate-400 opacity-0 transition hover:text-white group-hover:opacity-100"
                      aria-label="Kopyala"
                    >
                      {copiedIdx === idx ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
                    </button>
                  )}
                </div>
                {m.role === 'user' && (
                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-700">
                    <User className="h-4 w-4 text-slate-300" />
                  </div>
                )}
              </div>
            ))}

            {thinking && (
              <div className="flex gap-3">
                <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-cyan-500 to-blue-600">
                  <Bot className="h-4 w-4 text-white" />
                </div>
                <div className="flex items-center gap-1.5 rounded-2xl border border-slate-700/60 bg-slate-800/60 px-4 py-3.5">
                  <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-500 [animation-delay:0ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-500 [animation-delay:150ms]" />
                  <span className="h-2 w-2 animate-bounce rounded-full bg-cyan-500 [animation-delay:300ms]" />
                </div>
              </div>
            )}
            <div ref={bottomRef} />
          </div>
        </div>

        {/* Input */}
        <div className="border-t border-slate-800/70 bg-slate-900/60 px-4 py-4 backdrop-blur md:px-8">
          <div className="mx-auto flex max-w-3xl items-end gap-2">
            <textarea
              ref={textareaRef}
              value={input}
              onChange={handleTextareaInput}
              onKeyDown={handleKey}
              rows={1}
              placeholder="NORA'ya bir şey sor… (Shift + Enter ile alt satıra geç)"
              className="max-h-40 flex-1 resize-none rounded-2xl border border-slate-700 bg-slate-800/70 px-4 py-3 text-[15px] text-slate-100 placeholder-slate-500 outline-none transition focus:border-cyan-600 focus:ring-2 focus:ring-cyan-600/30"
            />
            <button
              onClick={send}
              disabled={!input.trim() || thinking}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-600 to-blue-600 text-white shadow-lg shadow-cyan-900/40 transition hover:from-cyan-500 hover:to-blue-500 disabled:cursor-not-allowed disabled:opacity-40 disabled:shadow-none active:scale-95"
              aria-label="Gönder"
            >
              {thinking ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            </button>
          </div>
          <p className="mx-auto mt-2 max-w-3xl text-center text-[11px] text-slate-600">
            NORA hiçbir şey indirmeden çalışır · Cihazın otomatik tanınır · Sohbetlerin güvenle saklanır
          </p>
        </div>
      </main>
    </div>
  );
}
