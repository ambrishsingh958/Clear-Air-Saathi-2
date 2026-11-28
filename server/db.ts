import Database from 'better-sqlite3';
import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import { PLATFORM_IMAGES } from '../src/lib/assets';

export function createDatabase(dbPath?: string): Database.Database {
  const targetPath =
    dbPath ??
    (() => {
      const dataDir = path.resolve(process.cwd(), 'data');
      if (!fs.existsSync(dataDir)) {
        fs.mkdirSync(dataDir, { recursive: true });
      }
      return path.join(dataDir, 'clearair.db');
    })();

  const instance = new Database(targetPath);
  if (targetPath !== ':memory:') {
    instance.pragma('journal_mode = WAL');
    instance.pragma('synchronous = NORMAL');
  }
  instance.pragma('busy_timeout = 5000');
  instance.pragma('foreign_keys = ON');
  return instance;
}

export const db: Database.Database = createDatabase();

export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, key] = parts;
  const derived = crypto.scryptSync(password, salt, 64);
  const keyBuf = Buffer.from(key, 'hex');
  if (derived.length !== keyBuf.length) return false;
  return crypto.timingSafeEqual(derived, keyBuf);
}

export function createSession(userId: string, database: Database.Database = db): string {
  const token = crypto.randomBytes(32).toString('hex');
  const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString();
  database.prepare('INSERT INTO sessions (token, user_id, expires_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    expiresAt
  );
  return token;
}

export function pruneExpiredSessions(database: Database.Database = db): number {
  const res = database.prepare('DELETE FROM sessions WHERE expires_at <= ?').run(new Date().toISOString());
  return res.changes;
}

