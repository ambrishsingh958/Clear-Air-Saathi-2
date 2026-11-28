import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  Loader2,
  RotateCcw,
  Send,
  Sparkles,
  X,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CityAqiReading, UserProfile } from '../types';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
}

interface FloatingAiAssistantProps {
  cityAqi: CityAqiReading | null;
  currentUser: UserProfile | null;
  hidden?: boolean;
  onOpenFullHub: () => void;
}

const QUICK_PROMPTS = [
  'Is it safe for an outdoor walk right now?',
  'How do I keep indoor PM2.5 low tonight?',
  'Best mask & green commute tips for today?',
];

const renderInlineBold = (line: string): React.ReactNode => {
  const parts = line.split(/(\*\*[^*]+\*\*)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-stone-900">
          {part.slice(2, -2)}
        </strong>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
};

const renderAssistantMessage = (text: string): React.ReactNode => {
  const lines = text.split('\n');
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const trimmed = rawLine.trim();
        if (!trimmed) return <div key={idx} className="h-0.5" />;
        const bulletMatch = trimmed.match(/^(?:[-*•])\s+(.*)$/);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-1.5">
              <span className="mt-1.5 w-1 h-1 rounded-full bg-emerald-700 shrink-0" aria-hidden="true" />
              <span>{renderInlineBold(bulletMatch[1])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineBold(trimmed)}</p>;
      })}
    </div>
  );
};

