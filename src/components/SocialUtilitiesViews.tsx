import React, { useEffect, useState } from 'react';
import {
  Award,
  Bell,
  CheckCheck,
  MapPin,
  MessageSquare,
  Search,
  Send,
  Users,
  Edit3,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { formatRelativeTime } from '../lib/domain';
import {
  DirectMessage,
  MessageThread,
  NavTab,
  NotificationItem,
  PostItem,
  UserProfile,
} from '../types';
import { Avatar } from './MediaPrimitives';
import { PostCard } from './PostCard';

/* ===================== EXPLORE & TRENDING VIEW ===================== */

interface ExploreViewProps {
  posts: PostItem[];
  hashtags: { tag: string; count: number }[];
  suggestedUsers: UserProfile[];
  currentUser: UserProfile | null;
  activeHashtag: string;
  onSelectHashtag: (tag: string) => void;
  onViewProfile: (userId: string) => void;
  onFollowToggle: (userId: string) => void;
  onRefreshPosts: () => void;
  onRequireAuth: () => void;
}

const EXPLORE_CATS = [
  'All',
  'Community Campaign',
  'Environmental Awareness',
  'Sustainable Achievement',
  'Local Air Update',
  'Community Event',
];

export const ExploreView: React.FC<ExploreViewProps> = ({
  posts,
  hashtags,
  suggestedUsers,
  currentUser,
  activeHashtag,
  onSelectHashtag,
  onViewProfile,
  onFollowToggle,
  onRefreshPosts,
  onRequireAuth,
}) => {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('All');

  const filtered = posts.filter((p) => {
    if (category !== 'All' && p.category !== category) return false;
    if (activeHashtag && !p.hashtags.some((h) => h.toLowerCase() === activeHashtag.toLowerCase())) {
      return false;
    }
    if (query.trim()) {
      const q = query.trim().toLowerCase();
      const hay = `${p.content} ${p.author.displayName} ${p.city} ${p.hashtags.join(' ')}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <header className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-stone-900">Explore & Trending</h1>
          <p className="text-sm text-stone-600 mt-1">
            Discover viral clean-air campaigns, top local contributors, trending environmental hashtags, and sustainability tips.
          </p>
        </div>

        <div className="relative">
          <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search posts, creators, cities, or #hashtags..."
            aria-label="Search Explore feed"
            className="w-full pl-10 pr-4 py-2.5 text-sm bg-stone-50 border border-stone-200 rounded-lg focus:bg-white focus:border-emerald-700 focus:outline-none"
          />
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar">
          {EXPLORE_CATS.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategory(cat)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors ${
                category === cat ? 'bg-emerald-800 text-white' : 'bg-stone-100 text-stone-700 hover:bg-stone-200'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>

        {/* Trending hashtags row */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 pt-1 border-t border-stone-100 text-xs">
          <span className="font-semibold text-stone-700">Trending:</span>
          {activeHashtag && (
            <button
              type="button"
              onClick={() => onSelectHashtag('')}
              className="text-stone-600 underline"
            >
              Clear {activeHashtag}
            </button>
          )}
          {hashtags.slice(0, 7).map((h) => (
            <button
              key={h.tag}
              type="button"
              onClick={() => onSelectHashtag(activeHashtag === h.tag ? '' : h.tag)}
              className={`font-medium transition-colors ${
                activeHashtag === h.tag ? 'text-emerald-950 underline' : 'text-emerald-700 hover:text-emerald-900'
              }`}
            >
              {h.tag} <span className="text-stone-400 font-mono tabular-nums">({h.count})</span>
            </button>
          ))}
        </div>
      </header>

      {/* Popular Creators Strip */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-3">
        <h2 className="text-sm font-semibold text-stone-900">Popular Clean-Air Creators</h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {suggestedUsers.slice(0, 4).map((u) => (
            <div key={u.id} className="flex items-center justify-between gap-3 p-3 rounded-lg bg-stone-50 border border-stone-200/70">
              <button
                type="button"
                onClick={() => onViewProfile(u.id)}
                className="flex items-center gap-2.5 min-w-0 text-left"
              >
                <Avatar initials={u.avatarInitials} color={u.avatarColor} size="sm" />
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-stone-900 truncate">{u.displayName}</p>
                  <p className="text-[11px] text-stone-500 truncate">
                    {u.city} · <span className="font-mono tabular-nums">{u.points}</span> pts
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onFollowToggle(u.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap ${
                  u.isFollowing
                    ? 'bg-stone-200 text-stone-800'
                    : 'bg-emerald-800 text-white hover:bg-emerald-900'
                }`}
              >
                {u.isFollowing ? 'Following' : 'Follow'}
              </button>
            </div>
          ))}
        </div>
      </section>

      {/* Trending Posts */}
      <div className="space-y-4">
        {filtered.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
            No trending posts match your current search or hashtag filter.
          </div>
        ) : (
          filtered.map((post) => (
            <PostCard
              key={post.id}
              post={post}
              currentUser={currentUser}
              onSelectHashtag={onSelectHashtag}
              onViewProfile={onViewProfile}
              onPostMutated={onRefreshPosts}
              onRequireAuth={onRequireAuth}
            />
          ))
        )}
      </div>
    </div>
  );
};

