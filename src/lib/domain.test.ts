import test from 'node:test';
import assert from 'node:assert/strict';
import {
  classifyAqi,
  computeIndianAqiFromPm25,
  calculateChallengePoints,
  computeEarnedBadges,
  calculateCommuteImpact,
  filterActiveStories,
  filterNewsArticles,
  validatePostContent,
  sanitizeSafeUrl,
  extractHashtags,
  formatRelativeTime,
} from './domain';

test('classifyAqi maps Indian NAQI bands accurately including boundary and invalid inputs', () => {
  assert.equal(classifyAqi(-10).category, 'Good');
  assert.equal(classifyAqi(Number.NaN).category, 'Good');
  assert.equal(classifyAqi(50).category, 'Good');
  assert.equal(classifyAqi(51).category, 'Satisfactory');
  assert.equal(classifyAqi(100).category, 'Satisfactory');
  assert.equal(classifyAqi(101).category, 'Moderate');
  assert.equal(classifyAqi(200).category, 'Moderate');
  assert.equal(classifyAqi(245).category, 'Poor');
  assert.equal(classifyAqi(355).category, 'Very Poor');
  assert.equal(classifyAqi(460).category, 'Severe');
  assert.ok(classifyAqi(355).maskRecommendation.includes('N95'));
});

test('computeIndianAqiFromPm25 computes realistic NAQI breakpoints and clamps extremes', () => {
  assert.equal(computeIndianAqiFromPm25(-5), 0);
  assert.equal(computeIndianAqiFromPm25(0), 0);
  assert.equal(computeIndianAqiFromPm25(15), 25);
  assert.equal(computeIndianAqiFromPm25(60), 100);
  assert.equal(computeIndianAqiFromPm25(120), 300);
  assert.equal(computeIndianAqiFromPm25(600), 500);
});

test('calculateChallengePoints applies transparent base, completion, and photo bonuses safely', () => {
  const zeroLogs = calculateChallengePoints({
    logsCompleted: 0,
    pointsPerLog: 20,
    targetLogs: 7,
    hasPhotoEvidence: true,
  });
  assert.equal(zeroLogs.totalPoints, 0);
  assert.equal(zeroLogs.photoBonus, 0);

  const incomplete = calculateChallengePoints({
    logsCompleted: 3,
    pointsPerLog: 20,
    targetLogs: 7,
    hasPhotoEvidence: true,
  });
  assert.equal(incomplete.basePoints, 60);
  assert.equal(incomplete.completionBonus, 0);
  assert.equal(incomplete.photoBonus, 15);
  assert.equal(incomplete.totalPoints, 75);
  assert.equal(incomplete.isCompleted, false);

  const completed = calculateChallengePoints({
    logsCompleted: 7,
    pointsPerLog: 20,
    targetLogs: 7,
    hasPhotoEvidence: true,
  });
  assert.equal(completed.completionBonus, 50);
  assert.equal(completed.totalPoints, 205);
  assert.equal(completed.isCompleted, true);
});

test('computeEarnedBadges unlocks badges at exact thresholds and handles negative points', () => {
  assert.equal(computeEarnedBadges(-100).length, 0);
  assert.equal(computeEarnedBadges(49).length, 0);
  assert.equal(computeEarnedBadges(50).length, 1);
  assert.equal(computeEarnedBadges(180).length, 2);
  assert.equal(computeEarnedBadges(400).length, 3);
  assert.equal(computeEarnedBadges(750).length, 4);
});

test('calculateCommuteImpact calculates weekly/annual CO2 savings and clamps edge cases', () => {
  const res = calculateCommuteImpact(20, 'petrol_car', 'bus_metro', 5);
  assert.equal(res.weeklyCo2SavedKg, 13.7);
  assert.equal(res.percentReduction, 80);
  assert.ok(res.annualCo2SavedKg > 600);

  const sameMode = calculateCommuteImpact(15, 'bus_metro', 'bus_metro', 5);
  assert.equal(sameMode.weeklyCo2SavedKg, 0);
  assert.equal(sameMode.percentReduction, 0);

  const higherEmission = calculateCommuteImpact(15, 'cycle_walk', 'petrol_car', 5);
  assert.equal(higherEmission.weeklyCo2SavedKg, 0);
  assert.equal(higherEmission.percentReduction, 0);
});