export const FloatingAiAssistant: React.FC<FloatingAiAssistantProps> = React.memo(
  ({ cityAqi, currentUser, hidden = false, onOpenFullHub }) => {
    const activeCity = cityAqi?.city || currentUser?.city || 'Delhi';

    const buildWelcome = (city: string): ChatMessage => ({
      id: 'welcome',
      role: 'assistant',
      text: `Hi! I'm your ClearAir Saathi AI Assistant. Ask me anything about ${city}'s air quality, safe outdoor timing, masks, indoor air care, or greener commuting.`,
    });

    const [open, setOpen] = useState(false);
    const [messages, setMessages] = useState<ChatMessage[]>(() => [buildWelcome(activeCity)]);
    const [input, setInput] = useState('');
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    const scrollRef = useRef<HTMLDivElement | null>(null);
    const inputRef = useRef<HTMLInputElement | null>(null);
    const abortRef = useRef<AbortController | null>(null);

    useEffect(() => {
      return () => {
        abortRef.current?.abort();
      };
    }, []);

    useEffect(() => {
      setMessages((prev) => {
        if (prev.length === 1 && prev[0].id === 'welcome') {
          return [buildWelcome(activeCity)];
        }
        return prev;
      });
    }, [activeCity]);

    useEffect(() => {
      if (open) {
        inputRef.current?.focus();
        scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
      }
    }, [open, messages.length, loading]);

    useEffect(() => {
      if (!open) return;
      const onKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          setOpen(false);
        }
      };
      window.addEventListener('keydown', onKeyDown);
      return () => window.removeEventListener('keydown', onKeyDown);
    }, [open]);

    if (hidden) return null;

    const sendQuestion = async (rawQuestion: string) => {
      const question = rawQuestion.trim();
      if (!question || loading) return;

      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      const userMsg: ChatMessage = {
        id: `u_${Date.now()}`,
        role: 'user',
        text: question,
      };
      const nextHistory = [...messages, userMsg];
      setMessages(nextHistory);
      setInput('');
      setError(null);
      setLoading(true);

      try {
        const res = await apiRequest<{ reply: string }>('/api/ai/air-chat', {
          method: 'POST',
          signal: controller.signal,
          body: JSON.stringify({
            question,
            city: activeCity,
            aqi: cityAqi?.aqi,
            aqiCategory: cityAqi?.category,
            history: nextHistory.slice(-6).map((m) => ({ role: m.role, text: m.text })),
          }),
        });
        if (!controller.signal.aborted) {
          setMessages((prev) => [
            ...prev,
            {
              id: `a_${Date.now()}`,
              role: 'assistant',
              text: res.reply || 'I could not generate a response. Please try asking again.',
            },
          ]);
        }
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
        if (!controller.signal.aborted) {
          setError(err instanceof Error ? err.message : 'Unable to reach ClearAir AI Assistant right now.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
        }
      }
    };

    const handleSubmit = (e: React.FormEvent) => {
      e.preventDefault();
      void sendQuestion(input);
    };

    const handleReset = () => {
      abortRef.current?.abort();
      setLoading(false);
      setError(null);
      setMessages([buildWelcome(activeCity)]);
    };

    return (
      <div className="fixed bottom-20 right-4 lg:bottom-6 lg:right-6 z-40 flex flex-col items-end gap-3">
        {open && (
          <section
            role="dialog"
            aria-label="ClearAir AI Assistant"
            className="w-[calc(100vw-2rem)] sm:w-[380px] max-h-[min(540px,calc(100vh-8.5rem))] bg-white border border-stone-200 rounded-2xl shadow-2xl flex flex-col overflow-hidden"
          >
            {/* Header */}
            <div className="bg-emerald-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-8 h-8 rounded-lg bg-emerald-800 border border-emerald-700/70 flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4 text-emerald-100" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <h2 className="font-serif text-sm font-semibold leading-tight truncate">
                    ClearAir AI Assistant
                  </h2>
                  <p className="text-[11px] text-emerald-100/85 truncate tabular-nums">
                    {cityAqi
                      ? `${cityAqi.city} · AQI ${cityAqi.aqi} (${cityAqi.category})`
                      : `${activeCity} Clean Air Companion`}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => {
                    setOpen(false);
                    onOpenFullHub();
                  }}
                  aria-label="Open full AI Hub"
                  title="Open full AI Hub"
                  className="p-1.5 rounded-lg text-emerald-100 hover:bg-emerald-800 transition-colors"
                >
                  <ArrowUpRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={handleReset}
                  aria-label="Reset AI chat"
                  title="New conversation"
                  className="p-1.5 rounded-lg text-emerald-100 hover:bg-emerald-800 transition-colors"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close ClearAir AI Assistant"
                  className="p-1.5 rounded-lg text-emerald-100 hover:bg-emerald-800 transition-colors"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              className="flex-1 overflow-y-auto p-3.5 space-y-2.5 bg-[#F8FAF8]"
            >
              {messages.map((m) => (
                <div
                  key={m.id}
                  data-role={m.role}
                  className={`px-3.5 py-2.5 rounded-xl text-xs leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-emerald-800 text-white ml-8 whitespace-pre-wrap'
                      : 'bg-white border border-stone-200/90 text-stone-800 mr-6'
                  }`}
                >
                  {m.role === 'assistant' ? renderAssistantMessage(m.text) : m.text}
                </div>
              ))}

              {loading && (
                <div className="inline-flex items-center gap-2 px-3 py-2 rounded-xl bg-white border border-stone-200/90 text-xs text-stone-500">
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-700" />
                  <span>Thinking with ClearAir AI...</span>
                </div>
              )}

              {error && (
                <p
                  role="alert"
                  className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2"
                >
                  {error}
                </p>
              )}

              {messages.length === 1 && !loading && (
                <div className="pt-1 space-y-1.5">
                  <p className="text-[11px] font-medium text-stone-500 px-0.5">Quick questions:</p>
                  <div className="flex flex-col gap-1.5">
                    {QUICK_PROMPTS.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void sendQuestion(q)}
                        className="text-left text-xs px-3 py-2 rounded-lg bg-white border border-stone-200/90 text-stone-700 hover:border-emerald-600 hover:text-emerald-900 transition-colors"
                      >
                        {q}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Composer */}
            <form
              onSubmit={handleSubmit}
              className="p-3 bg-white border-t border-stone-200 flex items-center gap-2 shrink-0"
            >
              <input
                ref={inputRef}
                type="text"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder="Ask about AQI, masks, indoor air..."
                aria-label="Message ClearAir AI Assistant"
                className="flex-1 text-xs bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 focus:bg-white focus:border-emerald-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={loading || !input.trim()}
                aria-label="Send message to AI Assistant"
                className="inline-flex items-center justify-center p-2 rounded-lg bg-emerald-800 text-white hover:bg-emerald-900 disabled:opacity-45 transition-colors shrink-0"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </section>
        )}

        {/* Bottom-right corner floating launcher */}
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          aria-label={open ? 'Close ClearAir AI Assistant' : 'Open ClearAir AI Assistant'}
          className="inline-flex items-center gap-2 px-4 py-3 rounded-full bg-emerald-800 text-white text-xs font-semibold shadow-lg shadow-emerald-950/20 border border-emerald-700/50 hover:bg-emerald-900 transition-colors"
        >
          {open ? (
            <>
              <X className="w-4 h-4" />
              <span>Close Assistant</span>
            </>
          ) : (
            <>
              <Sparkles className="w-4 h-4" />
              <span>AI Assistant</span>
            </>
          )}
        </button>
      </div>
    );
  }
);
FloatingAiAssistant.displayName = 'FloatingAiAssistant';
