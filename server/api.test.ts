import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import type Database from 'better-sqlite3';
import { createDatabase, initDatabase } from './db';
import { createApp } from './app';
import { SlidingWindowRateLimiter } from './rateLimiter';
import { parseRssItems, scoreArticleRelevance } from './newsService';

let testDb: Database.Database;
let server: http.Server;
let baseUrl: string;

async function api<T = Record<string, unknown>>(
  path: string,
  options: { method?: string; token?: string; body?: unknown } = {}
): Promise<{ status: number; data: T }> {
  const headers: Record<string, string> = {};
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (options.token) {
    headers['Authorization'] = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { status: res.status, data };
}

before(async () => {
  testDb = createDatabase(':memory:');
  initDatabase(testDb, { seed: true });
  const app = createApp(testDb, { enableMaintenanceTimer: false });
  await new Promise<void>((resolve) => {
    server = app.listen(0, '127.0.0.1', () => {
      const addr = server.address() as AddressInfo;
      baseUrl = `http://127.0.0.1:${addr.port}`;
      resolve();
    });
  });
});

after(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
  testDb.close();
});

test('SlidingWindowRateLimiter enforces request caps and prunes expired buckets', () => {
  const limiter = new SlidingWindowRateLimiter(1_000, 10);
  assert.equal(limiter.check('user:1', 2, 1000), true);
  assert.equal(limiter.check('user:1', 2, 1200), true);
  assert.equal(limiter.check('user:1', 2, 1400), false);
  assert.equal(limiter.check('user:1', 2, 2500), true);
  const removed = limiter.prune(5000);
  assert.equal(removed, 1);
  assert.equal(limiter.size, 0);
});

test('News RSS parser extracts articles and prioritizes air quality over unrelated items', () => {
  const xml = `
    <rss><channel>
      <item>
        <title>Winter smog grips Delhi NCR as PM2.5 spikes - India Desk</title>
        <link>https://example.org/delhi-smog</link>
        <description><![CDATA[AQI reaches Very Poor across multiple stations.]]></description>
        <pubDate>Fri, 27 Nov 2026 08:00:00 GMT</pubDate>
      </item>
      <item>
        <title>Local photography exhibition opens downtown</title>
        <link>https://example.org/photo</link>
        <description>Annual weekend showcase.</description>
        <pubDate>Fri, 27 Nov 2026 09:00:00 GMT</pubDate>
      </item>
    </channel></rss>
  `;
  const parsed = parseRssItems(xml, {
    source: 'Test Feed',
    defaultLocation: 'India',
    defaultSection: 'national',
  });
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0].category, 'Winter Smog');
  assert.equal(parsed[0].location, 'Delhi');
  assert.ok(scoreArticleRelevance(parsed[0]) > scoreArticleRelevance(parsed[1]));
});

test('Auth lifecycle: register, duplicate rejection, login, /me, and logout invalidation', async () => {
  const reg = await api<{ token: string; user: { id: string; username: string; points: number } }>(
    '/api/auth/register',
    {
      method: 'POST',
      body: {
        username: 'kavya_clean',
        displayName: 'Kavya Sharma',
        email: 'kavya@example.org',
        password: 'StrongPassword123',
        city: 'Pune',
      },
    }
  );
  assert.equal(reg.status, 201);
  assert.equal(reg.data.user.username, 'kavya_clean');
  assert.equal(reg.data.user.points, 50);

  const dup = await api('/api/auth/register', {
    method: 'POST',
    body: {
      username: 'kavya_clean',
      displayName: 'Kavya Duplicate',
      email: 'kavya2@example.org',
      password: 'StrongPassword123',
    },
  });
  assert.equal(dup.status, 409);

  const badLogin = await api('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'kavya_clean', password: 'WrongPassword' },
  });
  assert.equal(badLogin.status, 401);

  const login = await api<{ token: string; user: { id: string } }>('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'kavya@example.org', password: 'StrongPassword123' },
  });
  assert.equal(login.status, 200);
  assert.ok(login.data.token.length > 20);

  const me = await api<{ user: { username: string } }>('/api/auth/me', { token: login.data.token });
  assert.equal(me.status, 200);
  assert.equal(me.data.user.username, 'kavya_clean');

  const logout = await api('/api/auth/logout', { method: 'POST', token: login.data.token });
  assert.equal(logout.status, 200);

  const afterLogout = await api('/api/auth/me', { token: login.data.token });
  assert.equal(afterLogout.status, 401);
});

