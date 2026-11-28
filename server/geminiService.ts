import { GenerateContentResponse, GoogleGenAI, ThinkingLevel, Type } from '@google/genai';

const MODEL_NAME = 'gemini-4-hydrogen';
const FALLBACK_MODEL_NAME = 'gemini-3.1-flash-lite';

let cachedClient: { apiKey: string; client: GoogleGenAI } | null = null;

function getClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('AI service is not configured on the server.');
  }
  if (cachedClient && cachedClient.apiKey === apiKey) {
    return cachedClient.client;
  }
  const client = new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedClient = { apiKey, client };
  return client;
}

function isTransientError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b(503|429|500|502|504)\b|UNAVAILABLE|high demand|RESOURCE_EXHAUSTED|overloaded|fetch failed/i.test(
    msg
  );
}

function formatGeminiError(err: unknown): Error {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  let extracted = raw;
  const jsonStart = raw.indexOf('{');
  if (jsonStart >= 0) {
    try {
      const parsed = JSON.parse(raw.slice(jsonStart)) as {
        error?: { message?: string; code?: number; status?: string };
        message?: string;
      };
      if (parsed?.error?.message) {
        extracted = parsed.error.message;
      } else if (parsed?.message) {
        extracted = parsed.message;
      }
    } catch {
      // keep raw
    }
  }
  if (/503|UNAVAILABLE|high demand|overloaded/i.test(raw)) {
    return new Error(
      'The AI assistant is temporarily busy due to high demand. Please try again in a moment.'
    );
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(raw)) {
    return new Error(
      'AI request quota was temporarily reached. Please try again shortly.'
    );
  }
  if (/API_KEY_INVALID|PERMISSION_DENIED|403|401/i.test(raw)) {
    return new Error(
      'The server AI credentials could not be verified. Please check your configuration.'
    );
  }
  return new Error(extracted || 'Unable to reach the AI assistant right now. Please try again.');
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error('504 Request timed out')), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Omit<Parameters<GoogleGenAI['models']['generateContent']>[0], 'model'>
): Promise<GenerateContentResponse> {
  const attempts: { model: string; timeoutMs: number }[] = [
    { model: MODEL_NAME, timeoutMs: 10000 },
    { model: FALLBACK_MODEL_NAME, timeoutMs: 15000 },
  ];

  let lastError: unknown;
  for (let i = 0; i < attempts.length; i++) {
    const attempt = attempts[i];
    try {
      return await withTimeout(
        ai.models.generateContent({
          ...params,
          model: attempt.model,
        }),
        attempt.timeoutMs
      );
    } catch (err) {
      lastError = err;
      if (!isTransientError(err)) {
        break;
      }
    }
  }
  throw formatGeminiError(lastError);
}

function safeParseJson<T>(raw: string | undefined, fallback: T): T {
  try {
    return JSON.parse((raw ?? '{}').trim()) as T;
  } catch {
    return fallback;
  }
}

export interface NewsExplanationResult {
  mode: 'simple' | 'detailed' | 'action';
  headlineSummary: string;
  reportedFacts: string[];
  aiInterpretation: {
    familyImpact: string;
    environmentalImpact: string;
    cityRelevance: string;
  };
  practicalActions: string[];
  uncertainties: string[];
  disclaimer: string;
}

const EXPLAIN_CACHE_MAX = 60;
const EXPLAIN_CACHE_TTL_MS = 15 * 60 * 1000;
const explainCache = new Map<string, { value: NewsExplanationResult; expiresAt: number }>();