/* ===================== PRIVATE MESSAGES VIEW ===================== */

interface MessagesViewProps {
  currentUser: UserProfile | null;
  suggestedUsers: UserProfile[];
  initialPeerId?: string | null;
  onRequireAuth: () => void;
}

export const MessagesView: React.FC<MessagesViewProps> = ({
  currentUser,
  suggestedUsers,
  initialPeerId = null,
  onRequireAuth,
}) => {
  const [threads, setThreads] = useState<MessageThread[]>([]);
  const [activePeer, setActivePeer] = useState<{
    id: string;
    displayName: string;
    username: string;
    avatarColor: string;
    avatarInitials: string;
  } | null>(null);
  const [messages, setMessages] = useState<DirectMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadThreads = async () => {
    if (!currentUser) return;
    const res = await apiRequest<{ threads: MessageThread[] }>('/api/messages/threads');
    setThreads(res.threads);
    if (!activePeer && res.threads.length > 0 && !initialPeerId) {
      setActivePeer(res.threads[0].peer);
    }
  };

  useEffect(() => {
    loadThreads();
  }, [currentUser?.id]);

  useEffect(() => {
    if (initialPeerId) {
      const found = suggestedUsers.find((u) => u.id === initialPeerId);
      if (found) {
        setActivePeer({
          id: found.id,
          displayName: found.displayName,
          username: found.username,
          avatarColor: found.avatarColor,
          avatarInitials: found.avatarInitials,
        });
      }
    }
  }, [initialPeerId, suggestedUsers]);

  useEffect(() => {
    if (!currentUser || !activePeer) return;
    apiRequest<{ messages: DirectMessage[] }>(`/api/messages/${activePeer.id}`).then((r) =>
      setMessages(r.messages)
    );
  }, [activePeer?.id, currentUser?.id]);

  const handleSend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!activePeer || !draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const res = await apiRequest<{ message: DirectMessage }>(`/api/messages/${activePeer.id}`, {
        method: 'POST',
        body: JSON.stringify({ content: draft.trim() }),
      });
      setMessages((prev) => [...prev, res.message]);
      setDraft('');
      loadThreads();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Message could not be sent.');
    } finally {
      setSending(false);
    }
  };

  if (!currentUser) {
    return (
      <div className="bg-white border border-stone-200 rounded-xl p-8 text-center space-y-3">
        <p className="text-sm font-semibold text-stone-900">Sign in to access private messages</p>
        <p className="text-xs text-stone-500">Direct messages are protected by participant-only access controls.</p>
        <button
          type="button"
          onClick={onRequireAuth}
          className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  return (
    <section className="bg-white border border-stone-200/90 rounded-xl overflow-hidden grid grid-cols-1 md:grid-cols-12 min-h-[540px]">
      {/* Left Threads Rail */}
      <div className="md:col-span-5 border-b md:border-b-0 md:border-r border-stone-200 p-4 space-y-4">
        <div>
          <h1 className="font-serif text-xl font-semibold text-stone-900">Messages</h1>
          <p className="text-xs text-stone-500">Private conversations with verified access controls</p>
        </div>

        <div className="space-y-1.5">
          {threads.map((t) => (
            <button
              key={t.peer.id}
              type="button"
              onClick={() => setActivePeer(t.peer)}
              className={`w-full flex items-start gap-2.5 p-2.5 rounded-lg text-left transition-colors ${
                activePeer?.id === t.peer.id ? 'bg-emerald-50 border border-emerald-200' : 'hover:bg-stone-50'
              }`}
            >
              <Avatar initials={t.peer.avatarInitials} color={t.peer.avatarColor} size="sm" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-900 truncate">{t.peer.displayName}</span>
                  <span className="text-[11px] text-stone-400 shrink-0">{formatRelativeTime(t.lastAt)}</span>
                </div>
                <p className="text-xs text-stone-600 truncate mt-0.5">{t.lastMessage}</p>
              </div>
            </button>
          ))}
        </div>

        <div className="pt-3 border-t border-stone-100 space-y-2">
          <p className="text-[11px] font-semibold text-stone-500">Start a conversation</p>
          <div className="flex flex-wrap gap-1.5">
            {suggestedUsers.slice(0, 5).map((u) => (
              <button
                key={u.id}
                type="button"
                onClick={() =>
                  setActivePeer({
                    id: u.id,
                    displayName: u.displayName,
                    username: u.username,
                    avatarColor: u.avatarColor,
                    avatarInitials: u.avatarInitials,
                  })
                }
                className="text-xs px-2.5 py-1 rounded-md bg-stone-100 hover:bg-emerald-50 text-stone-700"
              >
                {u.displayName.split(' ')[0]}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Active Conversation Panel */}
      <div className="md:col-span-7 flex flex-col justify-between p-4">
        {activePeer ? (
          <>
            <div className="flex items-center gap-2.5 pb-3 border-b border-stone-100">
              <Avatar initials={activePeer.avatarInitials} color={activePeer.avatarColor} size="sm" />
              <div>
                <p className="text-sm font-semibold text-stone-900">{activePeer.displayName}</p>
                <p className="text-xs text-stone-500">@{activePeer.username}</p>
              </div>
            </div>

            <div className="flex-1 py-4 space-y-2.5 overflow-y-auto max-h-[380px]">
              {messages.length === 0 ? (
                <p className="text-xs text-stone-500 text-center py-8">
                  Say hello to {activePeer.displayName} to coordinate local clean-air events or share tips.
                </p>
              ) : (
                messages.map((m) => {
                  const mine = m.senderId === currentUser.id;
                  return (
                    <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
                      <div
                        className={`max-w-[80%] px-3.5 py-2 rounded-xl text-xs leading-relaxed ${
                          mine ? 'bg-emerald-800 text-white' : 'bg-stone-100 text-stone-800'
                        }`}
                      >
                        <p>{m.content}</p>
                        <p className={`text-[10px] mt-1 ${mine ? 'text-emerald-200' : 'text-stone-400'}`}>
                          {formatRelativeTime(m.createdAt)}
                        </p>
                      </div>
                    </div>
                  );
                })
              )}
            </div>

            {error && <p className="text-xs text-red-700 mb-2">{error}</p>}

            <form onSubmit={handleSend} className="flex items-center gap-2 pt-3 border-t border-stone-100">
              <input
                type="text"
                value={draft}
                onChange={(e) => setDraft(e.target.value)}
                placeholder={`Message ${activePeer.displayName}...`}
                aria-label={`Message ${activePeer.displayName}`}
                className="flex-1 text-sm border border-stone-200 rounded-lg px-3 py-2 focus:border-emerald-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={sending || !draft.trim()}
                className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Send</span>
              </button>
            </form>
          </>
        ) : (
          <div className="flex-1 flex flex-col items-center justify-center text-stone-500 text-xs">
            <MessageSquare className="w-6 h-6 mb-2 text-stone-400" />
            <p>Select a member to view private messages.</p>
          </div>
        )}
      </div>
    </section>
  );
};

/* ===================== NOTIFICATIONS VIEW ===================== */

interface NotificationsViewProps {
  notifications: NotificationItem[];
  onMarkAllRead: () => void;
  onNavigate: (tab: NavTab) => void;
}

export const NotificationsView: React.FC<NotificationsViewProps> = ({
  notifications,
  onMarkAllRead,
  onNavigate,
}) => {
  return (
    <div className="space-y-4">
      <header className="bg-white border border-stone-200/90 rounded-xl p-5 flex items-center justify-between gap-3">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-stone-900">Notifications</h1>
          <p className="text-xs text-stone-500 mt-0.5">
            Likes, comments, new followers, pollution advisories, and verified environmental news highlights.
          </p>
        </div>
        <button
          type="button"
          onClick={onMarkAllRead}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
        >
          <CheckCheck className="w-3.5 h-3.5 text-emerald-700" />
          <span>Mark all read</span>
        </button>
      </header>

      <div className="bg-white border border-stone-200/90 rounded-xl divide-y divide-stone-100">
        {notifications.length === 0 ? (
          <div className="p-8 text-center text-xs text-stone-500">
            <Bell className="w-5 h-5 mx-auto mb-2 text-stone-400" />
            <p>You are all caught up!</p>
          </div>
        ) : (
          notifications.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => onNavigate(n.linkTab || 'home')}
              className={`w-full text-left p-4 hover:bg-stone-50 transition-colors flex items-start justify-between gap-3 ${
                n.isRead ? '' : 'bg-emerald-50/40'
              }`}
            >
              <div className="space-y-0.5">
                <p className="text-xs font-semibold text-stone-900">
                  {n.title} {!n.isRead && <span className="text-emerald-800">· Unread</span>}
                </p>
                <p className="text-xs text-stone-600 leading-relaxed">{n.body}</p>
              </div>
              <span className="text-[11px] text-stone-400 shrink-0">{formatRelativeTime(n.createdAt)}</span>
            </button>
          ))
        )}
      </div>
    </div>
  );
};

