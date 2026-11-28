import React, { useRef, useState } from 'react';
import { Award, CheckCircle2, Image as ImageIcon, Trophy, Users } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import { SUSTAINABILITY_BADGES } from '../lib/domain';
import { ChallengeItem, LeaderboardEntry, UserProfile } from '../types';
import { Avatar } from './MediaPrimitives';

interface ChallengesViewProps {
  challenges: ChallengeItem[];
  weeklyLeaderboard: LeaderboardEntry[];
  monthlyLeaderboard: LeaderboardEntry[];
  scoringFormula: string;
  currentUser: UserProfile | null;
  onChallengesChanged: () => void;
  onRequireAuth: () => void;
}

export const ChallengesView: React.FC<ChallengesViewProps> = ({
  challenges,
  weeklyLeaderboard,
  monthlyLeaderboard,
  scoringFormula,
  currentUser,
  onChallengesChanged,
  onRequireAuth,
}) => {
  const [boardMode, setBoardMode] = useState<'weekly' | 'monthly'>('monthly');
  const [activeLogId, setActiveLogId] = useState<string | null>(null);
  const [logNote, setLogNote] = useState('');
  const [logImage, setLogImage] = useState<string | null>(null);
  const [shareToFeed, setShareToFeed] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handleJoin = async (challengeId: string) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    await apiRequest(`/api/challenges/${challengeId}/join`, { method: 'POST' });
    setActiveLogId(challengeId);
    onChallengesChanged();
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const url = await uploadImageFile(file);
      setLogImage(url);
    } finally {
      setUploading(false);
    }
  };

  const handleLogSubmit = async (e: React.FormEvent, challengeId: string) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    if (logNote.trim().length < 3) return;
    setSubmitting(true);
    setFeedback(null);
    try {
      const res = await apiRequest<{ deltaPoints: number; logsCount: number }>(
        `/api/challenges/${challengeId}/log`,
        {
          method: 'POST',
          body: JSON.stringify({
            note: logNote.trim(),
            imageUrl: logImage,
            shareToFeed,
          }),
        }
      );
      setLogNote('');
      setLogImage(null);
      setActiveLogId(null);
      setFeedback(`Progress logged! You earned +${res.deltaPoints} green action points.`);
      onChallengesChanged();
    } finally {
      setSubmitting(false);
    }
  };

  const activeLeaderboard = boardMode === 'weekly' ? weeklyLeaderboard : monthlyLeaderboard;

  return (
    <div className="space-y-6">
      <header className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="space-y-1">
            <h1 className="font-serif text-2xl font-semibold text-stone-900">Clean Air Social Challenges</h1>
            <p className="text-sm text-stone-600 max-w-2xl">
              Build lasting clean-air habits alongside your neighbors. Log check-ins, share achievement photos to the feed, and climb transparent community rankings.
            </p>
          </div>
          {currentUser && (
            <div className="text-right shrink-0">
              <p className="text-xs text-stone-500">Your Total Score</p>
              <p className="font-mono text-2xl font-semibold text-emerald-800 tabular-nums">
                {currentUser.points} pts
              </p>
            </div>
          )}
        </div>
        <p className="text-xs text-stone-500 bg-stone-50 border border-stone-200/80 rounded-lg px-3.5 py-2">
          {scoringFormula}
        </p>
      </header>

      {feedback && (
        <div className="bg-emerald-50 border border-emerald-200 rounded-xl px-4 py-3 text-xs font-medium text-emerald-900">
          {feedback}
        </div>
      )}

      {/* Challenges Grid */}
      <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {challenges.map((ch) => {
          const logs = ch.myProgress?.logsCount || 0;
          const pct = Math.min(100, Math.round((logs / ch.targetLogs) * 100));
          const completed = logs >= ch.targetLogs;

          return (
            <article
              key={ch.id}
              className="bg-white border border-stone-200/90 rounded-xl p-5 flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500">
                  <span className="font-medium text-emerald-800">{ch.category}</span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Users className="w-3.5 h-3.5" aria-hidden="true" />
                    {ch.participantsCount} joined
                  </span>
                </div>
                <h2 className="font-serif text-lg font-semibold text-stone-900 leading-snug">{ch.title}</h2>
                <p className="text-xs text-stone-600 leading-relaxed">{ch.description}</p>
                <p className="text-xs text-stone-500 tabular-nums">
                  {ch.durationDays} days · +{ch.pointsPerLog} pts/log · Goal: {ch.targetLogs} check-ins · Badge: {ch.badgeName}
                </p>

                {ch.joined && (
                  <div className="pt-1 space-y-1.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-stone-700">
                        Progress: <span className="font-mono tabular-nums">{logs}/{ch.targetLogs}</span> check-ins
                      </span>
                      <span className="font-mono font-semibold text-emerald-800 tabular-nums">
                        {ch.myProgress?.pointsEarned || 0} pts
                      </span>
                    </div>
                    <div className="w-full h-2 rounded-full bg-stone-100 overflow-hidden">
                      <div
                        className="h-full bg-emerald-700 transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                )}
              </div>

              {activeLogId === ch.id ? (
                <form
                  onSubmit={(e) => handleLogSubmit(e, ch.id)}
                  className="bg-stone-50 border border-stone-200 rounded-lg p-3 space-y-2.5"
                >
                  <label htmlFor={`log-${ch.id}`} className="block text-xs font-semibold text-stone-800">
                    Log today’s clean-air action
                  </label>
                  <input
                    id={`log-${ch.id}`}
                    type="text"
                    required
                    value={logNote}
                    onChange={(e) => setLogNote(e.target.value)}
                    placeholder="e.g. Cycled 5 km to market instead of driving"
                    className="w-full text-xs bg-white border border-stone-200 rounded px-2.5 py-2"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={handlePhotoUpload}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileRef.current?.click()}
                      disabled={uploading}
                      className="inline-flex items-center gap-1 text-xs text-stone-700 hover:text-stone-900"
                    >
                      <ImageIcon className="w-3.5 h-3.5 text-emerald-700" />
                      <span>{uploading ? 'Uploading...' : logImage ? 'Photo attached (+15 pts)' : 'Add photo (+15 pts)'}</span>
                    </button>
                    <label className="inline-flex items-center gap-1.5 text-xs text-stone-700">
                      <input
                        type="checkbox"
                        checked={shareToFeed}
                        onChange={(e) => setShareToFeed(e.target.checked)}
                        className="accent-emerald-700"
                      />
                      <span>Share to feed</span>
                    </label>
                  </div>
                  <div className="flex justify-end gap-2">
                    <button
                      type="button"
                      onClick={() => setActiveLogId(null)}
                      className="text-xs text-stone-600 px-2.5 py-1"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="text-xs font-semibold bg-emerald-800 text-white px-3 py-1.5 rounded-md hover:bg-emerald-900"
                    >
                      {submitting ? 'Saving...' : 'Save Progress'}
                    </button>
                  </div>
                </form>
              ) : (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-stone-100">
                  {completed ? (
                    <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800">
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Completed</span>
                    </span>
                  ) : (
                    <span className="text-xs text-stone-500">
                      {ch.joined ? 'In progress' : 'Open to join'}
                    </span>
                  )}

                  {ch.joined ? (
                    <button
                      type="button"
                      onClick={() => setActiveLogId(ch.id)}
                      className="px-3.5 py-1.5 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900"
                    >
                      Log Progress
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => handleJoin(ch.id)}
                      className="px-3.5 py-1.5 rounded-lg border border-emerald-800 text-emerald-900 text-xs font-semibold hover:bg-emerald-50"
                    >
                      Join Challenge
                    </button>
                  )}
                </div>
              )}
            </article>
          );
        })}
      </section>

      {/* Badges & Leaderboards Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Sustainability Badges */}
        <section className="lg:col-span-5 bg-white border border-stone-200/90 rounded-xl p-5 space-y-3.5">
          <div className="flex items-center gap-2">
            <Award className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-stone-900">Sustainability Badges</h2>
          </div>
          <div className="space-y-3">
            {SUSTAINABILITY_BADGES.map((badge) => {
              const unlocked = (currentUser?.points || 0) >= badge.thresholdPoints;
              return (
                <div
                  key={badge.id}
                  className={`p-3 rounded-lg border text-xs ${
                    unlocked
                      ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                      : 'bg-stone-50 border-stone-200/70 text-stone-500'
                  }`}
                >
                  <div className="flex items-center justify-between font-semibold">
                    <span>{badge.name}</span>
                    <span className="font-mono tabular-nums">{badge.thresholdPoints} pts</span>
                  </div>
                  <p className="mt-0.5 text-[11px] opacity-85">{badge.description}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Weekly & Monthly Leaderboards */}
        <section className="lg:col-span-7 bg-white border border-stone-200/90 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Trophy className="w-4 h-4 text-emerald-700" aria-hidden="true" />
              <h2 className="text-sm font-semibold text-stone-900">Community Leaderboard</h2>
            </div>
            <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg">
              <button
                type="button"
                onClick={() => setBoardMode('weekly')}
                className={`px-3 py-1 rounded-md text-xs font-semibold ${
                  boardMode === 'weekly' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600'
                }`}
              >
                Weekly
              </button>
              <button
                type="button"
                onClick={() => setBoardMode('monthly')}
                className={`px-3 py-1 rounded-md text-xs font-semibold ${
                  boardMode === 'monthly' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600'
                }`}
              >
                Monthly
              </button>
            </div>
          </div>

          <div className="divide-y divide-stone-100">
            {activeLeaderboard.map((row) => (
              <div key={row.userId} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-3 min-w-0">
                  <span className="font-mono w-6 text-stone-500 tabular-nums">#{row.rank}</span>
                  <Avatar initials={row.avatarInitials} color={row.avatarColor} size="xs" />
                  <div className="min-w-0">
                    <p className="font-semibold text-stone-900 truncate">
                      {row.displayName}{' '}
                      {currentUser?.id === row.userId && <span className="text-emerald-700">(You)</span>}
                    </p>
                    <p className="text-[11px] text-stone-500">
                      @{row.username} · {row.city}
                    </p>
                  </div>
                </div>
                <span className="font-mono font-semibold text-emerald-800 tabular-nums shrink-0">
                  {row.points} pts
                </span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
};
