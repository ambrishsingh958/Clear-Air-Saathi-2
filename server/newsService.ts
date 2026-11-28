import crypto from 'crypto';
import { PLATFORM_IMAGES } from '../src/lib/assets';

export interface NewsArticle {
  id: string;
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  location: string;
  category:
    | 'Air Pollution'
    | 'Winter Smog'
    | 'Climate Change'
    | 'Government Policies'
    | 'Sustainable Living'
    | 'Science and Technology';
  section: 'featured' | 'national' | 'global' | 'government' | 'science' | 'city';
  url: string;
  imageUrl: string;
  isLive: boolean;
}

export interface NewsFeedResponse {
  articles: NewsArticle[];
  isLive: boolean;
  sourceNotice: string;
  fetchedAt: string;
}

// Allowlisted trusted environmental news RSS sources (zero user-controlled URLs -> safe against SSRF)
const TRUSTED_RSS_FEEDS: { url: string; source: string; defaultLocation: string; defaultSection: NewsArticle['section'] }[] = [
  {
    url: 'https://india.mongabay.com/feed/',
    source: 'Mongabay India',
    defaultLocation: 'India',
    defaultSection: 'national',
  },
  {
    url: 'https://news.un.org/feed/subscribe/en/news/topic/climate-change/feed/rss.xml',
    source: 'UN News',
    defaultLocation: 'Global',
    defaultSection: 'global',
  },
  {
    url: 'https://news.google.com/rss/search?q=India+air+pollution+OR+AQI+OR+winter+smog+OR+clean+energy&hl=en-IN&gl=IN&ceid=IN:en',
    source: 'Google News Environmental Desk',
    defaultLocation: 'India',
    defaultSection: 'city',
  },
];