export async function explainNewsWithAI(input: {
  title: string;
  summary: string;
  source: string;
  publishedAt: string;
  location: string;
  mode: 'simple' | 'detailed' | 'action';
  userCity: string;
}): Promise<NewsExplanationResult> {
  const cacheKey = `${input.mode}|${input.userCity.toLowerCase()}|${input.title.toLowerCase().slice(0, 120)}`;
  const cached = explainCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }

  const ai = getClient();

  const modeDirective =
    input.mode === 'simple'
      ? 'Write in warm, plain everyday language understandable by a 14-year-old or busy parent. Keep every point short and clear.'
      : input.mode === 'detailed'
      ? 'Provide a structured, evidence-minded environmental and public health analysis, clearly connecting policy/science mechanisms to real-world exposure.'
      : 'Focus heavily on concrete, practical, affordable actions ordinary families and local communities can take right away.';

  const prompt = `
You are ClearAir Saathi's editorial AI explainer. Analyze ONLY the verified article metadata provided below.
CRITICAL INTEGRITY RULES:
1. NEVER fabricate statistics, quotes, dates, or policy details that are not present in the provided headline/summary.
2. Strictly separate "reportedFacts" (only what is explicitly stated in the source headline/summary) from "aiInterpretation" (general scientific/context explanation).
3. Explicitly note in "uncertainties" what requires reading the full original article to confirm.
4. Mode requested: ${input.mode.toUpperCase()}. ${modeDirective}

Article Details:
- Headline: ${input.title}
- Source: ${input.source}
- Published: ${input.publishedAt}
- Article Location: ${input.location}
- Summary Provided: ${input.summary}
- Reader's City: ${input.userCity}
`;

  const response = await generateWithFallback(ai, {
    contents: prompt,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          headlineSummary: { type: Type.STRING },
          reportedFacts: { type: Type.ARRAY, items: { type: Type.STRING } },
          familyImpact: { type: Type.STRING },
          environmentalImpact: { type: Type.STRING },
          cityRelevance: { type: Type.STRING },
          practicalActions: { type: Type.ARRAY, items: { type: Type.STRING } },
          uncertainties: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: [
          'headlineSummary',
          'reportedFacts',
          'familyImpact',
          'environmentalImpact',
          'cityRelevance',
          'practicalActions',
          'uncertainties',
        ],
      },
    },
  });

  const parsed = safeParseJson<{
    headlineSummary?: string;
    reportedFacts?: string[];
    familyImpact?: string;
    environmentalImpact?: string;
    cityRelevance?: string;
    practicalActions?: string[];
    uncertainties?: string[];
  }>(response.text, {});

  const result: NewsExplanationResult = {
    mode: input.mode,
    headlineSummary: parsed.headlineSummary || input.summary,
    reportedFacts: Array.isArray(parsed.reportedFacts) ? parsed.reportedFacts : [],
    aiInterpretation: {
      familyImpact: parsed.familyImpact || '',
      environmentalImpact: parsed.environmentalImpact || '',
      cityRelevance: parsed.cityRelevance || '',
    },
    practicalActions: Array.isArray(parsed.practicalActions) ? parsed.practicalActions : [],
    uncertainties: Array.isArray(parsed.uncertainties) ? parsed.uncertainties : [],
    disclaimer:
      'AI-generated explanation for clarity only. Reported facts come from the cited article summary; interpretation and action tips are AI commentary, not part of the original article.',
  };

  if (explainCache.size >= EXPLAIN_CACHE_MAX) {
    const oldestKey = explainCache.keys().next().value;
    if (oldestKey) explainCache.delete(oldestKey);
  }
  explainCache.set(cacheKey, { value: result, expiresAt: Date.now() + EXPLAIN_CACHE_TTL_MS });

  return result;
}

