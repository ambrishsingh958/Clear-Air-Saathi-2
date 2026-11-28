import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bookmark,
  Flag,
  Heart,
  MessageCircle,
  MoreHorizontal,
  Share2,
  UserMinus,
  VolumeX,
  Trash2,
  Send,
  CornerDownRight,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import { classifyAqi, formatRelativeTime } from '../lib/domain';
import { CommentItem, PostItem, UserProfile } from '../types';
import { Avatar, ResilientImage } from './MediaPrimitives';

interface PostCardProps {
  post: PostItem;
  currentUser: UserProfile | null;
  onSelectHashtag: (tag: string) => void;
  onViewProfile: (userId: string) => void;
  onPostMutated: () => void;
  onRequireAuth: () => void;
}

export const PostCard: React.FC<PostCardProps> = React.memo(({
  post,
  currentUser,
  onSelectHashtag,
  onViewProfile,
  onPostMutated,
  onRequireAuth,
}) => {
  const [liked, setLiked] = useState(post.likedByMe);
  const [likesCount, setLikesCount] = useState(post.likesCount);
  const [bookmarked, setBookmarked] = useState(post.bookmarkedByMe);
  const [isFollowing, setIsFollowing] = useState(Boolean(post.author.isFollowing));
  const [commentsOpen, setCommentsOpen] = useState(false);
  const [comments, setComments] = useState<CommentItem[]>([]);
  const [commentsCount, setCommentsCount] = useState(post.commentsCount);
  const [loadingComments, setLoadingComments] = useState(false);
  const [commentText, setCommentText] = useState('');
  const [replyTo, setReplyTo] = useState<{ id: string; username: string } | null>(null);
  const [submittingComment, setSubmittingComment] = useState(false);
  const [shareCopied, setShareCopied] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);
  const shareTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setLiked(post.likedByMe);
    setLikesCount(post.likesCount);
    setBookmarked(post.bookmarkedByMe);
    setIsFollowing(Boolean(post.author.isFollowing));
    setCommentsCount(post.commentsCount);
  }, [post.likedByMe, post.likesCount, post.bookmarkedByMe, post.author.isFollowing, post.commentsCount]);

  useEffect(() => {
    return () => {
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
    };
  }, []);

  const isOwnPost = currentUser?.id === post.userId;

  const handleLike = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const prevLiked = liked;
    const prevCount = likesCount;
    setLiked(!prevLiked);
    setLikesCount(prevLiked ? Math.max(0, prevCount - 1) : prevCount + 1);
    try {
      const res = await apiRequest<{ liked: boolean; likesCount: number }>(`/api/posts/${post.id}/like`, {
        method: 'POST',
      });
      setLiked(res.liked);
      setLikesCount(res.likesCount);
    } catch {
      setLiked(prevLiked);
      setLikesCount(prevCount);
    }
  };

  const handleBookmark = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    const prev = bookmarked;
    setBookmarked(!prev);
    try {
      const res = await apiRequest<{ bookmarked: boolean }>(`/api/posts/${post.id}/bookmark`, {
        method: 'POST',
      });
      setBookmarked(res.bookmarked);
    } catch {
      setBookmarked(prev);
    }
  };

  const handleFollowToggle = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    try {
      const res = await apiRequest<{ following: boolean }>(`/api/users/${post.author.id}/follow`, {
        method: 'POST',
      });
      setIsFollowing(res.following);
      onPostMutated();
    } catch {
      // ignore
    }
  };

  const toggleComments = async () => {
    const next = !commentsOpen;
    setCommentsOpen(next);
    if (next && comments.length === 0) {
      setLoadingComments(true);
      try {
        const res = await apiRequest<{ comments: CommentItem[] }>(`/api/posts/${post.id}/comments`);
        setComments(res.comments);
        setCommentsCount(res.comments.length);
      } finally {
        setLoadingComments(false);
      }
    }
  };

  const handleCommentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (!commentText.trim()) return;
    setSubmittingComment(true);
    try {
      const res = await apiRequest<{ comment: CommentItem }>(`/api/posts/${post.id}/comments`, {
        method: 'POST',
        body: JSON.stringify({
          content: commentText.trim(),
          parentCommentId: replyTo?.id || null,
        }),
      });
      setComments((prev) => [...prev, res.comment]);
      setCommentsCount((c) => c + 1);
      setCommentText('');
      setReplyTo(null);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not post comment.');
    } finally {
      setSubmittingComment(false);
    }
  };

  const handleShare = async () => {
    const url = `${window.location.origin}/?post=${post.id}`;
    try {
      await navigator.clipboard.writeText(url);
      setShareCopied(true);
      if (shareTimerRef.current !== null) {
        window.clearTimeout(shareTimerRef.current);
      }
      shareTimerRef.current = window.setTimeout(() => setShareCopied(false), 2000);
    } catch {
      setFeedback(`Share link: ${url}`);
    }
  };

  const handleReportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (reportReason.trim().length < 4) return;
    try {
      await apiRequest('/api/safety/report', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'post',
          targetId: post.id,
          reason: reportReason.trim(),
        }),
      });
      setReportOpen(false);
      setReportReason('');
      setFeedback('Report submitted to moderators. Thank you for keeping ClearAir Saathi trustworthy.');
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : 'Could not submit report.');
    }
  };

  const handleBlockOrMute = async (mode: 'block' | 'mute') => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setMenuOpen(false);
    await apiRequest('/api/safety/block', {
      method: 'POST',
      body: JSON.stringify({ targetUserId: post.author.id, mode }),
    });
    setFeedback(`User ${mode === 'block' ? 'blocked' : 'muted'}. Feed updated.`);
    onPostMutated();
  };

  const handleDelete = async () => {
    setMenuOpen(false);
    await apiRequest(`/api/posts/${post.id}`, { method: 'DELETE' });
    onPostMutated();
  };

  const aqiMeta = useMemo(
    () => (typeof post.aqiSnapshot === 'number' ? classifyAqi(post.aqiSnapshot) : null),
    [post.aqiSnapshot]
  );

  const { topComments, repliesByParent } = useMemo(() => {
    const top: CommentItem[] = [];
    const byParent = new Map<string, CommentItem[]>();
    for (const c of comments) {
      if (!c.parentCommentId) {
        top.push(c);
      } else {
        const list = byParent.get(c.parentCommentId) || [];
        list.push(c);
        byParent.set(c.parentCommentId, list);
      }
    }
    return { topComments: top, repliesByParent: byParent };
  }, [comments]);

  return (
    <article className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-3.5">
      {/* Header */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <button
            type="button"
            onClick={() => onViewProfile(post.author.id)}
            aria-label={`View ${post.author.displayName}'s profile`}
            className="shrink-0 rounded-full focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <Avatar initials={post.author.avatarInitials} color={post.author.avatarColor} size="md" />
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <button
                type="button"
                onClick={() => onViewProfile(post.author.id)}
                className="text-sm font-semibold text-stone-900 hover:underline truncate"
              >
                {post.author.displayName}
              </button>
              <span className="text-xs text-stone-500">@{post.author.username}</span>
              {!isOwnPost && currentUser && (
                <>
                  <span className="text-stone-300" aria-hidden="true">·</span>
                  <button
                    type="button"
                    onClick={handleFollowToggle}
                    className={`text-xs font-semibold transition-colors ${
                      isFollowing ? 'text-stone-500 hover:text-stone-800' : 'text-emerald-700 hover:text-emerald-900'
                    }`}
                  >
                    {isFollowing ? 'Following' : 'Follow'}
                  </button>
                </>
              )}
            </div>

            {/* Unboxed metadata row with typographic separators (zero-pill discipline) */}
            <div className="flex flex-wrap items-center gap-x-1.5 text-xs text-stone-500 mt-0.5">
              <span className="font-medium text-emerald-800">{post.category}</span>
              {post.communityName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{post.communityName}</span>
                </>
              )}
              {post.showLocation && post.city && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {post.locality ? `${post.locality}, ${post.city}` : post.city}
                  </span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <time dateTime={post.createdAt}>{formatRelativeTime(post.createdAt)}</time>
              {post.isAiAssisted && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>AI-assisted draft</span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Safety / Options Menu */}
        <div className="relative shrink-0">
          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            aria-label={`More actions for post by ${post.author.displayName}`}
            className="p-1.5 rounded-lg text-stone-400 hover:text-stone-700 hover:bg-stone-100 transition-colors"
          >
            <MoreHorizontal className="w-4 h-4" />
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-1 w-48 bg-white border border-stone-200 rounded-lg shadow-lg py-1 z-20">
              {isOwnPost ? (
                <button
                  type="button"
                  onClick={handleDelete}
                  className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-700 hover:bg-red-50 text-left"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete post</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setReportOpen(true);
                    }}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-stone-700 hover:bg-stone-50 text-left"
                  >
                    <Flag className="w-3.5 h-3.5 text-amber-700" />
                    <span>Report post</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBlockOrMute('mute')}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-stone-700 hover:bg-stone-50 text-left"
                  >
                    <VolumeX className="w-3.5 h-3.5" />
                    <span>Mute @{post.author.username}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleBlockOrMute('block')}
                    className="w-full flex items-center gap-2 px-3 py-2 text-xs text-red-700 hover:bg-red-50 text-left"
                  >
                    <UserMinus className="w-3.5 h-3.5" />
                    <span>Block @{post.author.username}</span>
                  </button>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Body text */}
      <p className="text-[15px] text-stone-800 leading-relaxed whitespace-pre-wrap">{post.content}</p>

      {/* Optional Reference AQI Strip */}
      {aqiMeta && typeof post.aqiSnapshot === 'number' && (
        <div className={`flex flex-wrap items-center justify-between gap-2 px-3.5 py-2 rounded-lg border text-xs ${aqiMeta.bgClass} ${aqiMeta.borderClass} ${aqiMeta.textClass}`}>
          <span>
            City Reference AQI when posted:{' '}
            <strong className="font-mono tabular-nums">{post.aqiSnapshot}</strong> · {aqiMeta.category}
          </span>
          <span className="text-[11px] opacity-80">Reference station scale (separate from citizen reports)</span>
        </div>
      )}

      {/* Hashtag links (unboxed typography) */}
      {post.hashtags.length > 0 && (
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
          {post.hashtags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => onSelectHashtag(tag)}
              className="text-xs font-medium text-emerald-700 hover:text-emerald-900 hover:underline"
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      {/* Post Media */}
      {post.imageUrl && (
        <div className="rounded-lg overflow-hidden border border-stone-200/80 bg-stone-50">
          <ResilientImage
            src={post.imageUrl}
            alt={`Photo shared by ${post.author.displayName} about ${post.category}`}
            className="w-full max-h-[420px] object-cover"
          />
        </div>
      )}

      {/* Inline Report Form */}
      {reportOpen && (
        <form onSubmit={handleReportSubmit} className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-2">
          <p className="text-xs font-semibold text-stone-800">Report misinformation, spam, or abuse</p>
          <input
            type="text"
            value={reportReason}
            onChange={(e) => setReportReason(e.target.value)}
            placeholder="Describe why this post violates ClearAir Saathi guidelines..."
            aria-label="Report reason"
            className="w-full text-xs bg-white border border-stone-200 rounded px-2.5 py-1.5"
          />
          <div className="flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={() => setReportOpen(false)}
              className="text-xs text-stone-600 px-2.5 py-1"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="text-xs font-medium bg-red-700 text-white px-3 py-1 rounded hover:bg-red-800"
            >
              Submit Report
            </button>
          </div>
        </form>
      )}

      {feedback && (
        <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">
          {feedback}
        </p>
      )}

      {/* Interactive Social Action Bar */}
      <div className="flex items-center justify-between pt-2.5 border-t border-stone-100 text-xs text-stone-600">
        <div className="flex items-center gap-1 sm:gap-2">
          <button
            type="button"
            onClick={handleLike}
            aria-label={liked ? `Unlike post by ${post.author.displayName}` : `Like post by ${post.author.displayName}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
              liked ? 'text-rose-700 bg-rose-50' : 'hover:bg-stone-100 hover:text-stone-900'
            }`}
          >
            <Heart className={`w-4 h-4 ${liked ? 'fill-rose-600 text-rose-600' : ''}`} />
            <span className="tabular-nums">{likesCount}</span>
          </button>

          <button
            type="button"
            onClick={toggleComments}
            aria-expanded={commentsOpen}
            aria-label={`Comments on post by ${post.author.displayName}`}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
              commentsOpen ? 'text-emerald-800 bg-emerald-50' : 'hover:bg-stone-100 hover:text-stone-900'
            }`}
          >
            <MessageCircle className="w-4 h-4" />
            <span className="tabular-nums">{commentsCount}</span>
          </button>

          <button
            type="button"
            onClick={handleShare}
            aria-label={`Share post by ${post.author.displayName}`}
            className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium hover:bg-stone-100 hover:text-stone-900 transition-colors"
          >
            <Share2 className="w-4 h-4" />
            <span>{shareCopied ? 'Link copied' : 'Share'}</span>
          </button>
        </div>

        <button
          type="button"
          onClick={handleBookmark}
          aria-label={bookmarked ? `Remove bookmark for ${post.author.displayName}'s post` : `Save ${post.author.displayName}'s post`}
          className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-medium transition-colors ${
            bookmarked ? 'text-emerald-800 bg-emerald-50' : 'hover:bg-stone-100 hover:text-stone-900'
          }`}
        >
          <Bookmark className={`w-4 h-4 ${bookmarked ? 'fill-emerald-700 text-emerald-700' : ''}`} />
          <span className="hidden sm:inline">{bookmarked ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      {/* Comments & Replies Drawer */}
      {commentsOpen && (
        <div className="pt-3 border-t border-stone-100 space-y-3">
          {loadingComments ? (
            <p className="text-xs text-stone-500">Loading discussion...</p>
          ) : topComments.length === 0 ? (
            <p className="text-xs text-stone-500">No comments yet. Start the conversation below.</p>
          ) : (
            <div className="space-y-3">
              {topComments.map((c) => {
                const replies = repliesByParent.get(c.id) || [];
                return (
                  <div key={c.id} className="space-y-2">
                    <div className="flex items-start gap-2.5">
                      <Avatar initials={c.author.avatarInitials} color={c.author.avatarColor} size="xs" />
                      <div className="flex-1 min-w-0 bg-stone-50 rounded-lg px-3 py-2">
                        <div className="flex items-center justify-between gap-2 text-xs">
                          <span className="font-semibold text-stone-900">{c.author.displayName}</span>
                          <span className="text-[11px] text-stone-400">{formatRelativeTime(c.createdAt)}</span>
                        </div>
                        <p className="text-xs text-stone-700 mt-1 leading-relaxed">{c.content}</p>
                        <button
                          type="button"
                          onClick={() => setReplyTo({ id: c.id, username: c.author.username })}
                          className="text-[11px] font-medium text-emerald-800 hover:underline mt-1.5"
                        >
                          Reply
                        </button>
                      </div>
                    </div>

                    {replies.length > 0 && (
                      <div className="ml-8 space-y-2">
                        {replies.map((r) => (
                          <div key={r.id} className="flex items-start gap-2">
                            <CornerDownRight className="w-3.5 h-3.5 text-stone-400 mt-1.5 shrink-0" aria-hidden="true" />
                            <div className="flex-1 bg-stone-50/80 border border-stone-200/60 rounded-lg px-3 py-2">
                              <div className="flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-stone-900">{r.author.displayName}</span>
                                <span className="text-[11px] text-stone-400">{formatRelativeTime(r.createdAt)}</span>
                              </div>
                              <p className="text-xs text-stone-700 mt-0.5 leading-relaxed">{r.content}</p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          <form onSubmit={handleCommentSubmit} className="space-y-1.5">
            {replyTo && (
              <div className="flex items-center justify-between text-[11px] text-emerald-800 px-1">
                <span>Replying to @{replyTo.username}</span>
                <button type="button" onClick={() => setReplyTo(null)} className="underline">
                  Cancel reply
                </button>
              </div>
            )}
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={commentText}
                onChange={(e) => setCommentText(e.target.value)}
                placeholder={replyTo ? `Reply to @${replyTo.username}...` : 'Write a thoughtful comment...'}
                aria-label={`Comment on ${post.author.displayName}'s post`}
                className="flex-1 text-xs bg-stone-50 border border-stone-200 rounded-lg px-3 py-2 focus:bg-white focus:border-emerald-700 focus:outline-none"
              />
              <button
                type="submit"
                disabled={submittingComment || !commentText.trim()}
                aria-label="Send comment"
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-emerald-800 text-white text-xs font-medium hover:bg-emerald-900 disabled:opacity-45"
              >
                <Send className="w-3.5 h-3.5" />
                <span>Post</span>
              </button>
            </div>
          </form>
        </div>
      )}
    </article>
  );
});
PostCard.displayName = 'PostCard';