function decodeXmlEntities(input: string): string {
  return input
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function inferCategory(text: string): NewsArticle['category'] {
  const t = text.toLowerCase();
  if (/\b(smog|winter|stubble|grap|fog|haze)\b/.test(t)) return 'Winter Smog';
  if (/\b(policy|government|court|ministry|plan|ncap|regulation|subsidy|caqm)\b/.test(t)) return 'Government Policies';
  if (/\b(solar|ev|electric|bus|metro|cycling|garden|compost|green commute|sustainable)\b/.test(t)) return 'Sustainable Living';
  if (/\b(study|research|satellite|sensor|ai|scientist|lancet|who|data|model)\b/.test(t)) return 'Science and Technology';
  if (/\b(climate|warming|heatwave|cop\d*|carbon|emission|emissions|glacier|rainfall)\b/.test(t)) return 'Climate Change';
  return 'Air Pollution';
}

function inferLocation(text: string, fallback: string): string {
  const cities = ['Delhi', 'Lucknow', 'Mumbai', 'Bengaluru', 'Pune', 'Kolkata', 'Chennai', 'Hyderabad', 'Jaipur', 'Ahmedabad', 'NCR', 'Punjab', 'Haryana'];
  for (const city of cities) {
    if (new RegExp(`\\b${city}\\b`, 'i').test(text)) {
      return city === 'NCR' ? 'Delhi NCR' : city;
    }
  }
  return fallback;
}

function pickEditorialImage(category: NewsArticle['category'], index: number): string {
  if (category === 'Winter Smog' || category === 'Air Pollution') {
    return index % 2 === 0 ? PLATFORM_IMAGES.winterSmogDelhi : PLATFORM_IMAGES.heroCleanAirCity;
  }
  if (category === 'Sustainable Living') {
    return index % 2 === 0 ? PLATFORM_IMAGES.electricTransit : PLATFORM_IMAGES.urbanGarden;
  }
  if (category === 'Science and Technology') {
    return PLATFORM_IMAGES.airMonitor;
  }
  if (category === 'Government Policies') {
    return PLATFORM_IMAGES.heroCleanAirCity;
  }
  return PLATFORM_IMAGES.treePlantation;
}

export function parseRssItems(
  xml: string,
  feedMeta: { source: string; defaultLocation: string; defaultSection: NewsArticle['section'] }
): NewsArticle[] {
  const items: NewsArticle[] = [];
  const itemRegex = /<item\b[^>]*>([\s\S]*?)<\/item>/gi;
  let match: RegExpExecArray | null;
  let idx = 0;

  while ((match = itemRegex.exec(xml)) !== null && items.length < 8) {
    const block = match[1];
    const titleMatch = block.match(/<title>([\s\S]*?)<\/title>/i);
    const linkMatch = block.match(/<link>([\s\S]*?)<\/link>/i);
    const descMatch = block.match(/<description>([\s\S]*?)<\/description>/i);
    const dateMatch = block.match(/<pubDate>([\s\S]*?)<\/pubDate>/i);
    const sourceMatch = block.match(/<source[^>]*>([\s\S]*?)<\/source>/i);

    const rawTitle = titleMatch ? decodeXmlEntities(titleMatch[1]) : '';
    const rawLink = linkMatch ? decodeXmlEntities(linkMatch[1]) : '';
    const rawDesc = descMatch ? decodeXmlEntities(descMatch[1]) : '';
    const rawSource = sourceMatch ? decodeXmlEntities(sourceMatch[1]) : feedMeta.source;

    if (!rawTitle || !rawLink.startsWith('http')) continue;

    // Clean Google News trailing " - Source" from title when source is known
    const cleanTitle = rawTitle.replace(/\s+-\s+[^-]+$/, '').trim() || rawTitle;
    const combined = `${cleanTitle} ${rawDesc}`;
    const category = inferCategory(combined);
    const location = inferLocation(combined, feedMeta.defaultLocation);
    const parsedDate = dateMatch ? Date.parse(decodeXmlEntities(dateMatch[1])) : NaN;
    const publishedAt = Number.isFinite(parsedDate)
      ? new Date(parsedDate).toISOString()
      : new Date().toISOString();

    const summary =
      rawDesc.length > 35 && rawDesc.toLowerCase() !== cleanTitle.toLowerCase()
        ? rawDesc.slice(0, 260) + (rawDesc.length > 260 ? '...' : '')
        : `Reported by ${rawSource} (${location}). Open the original source article for complete reporting.`;

    let section: NewsArticle['section'] = feedMeta.defaultSection;
    if (category === 'Government Policies') section = 'government';
    else if (category === 'Science and Technology') section = 'science';
    else if (location !== 'India' && location !== 'Global') section = 'city';

    items.push({
      id: 'live_' + crypto.createHash('sha1').update(rawLink).digest('hex').slice(0, 12),
      title: cleanTitle,
      summary,
      source: rawSource,
      publishedAt,
      location,
      category,
      section,
      url: rawLink,
      imageUrl: pickEditorialImage(category, idx++),
      isLive: true,
    });
  }
  return items;
}

/**
 * Clearly labeled Sample Environmental News used ONLY when live feeds/API are unreachable.
 * Never presented as live breaking news.
 */
function buildSampleNews(): NewsArticle[] {
  const now = Date.now();
  const h = (hrs: number) => new Date(now - hrs * 3600 * 1000).toISOString();
  return [
    {
      id: 'sample_1',
      title: '[Sample] Winter Smog Preparedness: Graded Response Air Quality Measures Explained',
      summary:
        'Sample briefing explaining how seasonal temperature inversions trap PM2.5 across northern Indian cities and how graded civic curbs target dust control, open waste burning, and peak-hour diesel emissions.',
      source: 'Sample Environmental Briefing (Offline Demo)',
      publishedAt: h(2),
      location: 'Delhi NCR',
      category: 'Winter Smog',
      section: 'featured',
      url: 'https://cpcb.nic.in/',
      imageUrl: PLATFORM_IMAGES.winterSmogDelhi,
      isLive: false,
    },
    {
      id: 'sample_2',
      title: '[Sample] Expanding Zero-Emission Electric Bus Corridors in Tier-1 and Tier-2 Indian Cities',
      summary:
        'Sample report summarizing how municipal transit agencies are pairing electric buses with shaded last-mile feeder routes to cut urban nitrogen dioxide and roadside particulate exposure.',
      source: 'Sample Environmental Briefing (Offline Demo)',
      publishedAt: h(5),
      location: 'Lucknow',
      category: 'Sustainable Living',
      section: 'city',
      url: 'https://www.unep.org/topics/air',
      imageUrl: PLATFORM_IMAGES.electricTransit,
      isLive: false,
    },
    {
      id: 'sample_3',
      title: '[Sample] National Clean Air Programme Progress: Particulate Reduction Targets Across Non-Attainment Cities',
      summary:
        'Sample policy overview highlighting city-level clean air action plans, mechanized road sweeping, urban greening budgets, and public monitoring station expansion.',
      source: 'Sample Environmental Briefing (Offline Demo)',
      publishedAt: h(9),
      location: 'India',
      category: 'Government Policies',
      section: 'government',
      url: 'https://prana.cpcb.gov.in/',
      imageUrl: PLATFORM_IMAGES.heroCleanAirCity,
      isLive: false,
    },
    {
      id: 'sample_4',
      title: '[Sample] Low-Cost Hyperlocal PM2.5 Sensors Help Neighborhoods Identify Morning Dust Hotspots',
      summary:
        'Sample science digest covering how calibrated community air sensors complement reference-grade regulatory monitors when mapping street-level pollution spikes near schools.',
      source: 'Sample Environmental Briefing (Offline Demo)',
      publishedAt: h(14),
      location: 'Bengaluru',
      category: 'Science and Technology',
      section: 'science',
      url: 'https://www.who.int/health-topics/air-pollution',
      imageUrl: PLATFORM_IMAGES.airMonitor,
      isLive: false,
    },
    {
      id: 'sample_5',
      title: '[Sample] Global Climate & Clean Air Coalition Emphasizes Co-Benefits of Cutting Methane and Black Carbon',
      summary:
        'Sample global climate overview examining how reducing short-lived climate pollutants delivers rapid improvements in both urban public health and near-term warming trends.',
      source: 'Sample Environmental Briefing (Offline Demo)',
      publishedAt: h(20),
      location: 'Global',
      category: 'Climate Change',
      section: 'global',
      url: 'https://www.ccacoalition.org/',
      imageUrl: PLATFORM_IMAGES.treePlantation,
      isLive: false,
    },
    {
      id: 'sample_6',
      title: '[Sample] Urban Green Buffers & Community Composting Cut Winter Leaf-Burning Smoke in Residential Wards',
      summary:
        'Sample community story showing how neighborhood resident welfare associations turned autumn leaf litter into park compost instead of open-air bonfires.',
      source: 'Sample Environmental Briefing (Offline Demo)',
      publishedAt: h(26),
      location: 'Pune',
      category: 'Air Pollution',
      section: 'national',
      url: 'https://india.mongabay.com/',
      imageUrl: PLATFORM_IMAGES.urbanGarden,
      isLive: false,
    },
  ];
}

export function scoreArticleRelevance(a: Pick<NewsArticle, 'title' | 'summary'>): number {
  const title = a.title.toLowerCase();
  const text = `${title} ${a.summary.toLowerCase()}`;
  let score = 0;
  if (/\b(air quality|aqi|pm2\.?5|smog|air pollution|clean air|stubble|grap)\b/.test(title)) score += 8;
  else if (/\b(air quality|aqi|pm2\.?5|smog|air pollution|clean air|stubble|grap)\b/.test(text)) score += 5;
  if (/\b(electric bus|ev|solar|renewable|clean energy|emission|emissions|carbon|climate|transport|metro)\b/.test(text)) score += 4;
  if (/\b(policy|government|ncap|health|lungs|heatwave|urban|green|pollution)\b/.test(text)) score += 2;
  return score;
}

let cachedFeed: { response: NewsFeedResponse; expiresAt: number } | null = null;
let inFlightFeed: Promise<NewsFeedResponse> | null = null;

export async function fetchEnvironmentalNews(): Promise<NewsFeedResponse> {
  if (cachedFeed && cachedFeed.expiresAt > Date.now()) {
    return cachedFeed.response;
  }
  if (inFlightFeed) {
    return inFlightFeed;
  }
  inFlightFeed = fetchEnvironmentalNewsFresh().finally(() => {
    inFlightFeed = null;
  });
  return inFlightFeed;
}

async function fetchEnvironmentalNewsFresh(): Promise<NewsFeedResponse> {
  const collected: NewsArticle[] = [];

  // Optional GNews API if NEWS_API_KEY is configured in server environment
  if (process.env.NEWS_API_KEY && process.env.NEWS_API_KEY.trim().length > 8) {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      const url = `https://gnews.io/api/v4/search?q=air+pollution+OR+AQI+OR+climate+OR+clean+energy&lang=en&country=in&max=10&apikey=${encodeURIComponent(
        process.env.NEWS_API_KEY.trim()
      )}`;
      const res = await fetch(url, { signal: controller.signal });
      clearTimeout(timer);
      if (res.ok) {
        const data = (await res.json()) as {
          articles?: {
            title?: string;
            description?: string;
            url?: string;
            publishedAt?: string;
            source?: { name?: string };
          }[];
        };
        if (Array.isArray(data.articles)) {
          data.articles.forEach((a, i) => {
            if (!a.title || !a.url?.startsWith('http')) return;
            const cat = inferCategory(`${a.title} ${a.description || ''}`);
            collected.push({
              id: 'gnews_' + crypto.createHash('sha1').update(a.url).digest('hex').slice(0, 12),
              title: a.title,
              summary: a.description || 'Verified report via GNews environmental feed.',
              source: a.source?.name || 'Verified News Desk',
              publishedAt: a.publishedAt || new Date().toISOString(),
              location: inferLocation(`${a.title} ${a.description || ''}`, 'India'),
              category: cat,
              section: i === 0 ? 'featured' : 'national',
              url: a.url,
              imageUrl: pickEditorialImage(cat, i),
              isLive: true,
            });
          });
        }
      }
    } catch {
      // Fall through to trusted public RSS feeds
    }
  }

  // Fetch trusted public environmental RSS feeds in parallel
  const rssResults = await Promise.allSettled(
    TRUSTED_RSS_FEEDS.map(async (feed) => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5500);
      try {
        const res = await fetch(feed.url, {
          signal: controller.signal,
          headers: { 'User-Agent': 'ClearAirSaathi-NewsReader/1.0' },
        });
        clearTimeout(timer);
        if (!res.ok) return [];
        const xml = await res.text();
        return parseRssItems(xml, feed);
      } catch {
        clearTimeout(timer);
        return [];
      }
    })
  );

  for (const r of rssResults) {
    if (r.status === 'fulfilled') {
      collected.push(...r.value);
    }
  }

  const seenTitles = new Set<string>();
  const uniqueLive = collected
    .filter((a) => {
      const key = a.title.toLowerCase().slice(0, 60);
      if (seenTitles.has(key)) return false;
      seenTitles.add(key);
      return true;
    })
    .sort((a, b) => {
      const diff = scoreArticleRelevance(b) - scoreArticleRelevance(a);
      if (diff !== 0) return diff;
      return Date.parse(b.publishedAt) - Date.parse(a.publishedAt);
    })
    .slice(0, 18);

  if (uniqueLive.length > 0) {
    uniqueLive[0].section = 'featured';
    const response: NewsFeedResponse = {
      articles: uniqueLive,
      isLive: true,
      sourceNotice: 'Live verified headlines sourced directly from Mongabay India, UN News, and Google News Environmental Desk.',
      fetchedAt: new Date().toISOString(),
    };
    cachedFeed = { response, expiresAt: Date.now() + 15 * 60 * 1000 };
    return response;
  }

  // Transparently labeled sample fallback — never presented as live news
  const sampleResponse: NewsFeedResponse = {
    articles: buildSampleNews(),
    isLive: false,
    sourceNotice:
      'Sample Environmental News Mode: External live news feeds could not be reached from this environment. Headlines below are clearly labeled sample briefings, not live news.',
    fetchedAt: new Date().toISOString(),
  };
  cachedFeed = { response: sampleResponse, expiresAt: Date.now() + 3 * 60 * 1000 };
  return sampleResponse;
}
