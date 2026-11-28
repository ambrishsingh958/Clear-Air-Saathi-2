export interface AqiClassification {
  category: 'Good' | 'Satisfactory' | 'Moderate' | 'Poor' | 'Very Poor' | 'Severe';
  colorHex: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  healthAdvice: string;
  maskRecommendation: string;
  outdoorGuidance: string;
}

export function classifyAqi(aqiValue: number): AqiClassification {
  const aqi = Number.isFinite(aqiValue) ? Math.max(0, Math.round(aqiValue)) : 0;
  if (aqi <= 50) {
    return {
      category: 'Good',
      colorHex: '#15803D',
      textClass: 'text-emerald-800',
      bgClass: 'bg-emerald-50',
      borderClass: 'border-emerald-200',
      healthAdvice: 'Minimal impact. Clean air suitable for all age groups.',
      maskRecommendation: 'No mask required',
      outdoorGuidance: 'Ideal for running, cycling, and open-window ventilation.',
    };
  }
  if (aqi <= 100) {
    return {
      category: 'Satisfactory',
      colorHex: '#4D7C0F',
      textClass: 'text-lime-800',
      bgClass: 'bg-lime-50',
      borderClass: 'border-lime-200',
      healthAdvice: 'Minor breathing discomfort possible for unusually sensitive people.',
      maskRecommendation: 'Optional for sensitive individuals near heavy traffic',
      outdoorGuidance: 'Safe for outdoor activity; prefer parks over busy roads.',
    };
  }
  if (aqi <= 200) {
    return {
      category: 'Moderate',
      colorHex: '#A16207',
      textClass: 'text-amber-800',
      bgClass: 'bg-amber-50',
      borderClass: 'border-amber-200',
      healthAdvice: 'Breathing discomfort possible for people with asthma, heart or lung conditions, children, and older adults.',
      maskRecommendation: 'N95 mask advised along traffic corridors',
      outdoorGuidance: 'Reduce prolonged vigorous exertion outdoors during peak traffic hours.',
    };
  }
  if (aqi <= 300) {
    return {
      category: 'Poor',
      colorHex: '#C2410C',
      textClass: 'text-orange-800',
      bgClass: 'bg-orange-50',
      borderClass: 'border-orange-200',
      healthAdvice: 'Breathing discomfort on prolonged exposure for most people.',
      maskRecommendation: 'Wear a well-fitted N95/KN95 mask outdoors',
      outdoorGuidance: 'Move exercise indoors; keep windows shut during morning and evening peaks.',
    };
  }
  if (aqi <= 400) {
    return {
      category: 'Very Poor',
      colorHex: '#B91C1C',
      textClass: 'text-red-800',
      bgClass: 'bg-red-50',
      borderClass: 'border-red-200',
      healthAdvice: 'Respiratory illness risk on prolonged exposure; pronounced effect on people with lung and heart disease.',
      maskRecommendation: 'N95 mask strongly recommended for any outdoor trip',
      outdoorGuidance: 'Avoid outdoor workouts; run HEPA filtration indoors if available.',
    };
  }
  return {
    category: 'Severe',
    colorHex: '#7F1D1D',
    textClass: 'text-rose-950',
    bgClass: 'bg-rose-100',
    borderClass: 'border-rose-300',
    healthAdvice: 'Affects healthy people and seriously impacts those with existing respiratory or cardiovascular conditions.',
    maskRecommendation: 'N95 respirator essential if stepping outside',
    outdoorGuidance: 'Stay indoors, seal drafty windows, avoid indoor smoke/incense, and monitor official health advisories.',
  };
}

/**
 * Transparent Indian NAQI approximation from PM2.5 (ug/m3) when a direct index is absent.
 */
export function computeIndianAqiFromPm25(pm25: number): number {
  const c = Math.max(0, pm25);
  const breakpoints: [number, number, number, number][] = [
    [0, 30, 0, 50],
    [30, 60, 51, 100],
    [60, 90, 101, 200],
    [90, 120, 201, 300],
    [120, 250, 301, 400],
    [250, 500, 401, 500],
  ];
  for (const [cLow, cHigh, iLow, iHigh] of breakpoints) {
    if (c <= cHigh) {
      return Math.round(((iHigh - iLow) / (cHigh - cLow)) * (c - cLow) + iLow);
    }
  }
  return 500;
}

