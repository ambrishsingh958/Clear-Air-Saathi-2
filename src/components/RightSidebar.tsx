import React from 'react';
import { ArrowRight, Wind } from 'lucide-react';
import { classifyAqi } from '../lib/domain';
import {
  ChallengeItem,
  CityAqiReading,
  CommunityItem,
  NavTab,
  NewsArticle,
  UserProfile,
} from '../types';
import { Avatar } from './MediaPrimitives';

const CITIES = ['Delhi', 'Lucknow', 'Mumbai', 'Bengaluru', 'Pune', 'Kolkata', 'Chennai', 'Hyderabad', 'Jaipur', 'Ahmedabad'];

interface RightSidebarProps {
  cityAqi: CityAqiReading | null;
  selectedCity: string;
  onSelectCity: (city: string) => void;
  hashtags: { tag: string; count: number }[];
  headlines: NewsArticle[];
  communities: CommunityItem[];
  suggestedUsers: UserProfile[];
  challenges: ChallengeItem[];
  onSelectHashtag: (tag: string) => void;
  onNavigate: (tab: NavTab) => void;
  onOpenCommunity: (id: string) => void;
  onToggleJoinCommunity: (id: string) => void;
  onToggleFollow: (userId: string) => void;
  onViewProfile: (userId: string) => void;
}

