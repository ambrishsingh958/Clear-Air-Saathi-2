import { classifyAqi, computeIndianAqiFromPm25 } from '../src/lib/domain';

export interface CityCoords {
  name: string;
  state: string;
  lat: number;
  lon: number;
  baselinePm25: number;
  baselinePm10: number;
  baselineNo2: number;
  baselineO3: number;
}

export const SUPPORTED_CITIES: CityCoords[] = [
  { name: 'Delhi', state: 'Delhi NCR', lat: 28.6139, lon: 77.209, baselinePm25: 108, baselinePm10: 192, baselineNo2: 46, baselineO3: 38 },
  { name: 'Lucknow', state: 'Uttar Pradesh', lat: 26.8467, lon: 80.9462, baselinePm25: 86, baselinePm10: 158, baselineNo2: 34, baselineO3: 41 },
  { name: 'Mumbai', state: 'Maharashtra', lat: 19.076, lon: 72.8777, baselinePm25: 58, baselinePm10: 112, baselineNo2: 31, baselineO3: 44 },
  { name: 'Bengaluru', state: 'Karnataka', lat: 12.9716, lon: 77.5946, baselinePm25: 34, baselinePm10: 68, baselineNo2: 24, baselineO3: 49 },
  { name: 'Pune', state: 'Maharashtra', lat: 18.5204, lon: 73.8567, baselinePm25: 49, baselinePm10: 94, baselineNo2: 28, baselineO3: 42 },
  { name: 'Kolkata', state: 'West Bengal', lat: 22.5726, lon: 88.3639, baselinePm25: 76, baselinePm10: 144, baselineNo2: 39, baselineO3: 36 },
  { name: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lon: 80.2707, baselinePm25: 32, baselinePm10: 64, baselineNo2: 21, baselineO3: 45 },
  { name: 'Hyderabad', state: 'Telangana', lat: 17.385, lon: 78.4867, baselinePm25: 44, baselinePm10: 86, baselineNo2: 26, baselineO3: 47 },
  { name: 'Jaipur', state: 'Rajasthan', lat: 26.9124, lon: 75.7873, baselinePm25: 72, baselinePm10: 148, baselineNo2: 32, baselineO3: 40 },
  { name: 'Ahmedabad', state: 'Gujarat', lat: 23.0225, lon: 72.5714, baselinePm25: 66, baselinePm10: 132, baselineNo2: 35, baselineO3: 43 },
];

export interface CityAqiReading {
  city: string;
  state: string;
  aqi: number;
  category: string;
  pm25: number;
  pm10: number;
  no2: number;
  o3: number;
  healthAdvice: string;
  maskRecommendation: string;
  outdoorGuidance: string;
  updatedAt: string;
  isLive: boolean;
  sourceLabel: string;
}

const aqiCache = new Map<string, { data: CityAqiReading; expiresAt: number }>();
const inFlightAqi = new Map<string, Promise<CityAqiReading>>();

export async function getCityAqi(cityName: string): Promise<CityAqiReading> {
  const match =
    SUPPORTED_CITIES.find((c) => c.name.toLowerCase() === cityName.trim().toLowerCase()) ||
    SUPPORTED_CITIES[0];

  const cached = aqiCache.get(match.name);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const pending = inFlightAqi.get(match.name);
  if (pending) {
    return pending;
  }

  const task = fetchCityAqiFresh(match).finally(() => {
    inFlightAqi.delete(match.name);
  });
  inFlightAqi.set(match.name, task);
  return task;
}

async function fetchCityAqiFresh(match: CityCoords): Promise<CityAqiReading> {
  try {
    // Hardcoded trusted Open-Meteo Air Quality API endpoint (no user-supplied URLs)
    const url = `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${match.lat}&longitude=${match.lon}&current=pm10,pm2_5,nitrogen_dioxide,ozone,us_aqi&timezone=Asia%2FKolkata`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    let res: Response;
    try {
      res = await fetch(url, { signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }

    if (res.ok) {
      const json = (await res.json()) as {
        current?: {
          pm2_5?: number;
          pm10?: number;
          nitrogen_dioxide?: number;
          ozone?: number;
          us_aqi?: number;
          time?: string;
        };
      };
      if (json.current && typeof json.current.pm2_5 === 'number') {
        const pm25 = Number(json.current.pm2_5.toFixed(1));
        const pm10 = Number((json.current.pm10 ?? pm25 * 1.7).toFixed(1));
        const no2 = Number((json.current.nitrogen_dioxide ?? match.baselineNo2).toFixed(1));
        const o3 = Number((json.current.ozone ?? match.baselineO3).toFixed(1));
        const aqi = computeIndianAqiFromPm25(pm25);
        const info = classifyAqi(aqi);

        const reading: CityAqiReading = {
          city: match.name,
          state: match.state,
          aqi,
          category: info.category,
          pm25,
          pm10,
          no2,
          o3,
          healthAdvice: info.healthAdvice,
          maskRecommendation: info.maskRecommendation,
          outdoorGuidance: info.outdoorGuidance,
          updatedAt: new Date().toISOString(),
          isLive: true,
          sourceLabel: 'Open-Meteo Live Atmospheric Model (NAQI scale)',
        };
        aqiCache.set(match.name, { data: reading, expiresAt: Date.now() + 10 * 60 * 1000 });
        return reading;
      }
    }
  } catch {
    // Graceful transparent fallback if live network request is unreachable
  }

  const aqi = computeIndianAqiFromPm25(match.baselinePm25);
  const info = classifyAqi(aqi);
  const fallback: CityAqiReading = {
    city: match.name,
    state: match.state,
    aqi,
    category: info.category,
    pm25: match.baselinePm25,
    pm10: match.baselinePm10,
    no2: match.baselineNo2,
    o3: match.baselineO3,
    healthAdvice: info.healthAdvice,
    maskRecommendation: info.maskRecommendation,
    outdoorGuidance: info.outdoorGuidance,
    updatedAt: new Date().toISOString(),
    isLive: false,
    sourceLabel: 'Seasonal Reference Baseline (Live AQI feed unreachable)',
  };
  aqiCache.set(match.name, { data: fallback, expiresAt: Date.now() + 2 * 60 * 1000 });
  return fallback;
}