/* ===================== USER PROFILE VIEW ===================== */

interface ProfileViewProps {
  profileUserId: string;
  currentUser: UserProfile | null;
  onProfileUpdated: () => void;
  onStartMessage: (userId: string) => void;
  onSelectHashtag: (tag: string) => void;
  onViewProfile: (userId: string) => void;
  onRequireAuth: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  profileUserId,
  currentUser,
  onProfileUpdated,
  onStartMessage,
  onSelectHashtag,
  onViewProfile,
  onRequireAuth,
}) => {
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [communities, setCommunities] = useState<{ id: string; name: string; city: string; category: string }[]>([]);
  const [posts, setPosts] = useState<PostItem[]>([]);
  const [editing, setEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editBio, setEditBio] = useState('');
  const [editCity, setEditCity] = useState('Delhi');

  const isMe = currentUser?.id === profileUserId;

  const loadProfile = async () => {
    const [userRes, postsRes] = await Promise.all([
      apiRequest<{ user: UserProfile; communities: { id: string; name: string; city: string; category: string }[] }>(
        `/api/users/${profileUserId}`
      ),
      apiRequest<{ posts: PostItem[] }>(`/api/posts?authorId=${encodeURIComponent(profileUserId)}&limit=20`),
    ]);
    setProfile(userRes.user);
    setCommunities(userRes.communities);
    setPosts(postsRes.posts);
    setEditName(userRes.user.displayName);
    setEditBio(userRes.user.bio);
    setEditCity(userRes.user.city);
  };

  useEffect(() => {
    loadProfile();
  }, [profileUserId]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiRequest('/api/users/me', {
      method: 'PATCH',
      body: JSON.stringify({ displayName: editName, bio: editBio, city: editCity }),
    });
    setEditing(false);
    await loadProfile();
    onProfileUpdated();
  };

  const handleFollow = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    await apiRequest(`/api/users/${profileUserId}/follow`, { method: 'POST' });
    await loadProfile();
    onProfileUpdated();
  };

  if (!profile) {
    return <div className="bg-white border border-stone-200 rounded-xl p-8 text-xs text-stone-500">Loading profile...</div>;
  }

  return (
    <div className="space-y-5">
      <section className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-4">
            <Avatar initials={profile.avatarInitials} color={profile.avatarColor} size="xl" />
            <div className="space-y-1">
              <h1 className="font-serif text-2xl font-semibold text-stone-900">{profile.displayName}</h1>
              <p className="text-xs text-stone-500 flex flex-wrap items-center gap-x-2">
                <span>@{profile.username}</span>
                <span>·</span>
                <span className="inline-flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  {profile.city}
                </span>
                <span>·</span>
                <span className="font-mono font-semibold text-emerald-800 tabular-nums">{profile.points} pts</span>
              </p>
              <p className="text-sm text-stone-700 max-w-xl leading-relaxed pt-1">{profile.bio}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {isMe ? (
              <button
                type="button"
                onClick={() => setEditing((v) => !v)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
              >
                <Edit3 className="w-3.5 h-3.5" />
                <span>Edit Profile</span>
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleFollow}
                  className={`px-4 py-2 rounded-lg text-xs font-semibold ${
                    profile.isFollowing
                      ? 'bg-stone-100 text-stone-800 hover:bg-stone-200'
                      : 'bg-emerald-800 text-white hover:bg-emerald-900'
                  }`}
                >
                  {profile.isFollowing ? 'Following' : 'Follow'}
                </button>
                <button
                  type="button"
                  onClick={() => onStartMessage(profile.id)}
                  className="px-3.5 py-2 rounded-lg border border-stone-200 text-xs font-semibold text-stone-700 hover:bg-stone-50"
                >
                  Message
                </button>
              </>
            )}
          </div>
        </div>

        {/* Stats row */}
        <div className="grid grid-cols-4 gap-3 pt-4 border-t border-stone-100 text-center">
          <div>
            <p className="font-mono text-lg font-semibold text-stone-900 tabular-nums">{profile.postsCount}</p>
            <p className="text-xs text-stone-500">Posts</p>
          </div>
          <div>
            <p className="font-mono text-lg font-semibold text-stone-900 tabular-nums">{profile.followersCount}</p>
            <p className="text-xs text-stone-500">Followers</p>
          </div>
          <div>
            <p className="font-mono text-lg font-semibold text-stone-900 tabular-nums">{profile.followingCount}</p>
            <p className="text-xs text-stone-500">Following</p>
          </div>
          <div>
            <p className="font-mono text-lg font-semibold text-stone-900 tabular-nums">{profile.communitiesCount}</p>
            <p className="text-xs text-stone-500">Communities</p>
          </div>
        </div>

        {editing && isMe && (
          <form onSubmit={handleSaveProfile} className="bg-stone-50 border border-stone-200 rounded-xl p-4 space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="edit-name" className="block text-xs font-medium text-stone-700 mb-1">
                  Display Name
                </label>
                <input
                  id="edit-name"
                  type="text"
                  value={editName}
                  onChange={(e) => setEditName(e.target.value)}
                  className="w-full text-sm bg-white border border-stone-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="edit-city" className="block text-xs font-medium text-stone-700 mb-1">
                  City
                </label>
                <input
                  id="edit-city"
                  type="text"
                  value={editCity}
                  onChange={(e) => setEditCity(e.target.value)}
                  className="w-full text-sm bg-white border border-stone-200 rounded-lg px-3 py-2"
                />
              </div>
            </div>
            <div>
              <label htmlFor="edit-bio" className="block text-xs font-medium text-stone-700 mb-1">
                Bio
              </label>
              <textarea
                id="edit-bio"
                rows={2}
                value={editBio}
                onChange={(e) => setEditBio(e.target.value)}
                className="w-full text-sm bg-white border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setEditing(false)} className="text-xs text-stone-600 px-3 py-1.5">
                Cancel
              </button>
              <button type="submit" className="text-xs font-semibold bg-emerald-800 text-white px-4 py-1.5 rounded-lg">
                Save Changes
              </button>
            </div>
          </form>
        )}

        {/* Sustainability Achievements & Communities */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-stone-100">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
              <Award className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Sustainability Achievements</span>
            </p>
            {profile.badges.length === 0 ? (
              <p className="text-xs text-stone-500">Complete challenges to unlock badges.</p>
            ) : (
              <ul className="space-y-1 text-xs text-stone-700">
                {profile.badges.map((b) => (
                  <li key={b.id}>
                    <strong>{b.name}</strong> · {b.description}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div className="space-y-2">
            <p className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
              <Users className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <span>Community Participation</span>
            </p>
            {communities.length === 0 ? (
              <p className="text-xs text-stone-500">Not a member of any communities yet.</p>
            ) : (
              <p className="text-xs text-stone-700 leading-relaxed">
                {communities.map((c) => c.name).join(' · ')}
              </p>
            )}
          </div>
        </div>
      </section>

      <div className="space-y-4">
        <h2 className="text-sm font-semibold text-stone-900 px-1">Recent Posts</h2>
        {posts.length === 0 ? (
          <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-xs text-stone-500">
            No posts shared yet.
          </div>
        ) : (
          posts.map((p) => (
            <PostCard
              key={p.id}
              post={p}
              currentUser={currentUser}
              onSelectHashtag={onSelectHashtag}
              onViewProfile={onViewProfile}
              onPostMutated={loadProfile}
              onRequireAuth={onRequireAuth}
            />
          ))
        )}
      </div>
    </div>
  );
};
