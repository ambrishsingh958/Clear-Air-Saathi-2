import React, { useState } from 'react';
import { CalendarClock, Loader2, PenTool, Send, Sparkles, Copy, Check } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CityAqiReading, UserProfile } from '../types';

interface AiAssistantViewProps {
  cityAqi: CityAqiReading | null;
  currentUser: UserProfile | null;
  onRequireAuth: () => void;
}

export const AiAssistantView: React.FC<AiAssistantViewProps> = ({
  cityAqi,
  currentUser,
  onRequireAuth,
}) => {
  const [subTab, setSubTab] = useState<'air-chat' | 'content-studio' | 'daily-routine'>('air-chat');

  // 1. Gemini Air Assistant chat state
  const [messages, setMessages] = useState<{ role: 'user' | 'assistant'; text: string }[]>([
    {
      role: 'assistant',
      text: `Hello! I am your ClearAir Saathi Gemini Assistant. Ask me about ${
        cityAqi?.city || 'your city'
      }'s air quality, safe outdoor exercise timing, N95 masks, indoor air hygiene, or sustainable commute planning.`,
    },
  ]);
  const [chatInput, setChatInput] = useState('');
  const [chatLoading, setChatLoading] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);

  // 2. AI Content Studio state
  const [contentTask, setContentTask] = useState<
    | 'awareness_post'
    | 'pollution_caption'
    | 'hashtags'
    | 'explain_aqi'
    | 'summarize_news'
    | 'campaign_idea'
    | 'challenge_description'
  >('awareness_post');
  const [contentTopic, setContentTopic] = useState('');
  const [contentLoading, setContentLoading] = useState(false);
  const [contentResult, setContentResult] = useState<{
    draft: string;
    suggestedHashtags: string[];
    reviewNote: string;
  } | null>(null);
  const [contentError, setContentError] = useState<string | null>(null);
  const [copiedDraft, setCopiedDraft] = useState(false);

  // 3. Daily Routine Generator state (preserved existing ClearAir feature)
  const [profileType, setProfileType] = useState('Working Commuter & Parent');
  const [commuteType, setCommuteType] = useState('Metro + 15-min Walk');
  const [routineLoading, setRoutineLoading] = useState(false);
  const [routineError, setRoutineError] = useState<string | null>(null);
  const [routineResult, setRoutineResult] = useState<{
    summary: string;
    blocks: { timeWindow: string; activity: string; airTip: string }[];
  } | null>(null);

  const handleSendChat = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = chatInput.trim();
    if (!q) return;
    const nextHistory = [...messages, { role: 'user' as const, text: q }];
    setMessages(nextHistory);
    setChatInput('');
    setChatError(null);
    setChatLoading(true);
    try {
      const res = await apiRequest<{ reply: string }>('/api/ai/air-chat', {
        method: 'POST',
        body: JSON.stringify({
          question: q,
          city: cityAqi?.city || currentUser?.city || 'Delhi',
          aqi: cityAqi?.aqi,
          aqiCategory: cityAqi?.category,
          history: nextHistory.slice(-6),
        }),
      });
      setMessages((prev) => [...prev, { role: 'assistant', text: res.reply }]);
    } catch (err) {
      setChatError(err instanceof Error ? err.message : 'Unable to reach Gemini Air Assistant.');
    } finally {
      setChatLoading(false);
    }
  };

  const handleGenerateContent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (contentTopic.trim().length < 3) return;
    setContentError(null);
    setContentLoading(true);
    try {
      const res = await apiRequest<{ draft: string; suggestedHashtags: string[]; reviewNote: string }>(
        '/api/ai/content-assistant',
        {
          method: 'POST',
          body: JSON.stringify({
            task: contentTask,
            topic: contentTopic.trim(),
            city: cityAqi?.city || currentUser.city,
            currentAqi: cityAqi?.aqi,
          }),
        }
      );
      setContentResult(res);
    } catch (err) {
      setContentError(err instanceof Error ? err.message : 'Unable to generate content draft.');
    } finally {
      setContentLoading(false);
    }
  };

  const handleGenerateRoutine = async (e: React.FormEvent) => {
    e.preventDefault();
    setRoutineError(null);
    setRoutineLoading(true);
    try {
      const res = await apiRequest<{
        summary: string;
        blocks: { timeWindow: string; activity: string; airTip: string }[];
      }>('/api/ai/daily-routine', {
        method: 'POST',
        body: JSON.stringify({
          city: cityAqi?.city || currentUser?.city || 'Delhi',
          aqi: cityAqi?.aqi ?? 130,
          aqiCategory: cityAqi?.category ?? 'Moderate',
          profile: profileType,
          commuteType,
        }),
      });
      setRoutineResult(res);
    } catch (err) {
      setRoutineError(err instanceof Error ? err.message : 'Unable to generate routine.');
    } finally {
      setRoutineLoading(false);
    }
  };

  const copyContentResult = async () => {
    if (!contentResult) return;
    await navigator.clipboard.writeText(`${contentResult.draft}\n\n${contentResult.suggestedHashtags.join(' ')}`);
    setCopiedDraft(true);
    setTimeout(() => setCopiedDraft(false), 2000);
  };

  return (
    <div className="space-y-5">
      <header className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-stone-900">ClearAir Gemini AI Hub</h1>
          <p className="text-sm text-stone-600 mt-1">
            Ask real-time air quality health questions, draft impactful environmental posts, or build a daily clean-air routine tailored to {cityAqi?.city || 'your city'}.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-100 rounded-lg" role="tablist">
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'air-chat'}
            onClick={() => setSubTab('air-chat')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors ${
              subTab === 'air-chat' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>Gemini Air Assistant</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'content-studio'}
            onClick={() => setSubTab('content-studio')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors ${
              subTab === 'content-studio' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <PenTool className="w-3.5 h-3.5" />
            <span>AI Content Assistant</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={subTab === 'daily-routine'}
            onClick={() => setSubTab('daily-routine')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-md text-xs font-semibold transition-colors ${
              subTab === 'daily-routine' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            <CalendarClock className="w-3.5 h-3.5" />
            <span>Daily Routine Generator</span>
          </button>
        </div>
      </header>

      {subTab === 'air-chat' && (
        <section className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-4">
          {cityAqi && (
            <p className="text-xs text-stone-600 bg-stone-50 border border-stone-200/80 rounded-lg px-3.5 py-2">
              Grounded context: <strong>{cityAqi.city}</strong> · Reference AQI{' '}
              <span className="font-mono font-semibold tabular-nums">{cityAqi.aqi}</span> ({cityAqi.category}) · PM2.5{' '}
              <span className="font-mono tabular-nums">{cityAqi.pm25} µg/m³</span>
            </p>
          )}

          <div className="space-y-3 max-h-[420px] overflow-y-auto pr-1">
            {messages.map((m, i) => (
              <div
                key={i}
                className={`p-3.5 rounded-xl text-sm leading-relaxed whitespace-pre-wrap ${
                  m.role === 'user'
                    ? 'bg-emerald-800 text-white ml-8'
                    : 'bg-stone-50 border border-stone-200/80 text-stone-800 mr-8'
                }`}
              >
                {m.text}
              </div>
            ))}
            {chatLoading && (
              <div className="flex items-center gap-2 text-xs text-stone-500 px-2">
                <Loader2 className="w-4 h-4 animate-spin text-emerald-700" />
                <span>Thinking with Gemini...</span>
              </div>
            )}
          </div>

          {chatError && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {chatError}
            </p>
          )}

          <div className="flex flex-wrap gap-1.5">
            {[
              'Is it safe for an early morning jog today?',
              'How can I reduce indoor PM2.5 during winter smog?',
              'What mask rating works best for two-wheeler commuting?',
            ].map((q) => (
              <button
                key={q}
                type="button"
                onClick={() => setChatInput(q)}
                className="text-xs px-2.5 py-1 rounded-md bg-stone-100 hover:bg-emerald-50 text-stone-700 hover:text-emerald-900"
              >
                {q}
              </button>
            ))}
          </div>

          <form onSubmit={handleSendChat} className="flex items-center gap-2">
            <input
              type="text"
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder="Ask about AQI, family health precautions, indoor air, or clean commuting..."
              aria-label="Ask Gemini Air Assistant"
              className="flex-1 text-sm border border-stone-200 rounded-lg px-3.5 py-2.5 focus:border-emerald-700 focus:outline-none"
            />
            <button
              type="submit"
              disabled={chatLoading || !chatInput.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-50"
            >
              <Send className="w-4 h-4" />
              <span>Ask</span>
            </button>
          </form>
        </section>
      )}

      {subTab === 'content-studio' && (
        <section className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-4">
          <form onSubmit={handleGenerateContent} className="space-y-3.5">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="ai-content-task" className="block text-xs font-medium text-stone-700 mb-1">
                  What would you like to draft?
                </label>
                <select
                  id="ai-content-task"
                  value={contentTask}
                  onChange={(e) => setContentTask(e.target.value as typeof contentTask)}
                  className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 bg-stone-50"
                >
                  <option value="awareness_post">Environmental Awareness Post</option>
                  <option value="pollution_caption">Pollution Awareness Caption</option>
                  <option value="hashtags">Clean-Air Hashtags</option>
                  <option value="explain_aqi">Explain City AQI Report</option>
                  <option value="summarize_news">Summarize Environmental News</option>
                  <option value="campaign_idea">Suggest Community Campaign Idea</option>
                  <option value="challenge_description">Create Community Challenge Description</option>
                </select>
              </div>
              <div>
                <label htmlFor="ai-content-topic" className="block text-xs font-medium text-stone-700 mb-1">
                  Your Topic, Observation, or Notes
                </label>
                <input
                  id="ai-content-topic"
                  type="text"
                  required
                  value={contentTopic}
                  onChange={(e) => setContentTopic(e.target.value)}
                  placeholder="e.g. Organizing a car-free Sunday in our society"
                  className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
                />
              </div>
            </div>

            {contentError && (
              <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
                {contentError}
              </p>
            )}

            <div className="flex items-center justify-between">
              <p className="text-xs text-stone-500">
                Always review and verify AI-drafted content before publishing.
              </p>
              <button
                type="submit"
                disabled={contentLoading}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-50"
              >
                {contentLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{contentLoading ? 'Generating...' : 'Generate Draft'}</span>
              </button>
            </div>
          </form>

          {contentResult && (
            <div className="bg-stone-50 border border-emerald-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-semibold text-emerald-900">Generated Draft (Review Before Posting)</p>
                <button
                  type="button"
                  onClick={copyContentResult}
                  className="inline-flex items-center gap-1 text-xs font-medium text-emerald-800 hover:underline"
                >
                  {copiedDraft ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedDraft ? 'Copied' : 'Copy Draft'}</span>
                </button>
              </div>
              <p className="text-sm text-stone-800 whitespace-pre-wrap leading-relaxed">{contentResult.draft}</p>
              <p className="text-xs font-medium text-emerald-800">{contentResult.suggestedHashtags.join(' ')}</p>
              <p className="text-[11px] text-stone-500">{contentResult.reviewNote}</p>
            </div>
          )}
        </section>
      )}

      {subTab === 'daily-routine' && (
        <section className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-4">
          <form onSubmit={handleGenerateRoutine} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="routine-profile" className="block text-xs font-medium text-stone-700 mb-1">
                Health / Household Profile
              </label>
              <select
                id="routine-profile"
                value={profileType}
                onChange={(e) => setProfileType(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 bg-stone-50"
              >
                <option value="Working Commuter & Parent">Working Commuter & Parent</option>
                <option value="Outdoor Runner / Cyclist">Outdoor Runner / Cyclist</option>
                <option value="Sensitive Airways / Asthma Care">Sensitive Airways / Asthma Care</option>
                <option value="Senior Citizen">Senior Citizen</option>
                <option value="Student">Student</option>
              </select>
            </div>
            <div>
              <label htmlFor="routine-commute" className="block text-xs font-medium text-stone-700 mb-1">
                Primary Commute
              </label>
              <select
                id="routine-commute"
                value={commuteType}
                onChange={(e) => setCommuteType(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 bg-stone-50"
              >
                <option value="Metro + 15-min Walk">Metro + 15-min Walk</option>
                <option value="Two-Wheeler / Scooter">Two-Wheeler / Scooter</option>
                <option value="Cycling">Cycling</option>
                <option value="Car / Carpool">Car / Carpool</option>
                <option value="Work / Study from Home">Work / Study from Home</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={routineLoading}
              className="px-4 py-2.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-50"
            >
              {routineLoading ? 'Generating Routine...' : 'Generate Today’s Routine'}
            </button>
          </form>

          {routineError && (
            <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
              {routineError}
            </p>
          )}

          {routineResult && (
            <div className="space-y-3 pt-2">
              <p className="text-sm text-stone-700 leading-relaxed">{routineResult.summary}</p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {routineResult.blocks.map((b, idx) => (
                  <div key={idx} className="bg-stone-50 border border-stone-200/80 rounded-lg p-4 space-y-1">
                    <p className="text-xs font-semibold text-emerald-800">{b.timeWindow}</p>
                    <p className="text-sm font-medium text-stone-900">{b.activity}</p>
                    <p className="text-xs text-stone-600 leading-relaxed">{b.airTip}</p>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  );
};