export interface PointCalculationInput {
  logsCompleted: number;
  pointsPerLog: number;
  targetLogs: number;
  hasPhotoEvidence: boolean;
}

export interface PointBreakdown {
  basePoints: number;
  completionBonus: number;
  photoBonus: number;
  totalPoints: number;
  isCompleted: boolean;
}

/**
 * Transparent Green Challenge scoring formula:
 * - Base: logsCompleted * pointsPerLog
 * - Completion Bonus: +50 pts once logsCompleted >= targetLogs
 * - Photo Proof Bonus: +15 pts when photo achievement is uploaded
 */
export function calculateChallengePoints(input: PointCalculationInput): PointBreakdown {
  const safeLogs = Math.max(0, Math.floor(input.logsCompleted));
  const safePerLog = Math.max(1, Math.floor(input.pointsPerLog));
  const safeTarget = Math.max(1, Math.floor(input.targetLogs));

  const basePoints = safeLogs * safePerLog;
  const isCompleted = safeLogs >= safeTarget;
  const completionBonus = isCompleted ? 50 : 0;
  const photoBonus = input.hasPhotoEvidence && safeLogs > 0 ? 15 : 0;
  const totalPoints = basePoints + completionBonus + photoBonus;

  return {
    basePoints,
    completionBonus,
    photoBonus,
    totalPoints,
    isCompleted,
  };
}

export interface SustainabilityBadge {
  id: string;
  name: string;
  thresholdPoints: number;
  description: string;
}

export const SUSTAINABILITY_BADGES: SustainabilityBadge[] = [
  {
    id: 'starter',
    name: 'Clean Air Starter',
    thresholdPoints: 50,
    description: 'Earned at 50+ verified green action points.',
  },
  {
    id: 'commuter',
    name: 'Green Commuter',
    thresholdPoints: 180,
    description: 'Earned at 180+ points through low-emission travel habits.',
  },
  {
    id: 'guardian',
    name: 'Neighborhood Guardian',
    thresholdPoints: 400,
    description: 'Earned at 400+ points for community leadership and clean-air advocacy.',
  },
  {
    id: 'champion',
    name: 'Clean Air Champion',
    thresholdPoints: 750,
    description: 'Earned at 750+ points across sustained monthly clean-air challenges.',
  },
];

export function computeEarnedBadges(totalPoints: number): SustainabilityBadge[] {
  const safePoints = Math.max(0, totalPoints);
  return SUSTAINABILITY_BADGES.filter((b) => safePoints >= b.thresholdPoints);
}

export type CommuteMode = 'petrol_car' | 'motorbike' | 'bus_metro' | 'ev_auto' | 'cycle_walk';

const EMISSION_FACTORS_G_CO2_PER_KM: Record<CommuteMode, number> = {
  petrol_car: 171,
  motorbike: 82,
  bus_metro: 34,
  ev_auto: 28,
  cycle_walk: 0,
};

export interface CommuteImpactResult {
  weeklyCo2SavedKg: number;
  annualCo2SavedKg: number;
  equivalentTreesYear: number;
  percentReduction: number;
}

export function calculateCommuteImpact(
  dailyRoundTripKm: number,
  fromMode: CommuteMode,
  toMode: CommuteMode,
  daysPerWeek: number
): CommuteImpactResult {
  const km = Math.max(0, Math.min(300, dailyRoundTripKm));
  const days = Math.max(1, Math.min(7, Math.round(daysPerWeek)));
  const fromFactor = EMISSION_FACTORS_G_CO2_PER_KM[fromMode];
  const toFactor = EMISSION_FACTORS_G_CO2_PER_KM[toMode];

  const diffPerKm = Math.max(0, fromFactor - toFactor);
  const weeklyGrams = km * days * diffPerKm;
  const weeklyCo2SavedKg = Number((weeklyGrams / 1000).toFixed(2));
  const annualCo2SavedKg = Number((weeklyCo2SavedKg * 48).toFixed(1));
  // One mature urban tree absorbs ~21 kg CO2/year on average
  const equivalentTreesYear = Number((annualCo2SavedKg / 21).toFixed(1));
  const percentReduction =
    fromFactor > 0 ? Math.max(0, Math.round(((fromFactor - toFactor) / fromFactor) * 100)) : 0;

  return {
    weeklyCo2SavedKg,
    annualCo2SavedKg,
    equivalentTreesYear,
    percentReduction,
  };
}