test('Posts lifecycle: validation, create, feed query, like, bookmark, threaded comment, ownership delete', async () => {
  const demo = await api<{ token: string; user: { id: string } }>('/api/auth/demo-session', {
    method: 'POST',
  });
  assert.equal(demo.status, 200);
  const token = demo.data.token;

  // Reject spam content
  const spam = await api('/api/posts', {
    method: 'POST',
    token,
    body: { content: 'Try this miracle lung cure for asthma right now!' },
  });
  assert.equal(spam.status, 400);

  // Create valid post
  const created = await api<{ id: string }>('/api/posts', {
    method: 'POST',
    token,
    body: {
      content: 'Took the electric metro to work today and avoided traffic dust! #GreenCommute #CleanAirForAll',
      category: 'Sustainable Achievement',
      showLocation: true,
      city: 'Delhi',
      locality: 'Connaught Place',
      aqiSnapshot: 162,
    },
  });
  assert.equal(created.status, 201);
  const postId = created.data.id;

  // Like & bookmark toggle
  const likeRes = await api<{ liked: boolean; likesCount: number }>(`/api/posts/${postId}/like`, {
    method: 'POST',
    token,
  });
  assert.equal(likeRes.status, 200);
  assert.equal(likeRes.data.liked, true);
  assert.equal(likeRes.data.likesCount, 1);

  const bmRes = await api<{ bookmarked: boolean }>(`/api/posts/${postId}/bookmark`, {
    method: 'POST',
    token,
  });
  assert.equal(bmRes.status, 200);
  assert.equal(bmRes.data.bookmarked, true);

  // Comment & threaded reply
  const c1 = await api<{ comment: { id: string } }>(`/api/posts/${postId}/comments`, {
    method: 'POST',
    token,
    body: { content: 'Great habit for cleaner city air!' },
  });
  assert.equal(c1.status, 201);

  const c2 = await api<{ comment: { parentCommentId: string } }>(`/api/posts/${postId}/comments`, {
    method: 'POST',
    token,
    body: { content: 'Thanks! Metro timing was super smooth.', parentCommentId: c1.data.comment.id },
  });
  assert.equal(c2.status, 201);
  assert.equal(c2.data.comment.parentCommentId, c1.data.comment.id);

  // Verify aggregated feed returns accurate counts in single query
  const feed = await api<{ posts: Array<{ id: string; likesCount: number; commentsCount: number; bookmarkedByMe: boolean }> }>(
    '/api/posts?feed=all&limit=10',
    { token }
  );
  assert.equal(feed.status, 200);
  const found = feed.data.posts.find((p) => p.id === postId);
  assert.ok(found);
  assert.equal(found.likesCount, 1);
  assert.equal(found.commentsCount, 2);
  assert.equal(found.bookmarkedByMe, true);

  // Another user cannot delete this post (ownership check -> 403)
  const other = await api<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'rohan_lucknowgreen', password: 'ClearAirDemo2026!' },
  });
  assert.equal(other.status, 200);
  const forbiddenDel = await api(`/api/posts/${postId}`, { method: 'DELETE', token: other.data.token });
  assert.equal(forbiddenDel.status, 403);

  // Owner can delete
  const ownerDel = await api(`/api/posts/${postId}`, { method: 'DELETE', token });
  assert.equal(ownerDel.status, 200);
});

