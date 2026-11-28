import express, { Express, Request, Response, NextFunction } from 'express';
import type Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import multer from 'multer';
import {
  hashPassword,
  verifyPassword,
  createSession,
  pruneExpiredSessions,
} from './db';
import { SlidingWindowRateLimiter } from './rateLimiter';
import { getCityAqi, SUPPORTED_CITIES } from './aqiService';
import { fetchEnvironmentalNews } from './newsService';
import {
  explainNewsWithAI,
  generateContentDraft,
  askAirAssistant,
  generateDailyRoutine,
} from './geminiService';
import {
  calculateChallengePoints,
  computeEarnedBadges,
  extractHashtags,
  sanitizeSafeUrl,
  validatePostContent,
} from '../src/lib/domain';

interface AuthUser {
  id: string;
  username: string;
  display_name: string;
  email: string;
  bio: string;
  city: string;
  avatar_color: string;
  avatar_initials: string;
  role: string;
  points: number;
  created_at: string;
}

interface AuthedRequest extends Request {
  user?: AuthUser;
  token?: string;
}

interface AggregatedUserRow extends AuthUser {
  followers_count: number;
  following_count: number;
  posts_count: number;
  communities_count: number;
  is_following: number;
}

const ALLOWED_MIME_EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
};

const ALLOWED_POST_CATEGORIES = new Set([
  'Environmental Awareness',
  'Local Air Update',
  'Pollution Complaint',
  'Sustainable Achievement',
  'Community Event',
  'Community Campaign',
  'General Update',
]);

const ALLOWED_POLLUTION_CATEGORIES = new Set([
  'Visible Smoke',
  'Garbage Burning',
  'Construction Dust',
  'Traffic Pollution',
  'Industrial Emissions',
  'Other Pollution Concern',
]);

const DEFAULT_TRENDING_HASHTAGS = [
  '#CleanAirForAll',
  '#BeatWinterSmog',
  '#BreatheBetter',
  '#GreenCommute',
  '#SaveOurPlanet',
  '#AQIAwareness',
  '#SustainableCities',
];

const DEFAULT_HASHTAG_LOOKUP = new Map(
  DEFAULT_TRENDING_HASHTAGS.map((tag) => [tag.toLowerCase(), tag])
);

const SUPPORTED_CITY_NAMES = new Set(SUPPORTED_CITIES.map((c) => c.name));

export interface CreateAppOptions {
  uploadsDir?: string;
  enableMaintenanceTimer?: boolean;
}