export const RightSidebar: React.FC<RightSidebarProps> = React.memo(({
  cityAqi,
  selectedCity,
  onSelectCity,
  hashtags,
  headlines,
  communities,
  suggestedUsers,
  challenges,
  onSelectHashtag,
  onNavigate,
  onOpenCommunity,
  onToggleJoinCommunity,
  onToggleFollow,
  onViewProfile,
}) => {
  const aqiMeta = cityAqi ? classifyAqi(cityAqi.aqi) : null;

  return (
    <aside aria-label="Live AQI, headlines, and community discovery" className="space-y-4">
      {/* 1. Live AQI Widget */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
            <Wind className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <span>Live City AQI</span>
          </div>
          <label htmlFor="sidebar-city-select" className="sr-only">
            Select city for live AQI
          </label>
          <select
            id="sidebar-city-select"
            value={selectedCity}
            onChange={(e) => onSelectCity(e.target.value)}
            className="text-xs font-medium bg-stone-50 border border-stone-200 rounded-md px-2 py-1 text-stone-800"
          >
            {CITIES.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        {cityAqi && aqiMeta ? (
          <div className="space-y-2.5">
            <div className={`rounded-lg border p-3 ${aqiMeta.bgClass} ${aqiMeta.borderClass}`}>
              <div className="flex items-baseline justify-between">
                <span className={`font-mono text-2xl font-bold tabular-nums ${aqiMeta.textClass}`}>
                  {cityAqi.aqi}
                </span>
                <span className={`text-xs font-semibold ${aqiMeta.textClass}`}>{cityAqi.category}</span>
              </div>
              <p className="text-[11px] text-stone-700 mt-1 tabular-nums">
                PM2.5: {cityAqi.pm25} µg/m³ · PM10: {cityAqi.pm10} µg/m³
              </p>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">{cityAqi.outdoorGuidance}</p>
            <div className="flex items-center justify-between pt-1">
              <span className="text-[10px] text-stone-400">
                {cityAqi.isLive ? 'Open-Meteo Live Model' : 'Seasonal Baseline'}
              </span>
              <button
                type="button"
                onClick={() => onNavigate('clearair-tools')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline"
              >
                <span>Full Dashboard</span>
                <ArrowRight className="w-3 h-3" />
              </button>
            </div>
          </div>
        ) : (
          <p className="text-xs text-stone-500">Loading city AQI...</p>
        )}
      </section>

      {/* 2. Latest Environmental Headlines */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-stone-900">THE LATEST Headlines</h2>
          <button
            type="button"
            onClick={() => onNavigate('news')}
            className="text-xs font-semibold text-emerald-800 hover:underline"
          >
            All News
          </button>
        </div>
        <div className="divide-y divide-stone-100">
          {headlines.slice(0, 3).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => onNavigate('news')}
              className="w-full text-left py-2.5 first:pt-0 last:pb-0 group"
            >
              <p className="text-xs font-medium text-stone-800 group-hover:text-emerald-800 leading-snug line-clamp-2">
                {item.title}
              </p>
              <p className="text-[11px] text-stone-400 mt-0.5">
                {item.source} · {item.location}
              </p>
            </button>
          ))}
        </div>
      </section>

      {/* 3. Trending Hashtags */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-4 space-y-2.5">
        <h2 className="text-xs font-semibold text-stone-900">Trending Hashtags</h2>
        <div className="space-y-1.5">
          {hashtags.slice(0, 6).map((h) => (
            <button
              key={h.tag}
              type="button"
              onClick={() => onSelectHashtag(h.tag)}
              className="w-full flex items-center justify-between text-xs py-1 hover:text-emerald-800 transition-colors"
            >
              <span className="font-medium text-emerald-800">{h.tag}</span>
              <span className="font-mono text-[11px] text-stone-400 tabular-nums">{h.count} posts</span>
            </button>
          ))}
        </div>
      </section>

      {/* 4. Popular Communities */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-stone-900">Popular Communities</h2>
          <button
            type="button"
            onClick={() => onNavigate('communities')}
            className="text-xs font-semibold text-emerald-800 hover:underline"
          >
            Explore
          </button>
        </div>
        <div className="space-y-2.5">
          {communities.slice(0, 4).map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onOpenCommunity(c.id)}
                className="min-w-0 text-left group"
              >
                <p className="text-xs font-semibold text-stone-800 group-hover:text-emerald-800 truncate">{c.name}</p>
                <p className="text-[11px] text-stone-500 tabular-nums">
                  {c.city} · {c.membersCount} members
                </p>
              </button>
              <button
                type="button"
                onClick={() => onToggleJoinCommunity(c.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 ${
                  c.joined ? 'bg-stone-100 text-stone-700' : 'bg-emerald-800 text-white hover:bg-emerald-900'
                }`}
              >
                {c.joined ? 'Joined' : 'Join'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 5. Suggested People to Follow */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-4 space-y-3">
        <h2 className="text-xs font-semibold text-stone-900">Suggested People to Follow</h2>
        <div className="space-y-2.5">
          {suggestedUsers.slice(0, 4).map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onViewProfile(u.id)}
                className="flex items-center gap-2 min-w-0 text-left"
              >
                <Avatar initials={u.avatarInitials} color={u.avatarColor} size="xs" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-800 truncate">{u.displayName}</p>
                  <p className="text-[11px] text-stone-500 truncate">{u.city}</p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onToggleFollow(u.id)}
                className={`px-2.5 py-1 rounded-md text-[11px] font-semibold shrink-0 ${
                  u.isFollowing ? 'bg-stone-100 text-stone-700' : 'border border-emerald-800 text-emerald-900 hover:bg-emerald-50'
                }`}
              >
                {u.isFollowing ? 'Following' : 'Follow'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* 6. Active Green Challenges */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-4 space-y-2.5">
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-semibold text-stone-900">Current Green Challenges</h2>
          <button
            type="button"
            onClick={() => onNavigate('challenges')}
            className="text-xs font-semibold text-emerald-800 hover:underline"
          >
            All
          </button>
        </div>
        <div className="space-y-2">
          {challenges.slice(0, 3).map((ch) => (
            <button
              key={ch.id}
              type="button"
              onClick={() => onNavigate('challenges')}
              className="w-full text-left p-2.5 rounded-lg bg-stone-50 hover:bg-emerald-50/60 transition-colors"
            >
              <p className="text-xs font-semibold text-stone-900 leading-snug">{ch.title}</p>
              <p className="text-[11px] text-stone-500 mt-0.5 tabular-nums">
                {ch.participantsCount} joined · +{ch.pointsPerLog} pts/check-in
              </p>
            </button>
          ))}
        </div>
      </section>
    </aside>
  );
});
RightSidebar.displayName = 'RightSidebar';
