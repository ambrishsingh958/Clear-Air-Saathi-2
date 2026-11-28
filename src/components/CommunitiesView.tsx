import React, { useEffect, useState } from 'react';
import { Calendar, Megaphone, Plus, Users, ArrowLeft, Check } from 'lucide-react';
import { apiRequest } from '../lib/api';
import { CityAqiReading, CommunityItem, PostItem, UserProfile } from '../types';
import { Avatar, ResilientImage } from './MediaPrimitives';
import { PostCard } from './PostCard';
import { PostComposer } from './PostComposer';

interface CommunitiesViewProps {
  communities: CommunityItem[];
  currentUser: UserProfile | null;
  cityAqi: CityAqiReading | null;
  selectedCommunityId: string | null;
  onSelectCommunity: (id: string | null) => void;
  onCommunitiesChanged: () => void;
  onSelectHashtag: (tag: string) => void;
  onViewProfile: (userId: string) => void;
  onRequireAuth: () => void;
}

export const CommunitiesView: React.FC<CommunitiesViewProps> = ({
  communities,
  currentUser,
  cityAqi,
  selectedCommunityId,
  onSelectCommunity,
  onCommunitiesChanged,
  onSelectHashtag,
  onViewProfile,
  onRequireAuth,
}) => {
  const [createOpen, setCreateOpen] = useState(false);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [city, setCity] = useState(currentUser?.city || 'Delhi');
  const [category, setCategory] = useState('City Action');
  const [nextEventTitle, setNextEventTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [groupPosts, setGroupPosts] = useState<PostItem[]>([]);
  const [loadingPosts, setLoadingPosts] = useState(false);

  const activeCommunity = communities.find((c) => c.id === selectedCommunityId) || null;

  const loadGroupPosts = async (commId: string) => {
    setLoadingPosts(true);
    try {
      const res = await apiRequest<{ posts: PostItem[] }>(`/api/posts?communityId=${encodeURIComponent(commId)}&limit=20`);
      setGroupPosts(res.posts);
    } finally {
      setLoadingPosts(false);
    }
  };

  useEffect(() => {
    if (selectedCommunityId) {
      loadGroupPosts(selectedCommunityId);
    }
  }, [selectedCommunityId]);

  const handleToggleJoin = async (communityId: string) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    await apiRequest(`/api/communities/${communityId}/join`, { method: 'POST' });
    onCommunitiesChanged();
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setError(null);
    setCreating(true);
    try {
      const res = await apiRequest<{ id: string }>('/api/communities', {
        method: 'POST',
        body: JSON.stringify({ name, description, city, category, nextEventTitle }),
      });
      setName('');
      setDescription('');
      setNextEventTitle('');
      setCreateOpen(false);
      onCommunitiesChanged();
      onSelectCommunity(res.id);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create community.');
    } finally {
      setCreating(false);
    }
  };

  if (activeCommunity) {
    return (
      <div className="space-y-5">
        <button
          type="button"
          onClick={() => onSelectCommunity(null)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to all communities</span>
        </button>

        <section className="bg-white border border-stone-200/90 rounded-xl overflow-hidden">
          {activeCommunity.bannerImage && (
            <ResilientImage
              src={activeCommunity.bannerImage}
              alt={activeCommunity.name}
              className="w-full h-44 object-cover"
            />
          )}
          <div className="p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs text-stone-500">
                  {activeCommunity.category} · {activeCommunity.city} ·{' '}
                  <span className="tabular-nums">{activeCommunity.membersCount}</span> members ·{' '}
                  <span className="tabular-nums">{activeCommunity.postsCount}</span> discussions
                </p>
                <h1 className="font-serif text-2xl font-semibold text-stone-900">{activeCommunity.name}</h1>
                <p className="text-sm text-stone-600 leading-relaxed max-w-2xl">{activeCommunity.description}</p>
              </div>
              <button
                type="button"
                onClick={() => handleToggleJoin(activeCommunity.id)}
                className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  activeCommunity.joined
                    ? 'bg-stone-100 text-stone-800 hover:bg-stone-200'
                    : 'bg-emerald-800 text-white hover:bg-emerald-900'
                }`}
              >
                {activeCommunity.joined ? 'Joined Community' : 'Join Community'}
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2 border-t border-stone-100">
              <div className="bg-stone-50 border border-stone-200/80 rounded-lg p-3.5 space-y-1">
                <p className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                  <Megaphone className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Community Announcement</span>
                </p>
                <p className="text-xs text-stone-600 leading-relaxed">{activeCommunity.announcement}</p>
              </div>
              <div className="bg-stone-50 border border-stone-200/80 rounded-lg p-3.5 space-y-1">
                <p className="text-xs font-semibold text-stone-900 flex items-center gap-1.5">
                  <Calendar className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                  <span>Upcoming Event</span>
                </p>
                <p className="text-xs font-medium text-stone-800">{activeCommunity.nextEventTitle}</p>
                <p className="text-[11px] text-stone-500">{activeCommunity.nextEventDate}</p>
              </div>
            </div>

            {/* Active Members strip */}
            <div className="pt-2">
              <p className="text-xs font-semibold text-stone-700 mb-2">Active Members & Moderators</p>
              <div className="flex flex-wrap items-center gap-2.5">
                {activeCommunity.members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => onViewProfile(m.id)}
                    className="inline-flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-stone-50 border border-stone-200/80 hover:bg-stone-100 text-xs text-stone-800"
                  >
                    <Avatar initials={m.avatar_initials} color={m.avatar_color} size="xs" />
                    <span className="font-medium">{m.display_name}</span>
                    {m.role === 'moderator' && <span className="text-[11px] text-emerald-800">· Mod</span>}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        <PostComposer
          currentUser={currentUser}
          cityAqi={cityAqi}
          communities={communities}
          defaultCommunityId={activeCommunity.id}
          onPostCreated={() => {
            loadGroupPosts(activeCommunity.id);
            onCommunitiesChanged();
          }}
          onRequireAuth={onRequireAuth}
        />

        <div className="space-y-4">
          {loadingPosts ? (
            <p className="text-xs text-stone-500 p-4">Loading community discussions...</p>
          ) : groupPosts.length === 0 ? (
            <div className="bg-white border border-stone-200 rounded-xl p-8 text-center">
              <p className="text-sm font-medium text-stone-800">No group posts yet.</p>
              <p className="text-xs text-stone-500 mt-1">Start the first discussion in {activeCommunity.name} above.</p>
            </div>
          ) : (
            groupPosts.map((post) => (
              <PostCard
                key={post.id}
                post={post}
                currentUser={currentUser}
                onSelectHashtag={onSelectHashtag}
                onViewProfile={onViewProfile}
                onPostMutated={() => loadGroupPosts(activeCommunity.id)}
                onRequireAuth={onRequireAuth}
              />
            ))
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <header className="bg-white border border-stone-200/90 rounded-xl p-6 flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <h1 className="font-serif text-2xl font-semibold text-stone-900">Environmental Communities</h1>
          <p className="text-sm text-stone-600 max-w-xl">
            Join local clean-air chapters, campus clubs, urban gardeners, and green transit groups—or start a community for your neighborhood.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCreateOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Create Community</span>
        </button>
      </header>

      {createOpen && (
        <form onSubmit={handleCreate} className="bg-white border border-emerald-200 rounded-xl p-5 space-y-3.5">
          <h2 className="text-sm font-semibold text-stone-900">Start a New Clean Air Community</h2>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="comm-name" className="block text-xs font-medium text-stone-700 mb-1">
                Community Name
              </label>
              <input
                id="comm-name"
                type="text"
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Jaipur Solar & Clean Air Circle"
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label htmlFor="comm-city" className="block text-xs font-medium text-stone-700 mb-1">
                  City
                </label>
                <input
                  id="comm-city"
                  type="text"
                  value={city}
                  onChange={(e) => setCity(e.target.value)}
                  className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
                />
              </div>
              <div>
                <label htmlFor="comm-category" className="block text-xs font-medium text-stone-700 mb-1">
                  Focus
                </label>
                <select
                  id="comm-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full text-sm border border-stone-200 rounded-lg px-2.5 py-2 bg-stone-50"
                >
                  <option value="City Action">City Action</option>
                  <option value="Youth & Education">Youth & Education</option>
                  <option value="Mobility">Mobility</option>
                  <option value="Urban Nature">Urban Nature</option>
                  <option value="Public Health">Public Health</option>
                </select>
              </div>
            </div>
          </div>
          <div>
            <label htmlFor="comm-desc" className="block text-xs font-medium text-stone-700 mb-1">
              Mission & Guidelines
            </label>
            <textarea
              id="comm-desc"
              rows={2}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What clean-air goals, discussions, or neighborhood activities will this group coordinate?"
              className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
            />
          </div>
          <div>
            <label htmlFor="comm-event" className="block text-xs font-medium text-stone-700 mb-1">
              First Community Event (Optional)
            </label>
            <input
              id="comm-event"
              type="text"
              value={nextEventTitle}
              onChange={(e) => setNextEventTitle(e.target.value)}
              placeholder="e.g. Saturday Morning Park Walk & Leaf Composting Demo"
              className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
            />
          </div>
          {error && <p className="text-xs text-red-700">{error}</p>}
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setCreateOpen(false)} className="px-3 py-2 text-xs text-stone-600">
              Cancel
            </button>
            <button
              type="submit"
              disabled={creating}
              className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900"
            >
              {creating ? 'Creating...' : 'Create Community'}
            </button>
          </div>
        </form>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {communities.map((comm) => (
          <article
            key={comm.id}
            className="bg-white border border-stone-200/90 rounded-xl overflow-hidden flex flex-col justify-between"
          >
            <div>
              {comm.bannerImage && (
                <ResilientImage
                  src={comm.bannerImage}
                  alt={comm.name}
                  className="w-full h-36 object-cover"
                />
              )}
              <div className="p-4 space-y-2">
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                  <span>
                    {comm.category} · {comm.city}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    {comm.membersCount}
                  </span>
                </div>
                <h2 className="font-serif text-lg font-semibold text-stone-900">{comm.name}</h2>
                <p className="text-xs text-stone-600 leading-relaxed line-clamp-3">{comm.description}</p>
                {comm.nextEventTitle && (
                  <p className="text-[11px] text-emerald-800 pt-1">
                    Next event: {comm.nextEventTitle} ({comm.nextEventDate})
                  </p>
                )}
              </div>
            </div>
            <div className="px-4 pb-4 pt-3 border-t border-stone-100 flex items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onSelectCommunity(comm.id)}
                className="text-xs font-semibold text-emerald-800 hover:underline"
              >
                Open Discussions ({comm.postsCount})
              </button>
              <button
                type="button"
                onClick={() => handleToggleJoin(comm.id)}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  comm.joined
                    ? 'bg-stone-100 text-stone-700 hover:bg-stone-200'
                    : 'bg-emerald-800 text-white hover:bg-emerald-900'
                }`}
              >
                {comm.joined && <Check className="w-3.5 h-3.5" />}
                <span>{comm.joined ? 'Joined' : 'Join'}</span>
              </button>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
};