test('filterActiveStories respects 24h expiration, unauthenticated guests, and followers-only privacy', () => {
  const now = Date.parse('2026-11-27T12:00:00.000Z');
  const stories = [
    { id: '1', userId: 'u1', privacy: 'public' as const, expiresAt: '2026-11-28T10:00:00.000Z' },
    { id: '2', userId: 'u2', privacy: 'public' as const, expiresAt: '2026-11-27T11:00:00.000Z' },
    { id: '3', userId: 'u3', privacy: 'followers' as const, expiresAt: '2026-11-28T10:00:00.000Z' },
    { id: '4', userId: 'u4', privacy: 'followers' as const, expiresAt: '2026-11-28T10:00:00.000Z' },
    { id: '5', userId: 'viewer1', privacy: 'followers' as const, expiresAt: '2026-11-28T10:00:00.000Z' },
  ];
  const visible = filterActiveStories(stories, now, 'viewer1', new Set(['u3']));
  assert.deepEqual(
    visible.map((s) => s.id),
    ['1', '3', '5']
  );

  const guestVisible = filterActiveStories(stories, now, null, new Set());
  assert.deepEqual(
    guestVisible.map((s) => s.id),
    ['1']
  );
});

test('filterNewsArticles filters by category, local city, and search keywords', () => {
  const articles = [
    {
      id: 'n1',
      title: 'Delhi Graded Response Action Plan Stage III',
      summary: 'Winter smog curbs activated in NCR',
      source: 'Down To Earth',
      publishedAt: '2026-11-27T08:00:00Z',
      location: 'Delhi NCR',
      category: 'Winter Smog',
      url: 'https://example.org/1',
    },
    {
      id: 'n2',
      title: 'Lucknow expands electric bus fleet',
      summary: '150 zero-emission buses deployed',
      source: 'Mongabay India',
      publishedAt: '2026-11-27T07:00:00Z',
      location: 'Lucknow',
      category: 'Sustainable Living',
      url: 'https://example.org/2',
    },
  ];
  assert.equal(filterNewsArticles(articles, { category: 'All News' }).length, 2);
  assert.equal(filterNewsArticles(articles, { category: 'Winter Smog' }).length, 1);
  assert.equal(filterNewsArticles(articles, { category: 'Local City News', city: 'Lucknow' }).length, 1);
  assert.equal(filterNewsArticles(articles, { query: 'electric bus' }).length, 1);
  assert.equal(filterNewsArticles(articles, { query: 'nonexistent-topic' }).length, 0);
});

test('validatePostContent blocks spam, length violations, misleading claims, and warns on inline AQI figures', () => {
  assert.equal(validatePostContent('hi').valid, false);
  assert.equal(validatePostContent('a'.repeat(2001)).valid, false);
  assert.equal(validatePostContent('Hellooooooooooooooo everyone').valid, false);
  assert.equal(validatePostContent('Try this miracle lung cure for asthma!').valid, false);
  assert.equal(validatePostContent('Official government evacuation order issued right now').valid, false);

  const ok = validatePostContent('Morning walk in Lodhi Garden felt fresher today! #CleanAirForAll');
  assert.equal(ok.valid, true);
  assert.equal(ok.warnings.length, 0);

  const withAqi = validatePostContent('Saw AQI 340 on my home monitor near the flyover this evening.');
  assert.equal(withAqi.valid, true);
  assert.equal(withAqi.warnings.length, 1);
});

test('sanitizeSafeUrl blocks dangerous URI schemes while allowing https, http, and local asset/upload paths', () => {
  assert.equal(sanitizeSafeUrl(null), null);
  assert.equal(sanitizeSafeUrl('   '), null);
  assert.equal(sanitizeSafeUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeSafeUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeSafeUrl('ftp://example.com/file'), null);
  assert.equal(sanitizeSafeUrl('/uploads/photo1.jpg'), '/uploads/photo1.jpg');
  assert.equal(sanitizeSafeUrl('/src/assets/images/test.jpg'), '/src/assets/images/test.jpg');
  assert.equal(sanitizeSafeUrl('https://news.un.org/en/story'), 'https://news.un.org/en/story');
});

test('extractHashtags deduplicates case-insensitively and enforces 8-tag maximum', () => {
  assert.deepEqual(extractHashtags('No tags here'), []);
  assert.deepEqual(
    extractHashtags('Cycling to work! #GreenCommute #CleanAirForAll #greencommute'),
    ['#GreenCommute', '#CleanAirForAll']
  );
  const many = '#a1 #b2 #c3 #d4 #e5 #f6 #g7 #h8 #i9 #j10';
  assert.equal(extractHashtags(many).length, 8);
});

test('formatRelativeTime formats seconds, minutes, hours, days, and invalid dates deterministically', () => {
  const now = Date.parse('2026-11-27T12:00:00.000Z');
  assert.equal(formatRelativeTime('invalid-date', now), 'Just now');
  assert.equal(formatRelativeTime('2026-11-27T11:59:30.000Z', now), 'Just now');
  assert.equal(formatRelativeTime('2026-11-27T11:45:00.000Z', now), '15m ago');
  assert.equal(formatRelativeTime('2026-11-27T07:00:00.000Z', now), '5h ago');
  assert.equal(formatRelativeTime('2026-11-24T12:00:00.000Z', now), '3d ago');
});
