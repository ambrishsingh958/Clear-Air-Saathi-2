import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  Bookmark,
  Compass,
  Flame,
  Home,
  Leaf,
  Loader2,
  Menu,
  MessageSquare,
  Newspaper,
  Settings,
  Sparkles,
  Trophy,
  User,
  Users,
  Wind,
  X,
  ArrowRight,
} from 'lucide-react';
import { apiRequest, setAuthToken } from './lib/api';
import {
  ChallengeItem,
  CityAqiReading,
  CommunityItem,
  LeaderboardEntry,
  NavTab,
  NewsArticle,
  NotificationItem,
  PollutionReportItem,
  PostItem,
  StoryItem,
  UserProfile,
} from './types';
import { ErrorBoundary } from './components/ErrorBoundary';
import { Avatar } from './components/MediaPrimitives';
import { StoriesBar } from './components/StoriesBar';
import { PostComposer } from './components/PostComposer';
import { PostCard } from './components/PostCard';
import { RightSidebar } from './components/RightSidebar';
import { FloatingAiAssistant } from './components/FloatingAiAssistant';

// Route-level code splitting: secondary views load on demand to keep initial bundle lean
const NewsPortalView = lazy(() =>
  import('./components/NewsPortalView').then((m) => ({ default: m.NewsPortalView }))
);
const CommunitiesView = lazy(() =>
  import('./components/CommunitiesView').then((m) => ({ default: m.CommunitiesView }))
);
const PollutionReportView = lazy(() =>
  import('./components/PollutionReportView').then((m) => ({ default: m.PollutionReportView }))
);
const ChallengesView = lazy(() =>
  import('./components/ChallengesView').then((m) => ({ default: m.ChallengesView }))
);
const AiAssistantView = lazy(() =>
  import('./components/AiAssistantView').then((m) => ({ default: m.AiAssistantView }))
);
const ClearAirToolsView = lazy(() =>
  import('./components/ClearAirToolsView').then((m) => ({ default: m.ClearAirToolsView }))
);
const ExploreView = lazy(() =>
  import('./components/SocialUtilitiesViews').then((m) => ({ default: m.ExploreView }))
);
const MessagesView = lazy(() =>
  import('./components/SocialUtilitiesViews').then((m) => ({ default: m.MessagesView }))
);
const NotificationsView = lazy(() =>
  import('./components/SocialUtilitiesViews').then((m) => ({ default: m.NotificationsView }))
);
const ProfileView = lazy(() =>
  import('./components/SocialUtilitiesViews').then((m) => ({ default: m.ProfileView }))
);
const SettingsModerationView = lazy(() =>
  import('./components/SettingsModerationView').then((m) => ({ default: m.SettingsModerationView }))
);

const ViewLoadingFallback: React.FC = () => (
  <div className="bg-white border border-stone-200/90 rounded-xl p-10 text-center space-y-2">
    <Loader2 className="w-5 h-5 animate-spin text-emerald-700 mx-auto" />
    <p className="text-xs text-stone-500">Loading view...</p>
  </div>
);

