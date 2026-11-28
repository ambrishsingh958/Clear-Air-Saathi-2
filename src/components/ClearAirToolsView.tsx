import React, { useMemo, useState } from 'react';
import { BookOpen, Bike, Home, Leaf, ShieldCheck, Wind, Share2 } from 'lucide-react';
import { calculateCommuteImpact, classifyAqi, CommuteMode } from '../lib/domain';
import { apiRequest } from '../lib/api';
import { PLATFORM_IMAGES } from '../lib/assets';
import { CityAqiReading, UserProfile } from '../types';
import { ResilientImage } from './MediaPrimitives';

const CITIES = ['Delhi', 'Lucknow', 'Mumbai', 'Bengaluru', 'Pune', 'Kolkata', 'Chennai', 'Hyderabad', 'Jaipur', 'Ahmedabad'];

const INDOOR_CHECKLIST = [
  { id: 'exhaust', label: 'Run kitchen exhaust fan or open kitchen window while frying/tadka', weight: 25 },
  { id: 'wetmop', label: 'Use wet mopping / damp cloth instead of dry sweeping dust', weight: 20 },
  { id: 'noincense', label: 'Avoid indoor smoke, incense, and mosquito coils on high-AQI evenings', weight: 20 },
  { id: 'vent', label: 'Cross-ventilate briefly during lowest afternoon outdoor AQI window (2–4 PM)', weight: 20 },
  { id: 'filter', label: 'Clean AC pre-filters or run HEPA air purifier in sleeping rooms', weight: 15 },
];

const EDUCATION_GUIDES = [
  {
    title: 'PM2.5 vs PM10: Why Particle Size Matters',
    summary:
      'PM10 includes coarse road and construction dust trapped mostly in the nose and upper throat. PM2.5 is 30× finer than human hair, penetrating deep into lung alveoli and entering the bloodstream.',
    takeaway: 'During PM2.5 spikes (>150 AQI), surgical cloth masks leak fine particles—use a well-sealed N95/KN95 respirator.',
  },
  {
    title: 'Why Winter Smog Peaks Early Morning & Late Evening',
    summary:
      'Cold winter nights create a thermal inversion layer where cooler air near the ground is trapped beneath warmer air above, acting like a lid over traffic, heating, and biomass smoke.',
    takeaway: 'Shift brisk outdoor walks to early afternoon (1–4 PM) when sunlight lifts the inversion layer and disperses pollutants.',
  },
  {
    title: 'Official AQI Stations vs Citizen Observations',
    summary:
      'Regulatory AQI stations (such as CPCB CAAQMS) use calibrated reference instruments over 24-hour rolling averages. Citizen reports document localized visible smoke or dust events that need civic attention.',
    takeaway: 'Use both together responsibly: check reference AQI for health decisions and use citizen reports to flag local dust or waste burning.',
  },
  {
    title: 'Houseplants vs Air Purifiers: What Science Shows',
    summary:
      'Indoor plants boost mental calm, shade sunny balconies, and cool microclimates. However, peer-reviewed chamber studies show mechanical HEPA filtration and source control are far more effective at rapidly lowering indoor PM2.5.',
    takeaway: 'Grow native balcony greenery for wellbeing and shade, while relying on source control and HEPA filtration during severe smog.',
  },
];

interface ClearAirToolsViewProps {
  cityAqi: CityAqiReading | null;
  selectedCity: string;
  onSelectCity: (city: string) => void;
  currentUser: UserProfile | null;
  onSharedToFeed: () => void;
  onRequireAuth: () => void;
}

