import React, { useRef, useState } from 'react';
import { Image as ImageIcon, MapPin, Sparkles, Wind, X, Check, Loader2 } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import { CityAqiReading, CommunityItem, UserProfile } from '../types';
import { Avatar } from './MediaPrimitives';

const POST_CATEGORIES = [
  'Environmental Awareness',
  'Local Air Update',
  'Pollution Complaint',
  'Sustainable Achievement',
  'Community Event',
  'Community Campaign',
];

interface PostComposerProps {
  currentUser: UserProfile | null;
  cityAqi: CityAqiReading | null;
  communities: CommunityItem[];
  defaultCommunityId?: string;
  onPostCreated: () => void;
  onRequireAuth: () => void;
}

export const PostComposer: React.FC<PostComposerProps> = ({
  currentUser,
  cityAqi,
  communities,
  defaultCommunityId = '',
  onPostCreated,
  onRequireAuth,
}) => {
  const [content, setContent] = useState('');
  const [category, setCategory] = useState(POST_CATEGORIES[0]);
  const [communityId, setCommunityId] = useState(defaultCommunityId);
  const [showLocation, setShowLocation] = useState(false);
  const [locality, setLocality] = useState('');
  const [attachAqi, setAttachAqi] = useState(false);
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  // Embedded Gemini AI Writing Assistant state (requires explicit review before publish)
  const [aiOpen, setAiOpen] = useState(false);
  const [aiTask, setAiTask] = useState<'awareness_post' | 'pollution_caption' | 'hashtags' | 'explain_aqi'>('awareness_post');
  const [aiTopic, setAiTopic] = useState('');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiDraft, setAiDraft] = useState<{ draft: string; suggestedHashtags: string[]; reviewNote: string } | null>(null);
  const [usedAiAssist, setUsedAiAssist] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setError(null);
    setUploading(true);
    try {
      const uploadedUrl = await uploadImageFile(file);
      setImageUrl(uploadedUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Image upload failed');
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleGenerateAiDraft = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (aiTopic.trim().length < 3) {
      setError('Enter a short topic or observation for the AI Writing Assistant.');
      return;
    }
    setError(null);
    setAiLoading(true);
    try {
      const res = await apiRequest<{ draft: string; suggestedHashtags: string[]; reviewNote: string }>(
        '/api/ai/content-assistant',
        {
          method: 'POST',
          body: JSON.stringify({
            task: aiTask,
            topic: aiTopic,
            city: cityAqi?.city || currentUser.city,
            currentAqi: cityAqi?.aqi,
          }),
        }
      );
      setAiDraft(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'AI draft generation failed.');
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiDraft = () => {
    if (!aiDraft) return;
    const tagsStr = aiDraft.suggestedHashtags.join(' ');
    const combined = aiDraft.draft.includes('#') ? aiDraft.draft : `${aiDraft.draft}\n\n${tagsStr}`;
    setContent(combined.trim());
    setUsedAiAssist(true);
    setAiDraft(null);
    setAiOpen(false);
    setNotice('AI draft inserted — please review and edit before publishing.');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (content.trim().length < 4) {
      setError('Write at least 4 characters before posting.');
      return;
    }
    setError(null);
    setNotice(null);
    setSubmitting(true);
    try {
      const res = await apiRequest<{ id: string; warnings?: string[] }>('/api/posts', {
        method: 'POST',
        body: JSON.stringify({
          content,
          category,
          imageUrl,
          city: cityAqi?.city || currentUser.city,
          locality: showLocation ? locality : '',
          showLocation,
          aqiSnapshot: attachAqi && cityAqi ? cityAqi.aqi : null,
          communityId: communityId || null,
          isAiAssisted: usedAiAssist,
        }),
      });
      setContent('');
      setImageUrl(null);
      setLocality('');
      setAttachAqi(false);
      setUsedAiAssist(false);
      setNotice(
        res.warnings && res.warnings.length > 0
          ? `Published! Note: ${res.warnings[0]}`
          : 'Post published to the community feed (+10 green participation points).'
      );
      onPostCreated();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not publish post.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      aria-label="Create a post"
      className="bg-white border border-stone-200/90 rounded-xl p-5"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        <div className="flex items-start gap-3">
          {currentUser ? (
            <Avatar
              initials={currentUser.avatarInitials}
              color={currentUser.avatarColor}
              size="md"
              label={currentUser.displayName}
            />
          ) : (
            <Avatar initials="CA" color="#166534" size="md" label="Guest" />
          )}

          <div className="flex-1 min-w-0">
            <label htmlFor="post-composer-input" className="sr-only">
              Share a clean air update, environmental observation, or community event
            </label>
            <textarea
              id="post-composer-input"
              rows={3}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder="Share a clean-air update, green commute win, or local environmental observation... Use #hashtags"
              className="w-full resize-none bg-stone-50/70 border border-stone-200 rounded-lg px-3.5 py-2.5 text-[15px] text-stone-900 placeholder:text-stone-400 focus:bg-white focus:border-emerald-700 focus:outline-none transition-colors"
            />
          </div>
        </div>

        {/* Category & Optional Community selector */}
        <div className="flex flex-wrap items-center gap-2.5 pt-0.5">
          <label className="sr-only" htmlFor="post-category-select">
            Post category
          </label>
          <select
            id="post-category-select"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="text-xs font-medium text-stone-700 bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 focus:border-emerald-700 focus:outline-none"
          >
            {POST_CATEGORIES.map((cat) => (
              <option key={cat} value={cat}>
                {cat}
              </option>
            ))}
          </select>

          <label className="sr-only" htmlFor="post-community-select">
            Optional community group
          </label>
          <select
            id="post-community-select"
            value={communityId}
            onChange={(e) => setCommunityId(e.target.value)}
            className="text-xs font-medium text-stone-700 bg-stone-50 border border-stone-200 rounded-lg px-2.5 py-1.5 focus:border-emerald-700 focus:outline-none max-w-[220px]"
          >
            <option value="">Public Community Feed</option>
            {communities.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>

        {/* Optional Location Permission & Locality Input */}
        {showLocation && (
          <div className="flex flex-wrap items-center gap-2 bg-stone-50 border border-stone-200/80 rounded-lg px-3 py-2 text-xs text-stone-700">
            <MapPin className="w-3.5 h-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
            <span className="font-medium">{cityAqi?.city || currentUser?.city || 'Delhi'}</span>
            <span className="text-stone-400">·</span>
            <input
              type="text"
              value={locality}
              onChange={(e) => setLocality(e.target.value)}
              placeholder="General neighborhood (optional, never exact address)"
              aria-label="General neighborhood"
              className="flex-1 min-w-[180px] bg-white border border-stone-200 rounded px-2 py-1 text-xs focus:border-emerald-700 focus:outline-none"
            />
          </div>
        )}

        {/* Attached AQI preview */}
        {attachAqi && cityAqi && (
          <div className="flex items-center justify-between bg-emerald-50/70 border border-emerald-200/80 rounded-lg px-3 py-2 text-xs text-emerald-950">
            <span>
              Reference AQI attached: <strong className="font-mono tabular-nums">{cityAqi.aqi}</strong> ({cityAqi.category}) in {cityAqi.city} · {cityAqi.isLive ? 'Live model reading' : 'Reference baseline'}
            </span>
            <button
              type="button"
              onClick={() => setAttachAqi(false)}
              aria-label="Remove attached AQI"
              className="text-emerald-800 hover:text-emerald-950 p-0.5"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Uploaded image preview */}
        {imageUrl && (
          <div className="relative rounded-lg overflow-hidden border border-stone-200 bg-stone-50">
            <img
              src={imageUrl}
              alt="Uploaded post preview"
              referrerPolicy="no-referrer"
              className="w-full max-h-72 object-cover"
            />
            <button
              type="button"
              onClick={() => setImageUrl(null)}
              aria-label="Remove uploaded image"
              className="absolute top-2.5 right-2.5 bg-stone-900/80 text-white rounded-full p-1.5 hover:bg-stone-900 transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* Optional Gemini AI Writing Assistant Drawer */}
        {aiOpen && (
          <div className="bg-stone-50 border border-stone-200 rounded-lg p-3.5 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-stone-900">
                <Sparkles className="w-3.5 h-3.5 text-emerald-700" aria-hidden="true" />
                <span>Gemini AI Content Assistant</span>
              </div>
              <button
                type="button"
                onClick={() => setAiOpen(false)}
                aria-label="Close AI writing assistant"
                className="text-stone-500 hover:text-stone-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              <select
                value={aiTask}
                onChange={(e) => setAiTask(e.target.value as typeof aiTask)}
                aria-label="AI writing mode"
                className="text-xs bg-white border border-stone-200 rounded-lg px-2.5 py-2 text-stone-800"
              >
                <option value="awareness_post">Environmental Awareness Post</option>
                <option value="pollution_caption">Pollution Awareness Caption</option>
                <option value="hashtags">Generate Clean-Air Hashtags</option>
                <option value="explain_aqi">Explain Today’s City AQI</option>
              </select>
              <input
                type="text"
                value={aiTopic}
                onChange={(e) => setAiTopic(e.target.value)}
                placeholder="Topic, e.g. Sunday cycling club or morning haze tips"
                aria-label="Topic for AI draft"
                className="sm:col-span-2 text-xs bg-white border border-stone-200 rounded-lg px-3 py-2 text-stone-900"
              />
            </div>
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] text-stone-500">
                You will review and approve any AI draft before publishing.
              </p>
              <button
                type="button"
                onClick={handleGenerateAiDraft}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 disabled:opacity-60 whitespace-nowrap shrink-0"
              >
                {aiLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>{aiLoading ? 'Drafting...' : 'Draft with AI'}</span>
              </button>
            </div>

            {aiDraft && (
              <div className="bg-white border border-emerald-200 rounded-lg p-3 space-y-2.5">
                <p className="text-sm text-stone-800 whitespace-pre-wrap leading-relaxed">{aiDraft.draft}</p>
                <p className="text-xs text-emerald-800 font-medium">{aiDraft.suggestedHashtags.join(' ')}</p>
                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-stone-100">
                  <span className="text-[11px] text-stone-500">{aiDraft.reviewNote}</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setAiDraft(null)}
                      className="text-xs text-stone-600 hover:text-stone-900 px-2.5 py-1"
                    >
                      Discard
                    </button>
                    <button
                      type="button"
                      onClick={applyAiDraft}
                      className="inline-flex items-center gap-1 text-xs font-medium bg-emerald-700 text-white px-3 py-1.5 rounded-md hover:bg-emerald-800"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Use & Review Draft</span>
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {error && (
          <p role="alert" className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-2">
            {error}
          </p>
        )}
        {notice && (
          <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
            {notice}
          </p>
        )}

        {/* Action Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-100">
          <div className="flex flex-wrap items-center gap-1">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif"
              onChange={handleFileChange}
              className="hidden"
              id="post-image-upload"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploading}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium text-stone-600 hover:text-stone-900 hover:bg-stone-100 transition-colors whitespace-nowrap"
            >
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <ImageIcon className="w-4 h-4 text-emerald-700" />}
              <span>{uploading ? 'Uploading...' : 'Photo'}</span>
            </button>

            <button
              type="button"
              onClick={() => setShowLocation((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                showLocation ? 'bg-emerald-50 text-emerald-800' : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <MapPin className="w-4 h-4" />
              <span>{showLocation ? 'Location On' : 'Add City'}</span>
            </button>

            {cityAqi && (
              <button
                type="button"
                onClick={() => setAttachAqi((v) => !v)}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                  attachAqi ? 'bg-emerald-50 text-emerald-800' : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
                }`}
              >
                <Wind className="w-4 h-4" />
                <span>Attach AQI</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => setAiOpen((v) => !v)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                aiOpen ? 'bg-emerald-50 text-emerald-800' : 'text-stone-600 hover:text-stone-900 hover:bg-stone-100'
              }`}
            >
              <Sparkles className="w-4 h-4 text-emerald-700" />
              <span>AI Assist</span>
            </button>
          </div>

          <button
            type="submit"
            disabled={submitting || content.trim().length < 4}
            className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-45 transition-colors whitespace-nowrap shrink-0"
          >
            {submitting ? 'Publishing...' : 'Publish Post'}
          </button>
        </div>
      </form>
    </section>
  );
};