const NAV_ITEMS: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'explore', label: 'Explore', icon: Compass },
  { id: 'news', label: 'Latest News', icon: Newspaper },
  { id: 'my-feed', label: 'My Feed', icon: Bookmark },
  { id: 'stories', label: 'Stories', icon: Flame },
  { id: 'communities', label: 'Communities', icon: Users },
  { id: 'ai-assistant', label: 'AI Assistant', icon: Sparkles },
  { id: 'challenges', label: 'Clean Air Challenges', icon: Trophy },
  { id: 'report-pollution', label: 'Report Pollution', icon: AlertTriangle },
  { id: 'clearair-tools', label: 'AQI & ClearAir Tools', icon: Wind },
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'messages', label: 'Messages', icon: MessageSquare },
  { id: 'profile', label: 'My Profile', icon: User },
  { id: 'settings', label: 'Settings', icon: Settings },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<NavTab>('home');
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);

  // Auth & profile state
  const [currentUser, setCurrentUser] = useState<UserProfile | null>(null);
  const [viewedProfileId, setViewedProfileId] = useState<string>('u_ananya');
  const [messagePeerId, setMessagePeerId] = useState<string | null>(null);
  const [selectedCommunityId, setSelectedCommunityId] = useState<string | null>(null);

  // Feed & discovery state
  const [homePosts, setHomePosts] = useState<PostItem[]>([]);
  const [homeHasMore, setHomeHasMore] = useState(false);
  const [homeFeedMode, setHomeFeedMode] = useState<'all' | 'trending'>('all');
  const [myFeedSubTab, setMyFeedSubTab] = useState<'following' | 'bookmarked'>('following');
  const [myFeedPosts, setMyFeedPosts] = useState<PostItem[]>([]);
  const [activeHashtag, setActiveHashtag] = useState('');
  const [loadingPosts, setLoadingPosts] = useState(false);

  // Domain data state
  const [stories, setStories] = useState<StoryItem[]>([]);
  const [communities, setCommunities] = useState<CommunityItem[]>([]);
  const [suggestedUsers, setSuggestedUsers] = useState<UserProfile[]>([]);
  const [hashtags, setHashtags] = useState<{ tag: string; count: number }[]>([]);
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [unreadNotifications, setUnreadNotifications] = useState(0);

  // Live AQI & News
  const [selectedCity, setSelectedCity] = useState('Delhi');
  const [cityAqi, setCityAqi] = useState<CityAqiReading | null>(null);
  const [newsArticles, setNewsArticles] = useState<NewsArticle[]>([]);
  const [newsIsLive, setNewsIsLive] = useState(false);
  const [newsNotice, setNewsNotice] = useState('');
  const [newsLoading, setNewsLoading] = useState(false);

  // Pollution reports & Challenges
  const [pollutionReports, setPollutionReports] = useState<PollutionReportItem[]>([]);
  const [pollutionDisclaimer, setPollutionDisclaimer] = useState('');
  const [challenges, setChallenges] = useState<ChallengeItem[]>([]);
  const [weeklyLeaderboard, setWeeklyLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [monthlyLeaderboard, setMonthlyLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [scoringFormula, setScoringFormula] = useState('');

  const bootedRef = useRef(false);

  const loadPosts = useCallback(
    async (offset = 0, append = false, mode = homeFeedMode, tag = activeHashtag) => {
      setLoadingPosts(true);
      try {
        const params = new URLSearchParams({
          feed: mode,
          limit: '8',
          offset: String(offset),
        });
        if (tag) params.set('hashtag', tag);
        const res = await apiRequest<{ posts: PostItem[]; hasMore: boolean }>(`/api/posts?${params.toString()}`);
        setHomePosts((prev) => (append ? [...prev, ...res.posts] : res.posts));
        setHomeHasMore(res.hasMore);
      } finally {
        setLoadingPosts(false);
      }
    },
    [homeFeedMode, activeHashtag]
  );

  const loadMyFeed = useCallback(
    async (sub = myFeedSubTab) => {
      const res = await apiRequest<{ posts: PostItem[] }>(`/api/posts?feed=${sub}&limit=20`);
      setMyFeedPosts(res.posts);
    },
    [myFeedSubTab]
  );

  const loadNews = useCallback(async () => {
    setNewsLoading(true);
    try {
      const res = await apiRequest<{
        articles: NewsArticle[];
        isLive: boolean;
        sourceNotice: string;
      }>('/api/news');
      setNewsArticles(res.articles);
      setNewsIsLive(res.isLive);
      setNewsNotice(res.sourceNotice);
    } finally {
      setNewsLoading(false);
    }
  }, []);

  const loadAqi = useCallback(async (city: string) => {
    const reading = await apiRequest<CityAqiReading>(`/api/aqi?city=${encodeURIComponent(city)}`);
    setCityAqi(reading);
  }, []);

  const loadStories = useCallback(async () => {
    const res = await apiRequest<{ stories: StoryItem[] }>('/api/stories');
    setStories(res.stories);
  }, []);

  const loadCommunities = useCallback(async () => {
    const res = await apiRequest<{ communities: CommunityItem[] }>('/api/communities');
    setCommunities(res.communities);
  }, []);

  const loadDiscovery = useCallback(async () => {
    const [usersRes, tagsRes] = await Promise.all([
      apiRequest<{ users: UserProfile[] }>('/api/users/suggested'),
      apiRequest<{ hashtags: { tag: string; count: number }[] }>('/api/trending/hashtags'),
    ]);
    setSuggestedUsers(usersRes.users);
    setHashtags(tagsRes.hashtags);
  }, []);

  const loadPollutionReports = useCallback(async () => {
    const repRes = await apiRequest<{ reports: PollutionReportItem[]; disclaimer: string }>('/api/pollution-reports');
    setPollutionReports(repRes.reports);
    setPollutionDisclaimer(repRes.disclaimer);
  }, []);

  const loadChallenges = useCallback(async () => {
    const chRes = await apiRequest<{
      challenges: ChallengeItem[];
      weeklyLeaderboard: LeaderboardEntry[];
      monthlyLeaderboard: LeaderboardEntry[];
      scoringFormula: string;
    }>('/api/challenges');
    setChallenges(chRes.challenges);
    setWeeklyLeaderboard(chRes.weeklyLeaderboard);
    setMonthlyLeaderboard(chRes.monthlyLeaderboard);
    setScoringFormula(chRes.scoringFormula);
  }, []);

  const loadAllSocialData = useCallback(async () => {
    await Promise.all([
      loadStories(),
      loadCommunities(),
      loadDiscovery(),
      loadPollutionReports(),
      loadChallenges(),
    ]);
  }, [loadStories, loadCommunities, loadDiscovery, loadPollutionReports, loadChallenges]);

  const loadNotifications = useCallback(async () => {
    try {
      const res = await apiRequest<{ notifications: NotificationItem[]; unreadCount: number }>(
        '/api/notifications'
      );
      setNotifications(res.notifications);
      setUnreadNotifications(res.unreadCount);
    } catch {
      setNotifications([]);
      setUnreadNotifications(0);
    }
  }, []);

  const refreshCurrentUser = useCallback(async () => {
    try {
      const res = await apiRequest<{ user: UserProfile }>('/api/auth/me');
      setCurrentUser(res.user);
    } catch {
      // ignore
    }
  }, []);

  // Boot sequence: create seamless non-admin demo session + fetch initial data once
  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const session = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/demo-session', {
          method: 'POST',
        });
        if (!active) return;
        setAuthToken(session.token);
        setCurrentUser(session.user);
        setViewedProfileId(session.user.id);
        setSelectedCity(session.user.city || 'Delhi');
      } catch {
        // Proceed read-only if demo session unavailable
      }
      await Promise.all([
        loadPosts(0, false, 'all', ''),
        loadAllSocialData(),
        loadNews(),
        loadNotifications(),
      ]);
      if (active) {
        bootedRef.current = true;
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    loadAqi(selectedCity);
  }, [selectedCity, loadAqi]);

  useEffect(() => {
    // Avoid duplicating the initial /api/posts fetch already triggered during boot
    if (!bootedRef.current) return;
    if (activeTab === 'home' || activeTab === 'explore') {
      loadPosts(0, false, activeTab === 'explore' ? 'trending' : homeFeedMode, activeHashtag);
    } else if (activeTab === 'my-feed') {
      loadMyFeed(myFeedSubTab);
    } else if (activeTab === 'notifications') {
      loadNotifications();
    }
  }, [activeTab, homeFeedMode, activeHashtag, myFeedSubTab, loadPosts, loadMyFeed, loadNotifications]);

  const navigateTo = useCallback(
    (tab: NavTab) => {
      if (tab === 'profile' && currentUser) {
        setViewedProfileId(currentUser.id);
      }
      setActiveTab(tab);
      setMobileDrawerOpen(false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [currentUser]
  );

  const handleViewProfile = useCallback((userId: string) => {
    setViewedProfileId(userId);
    setActiveTab('profile');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }, []);

  const handleSelectHashtag = useCallback((tag: string) => {
    setActiveHashtag(tag);
    setActiveTab((prev) => (prev === 'explore' || prev === 'home' ? prev : 'explore'));
  }, []);

  const handleRequireAuth = useCallback(() => {
    navigateTo('settings');
  }, [navigateTo]);

  const handleOpenCommunity = useCallback(
    (id: string) => {
      setSelectedCommunityId(id);
      navigateTo('communities');
    },
    [navigateTo]
  );

  const handleToggleFollow = useCallback(
    async (userId: string) => {
      if (!currentUser) {
        navigateTo('settings');
        return;
      }
      await apiRequest(`/api/users/${userId}/follow`, { method: 'POST' });
      await Promise.all([loadDiscovery(), loadPosts(0, false, homeFeedMode, activeHashtag), refreshCurrentUser()]);
    },
    [currentUser, navigateTo, loadDiscovery, loadPosts, homeFeedMode, activeHashtag, refreshCurrentUser]
  );

  const handleToggleJoinCommunity = useCallback(
    async (communityId: string) => {
      if (!currentUser) {
        navigateTo('settings');
        return;
      }
      await apiRequest(`/api/communities/${communityId}/join`, { method: 'POST' });
      await Promise.all([loadCommunities(), refreshCurrentUser()]);
    },
    [currentUser, navigateTo, loadCommunities, refreshCurrentUser]
  );

  const handleMarkAllRead = useCallback(async () => {
    await apiRequest('/api/notifications/read-all', { method: 'POST' });
    loadNotifications();
  }, [loadNotifications]);

  const handleHomePostMutated = useCallback(() => {
    loadPosts(0, false, homeFeedMode, activeHashtag);
    loadDiscovery();
  }, [loadPosts, homeFeedMode, activeHashtag, loadDiscovery]);

  const leadNews = newsArticles[0] || null;

  return (
    <ErrorBoundary>
    <div className="min-h-screen bg-[#F5F7F5] text-[#142019] flex flex-col">
      {/* Slim Mobile Top Header (strictly under 15% mobile sticky cap) */}
      <header className="lg:hidden sticky top-0 z-30 bg-white/98 border-b border-stone-200 px-4 h-13 flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => navigateTo('home')}
          className="font-serif text-lg font-semibold text-emerald-950 tracking-tight whitespace-nowrap shrink-0"
        >
          ClearAir Saathi
        </button>

        <div className="flex items-center gap-2">
          {cityAqi && (
            <button
              type="button"
              onClick={() => navigateTo('clearair-tools')}
              className="text-xs font-medium text-stone-700 px-2.5 py-1 rounded-md bg-stone-100 whitespace-nowrap"
            >
              {cityAqi.city} AQI <span className="font-mono font-semibold tabular-nums">{cityAqi.aqi}</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open full navigation menu"
            className="p-2 rounded-lg text-stone-700 hover:bg-stone-100"
          >
            <Menu className="w-5 h-5" />
          </button>
        </div>
      </header>

      {/* Mobile Full Menu Drawer */}
      {mobileDrawerOpen && (
        <div className="lg:hidden fixed inset-0 z-50 bg-stone-950/60 flex">
          <div className="bg-white w-72 max-w-[85vw] h-full p-4 overflow-y-auto flex flex-col justify-between">
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <span className="font-serif text-lg font-semibold text-emerald-950">ClearAir Saathi</span>
                <button
                  type="button"
                  onClick={() => setMobileDrawerOpen(false)}
                  aria-label="Close navigation menu"
                  className="p-1.5 rounded-lg text-stone-600"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
              <nav aria-label="Mobile menu" className="space-y-1">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center justify-between px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                        active ? 'bg-emerald-800 text-white' : 'text-stone-700 hover:bg-stone-100'
                      }`}
                    >
                      <span className="flex items-center gap-3">
                        <Icon className="w-4 h-4" />
                        <span>{item.label}</span>
                      </span>
                      {item.id === 'notifications' && unreadNotifications > 0 && (
                        <span className="font-mono text-xs tabular-nums">{unreadNotifications}</span>
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss menu backdrop"
            className="flex-1"
            onClick={() => setMobileDrawerOpen(false)}
          />
        </div>
      )}

      {/* Main 3-Column Desktop Shell */}
      <div className="flex-1 max-w-[1440px] w-full mx-auto px-3 sm:px-5 lg:px-6 py-4 lg:py-6 pb-20 lg:pb-10">
        <div className="grid grid-cols-1 lg:grid-cols-[248px_minmax(0,1fr)] xl:grid-cols-[248px_minmax(0,1fr)_316px] gap-6 items-start">
          {/* LEFT SIDEBAR (Desktop) */}
          <aside className="hidden lg:block sticky top-6">
            <div className="bg-white border border-stone-200/90 rounded-xl p-3.5 space-y-4">
              <button
                type="button"
                onClick={() => navigateTo('home')}
                className="flex items-center gap-2.5 px-2 pt-1 text-left w-full"
              >
                <div className="w-8 h-8 rounded-lg bg-emerald-800 text-white flex items-center justify-center shrink-0">
                  <Leaf className="w-4 h-4" aria-hidden="true" />
                </div>
                <span className="font-serif text-[17px] font-semibold text-emerald-950 tracking-tight whitespace-nowrap">
                  ClearAir Saathi
                </span>
              </button>

              <nav aria-label="Primary navigation" className="space-y-0.5">
                {NAV_ITEMS.map((item) => {
                  const Icon = item.icon;
                  const active = activeTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => navigateTo(item.id)}
                      className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                        active
                          ? 'bg-emerald-800 text-white'
                          : 'text-stone-700 hover:bg-stone-100 hover:text-stone-950'
                      }`}
                    >
                      <span className="flex items-center gap-2.5 truncate">
                        <Icon className="w-4 h-4 shrink-0" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      {item.id === 'notifications' && unreadNotifications > 0 && (
                        <span
                          className={`font-mono text-[11px] tabular-nums ${
                            active ? 'text-emerald-100' : 'text-emerald-800 font-semibold'
                          }`}
                        >
                          {unreadNotifications}
                        </span>
                      )}
                    </button>
                  );
                })}
              </nav>

              {/* Active Account Mini Card */}
              <div className="pt-3 border-t border-stone-100 px-1.5">
                {currentUser ? (
                  <button
                    type="button"
                    onClick={() => handleViewProfile(currentUser.id)}
                    className="w-full flex items-center gap-2.5 text-left hover:bg-stone-50 p-1.5 rounded-lg transition-colors"
                  >
                    <Avatar
                      initials={currentUser.avatarInitials}
                      color={currentUser.avatarColor}
                      size="sm"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-stone-900 truncate">{currentUser.displayName}</p>
                      <p className="text-[11px] text-stone-500 truncate">
                        @{currentUser.username} · <span className="font-mono tabular-nums">{currentUser.points}</span> pts
                      </p>
                    </div>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => navigateTo('settings')}
                    className="w-full py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900"
                  >
                    Sign In / Join
                  </button>
                )}
              </div>
            </div>
          </aside>

          {/* CENTER FEED / ACTIVE VIEW */}
          <main className="min-w-0 space-y-5">
            {activeTab === 'home' && (
              <>
                {/* Stories Carousel */}
                <StoriesBar
                  stories={stories}
                  currentUser={currentUser}
                  onStoriesChanged={loadStories}
                  onRequireAuth={handleRequireAuth}
                />

                {/* Post Composer */}
                <PostComposer
                  currentUser={currentUser}
                  cityAqi={cityAqi}
                  communities={communities}
                  onPostCreated={() => {
                    loadPosts(0, false, homeFeedMode, activeHashtag);
                    loadDiscovery();
                    refreshCurrentUser();
                  }}
                  onRequireAuth={handleRequireAuth}
                />

                {/* News Highlight Strip inside Home Feed */}
                {leadNews && (
                  <section className="bg-white border border-stone-200/90 rounded-xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <p className="text-xs font-semibold text-emerald-800">
                        THE LATEST – Clean Air News · {leadNews.isLive ? leadNews.source : 'Sample Briefing'}
                      </p>
                      <p className="font-serif text-base font-semibold text-stone-900 leading-snug">
                        {leadNews.title}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => navigateTo('news')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-emerald-800 text-emerald-900 text-xs font-semibold hover:bg-emerald-50 whitespace-nowrap shrink-0"
                    >
                      <span>Read & Explain with AI</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                  </section>
                )}

                {/* Feed Controls */}
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-1 p-1 bg-white border border-stone-200 rounded-lg">
                    <button
                      type="button"
                      onClick={() => setHomeFeedMode('all')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                        homeFeedMode === 'all' ? 'bg-emerald-800 text-white' : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Latest Community
                    </button>
                    <button
                      type="button"
                      onClick={() => setHomeFeedMode('trending')}
                      className={`px-3 py-1.5 rounded-md text-xs font-semibold transition-colors ${
                        homeFeedMode === 'trending' ? 'bg-emerald-800 text-white' : 'text-stone-600 hover:text-stone-900'
                      }`}
                    >
                      Trending Posts
                    </button>
                  </div>

                  {activeHashtag && (
                    <button
                      type="button"
                      onClick={() => setActiveHashtag('')}
                      className="text-xs font-medium text-emerald-800 hover:underline"
                    >
                      Filtering by {activeHashtag} · Clear
                    </button>
                  )}
                </div>

                {/* Paginated Posts Feed */}
                <div className="space-y-4">
                  {loadingPosts && homePosts.length === 0 ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
                      Loading community feed...
                    </div>
                  ) : homePosts.length === 0 ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
                      No posts match this filter yet. Be the first to share a clean-air update!
                    </div>
                  ) : (
                    homePosts.map((post) => (
                      <PostCard
                        key={post.id}
                        post={post}
                        currentUser={currentUser}
                        onSelectHashtag={handleSelectHashtag}
                        onViewProfile={handleViewProfile}
                        onPostMutated={handleHomePostMutated}
                        onRequireAuth={handleRequireAuth}
                      />
                    ))
                  )}

                  {homeHasMore && (
                    <div className="text-center pt-2">
                      <button
                        type="button"
                        onClick={() => loadPosts(homePosts.length, true, homeFeedMode, activeHashtag)}
                        disabled={loadingPosts}
                        className="px-5 py-2.5 rounded-lg bg-white border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                      >
                        {loadingPosts ? 'Loading...' : 'Load More Posts'}
                      </button>
                    </div>
                  )}
                </div>
              </>
            )}

            <Suspense fallback={<ViewLoadingFallback />}>
              {activeTab === 'explore' && (
                <ExploreView
                  posts={homePosts}
                  hashtags={hashtags}
                  suggestedUsers={suggestedUsers}
                  currentUser={currentUser}
                  activeHashtag={activeHashtag}
                  onSelectHashtag={handleSelectHashtag}
                  onViewProfile={handleViewProfile}
                  onFollowToggle={handleToggleFollow}
                  onRefreshPosts={() => loadPosts(0, false, 'trending', activeHashtag)}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'news' && (
                <NewsPortalView
                  articles={newsArticles}
                  isLive={newsIsLive}
                  sourceNotice={newsNotice}
                  loading={newsLoading}
                  userCity={selectedCity}
                  onRefresh={loadNews}
                />
              )}

              {activeTab === 'my-feed' && (
                <div className="space-y-4">
                  <header className="bg-white border border-stone-200/90 rounded-xl p-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h1 className="font-serif text-2xl font-semibold text-stone-900">My Feed & Saved Posts</h1>
                      <p className="text-xs text-stone-500 mt-0.5">
                        Updates from people you follow and environmental guides you bookmarked.
                      </p>
                    </div>
                    <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
                      <button
                        type="button"
                        onClick={() => setMyFeedSubTab('following')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                          myFeedSubTab === 'following' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600'
                        }`}
                      >
                        Following
                      </button>
                      <button
                        type="button"
                        onClick={() => setMyFeedSubTab('bookmarked')}
                        className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
                          myFeedSubTab === 'bookmarked' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600'
                        }`}
                      >
                        Saved Bookmarks
                      </button>
                    </div>
                  </header>

                  {myFeedPosts.length === 0 ? (
                    <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
                      {myFeedSubTab === 'bookmarked'
                        ? 'No saved posts yet. Click Save on any post to bookmark it here.'
                        : 'Follow members in Explore to build your personalized following feed.'}
                    </div>
                  ) : (
                    myFeedPosts.map((p) => (
                      <PostCard
                        key={p.id}
                        post={p}
                        currentUser={currentUser}
                        onSelectHashtag={handleSelectHashtag}
                        onViewProfile={handleViewProfile}
                        onPostMutated={() => loadMyFeed(myFeedSubTab)}
                        onRequireAuth={handleRequireAuth}
                      />
                    ))
                  )}
                </div>
              )}

              {activeTab === 'stories' && (
                <StoriesBar
                  stories={stories}
                  currentUser={currentUser}
                  onStoriesChanged={loadStories}
                  onRequireAuth={handleRequireAuth}
                  expandedGrid
                />
              )}

              {activeTab === 'communities' && (
                <CommunitiesView
                  communities={communities}
                  currentUser={currentUser}
                  cityAqi={cityAqi}
                  selectedCommunityId={selectedCommunityId}
                  onSelectCommunity={setSelectedCommunityId}
                  onCommunitiesChanged={() => {
                    loadCommunities();
                    refreshCurrentUser();
                  }}
                  onSelectHashtag={handleSelectHashtag}
                  onViewProfile={handleViewProfile}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'ai-assistant' && (
                <AiAssistantView
                  cityAqi={cityAqi}
                  currentUser={currentUser}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'challenges' && (
                <ChallengesView
                  challenges={challenges}
                  weeklyLeaderboard={weeklyLeaderboard}
                  monthlyLeaderboard={monthlyLeaderboard}
                  scoringFormula={scoringFormula}
                  currentUser={currentUser}
                  onChallengesChanged={() => {
                    loadChallenges();
                    refreshCurrentUser();
                    loadPosts(0, false, homeFeedMode, activeHashtag);
                  }}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'report-pollution' && (
                <PollutionReportView
                  reports={pollutionReports}
                  disclaimer={pollutionDisclaimer}
                  currentUser={currentUser}
                  onReportsChanged={loadPollutionReports}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'clearair-tools' && (
                <ClearAirToolsView
                  cityAqi={cityAqi}
                  selectedCity={selectedCity}
                  onSelectCity={setSelectedCity}
                  currentUser={currentUser}
                  onSharedToFeed={() => loadPosts(0, false, homeFeedMode, activeHashtag)}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'notifications' && (
                <NotificationsView
                  notifications={notifications}
                  onMarkAllRead={handleMarkAllRead}
                  onNavigate={navigateTo}
                />
              )}

              {activeTab === 'messages' && (
                <MessagesView
                  currentUser={currentUser}
                  suggestedUsers={suggestedUsers}
                  initialPeerId={messagePeerId}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'profile' && (
                <ProfileView
                  profileUserId={viewedProfileId}
                  currentUser={currentUser}
                  onProfileUpdated={() => {
                    refreshCurrentUser();
                    loadDiscovery();
                  }}
                  onStartMessage={(peerId) => {
                    setMessagePeerId(peerId);
                    navigateTo('messages');
                  }}
                  onSelectHashtag={handleSelectHashtag}
                  onViewProfile={handleViewProfile}
                  onRequireAuth={handleRequireAuth}
                />
              )}

              {activeTab === 'settings' && (
                <SettingsModerationView
                  currentUser={currentUser}
                  onAuthChanged={(u) => {
                    setCurrentUser(u);
                    if (u) setViewedProfileId(u.id);
                  }}
                  onDataRefresh={() => {
                    loadAllSocialData();
                    loadPosts(0, false, homeFeedMode, activeHashtag);
                    loadNotifications();
                  }}
                />
              )}
            </Suspense>

            {/* Quiet Brand Mission Footer */}
            <footer className="pt-6 pb-2 text-center border-t border-stone-200/80 space-y-1">
              <p className="font-serif text-sm font-medium text-emerald-950">
                CLEARAIR SAATHI – A place where every voice matters, every action counts, and every community works together for cleaner air.
              </p>
              <p className="text-[11px] text-stone-500">
                Reference AQI readings and verified environmental news are kept clearly distinct from unverified citizen observations and AI explanations.
              </p>
            </footer>
          </main>

          {/* RIGHT SIDEBAR (XL Desktop 3-Column Layout) */}
          <div className="hidden xl:block sticky top-6">
            <RightSidebar
              cityAqi={cityAqi}
              selectedCity={selectedCity}
              onSelectCity={setSelectedCity}
              hashtags={hashtags}
              headlines={newsArticles}
              communities={communities}
              suggestedUsers={suggestedUsers}
              challenges={challenges}
              onSelectHashtag={handleSelectHashtag}
              onNavigate={navigateTo}
              onOpenCommunity={handleOpenCommunity}
              onToggleJoinCommunity={handleToggleJoinCommunity}
              onToggleFollow={handleToggleFollow}
              onViewProfile={handleViewProfile}
            />
          </div>
        </div>
      </div>

      {/* Modern Mobile Bottom Navigation Bar */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 inset-x-0 z-30 bg-white/98 border-t border-stone-200 px-2 h-15 grid grid-cols-5 items-center"
      >
        {(
          [
            { id: 'home', label: 'Home', icon: Home },
            { id: 'news', label: 'News', icon: Newspaper },
            { id: 'explore', label: 'Explore', icon: Compass },
            { id: 'ai-assistant', label: 'AI Hub', icon: Sparkles },
            { id: 'profile', label: 'Profile', icon: User },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTo(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 min-h-[44px] text-[11px] font-medium transition-colors ${
                active ? 'text-emerald-800 font-semibold' : 'text-stone-500'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
      {/* Floating Bottom-Right Corner AI Assistant */}
      <FloatingAiAssistant
        cityAqi={cityAqi}
        currentUser={currentUser}
        hidden={activeTab === 'ai-assistant'}
        onOpenFullHub={() => navigateTo('ai-assistant')}
      />
    </div>
    </ErrorBoundary>
  );
}