export const ClearAirToolsView: React.FC<ClearAirToolsViewProps> = ({
  cityAqi,
  selectedCity,
  onSelectCity,
  currentUser,
  onSharedToFeed,
  onRequireAuth,
}) => {
  const [toolTab, setToolTab] = useState<'aqi' | 'indoor' | 'travel' | 'impact' | 'education'>('aqi');

  // Indoor Air Quality checklist
  const [checkedIndoor, setCheckedIndoor] = useState<Record<string, boolean>>({
    exhaust: true,
    wetmop: true,
    noincense: true,
  });

  // Travel Green calculator
  const [dailyKm, setDailyKm] = useState(16);
  const [fromMode, setFromMode] = useState<CommuteMode>('petrol_car');
  const [toMode, setToMode] = useState<CommuteMode>('bus_metro');
  const [daysPerWeek, setDaysPerWeek] = useState(5);
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  const indoorScore = useMemo(
    () => INDOOR_CHECKLIST.reduce((acc, item) => acc + (checkedIndoor[item.id] ? item.weight : 0), 0),
    [checkedIndoor]
  );

  const travelImpact = useMemo(
    () => calculateCommuteImpact(dailyKm, fromMode, toMode, daysPerWeek),
    [dailyKm, fromMode, toMode, daysPerWeek]
  );

  const aqiMeta = cityAqi ? classifyAqi(cityAqi.aqi) : null;

  const handleShareCommute = async () => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    await apiRequest('/api/posts', {
      method: 'POST',
      body: JSON.stringify({
        category: 'Sustainable Achievement',
        content: `My Travel Green pledge: switching my ${dailyKm} km daily commute saves ~${travelImpact.weeklyCo2SavedKg} kg CO2/week (${travelImpact.annualCo2SavedKg} kg/year — roughly ${travelImpact.equivalentTreesYear} mature trees’ annual absorption)! #GreenCommute #CleanAirForAll`,
        city: selectedCity,
        showLocation: true,
        aqiSnapshot: cityAqi?.aqi ?? null,
      }),
    });
    setShareMsg('Commute impact shared to the community feed!');
    onSharedToFeed();
  };

  return (
    <div className="space-y-5">
      <header className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-4">
        <div>
          <h1 className="font-serif text-2xl font-semibold text-stone-900">ClearAir Intelligence & Lifestyle Suite</h1>
          <p className="text-sm text-stone-600 mt-1">
            All core ClearAir Saathi environmental tools—connected directly to your city’s live air quality and community feed.
          </p>
        </div>

        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar p-1 bg-stone-100 rounded-lg" role="tablist">
          {(
            [
              { id: 'aqi', label: 'AQI Dashboard', icon: Wind },
              { id: 'indoor', label: 'Indoor Air Quality', icon: Home },
              { id: 'travel', label: 'Travel Green', icon: Bike },
              { id: 'impact', label: 'My Green Impact', icon: Leaf },
              { id: 'education', label: 'Education Hub', icon: BookOpen },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={toolTab === t.id}
                onClick={() => setToolTab(t.id)}
                className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-md text-xs font-semibold whitespace-nowrap shrink-0 transition-colors ${
                  toolTab === t.id ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>
      </header>

      {/* 1. LIVE AQI DASHBOARD */}
      {toolTab === 'aqi' && (
        <section className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-stone-900">City Air Quality Dashboard</h2>
              <p className="text-xs text-stone-500">
                {cityAqi?.sourceLabel || 'Loading reference station data...'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label htmlFor="dashboard-city-select" className="text-xs font-medium text-stone-600">
                City:
              </label>
              <select
                id="dashboard-city-select"
                value={selectedCity}
                onChange={(e) => onSelectCity(e.target.value)}
                className="text-xs font-semibold border border-stone-200 rounded-lg px-3 py-1.5 bg-stone-50"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {cityAqi && aqiMeta && (
            <>
              <div className={`rounded-xl border p-5 flex flex-wrap items-center justify-between gap-4 ${aqiMeta.bgClass} ${aqiMeta.borderClass}`}>
                <div className="space-y-1">
                  <p className="text-xs font-medium text-stone-600">
                    {cityAqi.city}, {cityAqi.state} · Indian NAQI Scale
                  </p>
                  <div className="flex items-baseline gap-3">
                    <span className={`font-mono text-4xl font-bold tabular-nums ${aqiMeta.textClass}`}>
                      {cityAqi.aqi}
                    </span>
                    <span className={`text-sm font-semibold ${aqiMeta.textClass}`}>{cityAqi.category}</span>
                  </div>
                  <p className="text-xs text-stone-700 max-w-xl leading-relaxed">{cityAqi.healthAdvice}</p>
                </div>
                <div className="text-xs space-y-1.5 max-w-xs">
                  <p className="font-semibold text-stone-900">Mask Advice: {cityAqi.maskRecommendation}</p>
                  <p className="text-stone-700">{cityAqi.outdoorGuidance}</p>
                </div>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                {[
                  { label: 'PM2.5', value: cityAqi.pm25, unit: 'µg/m³' },
                  { label: 'PM10', value: cityAqi.pm10, unit: 'µg/m³' },
                  { label: 'NO₂', value: cityAqi.no2, unit: 'µg/m³' },
                  { label: 'Ozone (O₃)', value: cityAqi.o3, unit: 'µg/m³' },
                ].map((metric) => (
                  <div key={metric.label} className="bg-stone-50 border border-stone-200/80 rounded-lg p-3.5">
                    <p className="text-xs text-stone-500">{metric.label}</p>
                    <p className="font-mono text-xl font-semibold text-stone-900 tabular-nums mt-1">
                      {metric.value}{' '}
                      <span className="text-[11px] font-sans font-normal text-stone-500">{metric.unit}</span>
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}

      {/* 2. INDOOR AIR QUALITY */}
      {toolTab === 'indoor' && (
        <section className="bg-white border border-stone-200/90 rounded-xl p-6 grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-base font-semibold text-stone-900">Indoor Air Hygiene Audit</h2>
              <span className="font-mono text-sm font-semibold text-emerald-800 tabular-nums">
                Readiness: {indoorScore}%
              </span>
            </div>
            <p className="text-xs text-stone-600 leading-relaxed">
              Indoor air can hold 2–5× higher particulate spikes during cooking or smog events. Check off the practices active in your home today:
            </p>
            <div className="space-y-2.5">
              {INDOOR_CHECKLIST.map((item) => (
                <label
                  key={item.id}
                  className="flex items-start gap-3 p-3 rounded-lg border border-stone-200/80 hover:bg-stone-50 cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(checkedIndoor[item.id])}
                    onChange={(e) =>
                      setCheckedIndoor((prev) => ({ ...prev, [item.id]: e.target.checked }))
                    }
                    className="mt-0.5 accent-emerald-700"
                  />
                  <span className="text-xs text-stone-800 leading-relaxed">{item.label}</span>
                </label>
              ))}
            </div>
          </div>
          <div className="lg:col-span-5 space-y-3">
            <ResilientImage
              src={PLATFORM_IMAGES.airMonitor}
              alt="Indoor air monitor beside snake plant and open window"
              className="w-full h-64 object-cover rounded-xl border border-stone-200"
            />
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-lg p-3.5 text-xs text-emerald-950 space-y-1">
              <p className="font-semibold">Ventilation Timing for {selectedCity}</p>
              <p className="leading-relaxed">
                {cityAqi && cityAqi.aqi > 200
                  ? 'Outdoor AQI is elevated right now. Keep windows closed during morning/evening rush and run HEPA filtration indoors.'
                  : 'Outdoor air allows short 15-minute afternoon cross-ventilation away from main roadways.'}
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 3. TRAVEL GREEN */}
      {toolTab === 'travel' && (
        <section className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Travel Green Commute Impact Calculator</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Compare standard lifecycle tailpipe emissions when switching everyday trips to metro, e-bus, EV auto, cycling, or walking.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div>
              <label htmlFor="km-input" className="block text-xs font-medium text-stone-700 mb-1">
                Daily Round-Trip (km)
              </label>
              <input
                id="km-input"
                type="number"
                min={1}
                max={200}
                value={dailyKm}
                onChange={(e) => setDailyKm(Number(e.target.value) || 0)}
                className="w-full text-sm font-mono border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="from-mode" className="block text-xs font-medium text-stone-700 mb-1">
                Previous Mode
              </label>
              <select
                id="from-mode"
                value={fromMode}
                onChange={(e) => setFromMode(e.target.value as CommuteMode)}
                className="w-full text-sm border border-stone-200 rounded-lg px-2.5 py-2 bg-stone-50"
              >
                <option value="petrol_car">Solo Petrol Car</option>
                <option value="motorbike">Motorbike / Scooter</option>
                <option value="ev_auto">EV Auto / E-Rickshaw</option>
                <option value="bus_metro">Bus / Metro</option>
              </select>
            </div>
            <div>
              <label htmlFor="to-mode" className="block text-xs font-medium text-stone-700 mb-1">
                Green Switch Mode
              </label>
              <select
                id="to-mode"
                value={toMode}
                onChange={(e) => setToMode(e.target.value as CommuteMode)}
                className="w-full text-sm border border-stone-200 rounded-lg px-2.5 py-2 bg-stone-50"
              >
                <option value="bus_metro">Bus / Metro</option>
                <option value="ev_auto">EV Auto / E-Rickshaw</option>
                <option value="cycle_walk">Cycling / Walking</option>
              </select>
            </div>
            <div>
              <label htmlFor="days-input" className="block text-xs font-medium text-stone-700 mb-1">
                Days / Week
              </label>
              <input
                id="days-input"
                type="number"
                min={1}
                max={7}
                value={daysPerWeek}
                onChange={(e) => setDaysPerWeek(Number(e.target.value) || 1)}
                className="w-full text-sm font-mono border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
              <p className="text-xs text-emerald-900">Weekly CO₂ Avoided</p>
              <p className="font-mono text-2xl font-bold text-emerald-900 tabular-nums mt-1">
                {travelImpact.weeklyCo2SavedKg} kg
              </p>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-4">
              <p className="text-xs text-stone-600">Annual CO₂ Avoided (48 wks)</p>
              <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                {travelImpact.annualCo2SavedKg} kg
              </p>
            </div>
            <div className="bg-stone-50 border border-stone-200 rounded-xl p-4">
              <p className="text-xs text-stone-600">Equivalent Mature Trees / Yr</p>
              <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                {travelImpact.equivalentTreesYear} trees
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3">
            {shareMsg ? (
              <p className="text-xs font-medium text-emerald-800">{shareMsg}</p>
            ) : (
              <p className="text-xs text-stone-500">
                Emission cut: <strong className="font-mono tabular-nums">{travelImpact.percentReduction}%</strong> lower CO₂ per trip.
              </p>
            )}
            <button
              type="button"
              onClick={handleShareCommute}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>Share Pledge to Community Feed</span>
            </button>
          </div>
        </section>
      )}

      {/* 4. MY GREEN IMPACT */}
      {toolTab === 'impact' && (
        <section className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-5">
          <div className="flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-emerald-700" aria-hidden="true" />
            <h2 className="text-base font-semibold text-stone-900">My Green Impact Summary</h2>
          </div>
          {currentUser ? (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4">
                <p className="text-xs text-emerald-900">Green Points</p>
                <p className="font-mono text-2xl font-bold text-emerald-900 tabular-nums mt-1">{currentUser.points}</p>
              </div>
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-600">Badges Earned</p>
                <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                  {currentUser.badges.length}
                </p>
              </div>
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-600">Communities Joined</p>
                <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                  {currentUser.communitiesCount}
                </p>
              </div>
              <div className="bg-stone-50 border border-stone-200 rounded-xl p-4">
                <p className="text-xs text-stone-600">Awareness Posts</p>
                <p className="font-mono text-2xl font-bold text-stone-900 tabular-nums mt-1">
                  {currentUser.postsCount}
                </p>
              </div>
            </div>
          ) : (
            <p className="text-sm text-stone-600">Sign in to track your green impact and badges.</p>
          )}
        </section>
      )}

      {/* 5. EDUCATION HUB */}
      {toolTab === 'education' && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {EDUCATION_GUIDES.map((guide) => (
            <article key={guide.title} className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-2.5">
              <h2 className="font-serif text-lg font-semibold text-stone-900 leading-snug">{guide.title}</h2>
              <p className="text-xs text-stone-600 leading-relaxed">{guide.summary}</p>
              <p className="text-xs font-medium text-emerald-900 bg-emerald-50/70 border border-emerald-200/80 rounded-lg p-3">
                Practical takeaway: {guide.takeaway}
              </p>
            </article>
          ))}
        </section>
      )}
    </div>
  );
};