export interface StoryItemLike {
  id: string;
  userId: string;
  privacy: 'public' | 'followers';
  expiresAt: string;
}

export function filterActiveStories<T extends StoryItemLike>(
  stories: T[],
  nowMs: number,
  viewerId: string | null,
  followingIds: Set<string>
): T[] {
  return stories.filter((s) => {
    const exp = Date.parse(s.expiresAt);
    if (!Number.isFinite(exp) || exp <= nowMs) return false;
    if (s.privacy === 'public') return true;
    if (!viewerId) return false;
    return s.userId === viewerId || followingIds.has(s.userId);
  });
}

export interface NewsArticleLike {
  id: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  location: string;
  category: string;
  url: string;
}

export function filterNewsArticles<T extends NewsArticleLike>(
  articles: T[],
  opts: { category?: string; query?: string; city?: string }
): T[] {
  const cat = (opts.category || 'All News').trim().toLowerCase();
  const q = (opts.query || '').trim().toLowerCase();
  const city = (opts.city || '').trim().toLowerCase();

  return articles.filter((a) => {
    if (cat && cat !== 'all news') {
      if (cat === 'local city news') {
        if (city && !a.location.toLowerCase().includes(city) && !a.title.toLowerCase().includes(city)) {
          return false;
        }
      } else if (a.category.toLowerCase() !== cat) {
        return false;
      }
    }
    if (q) {
      const hay = `${a.title} ${a.summary} ${a.source} ${a.location} ${a.category}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });
}

export interface ContentValidationResult {
  valid: boolean;
  error?: string;
  warnings: string[];
}

const SPAM_PATTERNS = [
  /(.)\1{10,}/i, // excessive repeated characters
  /(buy now|free money|guaranteed cure|miracle lung cure|100% cure asthma)/i,
];

const IMPERSONATION_PATTERNS = [
  /official government evacuation order/i,
  /confirmed emergency lockdown/i,
];

export function validatePostContent(content: string): ContentValidationResult {
  const trimmed = content.trim();
  if (trimmed.length < 4) {
    return { valid: false, error: 'Post must be at least 4 characters long.', warnings: [] };
  }
  if (trimmed.length > 2000) {
    return { valid: false, error: 'Post cannot exceed 2,000 characters.', warnings: [] };
  }
  for (const pattern of SPAM_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        valid: false,
        error: 'Your post triggered our spam or misleading health claim filter. Please revise and try again.',
        warnings: [],
      };
    }
  }
  for (const pattern of IMPERSONATION_PATTERNS) {
    if (pattern.test(trimmed)) {
      return {
        valid: false,
        error: 'Do not post unverified emergency or official government alert claims. Share personal observations responsibly.',
        warnings: [],
      };
    }
  }
  const warnings: string[] = [];
  if (/\baqi\s*\d{3,4}\b/i.test(trimmed)) {
    warnings.push('Mentioned AQI values in posts are community commentary unless linked to an official station reading.');
  }
  return { valid: true, warnings };
}

export function sanitizeSafeUrl(rawUrl: string | null | undefined): string | null {
  if (!rawUrl || typeof rawUrl !== 'string') return null;
  const trimmed = rawUrl.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/uploads/') || trimmed.startsWith('/src/assets/images/')) {
    return trimmed;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function extractHashtags(text: string): string[] {
  const matches = text.match(/#[a-zA-Z0-9_]{2,32}/g) || [];
  const seen = new Set<string>();
  const result: string[] = [];
  for (const tag of matches) {
    const key = tag.toLowerCase();
    if (!seen.has(key)) {
      seen.add(key);
      result.push(tag);
    }
  }
  return result.slice(0, 8);
}

export function formatRelativeTime(isoDate: string, nowMs: number = Date.now()): string {
  const then = Date.parse(isoDate);
  if (!Number.isFinite(then)) return 'Just now';
  const diffSec = Math.max(0, Math.floor((nowMs - then) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(then).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
}