export async function generateContentDraft(input: {
  task:
    | 'awareness_post'
    | 'pollution_caption'
    | 'hashtags'
    | 'explain_aqi'
    | 'summarize_news'
    | 'campaign_idea'
    | 'challenge_description';
  topic: string;
  city: string;
  currentAqi?: number;
}): Promise<{ draft: string; suggestedHashtags: string[]; reviewNote: string }> {
  const ai = getClient();

  const taskPrompts: Record<typeof input.task, string> = {
    awareness_post: 'Draft an authentic, encouraging, fact-grounded environmental awareness social post (60-110 words).',
    pollution_caption: 'Write a concise, respectful photo caption raising local air pollution awareness without making unverified official alert claims.',
    hashtags: 'Generate 6-8 relevant, clean-air community hashtags and a 1-sentence caption explaining how to use them.',
    explain_aqi: 'Write a clear, calm explanation of what the city AQI means for families and commuters today.',
    summarize_news: 'Write a crisp 3-bullet neutral summary of the environmental news topic provided by the user.',
    campaign_idea: 'Propose an actionable neighborhood clean-air community campaign with title, goal, and 3 practical steps.',
    challenge_description: 'Write an engaging, transparent green social challenge description with clear daily action criteria.',
  };

  const response = await generateWithFallback(ai, {
    contents: `
Task: ${taskPrompts[input.task]}
User Topic / Notes: ${input.topic}
User City: ${input.city}
${typeof input.currentAqi === 'number' ? `Reference City AQI: ${input.currentAqi}` : ''}

Rules:
- Never fabricate statistics or claim official government authority.
- Never make miracle medical claims.
- Keep tone constructive, grounded, and human.
`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          draft: { type: Type.STRING },
          suggestedHashtags: { type: Type.ARRAY, items: { type: Type.STRING } },
        },
        required: ['draft', 'suggestedHashtags'],
      },
    },
  });

  const parsed = safeParseJson<{
    draft?: string;
    suggestedHashtags?: string[];
  }>(response.text, {});

  return {
    draft: parsed.draft || '',
    suggestedHashtags: Array.isArray(parsed.suggestedHashtags) ? parsed.suggestedHashtags : ['#CleanAirForAll'],
    reviewNote: 'AI-assisted draft — please review, verify local accuracy, and edit before publishing.',
  };
}

export async function askAirAssistant(input: {
  question: string;
  city: string;
  aqi?: number;
  aqiCategory?: string;
  history?: { role: 'user' | 'assistant'; text: string }[];
}): Promise<{ reply: string }> {
  const ai = getClient();

  const historyContext = (input.history || [])
    .slice(-6)
    .map((m) => `${m.role === 'user' ? 'User' : 'ClearAir Saathi AI'}: ${m.text}`)
    .join('\n');

  const response = await generateWithFallback(ai, {
    contents: `${historyContext ? `Recent conversation:\n${historyContext}\n\n` : ''}User question: ${input.question}`,
    config: {
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      systemInstruction: `You are ClearAir Saathi's Clean Air Assistant.
User's city: ${input.city}.
${typeof input.aqi === 'number' ? `Current reference AQI for ${input.city}: ${input.aqi} (${input.aqiCategory || 'Measured'}).` : ''}
Give practical, scientifically grounded guidance on air quality, indoor air hygiene, green commuting, respiratory precautions, and community action.
Keep answers concise (under 180 words), clearly structured with short paragraphs or bullets, never invent fake live readings, and advise consulting a qualified doctor for medical symptoms.`,
    },
  });

  return { reply: (response.text ?? '').trim() };
}

export async function generateDailyRoutine(input: {
  city: string;
  aqi: number;
  aqiCategory: string;
  profile: string;
  commuteType: string;
}): Promise<{
  summary: string;
  blocks: { timeWindow: string; activity: string; airTip: string }[];
}> {
  const ai = getClient();

  const response = await generateWithFallback(ai, {
    contents: `Create a practical, realistic clean-air daily routine for someone living in ${input.city}.
Reference AQI today: ${input.aqi} (${input.aqiCategory}).
Health/Lifestyle Profile: ${input.profile}.
Primary Commute: ${input.commuteType}.
Provide 4 time blocks: Morning, Midday, Evening Commute, and Night/Indoor Recovery.`,
    config: {
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          summary: { type: Type.STRING },
          blocks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                timeWindow: { type: Type.STRING },
                activity: { type: Type.STRING },
                airTip: { type: Type.STRING },
              },
              required: ['timeWindow', 'activity', 'airTip'],
            },
          },
        },
        required: ['summary', 'blocks'],
      },
    },
  });

  const parsed = safeParseJson<{
    summary?: string;
    blocks?: { timeWindow: string; activity: string; airTip: string }[];
  }>(response.text, {});
  return {
    summary: parsed.summary || '',
    blocks: Array.isArray(parsed.blocks) ? parsed.blocks : [],
  };
}
