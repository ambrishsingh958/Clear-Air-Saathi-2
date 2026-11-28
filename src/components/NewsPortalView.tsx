import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ExternalLink,
  Loader2,
  RefreshCw,
  Search,
  Sparkles,
  X,
  CheckCircle2,
  HelpCircle,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { filterNewsArticles, formatRelativeTime } from '../lib/domain';
import { NewsArticle, NewsExplanation } from '../types';
import { ResilientImage } from './MediaPrimitives';

const NEWS_FILTERS = [
  'All News',
  'Air Pollution',
  'Winter Smog',
  'Climate Change',
  'Government Policies',
  'Sustainable Living',
  'Science and Technology',
  'Local City News',
];

interface NewsPortalViewProps {
  articles: NewsArticle[];
  isLive: boolean;
  sourceNotice: string;
  loading: boolean;
  userCity: string;
  onRefresh: () => void;
  onShareArticleToFeed?: (article: NewsArticle) => void;
}

export const NewsPortalView: React.FC<NewsPortalViewProps> = ({
  articles,
  isLive,
  sourceNotice,
  loading,
  userCity,
  onRefresh,
}) => {
  const [selectedCategory, setSelectedCategory] = useState('All News');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedArticle, setSelectedArticle] = useState<NewsArticle | null>(null);
  const [aiMode, setAiMode] = useState<'simple' | 'detailed' | 'action'>('simple');
  const [explanation, setExplanation] = useState<NewsExplanation | null>(null);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const explainCacheRef = useRef<Map<string, NewsExplanation>>(new Map());
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const filtered = useMemo(
    () =>
      filterNewsArticles(articles, {
        category: selectedCategory,
        query: searchQuery,
        city: userCity,
      }),
    [articles, selectedCategory, searchQuery, userCity]
  );

  const leadArticle = filtered[0] || null;
  const secondaryArticles = filtered.slice(1, 5);
  const archiveArticles = filtered.slice(5);

  const closeModal = () => {
    abortRef.current?.abort();
    setSelectedArticle(null);
    setAiLoading(false);
  };

  const requestExplanation = async (article: NewsArticle, mode: 'simple' | 'detailed' | 'action') => {
    abortRef.current?.abort();
    setSelectedArticle(article);
    setAiMode(mode);
    setAiError(null);

    const cacheKey = `${article.id}|${mode}|${userCity}`;
    const cached = explainCacheRef.current.get(cacheKey);
    if (cached) {
      setExplanation(cached);
      setAiLoading(false);
      return;
    }

    const controller = new AbortController();
    abortRef.current = controller;
    setAiLoading(true);
    setExplanation(null);

    try {
      const res = await apiRequest<NewsExplanation>('/api/ai/explain-news', {
        method: 'POST',
        signal: controller.signal,
        body: JSON.stringify({
          title: article.title,
          summary: article.summary,
          source: article.source,
          publishedAt: article.publishedAt,
          location: article.location,
          mode,
          userCity,
        }),
      });
      if (!controller.signal.aborted) {
        explainCacheRef.current.set(cacheKey, res);
        setExplanation(res);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      if (!controller.signal.aborted) {
        setAiError(err instanceof Error ? err.message : 'Unable to generate AI explanation right now.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setAiLoading(false);
      }
    }
  };

  return (
    <div className="space-y-6">
      {/* Editorial Masthead */}
      <header className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <p className="text-xs font-medium tracking-wide text-emerald-800">
              Verified Environmental Journalism Desk · {userCity} Edition
            </p>
            <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-stone-900 tracking-tight">
              THE LATEST – Clean Air News
            </h1>
            <p className="text-sm text-stone-600 max-w-2xl leading-relaxed">
              Air pollution, winter smog, public health, climate policy, and clean transport reporting—paired with transparent Gemini AI explanations.
            </p>
          </div>
          <button
            type="button"
            onClick={onRefresh}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh Feed</span>
          </button>
        </div>

        {/* Live vs Sample Transparency Banner */}
        <div
          className={`flex items-start gap-2.5 px-3.5 py-2.5 rounded-lg border text-xs ${
            isLive
              ? 'bg-emerald-50/70 border-emerald-200 text-emerald-900'
              : 'bg-amber-50 border-amber-200 text-amber-950'
          }`}
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>{isLive ? 'Live Verified Sources: ' : 'Sample News Notice: '}</strong>
            {sourceNotice}
          </p>
        </div>

        {/* Search & Category Filter Controls */}
        <div className="space-y-3 pt-1">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search environmental news by keyword, city (e.g. Delhi, Lucknow), source, or policy..."
              aria-label="Search environmental news"
              className="w-full pl-10 pr-4 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:bg-white focus:border-emerald-700 focus:outline-none"
            />
          </div>

          <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1" role="tablist" aria-label="News categories">
            {NEWS_FILTERS.map((cat) => {
              const active = selectedCategory === cat;
              return (
                <button
                  key={cat}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setSelectedCategory(cat)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                    active
                      ? 'bg-emerald-800 text-white'
                      : 'bg-stone-100 text-stone-700 hover:bg-stone-200/80'
                  }`}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Loading State */}
      {loading && articles.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
          <Loader2 className="w-6 h-6 animate-spin text-emerald-700 mx-auto" />
          <p className="text-sm text-stone-600">Loading verified environmental news...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-stone-200 rounded-xl p-10 text-center space-y-2">
          <p className="text-sm font-medium text-stone-800">No articles matched your filter.</p>
          <p className="text-xs text-stone-500">Try clearing the search query or switching to All News.</p>
          <button
            type="button"
            onClick={() => {
              setSelectedCategory('All News');
              setSearchQuery('');
            }}
            className="mt-2 px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium"
          >
            Reset News Filters
          </button>
        </div>
      ) : (
        <>
          {/* Tier 1: Featured Lead Story */}
          {leadArticle && (
            <article className="bg-white border border-stone-200/90 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12 items-stretch">
              <div className="lg:col-span-6 relative min-h-[240px]">
                <ResilientImage
                  src={leadArticle.imageUrl}
                  alt={leadArticle.title}
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="lg:col-span-6 p-6 flex flex-col justify-between space-y-4">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                    <span className="font-semibold text-emerald-800">Featured Story</span>
                    <span aria-hidden="true">·</span>
                    <span>{leadArticle.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{leadArticle.location}</span>
                  </div>
                  <h2 className="font-serif text-xl sm:text-2xl font-semibold text-stone-900 leading-snug">
                    {leadArticle.title}
                  </h2>
                  <p className="text-sm text-stone-600 leading-relaxed">{leadArticle.summary}</p>
                </div>

                <div className="space-y-3 pt-3 border-t border-stone-100">
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-stone-500">
                    <span className="font-medium text-stone-700">{leadArticle.source}</span>
                    <time dateTime={leadArticle.publishedAt}>
                      {new Date(leadArticle.publishedAt).toLocaleString('en-IN', {
                        day: 'numeric',
                        month: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </time>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="button"
                      onClick={() => requestExplanation(leadArticle, 'simple')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 transition-colors whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Understand This News with AI</span>
                    </button>
                    <a
                      href={leadArticle.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
                    >
                      <span>Read Full Article</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              </div>
            </article>
          )}

          {/* Tier 2: Secondary Headlines Grid */}
          {secondaryArticles.length > 0 && (
            <section aria-label="Latest environmental headlines" className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {secondaryArticles.map((article) => (
                <article
                  key={article.id}
                  className="bg-white border border-stone-200/90 rounded-xl overflow-hidden flex flex-col justify-between"
                >
                  <div>
                    <ResilientImage
                      src={article.imageUrl}
                      alt={article.title}
                      className="w-full h-44 object-cover"
                    />
                    <div className="p-4 space-y-2">
                      <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-stone-500">
                        <span className="font-medium text-emerald-800">{article.category}</span>
                        <span aria-hidden="true">·</span>
                        <span>{article.location}</span>
                        <span aria-hidden="true">·</span>
                        <span>{formatRelativeTime(article.publishedAt)}</span>
                      </div>
                      <h3 className="font-serif text-lg font-semibold text-stone-900 leading-snug">
                        {article.title}
                      </h3>
                      <p className="text-xs text-stone-600 leading-relaxed line-clamp-3">{article.summary}</p>
                    </div>
                  </div>
                  <div className="px-4 pb-4 pt-2 border-t border-stone-100 space-y-2.5">
                    <p className="text-[11px] text-stone-500">
                      Source: <span className="font-medium text-stone-700">{article.source}</span>
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => requestExplanation(article, 'simple')}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-900 border border-emerald-200 hover:bg-emerald-100 text-xs font-semibold transition-colors"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>Understand with AI</span>
                      </button>
                      <a
                        href={article.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900 px-2 py-1.5"
                      >
                        <span>Full Article</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                  </div>
                </article>
              ))}
            </section>
          )}

          {/* Tier 3: National, Global, Policy & Science Archive List */}
          {archiveArticles.length > 0 && (
            <section className="bg-white border border-stone-200/90 rounded-xl divide-y divide-stone-100">
              <div className="px-5 py-3.5">
                <h2 className="text-sm font-semibold text-stone-900">
                  More Environmental Reporting · National, Global & Science Desk
                </h2>
              </div>
              {archiveArticles.map((article) => (
                <article key={article.id} className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                  <div className="space-y-1.5 min-w-0">
                    <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                      <span className="font-medium text-emerald-800">{article.category}</span>
                      <span aria-hidden="true">·</span>
                      <span>{article.location}</span>
                      <span aria-hidden="true">·</span>
                      <span>{article.source}</span>
                      <span aria-hidden="true">·</span>
                      <time dateTime={article.publishedAt}>{formatRelativeTime(article.publishedAt)}</time>
                    </div>
                    <h3 className="font-serif text-base font-semibold text-stone-900 leading-snug">
                      {article.title}
                    </h3>
                    <p className="text-xs text-stone-600 line-clamp-2 leading-relaxed">{article.summary}</p>
                  </div>
                  <div className="flex sm:flex-col items-center sm:items-end gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => requestExplanation(article, 'simple')}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 whitespace-nowrap"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Explain with AI</span>
                    </button>
                    <a
                      href={article.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-stone-600 hover:text-stone-900 whitespace-nowrap"
                    >
                      <span>Read Full Article</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </article>
              ))}
            </section>
          )}
        </>
      )}

      {/* GEMINI AI NEWS EXPLAINER MODAL */}
      {selectedArticle && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Understand This News with AI"
          className="fixed inset-0 z-50 bg-stone-950/75 flex items-center justify-center p-4 overflow-y-auto"
        >
          <div className="bg-white rounded-2xl border border-stone-200 w-full max-w-2xl max-h-[90vh] overflow-y-auto shadow-2xl">
            <div className="sticky top-0 bg-white border-b border-stone-200 px-6 py-4 flex items-start justify-between gap-4 z-10">
              <div className="space-y-1">
                <p className="text-xs font-semibold text-emerald-800 flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Understand This News with AI</span>
                </p>
                <h2 className="font-serif text-lg font-semibold text-stone-900 leading-snug">
                  {selectedArticle.title}
                </h2>
                <p className="text-xs text-stone-500">
                  {selectedArticle.source} · {selectedArticle.location} · Relevant to your city ({userCity})
                </p>
              </div>
              <button
                type="button"
                onClick={closeModal}
                aria-label="Close AI news explainer"
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-100 hover:text-stone-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-5">
              {/* 3 Explanation Mode Switcher */}
              <div className="flex flex-wrap items-center gap-1.5 p-1 bg-stone-100 rounded-lg" role="tablist">
                {(
                  [
                    { id: 'simple', label: 'Simple Explanation' },
                    { id: 'detailed', label: 'Detailed Analysis' },
                    { id: 'action', label: 'What Can I Do About It?' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={aiMode === tab.id}
                    onClick={() => requestExplanation(selectedArticle, tab.id)}
                    className={`flex-1 px-3 py-2 rounded-md text-xs font-semibold transition-colors whitespace-nowrap ${
                      aiMode === tab.id
                        ? 'bg-white text-emerald-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              {aiLoading && (
                <div className="py-12 text-center space-y-2">
                  <Loader2 className="w-6 h-6 animate-spin text-emerald-700 mx-auto" />
                  <p className="text-sm text-stone-600">
                    Analyzing article summary with Gemini ({aiMode} mode)...
                  </p>
                </div>
              )}

              {aiError && (
                <div role="alert" className="bg-red-50 border border-red-200 rounded-xl p-4 text-xs text-red-800 space-y-2">
                  <p className="font-semibold">Could not generate AI explanation</p>
                  <p>{aiError}</p>
                </div>
              )}

              {explanation && !aiLoading && (
                <div className="space-y-5">
                  <div className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-1.5">
                    <h3 className="text-xs font-semibold text-stone-900">Plain-Language Summary</h3>
                    <p className="text-sm text-stone-800 leading-relaxed">{explanation.headlineSummary}</p>
                  </div>

                  {/* Strict separation: Reported Facts vs AI Interpretation */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-stone-900">
                      Reported Facts from Cited Article Summary
                    </h3>
                    <ul className="space-y-1.5 text-sm text-stone-700">
                      {explanation.reportedFacts.map((fact, idx) => (
                        <li key={idx} className="flex items-start gap-2">
                          <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
                          <span>{fact}</span>
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="border-t border-stone-200 pt-4 space-y-3">
                    <h3 className="text-xs font-semibold text-emerald-900">
                      AI Interpretation & Context (Not part of original article)
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-lg p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-emerald-950">How It Affects Ordinary Families</p>
                        <p className="text-xs text-stone-700 leading-relaxed">
                          {explanation.aiInterpretation.familyImpact}
                        </p>
                      </div>
                      <div className="bg-emerald-50/60 border border-emerald-200/80 rounded-lg p-3.5 space-y-1">
                        <p className="text-xs font-semibold text-emerald-950">Environmental Impact</p>
                        <p className="text-xs text-stone-700 leading-relaxed">
                          {explanation.aiInterpretation.environmentalImpact}
                        </p>
                      </div>
                    </div>
                    <div className="bg-stone-50 border border-stone-200 rounded-lg p-3.5 space-y-1">
                      <p className="text-xs font-semibold text-stone-900">Relevance to {userCity}</p>
                      <p className="text-xs text-stone-700 leading-relaxed">
                        {explanation.aiInterpretation.cityRelevance}
                      </p>
                    </div>
                  </div>

                  {/* Practical Actions */}
                  <div className="space-y-2">
                    <h3 className="text-xs font-semibold text-stone-900">Practical Steps You Can Take</h3>
                    <ol className="space-y-1.5 text-sm text-stone-700 list-decimal pl-5">
                      {explanation.practicalActions.map((act, idx) => (
                        <li key={idx}>{act}</li>
                      ))}
                    </ol>
                  </div>

                  {/* Uncertainties */}
                  {explanation.uncertainties.length > 0 && (
                    <div className="bg-amber-50/70 border border-amber-200 rounded-xl p-4 space-y-1.5">
                      <h3 className="text-xs font-semibold text-amber-950 flex items-center gap-1.5">
                        <HelpCircle className="w-4 h-4" aria-hidden="true" />
                        <span>Uncertainties & What Requires Reading the Full Report</span>
                      </h3>
                      <ul className="space-y-1 text-xs text-amber-950/90 list-disc pl-5">
                        {explanation.uncertainties.map((u, idx) => (
                          <li key={idx}>{u}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-stone-200 text-xs text-stone-500">
                    <p className="max-w-md">{explanation.disclaimer}</p>
                    <a
                      href={selectedArticle.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-emerald-800 hover:underline whitespace-nowrap"
                    >
                      <span>Verify Original Article</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