export function createApp(db: Database.Database, options: CreateAppOptions = {}): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '2mb' }));

  const uploadsDir = path.resolve(options.uploadsDir ?? path.join(process.cwd(), 'uploads'));
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }

  const upload = multer({
    storage: multer.diskStorage({
      destination: (_req, _file, cb) => cb(null, uploadsDir),
      filename: (_req, file, cb) => {
        const ext = ALLOWED_MIME_EXT[file.mimetype] || '.jpg';
        cb(null, `${crypto.randomUUID()}${ext}`);
      },
    }),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_req, file, cb) => {
      if (ALLOWED_MIME_EXT[file.mimetype]) {
        cb(null, true);
      } else {
        cb(new Error('Only JPEG, PNG, WebP, and GIF images up to 5MB are allowed.'));
      }
    },
  });

  const rateLimiter = new SlidingWindowRateLimiter(60_000, 5_000);

  if (options.enableMaintenanceTimer !== false) {
    const maintenanceTimer = setInterval(() => {
      rateLimiter.prune();
      try {
        pruneExpiredSessions(db);
      } catch {
        // ignore if database is closed during shutdown
      }
    }, 10 * 60 * 1000);
    maintenanceTimer.unref();
  }

  function getBearerUser(req: Request): { user?: AuthUser; token?: string } {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) return {};
    const token = authHeader.slice(7).trim();
    if (!token) return {};

    const row = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.email, u.bio, u.city, u.avatar_color, u.avatar_initials, u.role, u.points, u.created_at, s.expires_at
         FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token = ?`
      )
      .get(token) as (AuthUser & { expires_at: string }) | undefined;

    if (!row) return {};
    if (Date.parse(row.expires_at) <= Date.now()) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
      return {};
    }
    const { expires_at: _exp, ...user } = row;
    return { user, token };
  }

  function attachOptionalAuth(req: AuthedRequest, _res: Response, next: NextFunction) {
    const { user, token } = getBearerUser(req);
    req.user = user;
    req.token = token;
    next();
  }

  function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
    const { user, token } = getBearerUser(req);
    if (!user) {
      res.status(401).json({ error: 'Authentication required. Please sign in to perform this action.' });
      return;
    }
    req.user = user;
    req.token = token;
    next();
  }

  function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
    const { user, token } = getBearerUser(req);
    if (!user || user.role !== 'admin') {
      res.status(403).json({ error: 'Admin moderation authorization required.' });
      return;
    }
    req.user = user;
    req.token = token;
    next();
  }

  function formatAggregatedUser(row: AggregatedUserRow) {
    return {
      id: row.id,
      username: row.username,
      displayName: row.display_name,
      bio: row.bio,
      city: row.city,
      avatarColor: row.avatar_color,
      avatarInitials: row.avatar_initials,
      role: row.role,
      points: row.points,
      badges: computeEarnedBadges(row.points),
      followersCount: Number(row.followers_count || 0),
      followingCount: Number(row.following_count || 0),
      postsCount: Number(row.posts_count || 0),
      communitiesCount: Number(row.communities_count || 0),
      isFollowing: Boolean(row.is_following),
      createdAt: row.created_at,
    };
  }

  // Single-query user profile serializer (replaces 5 N+1 queries)
  function getUserPublicById(userId: string, viewerId = '') {
    const row = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.email, u.bio, u.city, u.avatar_color, u.avatar_initials, u.role, u.points, u.created_at,
                (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count,
                (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count,
                (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.is_hidden = 0) AS posts_count,
                (SELECT COUNT(*) FROM community_members cm WHERE cm.user_id = u.id) AS communities_count,
                CASE WHEN ? != '' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) THEN 1 ELSE 0 END AS is_following
         FROM users u
         WHERE u.id = ? OR u.username = ?`
      )
      .get(viewerId, viewerId, userId, userId) as AggregatedUserRow | undefined;

    return row ? formatAggregatedUser(row) : null;
  }

  function createNotification(params: {
    userId: string;
    type: string;
    title: string;
    body: string;
    actorId?: string | null;
    linkTab?: string;
  }) {
    if (params.actorId && params.actorId === params.userId) return;
    db.prepare(
      `INSERT INTO notifications (id, user_id, type, title, body, actor_id, link_tab, is_read, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
    ).run(
      'n_' + crypto.randomUUID().slice(0, 10),
      params.userId,
      params.type,
      params.title,
      params.body,
      params.actorId ?? null,
      params.linkTab || 'home',
      new Date().toISOString()
    );
  }

  // Serve uploaded images safely with path.resolve confinement + immutable cache headers
  app.get('/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename || '');
    const resolved = path.resolve(uploadsDir, filename);
    if (!resolved.startsWith(uploadsDir + path.sep) || !fs.existsSync(resolved)) {
      res.status(404).json({ error: 'Image not found' });
      return;
    }
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.sendFile(resolved);
  });

  app.post('/api/uploads', requireAuth, (req: AuthedRequest, res: Response) => {
    upload.single('image')(req, res, (err) => {
      if (err) {
        res.status(400).json({ error: err instanceof Error ? err.message : 'Upload failed' });
        return;
      }
      if (!req.file) {
        res.status(400).json({ error: 'No image file provided.' });
        return;
      }
      res.status(201).json({ url: `/uploads/${req.file.filename}` });
    });
  });

  // ================= AUTH & ACCOUNT ROUTES =================

  app.post('/api/auth/demo-session', (_req, res) => {
    const user = getUserPublicById('u_ananya', 'u_ananya');
    if (!user) {
      res.status(500).json({ error: 'Demo user unavailable' });
      return;
    }
    const token = createSession(user.id, db);
    res.json({ token, user });
  });

  app.post('/api/auth/register', (req, res) => {
    const { username, displayName, email, password, city, bio } = req.body as Record<string, string>;
    const cleanUser = (username || '').trim().toLowerCase().replace(/[^a-z0-9_]/g, '');
    const cleanName = (displayName || '').trim();
    const cleanEmail = (email || '').trim().toLowerCase();
    const cleanPass = password || '';
    const cleanCity = SUPPORTED_CITY_NAMES.has(city) ? city : 'Delhi';

    if (cleanUser.length < 3 || cleanUser.length > 24) {
      res.status(400).json({ error: 'Username must be 3–24 letters, numbers, or underscores.' });
      return;
    }
    if (cleanName.length < 2 || cleanName.length > 60) {
      res.status(400).json({ error: 'Display name must be 2–60 characters.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      res.status(400).json({ error: 'Please provide a valid email address.' });
      return;
    }
    if (cleanPass.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }

    const existing = db
      .prepare('SELECT id FROM users WHERE username = ? OR email = ?')
      .get(cleanUser, cleanEmail);
    if (existing) {
      res.status(409).json({ error: 'Username or email is already registered.' });
      return;
    }

    const id = 'u_' + crypto.randomUUID().slice(0, 10);
    const initials = cleanName
      .split(/\s+/)
      .map((p) => p[0])
      .join('')
      .toUpperCase()
      .slice(0, 2);
    const colors = ['#166534', '#0F766E', '#15803D', '#1D4ED8', '#4D7C0F', '#B45309'];
    const avatarColor = colors[Math.floor(Math.random() * colors.length)];

    const createAccountTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO users (id, username, display_name, email, password_hash, bio, city, avatar_color, avatar_initials, role, points, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'member', 50, ?)`
      ).run(
        id,
        cleanUser,
        cleanName,
        cleanEmail,
        hashPassword(cleanPass),
        (bio || 'Clean air community member on ClearAir Saathi.').slice(0, 240),
        cleanCity,
        avatarColor,
        initials || 'CA',
        new Date().toISOString()
      );
      createNotification({
        userId: id,
        type: 'welcome',
        title: 'Welcome to ClearAir Saathi',
        body: 'You earned 50 Clean Air Starter points for joining the community.',
        linkTab: 'challenges',
      });
      return createSession(id, db);
    });

    const token = createAccountTx();
    res.status(201).json({ token, user: getUserPublicById(id, id) });
  });

  app.post('/api/auth/login', (req, res) => {
    const { identifier, password } = req.body as { identifier?: string; password?: string };
    const cleanId = (identifier || '').trim().toLowerCase();
    if (!cleanId || !password) {
      res.status(400).json({ error: 'Please enter your username/email and password.' });
      return;
    }
    const user = db
      .prepare('SELECT id, password_hash FROM users WHERE lower(email) = ? OR lower(username) = ?')
      .get(cleanId, cleanId) as { id: string; password_hash: string } | undefined;

    if (!user || !verifyPassword(password, user.password_hash)) {
      res.status(401).json({ error: 'Invalid credentials. Please check your details and try again.' });
      return;
    }
    const token = createSession(user.id, db);
    res.json({ token, user: getUserPublicById(user.id, user.id) });
  });

  app.post('/api/auth/logout', requireAuth, (req: AuthedRequest, res: Response) => {
    if (req.token) {
      db.prepare('DELETE FROM sessions WHERE token = ?').run(req.token);
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res: Response) => {
    res.json({ user: getUserPublicById(req.user!.id, req.user!.id) });
  });

  app.patch('/api/users/me', requireAuth, (req: AuthedRequest, res: Response) => {
    const { displayName, bio, city } = req.body as { displayName?: string; bio?: string; city?: string };
    const nextName = (displayName ?? req.user!.display_name).trim();
    const nextBio = (bio ?? req.user!.bio).trim().slice(0, 280);
    const nextCity = city && SUPPORTED_CITY_NAMES.has(city) ? city : req.user!.city;

    if (nextName.length < 2 || nextName.length > 60) {
      res.status(400).json({ error: 'Display name must be 2–60 characters.' });
      return;
    }
    db.prepare('UPDATE users SET display_name = ?, bio = ?, city = ? WHERE id = ?').run(
      nextName,
      nextBio,
      nextCity,
      req.user!.id
    );
    res.json({ user: getUserPublicById(req.user!.id, req.user!.id) });
  });

  // ================= USERS & FOLLOW SYSTEM =================

  // Single-query suggested users (replaces 50+ N+1 queries)
  app.get('/api/users/suggested', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.user?.id || '';
    const rows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.email, u.bio, u.city, u.avatar_color, u.avatar_initials, u.role, u.points, u.created_at,
                (SELECT COUNT(*) FROM follows f WHERE f.following_id = u.id) AS followers_count,
                (SELECT COUNT(*) FROM follows f WHERE f.follower_id = u.id) AS following_count,
                (SELECT COUNT(*) FROM posts p WHERE p.user_id = u.id AND p.is_hidden = 0) AS posts_count,
                (SELECT COUNT(*) FROM community_members cm WHERE cm.user_id = u.id) AS communities_count,
                CASE WHEN ? != '' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = u.id) THEN 1 ELSE 0 END AS is_following
         FROM users u
         WHERE u.id != ?
           AND (? = '' OR u.id NOT IN (SELECT blocked_id FROM user_blocks WHERE blocker_id = ?))
         ORDER BY u.points DESC
         LIMIT 10`
      )
      .all(viewerId, viewerId, viewerId, viewerId, viewerId) as AggregatedUserRow[];

    res.json({ users: rows.map(formatAggregatedUser) });
  });

  app.get('/api/users/:userId', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const user = getUserPublicById(req.params.userId, req.user?.id || '');
    if (!user) {
      res.status(404).json({ error: 'User not found' });
      return;
    }
    const communities = db
      .prepare(
        `SELECT c.id, c.name, c.city, c.category
         FROM community_members cm JOIN communities c ON c.id = cm.community_id
         WHERE cm.user_id = ?`
      )
      .all(user.id);
    res.json({ user, communities });
  });

  app.post('/api/users/:userId/follow', requireAuth, (req: AuthedRequest, res: Response) => {
    const targetId = req.params.userId;
    if (targetId === req.user!.id) {
      res.status(400).json({ error: 'You cannot follow yourself.' });
      return;
    }
    const target = db.prepare('SELECT id, display_name FROM users WHERE id = ?').get(targetId) as
      | { id: string; display_name: string }
      | undefined;
    if (!target) {
      res.status(404).json({ error: 'User not found' });
      return;
    }

    const existing = db
      .prepare('SELECT 1 FROM follows WHERE follower_id = ? AND following_id = ?')
      .get(req.user!.id, targetId);
    let following = false;
    if (existing) {
      db.prepare('DELETE FROM follows WHERE follower_id = ? AND following_id = ?').run(req.user!.id, targetId);
    } else {
      db.prepare('INSERT INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)').run(
        req.user!.id,
        targetId,
        new Date().toISOString()
      );
      following = true;
      createNotification({
        userId: targetId,
        type: 'follow',
        title: 'New follower',
        body: `${req.user!.display_name} started following your clean-air updates.`,
        actorId: req.user!.id,
        linkTab: 'profile',
      });
    }

    const followersCount = (
      db.prepare('SELECT COUNT(*) as c FROM follows WHERE following_id = ?').get(targetId) as { c: number }
    ).c;
    res.json({ following, followersCount });
  });

  // ================= POSTS, LIKES, BOOKMARKS, COMMENTS =================

  // Single-query feed endpoint (eliminates 5xN N+1 queries + fixes blocked-user pagination in SQL)
  app.get('/api/posts', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.user?.id || '';
    const feed = String(req.query.feed || 'all');
    const category = String(req.query.category || '').trim();
    const hashtag = String(req.query.hashtag || '').trim().toLowerCase();
    const q = String(req.query.q || '').trim().toLowerCase();
    const communityId = String(req.query.communityId || '').trim();
    const authorId = String(req.query.authorId || '').trim();
    const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 10));
    const offset = Math.max(0, Number(req.query.offset) || 0);

    const conditions: string[] = ['p.is_hidden = 0'];
    const whereParams: unknown[] = [];

    if (viewerId) {
      conditions.push('p.user_id NOT IN (SELECT blocked_id FROM user_blocks WHERE blocker_id = ?)');
      whereParams.push(viewerId);
    }

    if (feed === 'following' && viewerId) {
      conditions.push(
        '(p.user_id = ? OR p.user_id IN (SELECT following_id FROM follows WHERE follower_id = ?))'
      );
      whereParams.push(viewerId, viewerId);
    } else if (feed === 'bookmarked' && viewerId) {
      conditions.push('p.id IN (SELECT post_id FROM post_bookmarks WHERE user_id = ?)');
      whereParams.push(viewerId);
    }
    if (category && category !== 'All') {
      conditions.push('p.category = ?');
      whereParams.push(category);
    }
    if (communityId) {
      conditions.push('p.community_id = ?');
      whereParams.push(communityId);
    }
    if (authorId) {
      conditions.push('p.user_id = ?');
      whereParams.push(authorId);
    }
    if (hashtag) {
      conditions.push('lower(p.hashtags) LIKE ?');
      whereParams.push(`%${hashtag}%`);
    }
    if (q) {
      conditions.push(
        '(lower(p.content) LIKE ? OR lower(p.city) LIKE ? OR lower(p.hashtags) LIKE ? OR lower(u.display_name) LIKE ?)'
      );
      whereParams.push(`%${q}%`, `%${q}%`, `%${q}%`, `%${q}%`);
    }

    const orderClause =
      feed === 'trending' ? 'likes_count DESC, p.created_at DESC' : 'p.created_at DESC';

    const rows = db
      .prepare(
        `SELECT p.*,
                u.username, u.display_name, u.avatar_color, u.avatar_initials, u.city AS author_city,
                c.name AS community_name,
                (SELECT COUNT(*) FROM post_likes pl WHERE pl.post_id = p.id) AS likes_count,
                (SELECT COUNT(*) FROM comments cm WHERE cm.post_id = p.id AND cm.is_hidden = 0) AS comments_count,
                CASE WHEN ? != '' AND EXISTS(SELECT 1 FROM post_likes pl WHERE pl.post_id = p.id AND pl.user_id = ?) THEN 1 ELSE 0 END AS liked_by_me,
                CASE WHEN ? != '' AND EXISTS(SELECT 1 FROM post_bookmarks pb WHERE pb.post_id = p.id AND pb.user_id = ?) THEN 1 ELSE 0 END AS bookmarked_by_me,
                CASE WHEN ? != '' AND EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = p.user_id) THEN 1 ELSE 0 END AS author_followed_by_me
         FROM posts p
         JOIN users u ON u.id = p.user_id
         LEFT JOIN communities c ON c.id = p.community_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY ${orderClause}
         LIMIT ? OFFSET ?`
      )
      .all(
        viewerId,
        viewerId,
        viewerId,
        viewerId,
        viewerId,
        viewerId,
        ...whereParams,
        limit + 1,
        offset
      ) as Array<Record<string, unknown>>;

    const hasMore = rows.length > limit;
    const sliced = rows.slice(0, limit);

    const enriched = sliced.map((r) => {
      let parsedTags: string[] = [];
      try {
        parsedTags = JSON.parse(String(r.hashtags || '[]'));
      } catch {
        parsedTags = [];
      }

      return {
        id: String(r.id),
        userId: r.user_id,
        author: {
          id: r.user_id,
          username: r.username,
          displayName: r.display_name,
          avatarColor: r.avatar_color,
          avatarInitials: r.avatar_initials,
          city: r.author_city,
          isFollowing: Boolean(r.author_followed_by_me),
        },
        communityId: r.community_id,
        communityName: r.community_name || null,
        category: r.category,
        content: r.content,
        imageUrl: sanitizeSafeUrl(String(r.image_url || '')),
        city: r.show_location ? r.city : '',
        locality: r.show_location ? r.locality : '',
        showLocation: Boolean(r.show_location),
        aqiSnapshot: r.aqi_snapshot ?? null,
        hashtags: parsedTags,
        isAiAssisted: Boolean(r.is_ai_assisted),
        likesCount: Number(r.likes_count || 0),
        commentsCount: Number(r.comments_count || 0),
        likedByMe: Boolean(r.liked_by_me),
        bookmarkedByMe: Boolean(r.bookmarked_by_me),
        createdAt: r.created_at,
      };
    });

    res.json({ posts: enriched, hasMore, nextOffset: offset + enriched.length });
  });

  app.post('/api/posts', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!rateLimiter.check(`post:${req.user!.id}`, 12)) {
      res.status(429).json({ error: 'Slow down — too many posts in a short window. Please wait a minute.' });
      return;
    }
    const {
      content,
      category,
      imageUrl,
      city,
      locality,
      showLocation,
      aqiSnapshot,
      communityId,
      isAiAssisted,
    } = req.body as Record<string, unknown>;

    const text = String(content || '');
    const validation = validatePostContent(text);
    if (!validation.valid) {
      res.status(400).json({ error: validation.error });
      return;
    }

    const safeCat = ALLOWED_POST_CATEGORIES.has(String(category))
      ? String(category)
      : 'Environmental Awareness';
    const safeImage = sanitizeSafeUrl(typeof imageUrl === 'string' ? imageUrl : null) || '';
    const allowLoc = Boolean(showLocation);
    const safeCity = allowLoc ? String(city || req.user!.city).slice(0, 60) : '';
    const safeLocality = allowLoc ? String(locality || '').slice(0, 80) : '';
    const safeAqi =
      typeof aqiSnapshot === 'number' && Number.isFinite(aqiSnapshot) && aqiSnapshot >= 0 && aqiSnapshot <= 999
        ? Math.round(aqiSnapshot)
        : null;

    let validCommId: string | null = null;
    if (typeof communityId === 'string' && communityId.trim()) {
      const exists = db.prepare('SELECT id FROM communities WHERE id = ?').get(communityId.trim());
      if (exists) validCommId = communityId.trim();
    }

    const tags = extractHashtags(text);
    const id = 'p_' + crypto.randomUUID().slice(0, 10);
    const createdAt = new Date().toISOString();

    const insertPostTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO posts (id, user_id, community_id, category, content, image_url, city, locality, show_location, aqi_snapshot, hashtags, is_ai_assisted, is_hidden, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)`
      ).run(
        id,
        req.user!.id,
        validCommId,
        safeCat,
        text.trim(),
        safeImage,
        safeCity,
        safeLocality,
        allowLoc ? 1 : 0,
        safeAqi,
        JSON.stringify(tags),
        isAiAssisted ? 1 : 0,
        createdAt
      );
      db.prepare('UPDATE users SET points = points + 10 WHERE id = ?').run(req.user!.id);
    });
    insertPostTx();

    res.status(201).json({
      id,
      warnings: validation.warnings,
      createdAt,
    });
  });

  app.delete('/api/posts/:postId', requireAuth, (req: AuthedRequest, res: Response) => {
    const post = db.prepare('SELECT id, user_id FROM posts WHERE id = ?').get(req.params.postId) as
      | { id: string; user_id: string }
      | undefined;
    if (!post) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    if (post.user_id !== req.user!.id && req.user!.role !== 'admin') {
      res.status(403).json({ error: 'You can only delete your own posts.' });
      return;
    }
    db.prepare('DELETE FROM posts WHERE id = ?').run(post.id);
    res.json({ ok: true });
  });

  app.post('/api/posts/:postId/like', requireAuth, (req: AuthedRequest, res: Response) => {
    const post = db.prepare('SELECT id, user_id FROM posts WHERE id = ? AND is_hidden = 0').get(req.params.postId) as
      | { id: string; user_id: string }
      | undefined;
    if (!post) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM post_likes WHERE post_id = ? AND user_id = ?')
      .get(post.id, req.user!.id);
    let liked = false;
    if (existing) {
      db.prepare('DELETE FROM post_likes WHERE post_id = ? AND user_id = ?').run(post.id, req.user!.id);
    } else {
      db.prepare('INSERT INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
        post.id,
        req.user!.id,
        new Date().toISOString()
      );
      liked = true;
      createNotification({
        userId: post.user_id,
        type: 'like',
        title: 'Post liked',
        body: `${req.user!.display_name} liked your post.`,
        actorId: req.user!.id,
        linkTab: 'home',
      });
    }
    const likesCount = (
      db.prepare('SELECT COUNT(*) as c FROM post_likes WHERE post_id = ?').get(post.id) as { c: number }
    ).c;
    res.json({ liked, likesCount });
  });

  app.post('/api/posts/:postId/bookmark', requireAuth, (req: AuthedRequest, res: Response) => {
    const post = db.prepare('SELECT id FROM posts WHERE id = ? AND is_hidden = 0').get(req.params.postId);
    if (!post) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM post_bookmarks WHERE post_id = ? AND user_id = ?')
      .get(req.params.postId, req.user!.id);
    let bookmarked = false;
    if (existing) {
      db.prepare('DELETE FROM post_bookmarks WHERE post_id = ? AND user_id = ?').run(req.params.postId, req.user!.id);
    } else {
      db.prepare('INSERT INTO post_bookmarks (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
        req.params.postId,
        req.user!.id,
        new Date().toISOString()
      );
      bookmarked = true;
    }
    res.json({ bookmarked });
  });

  app.get('/api/posts/:postId/comments', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT c.id, c.post_id, c.user_id, c.parent_comment_id, c.content, c.created_at,
                u.username, u.display_name, u.avatar_color, u.avatar_initials
         FROM comments c JOIN users u ON u.id = c.user_id
         WHERE c.post_id = ? AND c.is_hidden = 0
         ORDER BY c.created_at ASC`
      )
      .all(req.params.postId) as Array<Record<string, unknown>>;

    res.json({
      comments: rows.map((r) => ({
        id: r.id,
        postId: r.post_id,
        userId: r.user_id,
        parentCommentId: r.parent_comment_id || null,
        content: r.content,
        createdAt: r.created_at,
        author: {
          id: r.user_id,
          username: r.username,
          displayName: r.display_name,
          avatarColor: r.avatar_color,
          avatarInitials: r.avatar_initials,
        },
      })),
    });
  });

  app.post('/api/posts/:postId/comments', requireAuth, (req: AuthedRequest, res: Response) => {
    if (!rateLimiter.check(`comment:${req.user!.id}`, 20)) {
      res.status(429).json({ error: 'Too many comments too quickly. Please pause a moment.' });
      return;
    }
    const post = db.prepare('SELECT id, user_id FROM posts WHERE id = ? AND is_hidden = 0').get(req.params.postId) as
      | { id: string; user_id: string }
      | undefined;
    if (!post) {
      res.status(404).json({ error: 'Post not found' });
      return;
    }
    const { content, parentCommentId } = req.body as { content?: string; parentCommentId?: string };
    const text = (content || '').trim();
    if (text.length < 1 || text.length > 600) {
      res.status(400).json({ error: 'Comment must be between 1 and 600 characters.' });
      return;
    }
    let validParent: string | null = null;
    let parentAuthorId: string | null = null;
    if (parentCommentId) {
      const parent = db
        .prepare('SELECT id, user_id FROM comments WHERE id = ? AND post_id = ?')
        .get(parentCommentId, post.id) as { id: string; user_id: string } | undefined;
      if (parent) {
        validParent = parent.id;
        parentAuthorId = parent.user_id;
      }
    }

    const id = 'cm_' + crypto.randomUUID().slice(0, 10);
    const createdAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO comments (id, post_id, user_id, parent_comment_id, content, is_hidden, created_at)
       VALUES (?, ?, ?, ?, ?, 0, ?)`
    ).run(id, post.id, req.user!.id, validParent, text, createdAt);

    createNotification({
      userId: parentAuthorId || post.user_id,
      type: validParent ? 'reply' : 'comment',
      title: validParent ? 'New reply to your comment' : 'New comment on your post',
      body: `${req.user!.display_name}: "${text.slice(0, 80)}${text.length > 80 ? '...' : ''}"`,
      actorId: req.user!.id,
      linkTab: 'home',
    });

    res.status(201).json({
      comment: {
        id,
        postId: post.id,
        userId: req.user!.id,
        parentCommentId: validParent,
        content: text,
        createdAt,
        author: {
          id: req.user!.id,
          username: req.user!.username,
          displayName: req.user!.display_name,
          avatarColor: req.user!.avatar_color,
          avatarInitials: req.user!.avatar_initials,
        },
      },
    });
  });

  // ================= TRENDING HASHTAGS =================

  app.get('/api/trending/hashtags', (_req, res) => {
    const rows = db.prepare('SELECT hashtags FROM posts WHERE is_hidden = 0').all() as { hashtags: string }[];
    const counts = new Map<string, number>();
    for (const tag of DEFAULT_TRENDING_HASHTAGS) counts.set(tag, 1);

    for (const row of rows) {
      try {
        const list = JSON.parse(row.hashtags || '[]') as string[];
        for (const t of list) {
          const canonical = DEFAULT_HASHTAG_LOOKUP.get(t.toLowerCase()) || t;
          counts.set(canonical, (counts.get(canonical) || 0) + 1);
        }
      } catch {
        // skip malformed
      }
    }

    const hashtags = Array.from(counts.entries())
      .map(([tag, count]) => ({ tag, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10);

    res.json({ hashtags });
  });

  // ================= STORIES (24H EXPIRATION & PRIVACY) =================

  // Batched 2-query stories endpoint (replaces N+1 story reactions queries)
  app.get('/api/stories', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.user?.id || '';
    const nowIso = new Date().toISOString();
    const rows = db
      .prepare(
        `SELECT s.*, u.username, u.display_name, u.avatar_color, u.avatar_initials
         FROM stories s JOIN users u ON u.id = s.user_id
         WHERE s.expires_at > ?
           AND (
             s.privacy = 'public'
             OR (? != '' AND (s.user_id = ? OR EXISTS(SELECT 1 FROM follows f WHERE f.follower_id = ? AND f.following_id = s.user_id)))
           )
         ORDER BY s.created_at DESC`
      )
      .all(nowIso, viewerId, viewerId, viewerId) as Array<Record<string, unknown>>;

    const reactionsByStory = new Map<string, Array<Record<string, unknown>>>();
    if (rows.length > 0) {
      const storyIds = rows.map((r) => String(r.id));
      const placeholders = storyIds.map(() => '?').join(',');
      const reactionRows = db
        .prepare(
          `SELECT sr.id, sr.story_id, sr.reaction, sr.reply_text, sr.created_at, u.display_name, u.username
           FROM story_reactions sr JOIN users u ON u.id = sr.user_id
           WHERE sr.story_id IN (${placeholders})
           ORDER BY sr.created_at DESC`
        )
        .all(...storyIds) as Array<Record<string, unknown>>;

      for (const rr of reactionRows) {
        const sid = String(rr.story_id);
        const list = reactionsByStory.get(sid) || [];
        if (list.length < 20) {
          list.push({
            id: rr.id,
            reaction: rr.reaction,
            reply_text: rr.reply_text,
            created_at: rr.created_at,
            display_name: rr.display_name,
            username: rr.username,
          });
          reactionsByStory.set(sid, list);
        }
      }
    }

    const visible = rows.map((s) => ({
      id: s.id,
      userId: s.user_id,
      author: {
        id: s.user_id,
        username: s.username,
        displayName: s.display_name,
        avatarColor: s.avatar_color,
        avatarInitials: s.avatar_initials,
      },
      storyType: s.story_type,
      textContent: s.text_content,
      mediaUrl: sanitizeSafeUrl(String(s.media_url || '')),
      bgTheme: s.bg_theme,
      city: s.city,
      privacy: s.privacy,
      expiresAt: s.expires_at,
      createdAt: s.created_at,
      reactions: reactionsByStory.get(String(s.id)) || [],
    }));

    res.json({ stories: visible });
  });

  app.post('/api/stories', requireAuth, (req: AuthedRequest, res: Response) => {
    const { storyType, textContent, mediaUrl, bgTheme, city, privacy } = req.body as Record<string, string>;
    const text = (textContent || '').trim();
    if (text.length < 3 || text.length > 350) {
      res.status(400).json({ error: 'Story message must be 3–350 characters.' });
      return;
    }
    const safePrivacy = privacy === 'followers' ? 'followers' : 'public';
    const safeMedia = sanitizeSafeUrl(mediaUrl) || '';
    const id = 's_' + crypto.randomUUID().slice(0, 10);
    const createdAt = new Date().toISOString();
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();

    db.prepare(
      `INSERT INTO stories (id, user_id, story_type, text_content, media_url, bg_theme, city, privacy, expires_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      req.user!.id,
      (storyType || 'Green Activity').slice(0, 40),
      text,
      safeMedia,
      (bgTheme || 'forest').slice(0, 20),
      (city || req.user!.city).slice(0, 60),
      safePrivacy,
      expiresAt,
      createdAt
    );

    res.status(201).json({ id, expiresAt, createdAt });
  });

  app.post('/api/stories/:storyId/react', requireAuth, (req: AuthedRequest, res: Response) => {
    const story = db.prepare('SELECT id, user_id FROM stories WHERE id = ?').get(req.params.storyId) as
      | { id: string; user_id: string }
      | undefined;
    if (!story) {
      res.status(404).json({ error: 'Story not found or expired' });
      return;
    }
    const { reaction, replyText } = req.body as { reaction?: string; replyText?: string };
    const safeReaction = (reaction || 'Inspiring').slice(0, 30);
    const safeReply = (replyText || '').trim().slice(0, 240);

    db.prepare(
      `INSERT INTO story_reactions (id, story_id, user_id, reaction, reply_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?)`
    ).run(
      'sr_' + crypto.randomUUID().slice(0, 10),
      story.id,
      req.user!.id,
      safeReaction,
      safeReply,
      new Date().toISOString()
    );

    createNotification({
      userId: story.user_id,
      type: 'story',
      title: 'Story reaction',
      body: safeReply
        ? `${req.user!.display_name} replied to your story: "${safeReply.slice(0, 70)}"`
        : `${req.user!.display_name} reacted (${safeReaction}) to your story.`,
      actorId: req.user!.id,
      linkTab: 'stories',
    });

    res.status(201).json({ ok: true });
  });

  // ================= COMMUNITIES =================

  // Batched 2-query communities endpoint (replaces 4xN N+1 queries)
  app.get('/api/communities', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.user?.id || '';
    const rows = db
      .prepare(
        `SELECT c.*,
                (SELECT COUNT(*) FROM community_members cm WHERE cm.community_id = c.id) AS members_count,
                (SELECT COUNT(*) FROM posts p WHERE p.community_id = c.id AND p.is_hidden = 0) AS posts_count,
                CASE WHEN ? != '' AND EXISTS(SELECT 1 FROM community_members cm WHERE cm.community_id = c.id AND cm.user_id = ?) THEN 1 ELSE 0 END AS joined
         FROM communities c
         ORDER BY c.created_at ASC`
      )
      .all(viewerId, viewerId) as Array<Record<string, unknown>>;

    const membersByComm = new Map<string, Array<Record<string, unknown>>>();
    if (rows.length > 0) {
      const commIds = rows.map((c) => String(c.id));
      const placeholders = commIds.map(() => '?').join(',');
      const memberRows = db
        .prepare(
          `SELECT cm.community_id, u.id, u.username, u.display_name, u.avatar_color, u.avatar_initials, u.city, cm.role
           FROM community_members cm JOIN users u ON u.id = cm.user_id
           WHERE cm.community_id IN (${placeholders})`
        )
        .all(...commIds) as Array<Record<string, unknown>>;

      for (const m of memberRows) {
        const cid = String(m.community_id);
        const list = membersByComm.get(cid) || [];
        if (list.length < 12) {
          const { community_id: _cid, ...memberData } = m;
          list.push(memberData);
          membersByComm.set(cid, list);
        }
      }
    }

    const communities = rows.map((c) => ({
      id: c.id,
      slug: c.slug,
      name: c.name,
      description: c.description,
      city: c.city,
      category: c.category,
      bannerImage: sanitizeSafeUrl(String(c.banner_image || '')),
      announcement: c.announcement,
      nextEventTitle: c.next_event_title,
      nextEventDate: c.next_event_date,
      membersCount: Number(c.members_count || 0),
      postsCount: Number(c.posts_count || 0),
      joined: Boolean(c.joined),
      members: membersByComm.get(String(c.id)) || [],
    }));

    res.json({ communities });
  });

  app.post('/api/communities', requireAuth, (req: AuthedRequest, res: Response) => {
    const { name, description, city, category, announcement, nextEventTitle, nextEventDate } = req.body as Record<
      string,
      string
    >;
    const cleanName = (name || '').trim();
    const cleanDesc = (description || '').trim();
    if (cleanName.length < 3 || cleanName.length > 80) {
      res.status(400).json({ error: 'Community name must be 3–80 characters.' });
      return;
    }
    if (cleanDesc.length < 10 || cleanDesc.length > 400) {
      res.status(400).json({ error: 'Description must be 10–400 characters.' });
      return;
    }
    const id = 'c_' + crypto.randomUUID().slice(0, 10);
    const slug =
      cleanName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') +
      '-' +
      id.slice(-4);
    const createdAt = new Date().toISOString();

    const createCommunityTx = db.transaction(() => {
      db.prepare(
        `INSERT INTO communities (id, slug, name, description, city, category, banner_image, creator_id, announcement, next_event_title, next_event_date, created_at)
         VALUES (?, ?, ?, ?, ?, ?, '', ?, ?, ?, ?, ?)`
      ).run(
        id,
        slug,
        cleanName,
        cleanDesc,
        (city || req.user!.city).slice(0, 60),
        (category || 'City Action').slice(0, 40),
        req.user!.id,
        (announcement || 'Welcome! Share local clean-air observations, events, and practical sustainability tips.').slice(0, 260),
        (nextEventTitle || 'Kickoff Community Clean-Air Meetup').slice(0, 120),
        (nextEventDate || 'Upcoming Weekend').slice(0, 60),
        createdAt
      );

      db.prepare('INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(
        id,
        req.user!.id,
        'moderator',
        createdAt
      );
    });
    createCommunityTx();

    res.status(201).json({ id, slug });
  });

  app.post('/api/communities/:communityId/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const comm = db.prepare('SELECT id, name FROM communities WHERE id = ?').get(req.params.communityId) as
      | { id: string; name: string }
      | undefined;
    if (!comm) {
      res.status(404).json({ error: 'Community not found' });
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM community_members WHERE community_id = ? AND user_id = ?')
      .get(comm.id, req.user!.id);
    let joined = false;
    if (existing) {
      db.prepare('DELETE FROM community_members WHERE community_id = ? AND user_id = ?').run(comm.id, req.user!.id);
    } else {
      db.prepare('INSERT INTO community_members (community_id, user_id, role, joined_at) VALUES (?, ?, ?, ?)').run(
        comm.id,
        req.user!.id,
        'member',
        new Date().toISOString()
      );
      joined = true;
    }
    const membersCount = (
      db.prepare('SELECT COUNT(*) as c FROM community_members WHERE community_id = ?').get(comm.id) as { c: number }
    ).c;
    res.json({ joined, membersCount });
  });

  // ================= POLLUTION REPORTING SYSTEM =================

  // Single-query pollution reports (replaces 2xN N+1 queries)
  app.get('/api/pollution-reports', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.user?.id || '';
    const city = String(req.query.city || '').trim();
    const status = String(req.query.status || '').trim();

    const conditions: string[] = [];
    const params: unknown[] = [];
    if (city && city !== 'All Cities') {
      conditions.push('pr.city = ?');
      params.push(city);
    }
    if (status && status !== 'All') {
      conditions.push('pr.status = ?');
      params.push(status);
    }

    const where = conditions.length > 0 ? `WHERE ${conditions.join(' AND ')}` : '';
    // Deliberately omit reporter_id and reporter name to protect reporter identity
    const rows = db
      .prepare(
        `SELECT pr.id, pr.category, pr.description, pr.image_url, pr.city, pr.general_area, pr.status, pr.created_at,
                (SELECT COUNT(*) FROM pollution_report_upvotes u WHERE u.report_id = pr.id) AS upvotes_count,
                CASE WHEN ? != '' AND EXISTS(SELECT 1 FROM pollution_report_upvotes u WHERE u.report_id = pr.id AND u.user_id = ?) THEN 1 ELSE 0 END AS upvoted_by_me
         FROM pollution_reports pr ${where}
         ORDER BY pr.created_at DESC LIMIT 50`
      )
      .all(viewerId, viewerId, ...params) as Array<Record<string, unknown>>;

    const reports = rows.map((r) => ({
      id: r.id,
      category: r.category,
      description: r.description,
      imageUrl: sanitizeSafeUrl(String(r.image_url || '')),
      city: r.city,
      generalArea: r.general_area,
      status: r.status,
      upvotesCount: Number(r.upvotes_count || 0),
      upvotedByMe: Boolean(r.upvoted_by_me),
      createdAt: r.created_at,
      reporterLabel: 'Anonymous Community Observer',
    }));

    res.json({
      reports,
      disclaimer:
        'Community pollution reports are unverified citizen observations until reviewed. They are not official regulatory AQI measurements, and reporter identities and exact coordinates are never disclosed.',
    });
  });

  app.post('/api/pollution-reports', requireAuth, (req: AuthedRequest, res: Response) => {
    const { category, description, imageUrl, city, generalArea } = req.body as Record<string, string>;
    const safeCat = ALLOWED_POLLUTION_CATEGORIES.has(category) ? category : 'Other Pollution Concern';
    const desc = (description || '').trim();
    const area = (generalArea || '').trim();
    const safeCity = SUPPORTED_CITY_NAMES.has(city) ? city : req.user!.city;

    if (desc.length < 10 || desc.length > 800) {
      res.status(400).json({ error: 'Please provide a clear description (10–800 characters).' });
      return;
    }
    if (area.length < 3 || area.length > 100) {
      res.status(400).json({ error: 'Please specify a general locality or neighborhood (not your exact home address).' });
      return;
    }

    const id = 'r_' + crypto.randomUUID().slice(0, 10);
    const createdAt = new Date().toISOString();
    db.prepare(
      `INSERT INTO pollution_reports (id, reporter_id, category, description, image_url, city, general_area, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, 'Submitted', ?)`
    ).run(id, req.user!.id, safeCat, desc, sanitizeSafeUrl(imageUrl) || '', safeCity, area, createdAt);

    res.status(201).json({ id, status: 'Submitted', createdAt });
  });

  app.post('/api/pollution-reports/:reportId/upvote', requireAuth, (req: AuthedRequest, res: Response) => {
    const rep = db.prepare('SELECT id FROM pollution_reports WHERE id = ?').get(req.params.reportId);
    if (!rep) {
      res.status(404).json({ error: 'Report not found' });
      return;
    }
    const existing = db
      .prepare('SELECT 1 FROM pollution_report_upvotes WHERE report_id = ? AND user_id = ?')
      .get(req.params.reportId, req.user!.id);
    let upvoted = false;
    if (existing) {
      db.prepare('DELETE FROM pollution_report_upvotes WHERE report_id = ? AND user_id = ?').run(
        req.params.reportId,
        req.user!.id
      );
    } else {
      db.prepare('INSERT INTO pollution_report_upvotes (report_id, user_id, created_at) VALUES (?, ?, ?)').run(
        req.params.reportId,
        req.user!.id,
        new Date().toISOString()
      );
      upvoted = true;
    }
    const upvotesCount = (
      db.prepare('SELECT COUNT(*) as c FROM pollution_report_upvotes WHERE report_id = ?').get(req.params.reportId) as {
        c: number;
      }
    ).c;
    res.json({ upvoted, upvotesCount });
  });

  // ================= GREEN CHALLENGES & LEADERBOARDS =================

  // Single-query challenges aggregation (replaces 2xN N+1 queries)
  app.get('/api/challenges', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const viewerId = req.user?.id || '';
    const rows = db
      .prepare(
        `SELECT ch.*,
                (SELECT COUNT(*) FROM challenge_participants cp WHERE cp.challenge_id = ch.id) AS participants_count,
                my.logs_count AS my_logs_count,
                my.points_earned AS my_points_earned,
                my.last_log_note AS my_last_log_note,
                my.last_log_image AS my_last_log_image,
                my.updated_at AS my_updated_at
         FROM challenges ch
         LEFT JOIN challenge_participants my ON my.challenge_id = ch.id AND my.user_id = ?
         ORDER BY ch.created_at ASC`
      )
      .all(viewerId) as Array<Record<string, unknown>>;

    const challenges = rows.map((ch) => ({
      id: ch.id,
      title: ch.title,
      description: ch.description,
      category: ch.category,
      durationDays: ch.duration_days,
      pointsPerLog: ch.points_per_log,
      targetLogs: ch.target_logs,
      badgeName: ch.badge_name,
      participantsCount: Number(ch.participants_count || 0),
      joined: ch.my_logs_count !== null && ch.my_logs_count !== undefined,
      myProgress:
        ch.my_logs_count !== null && ch.my_logs_count !== undefined
          ? {
              logsCount: Number(ch.my_logs_count),
              pointsEarned: Number(ch.my_points_earned || 0),
              lastLogNote: String(ch.my_last_log_note || ''),
              lastLogImage: sanitizeSafeUrl(String(ch.my_last_log_image || '')),
              updatedAt: String(ch.my_updated_at || ''),
            }
          : null,
    }));

    const users = db
      .prepare('SELECT id, username, display_name, city, avatar_color, avatar_initials, points FROM users ORDER BY points DESC LIMIT 12')
      .all() as Array<{
      id: string;
      username: string;
      display_name: string;
      city: string;
      avatar_color: string;
      avatar_initials: string;
      points: number;
    }>;

    const monthlyLeaderboard = users.map((u, idx) => ({
      rank: idx + 1,
      userId: u.id,
      username: u.username,
      displayName: u.display_name,
      city: u.city,
      avatarColor: u.avatar_color,
      avatarInitials: u.avatar_initials,
      points: u.points,
      badgesCount: computeEarnedBadges(u.points).length,
    }));

    const weeklyRows = db
      .prepare(
        `SELECT u.id, u.username, u.display_name, u.city, u.avatar_color, u.avatar_initials,
                COALESCE(SUM(cp.points_earned), 0) as week_points
         FROM users u
         LEFT JOIN challenge_participants cp ON cp.user_id = u.id
         GROUP BY u.id
         ORDER BY week_points DESC, u.points DESC
         LIMIT 10`
      )
      .all() as Array<{
      id: string;
      username: string;
      display_name: string;
      city: string;
      avatar_color: string;
      avatar_initials: string;
      week_points: number;
    }>;

    const weeklyLeaderboard = weeklyRows.map((u, idx) => ({
      rank: idx + 1,
      userId: u.id,
      username: u.username,
      displayName: u.display_name,
      city: u.city,
      avatarColor: u.avatar_color,
      avatarInitials: u.avatar_initials,
      points: u.week_points,
    }));

    res.json({
      challenges,
      weeklyLeaderboard,
      monthlyLeaderboard,
      scoringFormula:
        'Transparent points: (Completed check-ins × challenge points per log) + 50 pt completion bonus + 15 pt achievement photo bonus.',
    });
  });

  app.post('/api/challenges/:challengeId/join', requireAuth, (req: AuthedRequest, res: Response) => {
    const ch = db.prepare('SELECT id FROM challenges WHERE id = ?').get(req.params.challengeId);
    if (!ch) {
      res.status(404).json({ error: 'Challenge not found' });
      return;
    }
    const now = new Date().toISOString();
    db.prepare(
      `INSERT OR IGNORE INTO challenge_participants (challenge_id, user_id, logs_count, points_earned, last_log_note, last_log_image, joined_at, updated_at)
       VALUES (?, ?, 0, 0, '', '', ?, ?)`
    ).run(req.params.challengeId, req.user!.id, now, now);
    res.json({ joined: true });
  });

  app.post('/api/challenges/:challengeId/log', requireAuth, (req: AuthedRequest, res: Response) => {
    const ch = db.prepare('SELECT id, title, points_per_log, target_logs FROM challenges WHERE id = ?').get(req.params.challengeId) as
      | { id: string; title: string; points_per_log: number; target_logs: number }
      | undefined;
    if (!ch) {
      res.status(404).json({ error: 'Challenge not found' });
      return;
    }
    const { note, imageUrl, shareToFeed } = req.body as { note?: string; imageUrl?: string; shareToFeed?: boolean };
    const cleanNote = (note || '').trim();
    if (cleanNote.length < 3 || cleanNote.length > 300) {
      res.status(400).json({ error: 'Please write a short progress note (3–300 characters).' });
      return;
    }
    const safeImage = sanitizeSafeUrl(imageUrl) || '';
    const now = new Date().toISOString();

    const logTx = db.transaction(() => {
      const existing = db
        .prepare('SELECT logs_count, points_earned, last_log_image FROM challenge_participants WHERE challenge_id = ? AND user_id = ?')
        .get(ch.id, req.user!.id) as { logs_count: number; points_earned: number; last_log_image: string } | undefined;

      const prevLogs = existing?.logs_count || 0;
      const prevPoints = existing?.points_earned || 0;
      const nextLogs = prevLogs + 1;
      const hasPhoto = Boolean(safeImage || existing?.last_log_image);

      const breakdown = calculateChallengePoints({
        logsCompleted: nextLogs,
        pointsPerLog: ch.points_per_log,
        targetLogs: ch.target_logs,
        hasPhotoEvidence: hasPhoto,
      });

      if (!existing) {
        db.prepare(
          `INSERT INTO challenge_participants (challenge_id, user_id, logs_count, points_earned, last_log_note, last_log_image, joined_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
        ).run(ch.id, req.user!.id, nextLogs, breakdown.totalPoints, cleanNote, safeImage, now, now);
      } else {
        db.prepare(
          `UPDATE challenge_participants
           SET logs_count = ?, points_earned = ?, last_log_note = ?, last_log_image = COALESCE(NULLIF(?, ''), last_log_image), updated_at = ?
           WHERE challenge_id = ? AND user_id = ?`
        ).run(nextLogs, breakdown.totalPoints, cleanNote, safeImage, now, ch.id, req.user!.id);
      }

      const delta = Math.max(0, breakdown.totalPoints - prevPoints);
      if (delta > 0) {
        db.prepare('UPDATE users SET points = points + ? WHERE id = ?').run(delta, req.user!.id);
      }

      if (shareToFeed) {
        const postId = 'p_' + crypto.randomUUID().slice(0, 10);
        db.prepare(
          `INSERT INTO posts (id, user_id, community_id, category, content, image_url, city, locality, show_location, aqi_snapshot, hashtags, is_ai_assisted, is_hidden, created_at)
           VALUES (?, ?, NULL, 'Sustainable Achievement', ?, ?, ?, '', 1, NULL, ?, 0, 0, ?)`
        ).run(
          postId,
          req.user!.id,
          `Logged day ${nextLogs}/${ch.target_logs} in "${ch.title}": ${cleanNote} (+${delta} green points) #CleanAirForAll #BreatheBetter`,
          safeImage,
          req.user!.city,
          JSON.stringify(['#CleanAirForAll', '#BreatheBetter']),
          now
        );
      }

      return { logsCount: nextLogs, breakdown, deltaPoints: delta };
    });

    res.json(logTx());
  });

  // ================= PRIVATE MESSAGING (STRICT PARTICIPANT AUTH) =================

  // Batched messaging threads endpoint (replaces 2xN N+1 queries)
  app.get('/api/messages/threads', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.user!.id;
    const rows = db
      .prepare(
        `SELECT m.content, m.created_at,
                CASE WHEN m.sender_id = ? THEN m.recipient_id ELSE m.sender_id END as peer_id
         FROM messages m
         WHERE m.sender_id = ? OR m.recipient_id = ?
         ORDER BY m.created_at DESC`
      )
      .all(me, me, me) as Array<{ content: string; created_at: string; peer_id: string }>;

    const seenPeers = new Map<string, { content: string; created_at: string }>();
    for (const r of rows) {
      if (!seenPeers.has(r.peer_id)) {
        seenPeers.set(r.peer_id, r);
      }
    }

    const peerIds = Array.from(seenPeers.keys());
    if (peerIds.length === 0) {
      res.json({ threads: [] });
      return;
    }

    const placeholders = peerIds.map(() => '?').join(',');
    const peerRows = db
      .prepare(
        `SELECT id, username, display_name, city, avatar_color, avatar_initials
         FROM users WHERE id IN (${placeholders})`
      )
      .all(...peerIds) as Array<Record<string, unknown>>;
    const peerMap = new Map(peerRows.map((p) => [String(p.id), p]));

    const unreadRows = db
      .prepare(
        `SELECT sender_id, COUNT(*) as c
         FROM messages
         WHERE recipient_id = ? AND is_read = 0 AND sender_id IN (${placeholders})
         GROUP BY sender_id`
      )
      .all(me, ...peerIds) as Array<{ sender_id: string; c: number }>;
    const unreadMap = new Map(unreadRows.map((u) => [u.sender_id, u.c]));

    const threads = peerIds
      .map((peerId) => {
        const peer = peerMap.get(peerId);
        const lastMsg = seenPeers.get(peerId)!;
        if (!peer) return null;
        return {
          peer: {
            id: peer.id,
            username: peer.username,
            displayName: peer.display_name,
            city: peer.city,
            avatarColor: peer.avatar_color,
            avatarInitials: peer.avatar_initials,
          },
          lastMessage: lastMsg.content,
          lastAt: lastMsg.created_at,
          unreadCount: unreadMap.get(peerId) || 0,
        };
      })
      .filter((t): t is NonNullable<typeof t> => t !== null);

    res.json({ threads });
  });

  app.get('/api/messages/:peerId', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.user!.id;
    const peerId = req.params.peerId;

    db.prepare('UPDATE messages SET is_read = 1 WHERE sender_id = ? AND recipient_id = ? AND is_read = 0').run(
      peerId,
      me
    );

    const msgs = db
      .prepare(
        `SELECT id, sender_id, recipient_id, content, is_read, created_at
         FROM messages
         WHERE (sender_id = ? AND recipient_id = ?) OR (sender_id = ? AND recipient_id = ?)
         ORDER BY created_at ASC LIMIT 100`
      )
      .all(me, peerId, peerId, me) as Array<Record<string, unknown>>;

    res.json({
      messages: msgs.map((m) => ({
        id: m.id,
        senderId: m.sender_id,
        recipientId: m.recipient_id,
        content: m.content,
        isRead: Boolean(m.is_read),
        createdAt: m.created_at,
      })),
    });
  });

  app.post('/api/messages/:peerId', requireAuth, (req: AuthedRequest, res: Response) => {
    const me = req.user!.id;
    const peerId = req.params.peerId;
    if (me === peerId) {
      res.status(400).json({ error: 'Cannot message yourself.' });
      return;
    }
    const peer = db.prepare('SELECT id FROM users WHERE id = ?').get(peerId);
    if (!peer) {
      res.status(404).json({ error: 'Recipient not found.' });
      return;
    }
    const blocked = db
      .prepare(
        `SELECT 1 FROM user_blocks
         WHERE ((blocker_id = ? AND blocked_id = ?) OR (blocker_id = ? AND blocked_id = ?)) AND mode = 'block'`
      )
      .get(me, peerId, peerId, me);
    if (blocked) {
      res.status(403).json({ error: 'Messaging is disabled between these accounts.' });
      return;
    }

    const text = String(req.body?.content || '').trim();
    if (text.length < 1 || text.length > 1000) {
      res.status(400).json({ error: 'Message must be 1–1000 characters.' });
      return;
    }
    const id = 'm_' + crypto.randomUUID().slice(0, 10);
    const createdAt = new Date().toISOString();
    db.prepare(
      'INSERT INTO messages (id, sender_id, recipient_id, content, is_read, created_at) VALUES (?, ?, ?, ?, 0, ?)'
    ).run(id, me, peerId, text, createdAt);

    createNotification({
      userId: peerId,
      type: 'message',
      title: 'New private message',
      body: `${req.user!.display_name}: "${text.slice(0, 65)}"`,
      actorId: me,
      linkTab: 'messages',
    });

    res.status(201).json({
      message: { id, senderId: me, recipientId: peerId, content: text, isRead: false, createdAt },
    });
  });

  // ================= NOTIFICATIONS =================

  app.get('/api/notifications', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare('SELECT id, type, title, body, link_tab, is_read, created_at FROM notifications WHERE user_id = ? ORDER BY created_at DESC LIMIT 40')
      .all(req.user!.id) as Array<Record<string, unknown>>;
    res.json({
      notifications: rows.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        linkTab: n.link_tab,
        isRead: Boolean(n.is_read),
        createdAt: n.created_at,
      })),
      unreadCount: rows.filter((n) => !n.is_read).length,
    });
  });

  app.post('/api/notifications/read-all', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('UPDATE notifications SET is_read = 1 WHERE user_id = ?').run(req.user!.id);
    res.json({ ok: true });
  });

  // ================= SAFETY, BLOCKING, MUTE & MODERATION =================

  app.post('/api/safety/report', requireAuth, (req: AuthedRequest, res: Response) => {
    const { targetType, targetId, reason } = req.body as Record<string, string>;
    const safeType = ['post', 'comment', 'user', 'pollution_report'].includes(targetType) ? targetType : 'post';
    const cleanReason = (reason || '').trim();
    if (!targetId || cleanReason.length < 4 || cleanReason.length > 300) {
      res.status(400).json({ error: 'Please provide a clear reason (4–300 characters).' });
      return;
    }
    const id = 'mr_' + crypto.randomUUID().slice(0, 10);
    db.prepare(
      `INSERT INTO moderation_reports (id, reporter_id, target_type, target_id, reason, status, created_at)
       VALUES (?, ?, ?, ?, ?, 'Open', ?)`
    ).run(id, req.user!.id, safeType, targetId.slice(0, 64), cleanReason, new Date().toISOString());

    res.status(201).json({ id, message: 'Report submitted to community moderators.' });
  });

  app.get('/api/safety/blocks', requireAuth, (req: AuthedRequest, res: Response) => {
    const rows = db
      .prepare(
        `SELECT ub.blocked_id, ub.mode, ub.created_at, u.username, u.display_name
         FROM user_blocks ub JOIN users u ON u.id = ub.blocked_id
         WHERE ub.blocker_id = ?`
      )
      .all(req.user!.id);
    res.json({ blocks: rows });
  });

  app.post('/api/safety/block', requireAuth, (req: AuthedRequest, res: Response) => {
    const { targetUserId, mode } = req.body as { targetUserId?: string; mode?: string };
    if (!targetUserId || targetUserId === req.user!.id) {
      res.status(400).json({ error: 'Invalid user target.' });
      return;
    }
    const safeMode = mode === 'mute' ? 'mute' : 'block';
    db.prepare(
      `INSERT INTO user_blocks (blocker_id, blocked_id, mode, created_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(blocker_id, blocked_id) DO UPDATE SET mode = excluded.mode`
    ).run(req.user!.id, targetUserId, safeMode, new Date().toISOString());
    res.json({ ok: true, mode: safeMode });
  });

  app.delete('/api/safety/block/:targetUserId', requireAuth, (req: AuthedRequest, res: Response) => {
    db.prepare('DELETE FROM user_blocks WHERE blocker_id = ? AND blocked_id = ?').run(
      req.user!.id,
      req.params.targetUserId
    );
    res.json({ ok: true });
  });

  app.get('/api/admin/status', attachOptionalAuth, (req: AuthedRequest, res: Response) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length >= 6);
    const claimedRow = db.prepare("SELECT value FROM app_config WHERE key = 'admin_passcode_hash'").get() as
      | { value: string }
      | undefined;
    res.json({
      isAdmin: req.user?.role === 'admin',
      adminConfigured: envConfigured || Boolean(claimedRow),
      usingEnvPasscode: envConfigured,
    });
  });

  app.post('/api/admin/claim', requireAuth, (req: AuthedRequest, res: Response) => {
    const envConfigured = Boolean(process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length >= 6);
    if (envConfigured) {
      res.status(409).json({ error: 'Admin passcode is already configured. Please sign in with the admin passcode.' });
      return;
    }
    const passcode = String(req.body?.passcode || '');
    if (passcode.length < 8) {
      res.status(400).json({ error: 'Admin passcode must be at least 8 characters long.' });
      return;
    }

    const claimTx = db.transaction(() => {
      const existing = db.prepare("SELECT value FROM app_config WHERE key = 'admin_passcode_hash'").get();
      if (existing) return false;
      db.prepare("INSERT INTO app_config (key, value) VALUES ('admin_passcode_hash', ?)").run(hashPassword(passcode));
      db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(req.user!.id);
      return true;
    });

    if (!claimTx()) {
      res.status(409).json({ error: 'Admin passcode is already configured. Please sign in with the admin passcode.' });
      return;
    }
    res.json({ ok: true, user: getUserPublicById(req.user!.id, req.user!.id) });
  });

  app.post('/api/admin/unlock', requireAuth, (req: AuthedRequest, res: Response) => {
    const passcode = String(req.body?.passcode || '');
    const envPass = process.env.ADMIN_PASSCODE?.trim();
    let verified = false;
    if (envPass && envPass.length >= 6) {
      const a = Buffer.from(passcode);
      const b = Buffer.from(envPass);
      verified = a.length === b.length && crypto.timingSafeEqual(a, b);
    } else {
      const claimedRow = db.prepare("SELECT value FROM app_config WHERE key = 'admin_passcode_hash'").get() as
        | { value: string }
        | undefined;
      if (claimedRow) {
        verified = verifyPassword(passcode, claimedRow.value);
      }
    }
    if (!verified) {
      res.status(403).json({ error: 'Invalid admin moderation passcode.' });
      return;
    }
    db.prepare("UPDATE users SET role = 'admin' WHERE id = ?").run(req.user!.id);
    res.json({ ok: true, user: getUserPublicById(req.user!.id, req.user!.id) });
  });

  app.get('/api/admin/moderation', requireAdmin, (_req, res) => {
    const reports = db
      .prepare(
        `SELECT mr.*, u.username as reporter_username
         FROM moderation_reports mr JOIN users u ON u.id = mr.reporter_id
         ORDER BY mr.created_at DESC LIMIT 50`
      )
      .all();
    const pollutionReports = db
      .prepare(
        'SELECT id, category, description, city, general_area, status, created_at FROM pollution_reports ORDER BY created_at DESC LIMIT 30'
      )
      .all();
    res.json({ reports, pollutionReports });
  });

  app.patch('/api/admin/moderation/:reportId', requireAdmin, (req, res) => {
    const { status, hideTarget } = req.body as { status?: string; hideTarget?: boolean };
    const safeStatus = ['Open', 'Action Taken', 'Dismissed'].includes(status || '') ? status! : 'Action Taken';
    const rep = db.prepare('SELECT id, target_type, target_id FROM moderation_reports WHERE id = ?').get(req.params.reportId) as
      | { id: string; target_type: string; target_id: string }
      | undefined;
    if (!rep) {
      res.status(404).json({ error: 'Moderation report not found' });
      return;
    }
    const updateTx = db.transaction(() => {
      db.prepare('UPDATE moderation_reports SET status = ? WHERE id = ?').run(safeStatus, rep.id);
      if (hideTarget) {
        if (rep.target_type === 'post') {
          db.prepare('UPDATE posts SET is_hidden = 1 WHERE id = ?').run(rep.target_id);
        } else if (rep.target_type === 'comment') {
          db.prepare('UPDATE comments SET is_hidden = 1 WHERE id = ?').run(rep.target_id);
        }
      }
    });
    updateTx();
    res.json({ ok: true });
  });

  app.patch('/api/admin/pollution-reports/:reportId', requireAdmin, (req, res) => {
    const status = String(req.body?.status || '');
    if (!['Submitted', 'Under Review', 'Resolved'].includes(status)) {
      res.status(400).json({ error: 'Invalid status' });
      return;
    }
    const result = db.prepare('UPDATE pollution_reports SET status = ? WHERE id = ?').run(status, req.params.reportId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Pollution report not found' });
      return;
    }
    res.json({ ok: true, status });
  });

  // ================= LIVE AQI & ENVIRONMENTAL NEWS ROUTES =================

  app.get('/api/aqi/cities', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=3600');
    res.json({ cities: SUPPORTED_CITIES.map((c) => ({ name: c.name, state: c.state })) });
  });

  app.get('/api/aqi', async (req, res) => {
    const city = String(req.query.city || 'Delhi');
    const reading = await getCityAqi(city);
    res.setHeader('Cache-Control', 'public, max-age=120');
    res.json(reading);
  });

  app.get('/api/news', async (_req, res) => {
    const feed = await fetchEnvironmentalNews();
    res.setHeader('Cache-Control', 'public, max-age=180');
    res.json(feed);
  });

  // ================= GEMINI AI SERVER-SIDE ROUTES =================

  app.post('/api/ai/explain-news', async (req, res) => {
    try {
      const { title, summary, source, publishedAt, location, mode, userCity } = req.body as Record<string, string>;
      if (!title || !summary) {
        res.status(400).json({ error: 'Article title and summary are required for AI explanation.' });
        return;
      }
      const safeMode = mode === 'detailed' || mode === 'action' ? mode : 'simple';
      const result = await explainNewsWithAI({
        title: title.slice(0, 300),
        summary: summary.slice(0, 1200),
        source: (source || 'Environmental Source').slice(0, 120),
        publishedAt: (publishedAt || '').slice(0, 60),
        location: (location || 'India').slice(0, 80),
        mode: safeMode,
        userCity: (userCity || 'Delhi').slice(0, 60),
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate AI explanation right now.';
      res.status(503).json({ error: message });
    }
  });

  app.post('/api/ai/content-assistant', requireAuth, async (req: AuthedRequest, res: Response) => {
    try {
      const { task, topic, city, currentAqi } = req.body as {
        task?: string;
        topic?: string;
        city?: string;
        currentAqi?: number;
      };
      const validTasks = [
        'awareness_post',
        'pollution_caption',
        'hashtags',
        'explain_aqi',
        'summarize_news',
        'campaign_idea',
        'challenge_description',
      ] as const;
      const safeTask = validTasks.includes(task as (typeof validTasks)[number])
        ? (task as (typeof validTasks)[number])
        : 'awareness_post';
      const cleanTopic = (topic || '').trim();
      if (cleanTopic.length < 3) {
        res.status(400).json({ error: 'Please describe your topic or idea (at least 3 characters).' });
        return;
      }
      const result = await generateContentDraft({
        task: safeTask,
        topic: cleanTopic.slice(0, 600),
        city: (city || req.user!.city).slice(0, 60),
        currentAqi: typeof currentAqi === 'number' ? currentAqi : undefined,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate content draft right now.';
      res.status(503).json({ error: message });
    }
  });

  app.post('/api/ai/air-chat', async (req, res) => {
    try {
      const { question, city, aqi, aqiCategory, history } = req.body as {
        question?: string;
        city?: string;
        aqi?: number;
        aqiCategory?: string;
        history?: { role: 'user' | 'assistant'; text: string }[];
      };
      const cleanQ = (question || '').trim();
      if (cleanQ.length < 2) {
        res.status(400).json({ error: 'Please enter a question for the ClearAir Assistant.' });
        return;
      }
      const result = await askAirAssistant({
        question: cleanQ.slice(0, 800),
        city: (city || 'Delhi').slice(0, 60),
        aqi: typeof aqi === 'number' ? aqi : undefined,
        aqiCategory: typeof aqiCategory === 'string' ? aqiCategory.slice(0, 40) : undefined,
        history: Array.isArray(history) ? history.slice(-6) : [],
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to contact Gemini Air Assistant right now.';
      res.status(503).json({ error: message });
    }
  });

  app.post('/api/ai/daily-routine', async (req, res) => {
    try {
      const { city, aqi, aqiCategory, profile, commuteType } = req.body as {
        city?: string;
        aqi?: number;
        aqiCategory?: string;
        profile?: string;
        commuteType?: string;
      };
      const result = await generateDailyRoutine({
        city: (city || 'Delhi').slice(0, 60),
        aqi: typeof aqi === 'number' ? aqi : 120,
        aqiCategory: (aqiCategory || 'Moderate').slice(0, 40),
        profile: (profile || 'General Adult').slice(0, 80),
        commuteType: (commuteType || 'Public Transit & Walking').slice(0, 80),
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to generate routine right now.';
      res.status(503).json({ error: message });
    }
  });

  // Centralized error middleware so malformed JSON or unexpected errors never leak stack traces
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  return app;
}