export function initDatabase(database: Database.Database = db, options: { seed?: boolean } = {}): void {
  database.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      username TEXT UNIQUE NOT NULL,
      display_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL,
      password_hash TEXT NOT NULL,
      bio TEXT DEFAULT '',
      city TEXT DEFAULT 'Delhi',
      avatar_color TEXT DEFAULT '#166534',
      avatar_initials TEXT NOT NULL,
      role TEXT NOT NULL DEFAULT 'member',
      points INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS sessions (
      token TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS app_config (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS communities (
      id TEXT PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT NOT NULL,
      city TEXT NOT NULL,
      category TEXT NOT NULL,
      banner_image TEXT DEFAULT '',
      creator_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      announcement TEXT DEFAULT '',
      next_event_title TEXT DEFAULT '',
      next_event_date TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS community_members (
      community_id TEXT NOT NULL REFERENCES communities(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member',
      joined_at TEXT NOT NULL,
      PRIMARY KEY (community_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS posts (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      community_id TEXT REFERENCES communities(id) ON DELETE SET NULL,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      city TEXT DEFAULT '',
      locality TEXT DEFAULT '',
      show_location INTEGER NOT NULL DEFAULT 0,
      aqi_snapshot INTEGER,
      hashtags TEXT DEFAULT '[]',
      is_ai_assisted INTEGER NOT NULL DEFAULT 0,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS post_likes (
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS post_bookmarks (
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (post_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS comments (
      id TEXT PRIMARY KEY,
      post_id TEXT NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      parent_comment_id TEXT REFERENCES comments(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      is_hidden INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS follows (
      follower_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      following_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (follower_id, following_id)
    );

    CREATE TABLE IF NOT EXISTS stories (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      story_type TEXT NOT NULL,
      text_content TEXT NOT NULL,
      media_url TEXT DEFAULT '',
      bg_theme TEXT DEFAULT 'forest',
      city TEXT DEFAULT '',
      privacy TEXT NOT NULL DEFAULT 'public',
      expires_at TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS story_reactions (
      id TEXT PRIMARY KEY,
      story_id TEXT NOT NULL REFERENCES stories(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      reaction TEXT NOT NULL,
      reply_text TEXT DEFAULT '',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pollution_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      category TEXT NOT NULL,
      description TEXT NOT NULL,
      image_url TEXT DEFAULT '',
      city TEXT NOT NULL,
      general_area TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Submitted',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS pollution_report_upvotes (
      report_id TEXT NOT NULL REFERENCES pollution_reports(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      created_at TEXT NOT NULL,
      PRIMARY KEY (report_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS challenges (
      id TEXT PRIMARY KEY,
      title TEXT NOT NULL,
      description TEXT NOT NULL,
      category TEXT NOT NULL,
      duration_days INTEGER NOT NULL,
      points_per_log INTEGER NOT NULL,
      target_logs INTEGER NOT NULL,
      badge_name TEXT NOT NULL,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS challenge_participants (
      challenge_id TEXT NOT NULL REFERENCES challenges(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      logs_count INTEGER NOT NULL DEFAULT 0,
      points_earned INTEGER NOT NULL DEFAULT 0,
      last_log_note TEXT DEFAULT '',
      last_log_image TEXT DEFAULT '',
      joined_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      PRIMARY KEY (challenge_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      sender_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      recipient_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      content TEXT NOT NULL,
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS notifications (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      type TEXT NOT NULL,
      title TEXT NOT NULL,
      body TEXT NOT NULL,
      actor_id TEXT REFERENCES users(id) ON DELETE SET NULL,
      link_tab TEXT DEFAULT 'home',
      is_read INTEGER NOT NULL DEFAULT 0,
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS moderation_reports (
      id TEXT PRIMARY KEY,
      reporter_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      target_type TEXT NOT NULL,
      target_id TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'Open',
      created_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS user_blocks (
      blocker_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      blocked_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      mode TEXT NOT NULL DEFAULT 'block',
      created_at TEXT NOT NULL,
      PRIMARY KEY (blocker_id, blocked_id)
    );

    -- Performance indexes for hot queries (feed, threads, notifications, stories, moderation)
    CREATE INDEX IF NOT EXISTS idx_sessions_expires_at ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS idx_posts_visible_created ON posts(is_hidden, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_user_visible ON posts(user_id, is_hidden);
    CREATE INDEX IF NOT EXISTS idx_posts_community_visible ON posts(community_id, is_hidden, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_posts_category_visible ON posts(category, is_hidden);
    CREATE INDEX IF NOT EXISTS idx_post_likes_user ON post_likes(user_id);
    CREATE INDEX IF NOT EXISTS idx_post_bookmarks_user ON post_bookmarks(user_id);
    CREATE INDEX IF NOT EXISTS idx_comments_post_visible ON comments(post_id, is_hidden, created_at ASC);
    CREATE INDEX IF NOT EXISTS idx_follows_following ON follows(following_id);
    CREATE INDEX IF NOT EXISTS idx_community_members_user ON community_members(user_id);
    CREATE INDEX IF NOT EXISTS idx_stories_expires ON stories(expires_at DESC, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_story_reactions_story ON story_reactions(story_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_pollution_reports_city_status ON pollution_reports(city, status, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_challenge_participants_user ON challenge_participants(user_id);
    CREATE INDEX IF NOT EXISTS idx_messages_participants ON messages(sender_id, recipient_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_messages_recipient_unread ON messages(recipient_id, is_read, sender_id);
    CREATE INDEX IF NOT EXISTS idx_notifications_user_created ON notifications(user_id, created_at DESC);
    CREATE INDEX IF NOT EXISTS idx_users_points ON users(points DESC);
  `);

  const shouldSeed = options.seed ?? true;
  if (shouldSeed) {
    const userCount = (database.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
    if (userCount === 0) {
      seedDatabase(database);
    }
  }
}

function hoursAgo(h: number): string {
  return new Date(Date.now() - h * 60 * 60 * 1000).toISOString();
}

function hoursFromNow(h: number): string {
  return new Date(Date.now() + h * 60 * 60 * 1000).toISOString();
}

function seedDatabase(database: Database.Database): void {
  const runSeed = database.transaction(() => {
    // Demo user passwords are never secret/admin credentials; demo accounts use a non-privileged member role.
    const demoPass = hashPassword('ClearAirDemo2026!');

    const users = [
      {
        id: 'u_ananya',
        username: 'ananya_cleanair',
        display_name: 'Ananya Verma',
        email: 'ananya@clearairsaathi.example',
        bio: 'Urban planner & daily metro commuter in New Delhi. Tracking neighborhood tree canopy and school-zone air quality.',
        city: 'Delhi',
        avatar_color: '#166534',
        avatar_initials: 'AV',
        points: 465,
      },
      {
        id: 'u_rohan',
        username: 'rohan_lucknowgreen',
        display_name: 'Rohan Mishra',
        email: 'rohan@clearairsaathi.example',
        bio: 'Co-founder of Gomti Nagar Green Walks. Cycling advocate and indoor air monitor enthusiast.',
        city: 'Lucknow',
        avatar_color: '#0F766E',
        avatar_initials: 'RM',
        points: 620,
      },
      {
        id: 'u_meera',
        username: 'dr_meera_lungs',
        display_name: 'Dr. Meera Nair',
        email: 'meera@clearairsaathi.example',
        bio: 'Pulmonary educator sharing evidence-based indoor air hygiene and family winter smog precautions.',
        city: 'Bengaluru',
        avatar_color: '#15803D',
        avatar_initials: 'MN',
        points: 810,
      },
      {
        id: 'u_kabir',
        username: 'kabir_cycles',
        display_name: 'Kabir Deshmukh',
        email: 'kabir@clearairsaathi.example',
        bio: 'Zero-car commuter in Pune. Organizing weekend cycling trains and e-bus feedback drives.',
        city: 'Pune',
        avatar_color: '#1D4ED8',
        avatar_initials: 'KD',
        points: 540,
      },
      {
        id: 'u_priya',
        username: 'priya_terracegarden',
        display_name: 'Priya Subramanian',
        email: 'priya@clearairsaathi.example',
        bio: 'Terrace botanist growing native shade plants, composting kitchen scraps, and hosting balcony plant swaps.',
        city: 'Chennai',
        avatar_color: '#4D7C0F',
        avatar_initials: 'PS',
        points: 390,
      },
      {
        id: 'u_aarav',
        username: 'aarav_students4air',
        display_name: 'Aarav Kulkarni',
        email: 'aarav@clearairsaathi.example',
        bio: 'College environmental club coordinator leading no-idling campaigns outside school gates.',
        city: 'Mumbai',
        avatar_color: '#B45309',
        avatar_initials: 'AK',
        points: 315,
      },
    ];

    const insertUser = database.prepare(`
      INSERT INTO users (id, username, display_name, email, password_hash, bio, city, avatar_color, avatar_initials, role, points, created_at)
      VALUES (@id, @username, @display_name, @email, @password_hash, @bio, @city, @avatar_color, @avatar_initials, 'member', @points, @created_at)
    `);

    for (const u of users) {
      insertUser.run({ ...u, password_hash: demoPass, created_at: hoursAgo(240) });
    }

    const communities = [
      {
        id: 'c_delhi',
        slug: 'delhi-clean-air',
        name: 'Delhi Clean Air Community',
        description: 'Citizens across Delhi NCR coordinating winter smog preparedness, green transit adoption, and neighborhood dust audits.',
        city: 'Delhi',
        category: 'City Action',
        banner_image: PLATFORM_IMAGES.heroCleanAirCity,
        creator_id: 'u_ananya',
        announcement: 'Winter Smog Watch: Check morning AQI before school runs and carpool or use the Metro wherever possible.',
        next_event_title: 'Lodhi Road Sunday Morning Clean-Air Cycle Ride',
        next_event_date: 'This Sunday · 7:00 AM IST',
      },
      {
        id: 'c_lucknow',
        slug: 'lucknow-green-city',
        name: 'Lucknow Green City',
        description: 'Restoring tree corridors, expanding electric feeder routes, and promoting smoke-free neighborhood parks across Lucknow.',
        city: 'Lucknow',
        category: 'City Action',
        banner_image: PLATFORM_IMAGES.treePlantation,
        creator_id: 'u_rohan',
        announcement: '120 native neem and amaltas saplings scheduled for Gomti riverside planting this weekend.',
        next_event_title: 'Gomti Park Sapling Watering & Mulching Drive',
        next_event_date: 'Saturday · 6:45 AM IST',
      },
      {
        id: 'c_students',
        slug: 'students-for-clean-air',
        name: 'Students for Clean Air',
        description: 'Youth and campus volunteers running air quality workshops, no-idling school gates, and science-backed clean air projects.',
        city: 'Mumbai',
        category: 'Youth & Education',
        banner_image: PLATFORM_IMAGES.airMonitor,
        creator_id: 'u_aarav',
        announcement: 'Applications open for Campus Clean Air Ambassador micro-projects.',
        next_event_title: 'DIY Indoor Ventilation & PM2.5 Science Workshop',
        next_event_date: 'Thursday · 5:00 PM IST',
      },
      {
        id: 'c_sustainable',
        slug: 'sustainable-living-india',
        name: 'Sustainable Living India',
        description: 'Practical daily habits for cleaner air: clean cooking, zero waste burning, composting, solar rooftops, and mindful consumption.',
        city: 'Bengaluru',
        category: 'Lifestyle',
        banner_image: PLATFORM_IMAGES.urbanGarden,
        creator_id: 'u_meera',
        announcement: 'Share your zero-waste composting setup and inspire a neighbor this week.',
        next_event_title: 'Online Q&A: Reducing Indoor VOCs & Kitchen Smoke',
        next_event_date: 'Wednesday · 7:30 PM IST',
      },
      {
        id: 'c_schools',
        slug: 'pollution-free-schools',
        name: 'Pollution-Free Schools',
        description: 'Parents, teachers, and principals establishing anti-idling zones, green hedges, and clean classroom air protocols.',
        city: 'Delhi',
        category: 'Public Health',
        banner_image: PLATFORM_IMAGES.treePlantation,
        creator_id: 'u_ananya',
        announcement: 'Download our parent checklist for engine-off pickup lines.',
        next_event_title: 'Parent-Teacher Clean Classroom Air Roundtable',
        next_event_date: 'Next Tuesday · 6:00 PM IST',
      },
      {
        id: 'c_gardening',
        slug: 'urban-gardening-community',
        name: 'Urban Gardening Community',
        description: 'Balcony, terrace, and pocket-park gardeners growing native foliage, shade trees, and dust-trapping green screens.',
        city: 'Chennai',
        category: 'Urban Nature',
        banner_image: PLATFORM_IMAGES.urbanGarden,
        creator_id: 'u_priya',
        announcement: 'Note: Houseplants uplift wellbeing, while HEPA filtration + ventilation remain key for fine PM2.5 removal.',
        next_event_title: 'Neighborhood Native Seed & Sapling Exchange',
        next_event_date: 'Sunday · 8:30 AM IST',
      },
      {
        id: 'c_transit',
        slug: 'green-transportation-network',
        name: 'Green Transportation Network',
        description: 'Metro riders, cyclists, walkers, and EV transit enthusiasts sharing safe routes and advocating for walkable streets.',
        city: 'Pune',
        category: 'Mobility',
        banner_image: PLATFORM_IMAGES.electricTransit,
        creator_id: 'u_kabir',
        announcement: 'Green Commute Week starts Monday — log your car-free rides in Clean Air Challenges!',
        next_event_title: 'Evening Safe Cycling Corridor Mapping Ride',
        next_event_date: 'Friday · 6:15 PM IST',
      },
    ];

    const insertComm = database.prepare(`
      INSERT INTO communities (id, slug, name, description, city, category, banner_image, creator_id, announcement, next_event_title, next_event_date, created_at)
      VALUES (@id, @slug, @name, @description, @city, @category, @banner_image, @creator_id, @announcement, @next_event_title, @next_event_date, @created_at)
    `);
    const insertMember = database.prepare(`
      INSERT OR IGNORE INTO community_members (community_id, user_id, role, joined_at)
      VALUES (?, ?, ?, ?)
    `);

    for (const c of communities) {
      insertComm.run({ ...c, created_at: hoursAgo(200) });
      insertMember.run(c.id, c.creator_id, 'moderator', hoursAgo(200));
    }

    const memberships: [string, string][] = [
      ['c_delhi', 'u_rohan'],
      ['c_delhi', 'u_meera'],
      ['c_delhi', 'u_aarav'],
      ['c_lucknow', 'u_ananya'],
      ['c_lucknow', 'u_priya'],
      ['c_students', 'u_ananya'],
      ['c_students', 'u_kabir'],
      ['c_sustainable', 'u_ananya'],
      ['c_sustainable', 'u_priya'],
      ['c_sustainable', 'u_kabir'],
      ['c_schools', 'u_meera'],
      ['c_gardening', 'u_ananya'],
      ['c_gardening', 'u_rohan'],
      ['c_transit', 'u_ananya'],
      ['c_transit', 'u_rohan'],
    ];
    for (const [cid, uid] of memberships) {
      insertMember.run(cid, uid, 'member', hoursAgo(120));
    }

    const insertFollow = database.prepare('INSERT OR IGNORE INTO follows (follower_id, following_id, created_at) VALUES (?, ?, ?)');
    const followPairs: [string, string][] = [
      ['u_ananya', 'u_rohan'],
      ['u_ananya', 'u_meera'],
      ['u_ananya', 'u_kabir'],
      ['u_rohan', 'u_ananya'],
      ['u_meera', 'u_ananya'],
      ['u_priya', 'u_ananya'],
      ['u_kabir', 'u_rohan'],
      ['u_aarav', 'u_meera'],
    ];
    for (const [f1, f2] of followPairs) {
      insertFollow.run(f1, f2, hoursAgo(90));
    }

    const posts = [
      {
        id: 'p_1',
        user_id: 'u_ananya',
        community_id: 'c_delhi',
        category: 'Community Campaign',
        content:
          'Morning post-rain visibility along the tree-lined cycle corridor felt dramatically clearer today. 42 neighbors joined our car-free commute pledge this week — proof that shaded bike lanes invite everyday riders. #CleanAirForAll #GreenCommute #SustainableCities',
        image_url: PLATFORM_IMAGES.heroCleanAirCity,
        city: 'Delhi',
        locality: 'Central Avenue Corridor',
        show_location: 1,
        aqi_snapshot: 118,
        hashtags: JSON.stringify(['#CleanAirForAll', '#GreenCommute', '#SustainableCities']),
        is_ai_assisted: 0,
        created_at: hoursAgo(2),
      },
      {
        id: 'p_2',
        user_id: 'u_rohan',
        community_id: 'c_lucknow',
        category: 'Sustainable Achievement',
        content:
          'Weekend plantation wrap-up in Gomti Park! Over 65 residents — students, grandparents, and first-time volunteers — planted and mulched 80 native saplings with drip watering bottles so they thrive through dry spells. #BreatheBetter #SaveOurPlanet #LucknowGreen',
        image_url: PLATFORM_IMAGES.treePlantation,
        city: 'Lucknow',
        locality: 'Gomti Park Trail',
        show_location: 1,
        aqi_snapshot: 142,
        hashtags: JSON.stringify(['#BreatheBetter', '#SaveOurPlanet', '#LucknowGreen']),
        is_ai_assisted: 0,
        created_at: hoursAgo(5),
      },
      {
        id: 'p_3',
        user_id: 'u_meera',
        community_id: 'c_sustainable',
        category: 'Environmental Awareness',
        content:
          'Quick indoor air hygiene reminder during winter smog days: run kitchen exhaust hoods while cooking, skip indoor incense during high-AQI evenings, and keep an affordable PM2.5 monitor near bedrooms so you know when brief afternoon cross-ventilation actually helps. #AQIAwareness #BeatWinterSmog',
        image_url: PLATFORM_IMAGES.airMonitor,
        city: 'Bengaluru',
        locality: 'Indiranagar',
        show_location: 1,
        aqi_snapshot: 68,
        hashtags: JSON.stringify(['#AQIAwareness', '#BeatWinterSmog']),
        is_ai_assisted: 0,
        created_at: hoursAgo(8),
      },
      {
        id: 'p_4',
        user_id: 'u_kabir',
        community_id: 'c_transit',
        category: 'Local Air Update',
        content:
          'Switched my 18 km daily office run from solo car to the new electric feeder bus + 10-minute walk. Zero tailpipe exhaust, Rs 4,200 saved this month, and I finally finish reading a book on the way to work. #GreenCommute #SustainableCities',
        image_url: PLATFORM_IMAGES.electricTransit,
        city: 'Pune',
        locality: 'Baner–Shivajinagar Route',
        show_location: 1,
        aqi_snapshot: 94,
        hashtags: JSON.stringify(['#GreenCommute', '#SustainableCities']),
        is_ai_assisted: 0,
        created_at: hoursAgo(13),
      },
      {
        id: 'p_5',
        user_id: 'u_priya',
        community_id: 'c_gardening',
        category: 'Sustainable Achievement',
        content:
          'Our apartment balcony green screen now holds 24 terracotta pots of native basil, areca palm, and hardy climbers watered exclusively with AC condensate and RO reject water. It cools our living room by nearly 2 degrees in the afternoon! #SaveOurPlanet #BreatheBetter',
        image_url: PLATFORM_IMAGES.urbanGarden,
        city: 'Chennai',
        locality: 'Adyar',
        show_location: 1,
        aqi_snapshot: 61,
        hashtags: JSON.stringify(['#SaveOurPlanet', '#BreatheBetter']),
        is_ai_assisted: 0,
        created_at: hoursAgo(19),
      },
      {
        id: 'p_6',
        user_id: 'u_aarav',
        community_id: 'c_students',
        category: 'Community Event',
        content:
          'Starting our "Switch Off at the School Gate" drive across 6 Mumbai schools this Friday morning. Parents who turn off engines while waiting reduce localized diesel and petrol fumes right at children’s breathing height. Reply if your school PTA wants our printable signage kit! #CleanAirForAll #AQIAwareness',
        image_url: '',
        city: 'Mumbai',
        locality: 'Bandra–Matunga',
        show_location: 1,
        aqi_snapshot: 112,
        hashtags: JSON.stringify(['#CleanAirForAll', '#AQIAwareness']),
        is_ai_assisted: 0,
        created_at: hoursAgo(26),
      },
    ];

    const insertPost = database.prepare(`
      INSERT INTO posts (id, user_id, community_id, category, content, image_url, city, locality, show_location, aqi_snapshot, hashtags, is_ai_assisted, is_hidden, created_at)
      VALUES (@id, @user_id, @community_id, @category, @content, @image_url, @city, @locality, @show_location, @aqi_snapshot, @hashtags, @is_ai_assisted, 0, @created_at)
    `);
    for (const p of posts) {
      insertPost.run(p);
    }

    const insertLike = database.prepare('INSERT OR IGNORE INTO post_likes (post_id, user_id, created_at) VALUES (?, ?, ?)');
    const likePairs: [string, string][] = [
      ['p_1', 'u_rohan'],
      ['p_1', 'u_meera'],
      ['p_1', 'u_kabir'],
      ['p_1', 'u_priya'],
      ['p_2', 'u_ananya'],
      ['p_2', 'u_meera'],
      ['p_2', 'u_aarav'],
      ['p_3', 'u_ananya'],
      ['p_3', 'u_rohan'],
      ['p_3', 'u_kabir'],
      ['p_3', 'u_priya'],
      ['p_3', 'u_aarav'],
      ['p_4', 'u_ananya'],
      ['p_4', 'u_rohan'],
      ['p_5', 'u_ananya'],
      ['p_5', 'u_meera'],
      ['p_6', 'u_ananya'],
      ['p_6', 'u_kabir'],
    ];
    for (const [pid, uid] of likePairs) {
      insertLike.run(pid, uid, hoursAgo(1));
    }

    database.prepare('INSERT OR IGNORE INTO post_bookmarks (post_id, user_id, created_at) VALUES (?, ?, ?)').run(
      'p_3',
      'u_ananya',
      hoursAgo(3)
    );

    const insertComment = database.prepare(`
      INSERT INTO comments (id, post_id, user_id, parent_comment_id, content, is_hidden, created_at)
      VALUES (?, ?, ?, ?, ?, 0, ?)
    `);
    insertComment.run('cm_1', 'p_1', 'u_rohan', null, 'Inspiring turnout! Dedicated shaded cycle tracks really make all the difference for daily commuters.', hoursAgo(1.5));
    insertComment.run('cm_2', 'p_1', 'u_ananya', 'cm_1', 'Absolutely — even having bollards and tree cover doubled first-time riders this Sunday.', hoursAgo(1.1));
    insertComment.run('cm_3', 'p_3', 'u_kabir', null, 'Checking afternoon outdoor AQI before opening windows was a game changer for our apartment.', hoursAgo(5));
    insertComment.run('cm_4', 'p_2', 'u_priya', null, 'Love the mulching tip! Keeps roots cool and cuts water use in half.', hoursAgo(3));

    const stories = [
      {
        id: 's_1',
        user_id: 'u_ananya',
        story_type: 'Green Activity',
        text_content: '7:15 AM cycle commute under clear skies — 6.5 km car-free today!',
        media_url: PLATFORM_IMAGES.heroCleanAirCity,
        bg_theme: 'emerald',
        city: 'Delhi',
        privacy: 'public',
        expires_at: hoursFromNow(20),
        created_at: hoursAgo(4),
      },
      {
        id: 's_2',
        user_id: 'u_meera',
        story_type: 'Awareness Message',
        text_content: 'Indoor PM2.5 dropped from 84 to 19 within 25 minutes of running HEPA filtration and closing kitchen doors while frying.',
        media_url: PLATFORM_IMAGES.airMonitor,
        bg_theme: 'slate',
        city: 'Bengaluru',
        privacy: 'public',
        expires_at: hoursFromNow(18),
        created_at: hoursAgo(6),
      },
      {
        id: 's_3',
        user_id: 'u_rohan',
        story_type: 'Green Activity',
        text_content: '80 saplings watered and mulched at Gomti Park! Join us next Saturday morning.',
        media_url: PLATFORM_IMAGES.treePlantation,
        bg_theme: 'forest',
        city: 'Lucknow',
        privacy: 'public',
        expires_at: hoursFromNow(21),
        created_at: hoursAgo(3),
      },
      {
        id: 's_4',
        user_id: 'u_kabir',
        story_type: 'Pollution Alert',
        text_content: 'Heavy morning haze along the outer ring road — keep N95 handy if riding a two-wheeler early.',
        media_url: PLATFORM_IMAGES.winterSmogDelhi,
        bg_theme: 'amber',
        city: 'Pune',
        privacy: 'public',
        expires_at: hoursFromNow(16),
        created_at: hoursAgo(8),
      },
      {
        id: 's_5',
        user_id: 'u_priya',
        story_type: 'Text Story',
        text_content: 'Tip of the day: Ask your RWA to compost dry fallen leaves instead of burning them in winter evenings. Zero smoke, rich garden soil!',
        media_url: '',
        bg_theme: 'moss',
        city: 'Chennai',
        privacy: 'public',
        expires_at: hoursFromNow(22),
        created_at: hoursAgo(2),
      },
    ];

    const insertStory = database.prepare(`
      INSERT INTO stories (id, user_id, story_type, text_content, media_url, bg_theme, city, privacy, expires_at, created_at)
      VALUES (@id, @user_id, @story_type, @text_content, @media_url, @bg_theme, @city, @privacy, @expires_at, @created_at)
    `);
    for (const s of stories) {
      insertStory.run(s);
    }

    const reports = [
      {
        id: 'r_1',
        reporter_id: 'u_rohan',
        category: 'Garbage Burning',
        description: 'Open dry-leaf and plastic waste burning observed near the vacant plot behind Sector 4 market around 7:30 PM.',
        image_url: PLATFORM_IMAGES.winterSmogDelhi,
        city: 'Lucknow',
        general_area: 'Gomti Nagar East (General Area)',
        status: 'Under Review',
        created_at: hoursAgo(6),
      },
      {
        id: 'r_2',
        reporter_id: 'u_ananya',
        category: 'Construction Dust',
        description: 'Uncovered sand and gravel piles along the arterial road repair stretch creating thick dust plumes whenever heavy vehicles pass.',
        image_url: '',
        city: 'Delhi',
        general_area: 'South Ring Corridor (General Area)',
        status: 'Submitted',
        created_at: hoursAgo(11),
      },
      {
        id: 'r_3',
        reporter_id: 'u_kabir',
        category: 'Traffic Pollution',
        description: 'Prolonged signal bottleneck with heavy diesel idling during evening peak hours near the highway flyover junction.',
        image_url: PLATFORM_IMAGES.electricTransit,
        city: 'Pune',
        general_area: 'Wakad Highway Junction (General Area)',
        status: 'Submitted',
        created_at: hoursAgo(18),
      },
      {
        id: 'r_4',
        reporter_id: 'u_aarav',
        category: 'Visible Smoke',
        description: 'Recurring dark exhaust plume spotted from a commercial generator set without proper stack height; local residents requested civic inspection.',
        image_url: '',
        city: 'Mumbai',
        general_area: 'Andheri Industrial Belt (General Area)',
        status: 'Resolved',
        created_at: hoursAgo(44),
      },
    ];
    const insertReport = database.prepare(`
      INSERT INTO pollution_reports (id, reporter_id, category, description, image_url, city, general_area, status, created_at)
      VALUES (@id, @reporter_id, @category, @description, @image_url, @city, @general_area, @status, @created_at)
    `);
    const insertUpvote = database.prepare('INSERT OR IGNORE INTO pollution_report_upvotes (report_id, user_id, created_at) VALUES (?, ?, ?)');
    for (const r of reports) {
      insertReport.run(r);
    }
    insertUpvote.run('r_1', 'u_ananya', hoursAgo(4));
    insertUpvote.run('r_1', 'u_meera', hoursAgo(3));
    insertUpvote.run('r_1', 'u_kabir', hoursAgo(2));
    insertUpvote.run('r_2', 'u_rohan', hoursAgo(5));
    insertUpvote.run('r_2', 'u_aarav', hoursAgo(4));
    insertUpvote.run('r_3', 'u_ananya', hoursAgo(9));

    const challenges = [
      {
        id: 'ch_1',
        title: 'Seven Days Without Unnecessary Car Trips',
        description: 'Walk, cycle, carpool, or take metro/bus for short neighborhood errands for 7 consecutive days.',
        category: 'Low-Emission Mobility',
        duration_days: 7,
        points_per_log: 25,
        target_logs: 7,
        badge_name: 'Car-Free Week Finisher',
      },
      {
        id: 'ch_2',
        title: 'Green Commute Week',
        description: 'Switch your daily work or college commute to public transit, EV shuttle, cycling, or walking at least 5 times this week.',
        category: 'Green Transit',
        duration_days: 7,
        points_per_log: 30,
        target_logs: 5,
        badge_name: 'Green Commute Leader',
      },
      {
        id: 'ch_3',
        title: 'Clean Air at Home',
        description: 'Adopt wet mopping, kitchen exhaust use, zero indoor smoke/incense, and smart low-AQI ventilation for 5 days.',
        category: 'Indoor Air Quality',
        duration_days: 7,
        points_per_log: 20,
        target_logs: 5,
        badge_name: 'Clean Home Guardian',
      },
      {
        id: 'ch_4',
        title: 'No Vehicle Idling',
        description: 'Switch off engines at traffic lights longer than 30 seconds and outside school or market waiting zones.',
        category: 'Fuel & Emissions',
        duration_days: 10,
        points_per_log: 15,
        target_logs: 7,
        badge_name: 'Zero-Idle Driver',
      },
      {
        id: 'ch_5',
        title: 'Plant a Tree',
        description: 'Plant a native sapling in your society, park, or balcony container and log 3 watering/care check-ins.',
        category: 'Urban Canopy',
        duration_days: 30,
        points_per_log: 40,
        target_logs: 3,
        badge_name: 'Urban Canopy Builder',
      },
      {
        id: 'ch_6',
        title: 'Reduce Indoor Pollution Sources',
        description: 'Audit household sprays, clean AC/purifier filters, and replace dry sweeping with damp cloth dusting.',
        category: 'Healthy Homes',
        duration_days: 14,
        points_per_log: 25,
        target_logs: 4,
        badge_name: 'Source-Free Home Steward',
      },
    ];
    const insertCh = database.prepare(`
      INSERT INTO challenges (id, title, description, category, duration_days, points_per_log, target_logs, badge_name, created_at)
      VALUES (@id, @title, @description, @category, @duration_days, @points_per_log, @target_logs, @badge_name, @created_at)
    `);
    for (const ch of challenges) {
      insertCh.run({ ...ch, created_at: hoursAgo(180) });
    }

    const insertPart = database.prepare(`
      INSERT OR IGNORE INTO challenge_participants (challenge_id, user_id, logs_count, points_earned, last_log_note, last_log_image, joined_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertPart.run('ch_1', 'u_ananya', 4, 115, 'Took the metro + walked 2 km for grocery run.', PLATFORM_IMAGES.heroCleanAirCity, hoursAgo(96), hoursAgo(3));
    insertPart.run('ch_2', 'u_kabir', 5, 215, 'Completed all 5 workdays by electric bus!', PLATFORM_IMAGES.electricTransit, hoursAgo(140), hoursAgo(10));
    insertPart.run('ch_3', 'u_meera', 5, 165, 'Switched to wet mopping and monitored bedroom PM2.5 daily.', PLATFORM_IMAGES.airMonitor, hoursAgo(130), hoursAgo(6));
    insertPart.run('ch_5', 'u_rohan', 3, 185, 'Mulched and watered 3 native saplings at Gomti Park.', PLATFORM_IMAGES.treePlantation, hoursAgo(110), hoursAgo(4));
    insertPart.run('ch_5', 'u_priya', 2, 95, 'Potted native curry leaf & neem seedlings on terrace.', PLATFORM_IMAGES.urbanGarden, hoursAgo(80), hoursAgo(15));

    const insertMsg = database.prepare(`
      INSERT INTO messages (id, sender_id, recipient_id, content, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?)
    `);
    insertMsg.run('m_1', 'u_rohan', 'u_ananya', 'Hi Ananya! Are you bringing the portable PM2.5 comparison notes to Sunday’s Delhi Clean Air ride?', 1, hoursAgo(7));
    insertMsg.run('m_2', 'u_ananya', 'u_rohan', 'Yes! I also compiled our neighborhood tree canopy checklist to share with Lucknow Green City.', 1, hoursAgo(6.5));
    insertMsg.run('m_3', 'u_meera', 'u_ananya', 'Loved your post on the post-rain cycle lane! Let me know if Pollution-Free Schools needs a short doctor FAQ for parents.', 0, hoursAgo(2));

    const insertNotif = database.prepare(`
      INSERT INTO notifications (id, user_id, type, title, body, actor_id, link_tab, is_read, created_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    insertNotif.run('n_1', 'u_ananya', 'like', 'New likes on your post', 'Rohan Mishra and 3 others liked your Delhi Clean Air commute update.', 'u_rohan', 'home', 0, hoursAgo(1));
    insertNotif.run('n_2', 'u_ananya', 'comment', 'New comment on your post', 'Rohan Mishra commented: "Inspiring turnout! Dedicated shaded cycle tracks..."', 'u_rohan', 'home', 0, hoursAgo(1.5));
    insertNotif.run('n_3', 'u_ananya', 'aqi_alert', 'Delhi Air Quality Advisory', 'Evening inversion may elevate PM2.5 levels in Delhi NCR. Check Live AQI before outdoor exercise.', null, 'clearair-tools', 0, hoursAgo(3));
    insertNotif.run('n_4', 'u_ananya', 'news', 'Clean Air News Highlight', 'New verified environmental & clean transit stories are available in THE LATEST – Clean Air News.', null, 'news', 1, hoursAgo(5));
    insertNotif.run('n_5', 'u_ananya', 'follow', 'New follower', 'Priya Subramanian started following your clean-air updates.', 'u_priya', 'profile', 1, hoursAgo(14));
  });

  runSeed();
}
