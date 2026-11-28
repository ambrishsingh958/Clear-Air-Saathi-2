import React, { useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Clock, Image as ImageIcon, Lock, Globe, Plus, Send, X } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import { formatRelativeTime } from '../lib/domain';
import { StoryItem, UserProfile } from '../types';
import { Avatar, ResilientImage } from './MediaPrimitives';

interface StoriesBarProps {
  stories: StoryItem[];
  currentUser: UserProfile | null;
  onStoriesChanged: () => void;
  onRequireAuth: () => void;
  expandedGrid?: boolean;
}

const STORY_BG_STYLES: Record<string, string> = {
  forest: 'from-emerald-900 via-emerald-800 to-teal-900',
  emerald: 'from-green-900 via-emerald-800 to-emerald-950',
  amber: 'from-amber-900 via-orange-900 to-stone-900',
  slate: 'from-slate-900 via-slate-800 to-emerald-950',
  moss: 'from-lime-900 via-emerald-900 to-stone-900',
};

const QUICK_REACTIONS = ['Inspiring', 'Helpful', 'Thank you', 'Stay safe'];

export const StoriesBar: React.FC<StoriesBarProps> = ({
  stories,
  currentUser,
  onStoriesChanged,
  onRequireAuth,
  expandedGrid = false,
}) => {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [reactionMessage, setReactionMessage] = useState<string | null>(null);

  // Create story form state
  const [storyType, setStoryType] = useState('Green Activity');
  const [textContent, setTextContent] = useState('');
  const [privacy, setPrivacy] = useState<'public' | 'followers'>('public');
  const [bgTheme, setBgTheme] = useState('forest');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const activeStory = activeIndex !== null ? stories[activeIndex] || null : null;

  const handleUploadMedia = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(file);
      setMediaUrl(url);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Upload failed');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateStory = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (textContent.trim().length < 3) {
      setFormError('Write a brief story update (at least 3 characters).');
      return;
    }
    setCreating(true);
    setFormError(null);
    try {
      await apiRequest('/api/stories', {
        method: 'POST',
        body: JSON.stringify({
          storyType,
          textContent: textContent.trim(),
          mediaUrl,
          bgTheme,
          city: currentUser.city,
          privacy,
        }),
      });
      setTextContent('');
      setMediaUrl(null);
      setCreateOpen(false);
      onStoriesChanged();
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Could not publish story.');
    } finally {
      setCreating(false);
    }
  };

  const handleReact = async (reaction: string, customReply = '') => {
    if (!activeStory) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      await apiRequest(`/api/stories/${activeStory.id}/react`, {
        method: 'POST',
        body: JSON.stringify({ reaction, replyText: customReply }),
      });
      setReplyText('');
      setReactionMessage(customReply ? 'Reply sent to story author.' : `Reacted "${reaction}".`);
      setTimeout(() => setReactionMessage(null), 2200);
      onStoriesChanged();
    } catch {
      // ignore
    }
  };

  const openCreator = () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setCreateOpen(true);
  };

  return (
    <>
      <section
        aria-label="Clean air community stories"
        className="bg-white border border-stone-200/90 rounded-xl p-4"
      >
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-sm font-semibold text-stone-900">Community Stories</h2>
            <p className="text-xs text-stone-500">24-hour clean-air snapshots, alerts, and green habits</p>
          </div>
          <button
            type="button"
            onClick={openCreator}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-800 hover:text-emerald-950 px-2.5 py-1.5 rounded-lg hover:bg-emerald-50 transition-colors whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Story</span>
          </button>
        </div>

        {expandedGrid ? (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
            {stories.map((story, idx) => (
              <button
                key={story.id}
                type="button"
                onClick={() => setActiveIndex(idx)}
                className="group relative h-64 rounded-xl overflow-hidden text-left border border-stone-200 focus-visible:outline-2"
              >
                {story.mediaUrl ? (
                  <ResilientImage
                    src={story.mediaUrl}
                    alt={`${story.author.displayName}'s story`}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                ) : (
                  <div
                    className={`w-full h-full bg-gradient-to-br ${STORY_BG_STYLES[story.bgTheme] || STORY_BG_STYLES.forest}`}
                  />
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/35 to-black/15 p-3.5 flex flex-col justify-between text-white">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <Avatar initials={story.author.avatarInitials} color={story.author.avatarColor} size="xs" />
                      <span className="text-xs font-semibold truncate">{story.author.displayName}</span>
                    </div>
                    <span className="text-[11px] text-white/80 shrink-0">{story.storyType}</span>
                  </div>
                  <div>
                    <p className="text-xs leading-relaxed line-clamp-3 text-white/95">{story.textContent}</p>
                    <p className="text-[11px] text-white/70 mt-1.5">
                      {story.city} · {formatRelativeTime(story.createdAt)}
                    </p>
                  </div>
                </div>
              </button>
            ))}
          </div>
        ) : (
          <div className="flex items-center gap-3.5 overflow-x-auto no-scrollbar pb-1">
            {/* Add Story Circle */}
            <button
              type="button"
              onClick={openCreator}
              className="flex flex-col items-center gap-1.5 shrink-0 w-18 group"
            >
              <div className="w-14 h-14 rounded-full border-2 border-dashed border-emerald-700/60 bg-emerald-50/70 flex items-center justify-center text-emerald-800 group-hover:bg-emerald-100 transition-colors">
                <Plus className="w-5 h-5" />
              </div>
              <span className="text-[11px] font-medium text-stone-700 truncate w-full text-center">Your Story</span>
            </button>

            {stories.map((story, idx) => {
              const parts = story.author.displayName.split(' ');
              const shortLabel = parts[0].endsWith('.') && parts[1] ? `${parts[0]} ${parts[1]}` : parts[0];
              return (
                <button
                  key={story.id}
                  type="button"
                  aria-label={`Open story by ${story.author.displayName}`}
                  onClick={() => setActiveIndex(idx)}
                  className="flex flex-col items-center gap-1.5 shrink-0 w-18 group"
                >
                  <Avatar
                    initials={story.author.avatarInitials}
                    color={story.author.avatarColor}
                    size="lg"
                    ring
                  />
                  <span className="text-[11px] font-medium text-stone-700 truncate w-full text-center group-hover:text-emerald-800">
                    {shortLabel}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Story Viewer Modal */}
      {activeStory && activeIndex !== null && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Story by ${activeStory.author.displayName}`}
          className="fixed inset-0 z-50 bg-stone-950/85 backdrop-blur-xs flex items-center justify-center p-4"
        >
          <div className="relative w-full max-w-md rounded-2xl overflow-hidden bg-stone-900 text-white shadow-2xl border border-white/10">
            {/* Progress segments */}
            <div className="flex gap-1 p-3 pb-0">
              {stories.map((s, i) => (
                <div
                  key={s.id}
                  className={`h-1 flex-1 rounded-full ${i <= activeIndex ? 'bg-emerald-400' : 'bg-white/25'}`}
                />
              ))}
            </div>

            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <Avatar
                  initials={activeStory.author.avatarInitials}
                  color={activeStory.author.avatarColor}
                  size="sm"
                />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">{activeStory.author.displayName}</p>
                  <p className="text-[11px] text-white/75 flex items-center gap-1.5">
                    <span>{activeStory.storyType}</span>
                    <span>·</span>
                    <span>{activeStory.city}</span>
                    <span>·</span>
                    <span>{formatRelativeTime(activeStory.createdAt)}</span>
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setActiveIndex(null)}
                aria-label="Close story viewer"
                className="p-1.5 rounded-full hover:bg-white/15"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Media / Text Stage */}
            <div className="relative h-96 flex items-end overflow-hidden">
              {activeStory.mediaUrl ? (
                <ResilientImage
                  src={activeStory.mediaUrl}
                  alt={activeStory.textContent}
                  className="absolute inset-0 w-full h-full object-cover"
                />
              ) : (
                <div
                  className={`absolute inset-0 bg-gradient-to-br ${
                    STORY_BG_STYLES[activeStory.bgTheme] || STORY_BG_STYLES.forest
                  }`}
                />
              )}
              <div className="relative z-10 w-full bg-gradient-to-t from-black/90 via-black/55 to-transparent p-5 pt-16 space-y-2">
                <div className="flex items-center gap-2 text-[11px] text-white/80">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Expires in 24h</span>
                  <span>·</span>
                  {activeStory.privacy === 'followers' ? (
                    <span className="inline-flex items-center gap-1">
                      <Lock className="w-3 h-3" /> Followers only
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1">
                      <Globe className="w-3 h-3" /> Public story
                    </span>
                  )}
                </div>
                <p className="text-base font-medium leading-relaxed">{activeStory.textContent}</p>
              </div>

              {/* Prev / Next Navigation */}
              {activeIndex > 0 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex(activeIndex - 1)}
                  aria-label="Previous story"
                  className="absolute left-2.5 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/50 hover:bg-black/75 text-white"
                >
                  <ChevronLeft className="w-5 h-5" />
                </button>
              )}
              {activeIndex < stories.length - 1 && (
                <button
                  type="button"
                  onClick={() => setActiveIndex(activeIndex + 1)}
                  aria-label="Next story"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 z-20 p-2 rounded-full bg-black/50 hover:bg-black/75 text-white"
                >
                  <ChevronRight className="w-5 h-5" />
                </button>
              )}
            </div>

            {/* Reactions & Reply Footer */}
            <div className="p-4 bg-stone-950 space-y-3">
              <div className="flex flex-wrap items-center gap-1.5">
                {QUICK_REACTIONS.map((label) => (
                  <button
                    key={label}
                    type="button"
                    onClick={() => handleReact(label)}
                    className="px-2.5 py-1 rounded-md bg-white/10 hover:bg-emerald-700 text-xs font-medium transition-colors"
                  >
                    {label}
                  </button>
                ))}
              </div>
              {reactionMessage && <p className="text-xs text-emerald-300">{reactionMessage}</p>}
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (replyText.trim()) handleReact('Reply', replyText.trim());
                }}
                className="flex items-center gap-2"
              >
                <input
                  type="text"
                  value={replyText}
                  onChange={(e) => setReplyText(e.target.value)}
                  placeholder={`Reply to ${activeStory.author.displayName}...`}
                  aria-label="Reply to story"
                  className="flex-1 bg-white/10 border border-white/15 rounded-lg px-3 py-2 text-xs text-white placeholder:text-white/50 focus:outline-none focus:border-emerald-400"
                />
                <button
                  type="submit"
                  aria-label="Send story reply"
                  className="p-2 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white"
                >
                  <Send className="w-4 h-4" />
                </button>
              </form>
            </div>
          </div>
        </div>
      )}

      {/* Create Story Modal */}
      {createOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Create a 24-hour story"
          className="fixed inset-0 z-50 bg-stone-950/60 flex items-center justify-center p-4"
        >
          <div className="bg-white rounded-2xl w-full max-w-md border border-stone-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-stone-900">Publish 24-Hour Story</h3>
              <button
                type="button"
                onClick={() => setCreateOpen(false)}
                aria-label="Close create story dialog"
                className="p-1 text-stone-500 hover:text-stone-900"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleCreateStory} className="space-y-3.5">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="story-type-select" className="block text-xs font-medium text-stone-700 mb-1">
                    Story Type
                  </label>
                  <select
                    id="story-type-select"
                    value={storyType}
                    onChange={(e) => setStoryType(e.target.value)}
                    className="w-full text-xs border border-stone-200 rounded-lg px-2.5 py-2 bg-stone-50"
                  >
                    <option value="Green Activity">Green Activity</option>
                    <option value="Pollution Alert">Local Pollution Alert</option>
                    <option value="Awareness Message">Awareness Message</option>
                    <option value="Text Story">Text Story</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="story-privacy-select" className="block text-xs font-medium text-stone-700 mb-1">
                    Privacy Control
                  </label>
                  <select
                    id="story-privacy-select"
                    value={privacy}
                    onChange={(e) => setPrivacy(e.target.value as 'public' | 'followers')}
                    className="w-full text-xs border border-stone-200 rounded-lg px-2.5 py-2 bg-stone-50"
                  >
                    <option value="public">Public (All members)</option>
                    <option value="followers">Followers only</option>
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="story-text-input" className="block text-xs font-medium text-stone-700 mb-1">
                  Story Message
                </label>
                <textarea
                  id="story-text-input"
                  rows={3}
                  value={textContent}
                  onChange={(e) => setTextContent(e.target.value)}
                  placeholder="Share a quick clean-air habit, morning sky check, or green commute snapshot..."
                  className="w-full text-sm border border-stone-200 rounded-lg p-3 focus:border-emerald-700 focus:outline-none"
                />
              </div>

              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/jpeg,image/png,image/webp,image/gif"
                    onChange={handleUploadMedia}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={uploading}
                    className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-1.5 rounded-lg border border-stone-200 hover:bg-stone-50"
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                    <span>{uploading ? 'Uploading...' : mediaUrl ? 'Change Photo' : 'Add Photo'}</span>
                  </button>
                </div>
                <select
                  value={bgTheme}
                  onChange={(e) => setBgTheme(e.target.value)}
                  aria-label="Story background theme"
                  className="text-xs border border-stone-200 rounded-lg px-2.5 py-1.5 bg-stone-50"
                >
                  <option value="forest">Forest Gradient</option>
                  <option value="emerald">Emerald Gradient</option>
                  <option value="amber">Smog Amber</option>
                  <option value="slate">Evening Slate</option>
                  <option value="moss">Moss Green</option>
                </select>
              </div>

              {mediaUrl && (
                <div className="relative rounded-lg overflow-hidden border border-stone-200">
                  <img src={mediaUrl} alt="Story preview" className="w-full h-36 object-cover" />
                  <button
                    type="button"
                    onClick={() => setMediaUrl(null)}
                    aria-label="Remove story photo"
                    className="absolute top-2 right-2 p-1 rounded-full bg-black/70 text-white"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}

              {formError && <p className="text-xs text-red-700">{formError}</p>}

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCreateOpen(false)}
                  className="px-3.5 py-2 text-xs font-medium text-stone-600 hover:text-stone-900"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-50"
                >
                  {creating ? 'Publishing...' : 'Publish Story (24h)'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </>
  );
};