test('Stories enforce followers-only privacy and pollution reports never expose reporter identity', async () => {
  const rohan = await api<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'rohan_lucknowgreen', password: 'ClearAirDemo2026!' },
  });
  const priya = await api<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'priya_terracegarden', password: 'ClearAirDemo2026!' },
  });

  // Rohan posts a followers-only story (Priya does NOT follow Rohan in seed data)
  const storyCreate = await api<{ id: string }>('/api/stories', {
    method: 'POST',
    token: rohan.data.token,
    body: {
      storyType: 'Green Activity',
      textContent: 'Followers-only morning cycle check-in from Gomti Nagar.',
      privacy: 'followers',
      city: 'Lucknow',
    },
  });
  assert.equal(storyCreate.status, 201);

  const priyaStories = await api<{ stories: Array<{ id: string }> }>('/api/stories', {
    token: priya.data.token,
  });
  assert.equal(
    priyaStories.data.stories.some((s) => s.id === storyCreate.data.id),
    false
  );

  const rohanStories = await api<{ stories: Array<{ id: string }> }>('/api/stories', {
    token: rohan.data.token,
  });
  assert.equal(
    rohanStories.data.stories.some((s) => s.id === storyCreate.data.id),
    true
  );

  // Pollution report anonymity check
  const repCreate = await api<{ id: string }>('/api/pollution-reports', {
    method: 'POST',
    token: rohan.data.token,
    body: {
      category: 'Garbage Burning',
      description: 'Open dry-leaf smoke noticed near the east park perimeter.',
      city: 'Lucknow',
      generalArea: 'East Park Sector (General Area)',
    },
  });
  assert.equal(repCreate.status, 201);

  const repList = await api<{ reports: Array<Record<string, unknown>>; disclaimer: string }>('/api/pollution-reports');
  assert.equal(repList.status, 200);
  assert.ok(repList.data.disclaimer.includes('unverified'));
  const targetRep = repList.data.reports.find((r) => r.id === repCreate.data.id);
  assert.ok(targetRep);
  assert.equal(targetRep.reporterLabel, 'Anonymous Community Observer');
  assert.equal('reporter_id' in targetRep, false);
  assert.equal('reporterId' in targetRep, false);
});

test('Challenges logging updates points atomically and private messaging respects user blocks', async () => {
  const ananya = await api<{ token: string; user: { points: number } }>('/api/auth/demo-session', {
    method: 'POST',
  });
  const startPoints = ananya.data.user.points;

  const logRes = await api<{ logsCount: number; deltaPoints: number }>('/api/challenges/ch_4/log', {
    method: 'POST',
    token: ananya.data.token,
    body: { note: 'Switched off engine at 3 long traffic signals today.', shareToFeed: true },
  });
  assert.equal(logRes.status, 200);
  assert.equal(logRes.data.logsCount, 1);
  assert.equal(logRes.data.deltaPoints, 15);

  const afterMe = await api<{ user: { points: number } }>('/api/auth/me', { token: ananya.data.token });
  assert.equal(afterMe.data.user.points, startPoints + 15);

  // Block u_aarav and verify messaging is rejected with 403 and feed excludes blocked user
  const blockRes = await api('/api/safety/block', {
    method: 'POST',
    token: ananya.data.token,
    body: { targetUserId: 'u_aarav', mode: 'block' },
  });
  assert.equal(blockRes.status, 200);

  const blockedDm = await api('/api/messages/u_aarav', {
    method: 'POST',
    token: ananya.data.token,
    body: { content: 'Should be blocked' },
  });
  assert.equal(blockedDm.status, 403);

  const feedAfterBlock = await api<{ posts: Array<{ userId: string }> }>('/api/posts?limit=20', {
    token: ananya.data.token,
  });
  assert.equal(
    feedAfterBlock.data.posts.some((p) => p.userId === 'u_aarav'),
    false
  );
});

test('Admin moderation routes enforce RBAC and one-time first-run claim lock', async () => {
  const member = await api<{ token: string }>('/api/auth/login', {
    method: 'POST',
    body: { identifier: 'kabir_cycles', password: 'ClearAirDemo2026!' },
  });
  assert.equal(member.status, 200);

  // Regular member blocked from admin moderation endpoint
  const denied = await api('/api/admin/moderation', { token: member.data.token });
  assert.equal(denied.status, 403);

  // First-run claim succeeds once, then locks with 409
  const prevEnvPass = process.env.ADMIN_PASSCODE;
  delete process.env.ADMIN_PASSCODE;
  try {
    const claim1 = await api('/api/admin/claim', {
      method: 'POST',
      token: member.data.token,
      body: { passcode: 'AdminSecret2026!' },
    });
    assert.equal(claim1.status, 200);

    const claim2 = await api('/api/admin/claim', {
      method: 'POST',
      token: member.data.token,
      body: { passcode: 'AnotherSecret999!' },
    });
    assert.equal(claim2.status, 409);

    // Admin now has access to moderation queue
    const allowed = await api<{ reports: unknown[]; pollutionReports: unknown[] }>('/api/admin/moderation', {
      token: member.data.token,
    });
    assert.equal(allowed.status, 200);
    assert.ok(Array.isArray(allowed.data.pollutionReports));
  } finally {
    if (prevEnvPass !== undefined) {
      process.env.ADMIN_PASSCODE = prevEnvPass;
    }
  }
});
