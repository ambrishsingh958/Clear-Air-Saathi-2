import React, { useRef, useState } from 'react';
import { AlertTriangle, ArrowUp, Image as ImageIcon, ShieldCheck, X } from 'lucide-react';
import { apiRequest, uploadImageFile } from '../lib/api';
import { formatRelativeTime } from '../lib/domain';
import { PollutionReportItem, UserProfile } from '../types';
import { ResilientImage } from './MediaPrimitives';

const REPORT_CATEGORIES = [
  'Visible Smoke',
  'Garbage Burning',
  'Construction Dust',
  'Traffic Pollution',
  'Industrial Emissions',
  'Other Pollution Concern',
];

const CITIES = ['Delhi', 'Lucknow', 'Mumbai', 'Bengaluru', 'Pune', 'Kolkata', 'Chennai', 'Hyderabad', 'Jaipur', 'Ahmedabad'];

interface PollutionReportViewProps {
  reports: PollutionReportItem[];
  disclaimer: string;
  currentUser: UserProfile | null;
  onReportsChanged: () => void;
  onRequireAuth: () => void;
}

export const PollutionReportView: React.FC<PollutionReportViewProps> = ({
  reports,
  disclaimer,
  currentUser,
  onReportsChanged,
  onRequireAuth,
}) => {
  const [category, setCategory] = useState(REPORT_CATEGORIES[0]);
  const [city, setCity] = useState(currentUser?.city || 'Delhi');
  const [generalArea, setGeneralArea] = useState('');
  const [description, setDescription] = useState('');
  const [imageUrl, setImageUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [filterCity, setFilterCity] = useState('All Cities');
  const [filterStatus, setFilterStatus] = useState('All');
  const fileRef = useRef<HTMLInputElement | null>(null);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setUploading(true);
    try {
      const url = await uploadImageFile(file);
      setImageUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    setError(null);
    setSuccess(null);
    setSubmitting(true);
    try {
      await apiRequest('/api/pollution-reports', {
        method: 'POST',
        body: JSON.stringify({
          category,
          city,
          generalArea,
          description,
          imageUrl,
        }),
      });
      setGeneralArea('');
      setDescription('');
      setImageUrl(null);
      setSuccess('Your anonymous observation has been submitted for community visibility and review.');
      onReportsChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit report.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpvote = async (reportId: string) => {
    if (!currentUser) {
      onRequireAuth();
      return;
    }
    await apiRequest(`/api/pollution-reports/${reportId}/upvote`, { method: 'POST' });
    onReportsChanged();
  };

  const visibleReports = reports.filter((r) => {
    if (filterCity !== 'All Cities' && r.city !== filterCity) return false;
    if (filterStatus !== 'All' && r.status !== filterStatus) return false;
    return true;
  });

  const statusTextStyle = (status: PollutionReportItem['status']) => {
    if (status === 'Resolved') return 'text-emerald-800 font-semibold';
    if (status === 'Under Review') return 'text-amber-800 font-semibold';
    return 'text-stone-700 font-semibold';
  };

  return (
    <div className="space-y-6">
      <header className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-3">
        <h1 className="font-serif text-2xl font-semibold text-stone-900">Report Local Pollution</h1>
        <p className="text-sm text-stone-600 leading-relaxed max-w-2xl">
          Voluntarily document visible smoke, open waste burning, construction dust, or heavy idling in your neighborhood so local communities can track recurring hotspots.
        </p>

        {/* Mandatory Unverified Observation & Privacy Disclaimer */}
        <div className="bg-amber-50/80 border border-amber-200 rounded-lg p-3.5 flex items-start gap-2.5 text-xs text-amber-950">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" aria-hidden="true" />
          <p className="leading-relaxed">
            <strong>Important Notice:</strong> {disclaimer}
          </p>
        </div>
      </header>

      {/* Voluntary Citizen Report Form */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-stone-900">Submit an Observation</h2>
          <span className="inline-flex items-center gap-1 text-xs text-emerald-800">
            <ShieldCheck className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Identity & exact address kept private</span>
          </span>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="report-category" className="block text-xs font-medium text-stone-700 mb-1">
                Category
              </label>
              <select
                id="report-category"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 bg-stone-50"
              >
                {REPORT_CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="report-city" className="block text-xs font-medium text-stone-700 mb-1">
                City
              </label>
              <select
                id="report-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 bg-stone-50"
              >
                {CITIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="report-area" className="block text-xs font-medium text-stone-700 mb-1">
                General Locality (No exact address)
              </label>
              <input
                id="report-area"
                type="text"
                required
                value={generalArea}
                onChange={(e) => setGeneralArea(e.target.value)}
                placeholder="e.g. Sector 12 Market Perimeter"
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
          </div>

          <div>
            <label htmlFor="report-desc" className="block text-xs font-medium text-stone-700 mb-1">
              Observation Description
            </label>
            <textarea
              id="report-desc"
              rows={3}
              required
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Describe what you observed, approximate time of day, and visible source (avoid naming private individuals)..."
              className="w-full text-sm border border-stone-200 rounded-lg p-3"
            />
          </div>

          {imageUrl && (
            <div className="relative rounded-lg overflow-hidden border border-stone-200 max-w-sm">
              <img src={imageUrl} alt="Uploaded photo evidence" className="w-full h-40 object-cover" />
              <button
                type="button"
                onClick={() => setImageUrl(null)}
                aria-label="Remove evidence photo"
                className="absolute top-2 right-2 p-1 rounded-full bg-black/75 text-white"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {error && <p role="alert" className="text-xs text-red-700">{error}</p>}
          {success && <p className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2">{success}</p>}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div>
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
                className="inline-flex items-center gap-1.5 text-xs font-medium px-3 py-2 rounded-lg border border-stone-200 hover:bg-stone-50"
              >
                <ImageIcon className="w-4 h-4 text-emerald-700" />
                <span>{uploading ? 'Uploading photo...' : 'Attach Photo Evidence (Optional)'}</span>
              </button>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900 disabled:opacity-50"
            >
              {submitting ? 'Submitting...' : 'Submit Anonymous Observation'}
            </button>
          </div>
        </form>
      </section>

      {/* Community Reports List */}
      <section className="space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-stone-900">
            Community Observations ({visibleReports.length})
          </h2>
          <div className="flex items-center gap-2">
            <select
              value={filterCity}
              onChange={(e) => setFilterCity(e.target.value)}
              aria-label="Filter reports by city"
              className="text-xs bg-white border border-stone-200 rounded-lg px-2.5 py-1.5"
            >
              <option value="All Cities">All Cities</option>
              {CITIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
            <select
              value={filterStatus}
              onChange={(e) => setFilterStatus(e.target.value)}
              aria-label="Filter reports by status"
              className="text-xs bg-white border border-stone-200 rounded-lg px-2.5 py-1.5"
            >
              <option value="All">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Under Review">Under Review</option>
              <option value="Resolved">Resolved</option>
            </select>
          </div>
        </div>

        <div className="space-y-3.5">
          {visibleReports.map((rep) => (
            <article
              key={rep.id}
              className="bg-white border border-stone-200/90 rounded-xl p-5 flex items-start gap-4"
            >
              <button
                type="button"
                onClick={() => handleUpvote(rep.id)}
                aria-label={`Upvote report about ${rep.category} in ${rep.city}`}
                className={`flex flex-col items-center justify-center px-3 py-2 rounded-lg border text-xs font-semibold shrink-0 transition-colors ${
                  rep.upvotedByMe
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-stone-50 border-stone-200 text-stone-700 hover:bg-stone-100'
                }`}
              >
                <ArrowUp className="w-4 h-4" />
                <span className="tabular-nums mt-0.5">{rep.upvotesCount}</span>
              </button>

              <div className="flex-1 min-w-0 space-y-2">
                <div className="flex flex-wrap items-center gap-x-2 text-xs text-stone-500">
                  <span className="font-semibold text-stone-900">{rep.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    {rep.generalArea}, {rep.city}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span className={statusTextStyle(rep.status)}>Status: {rep.status}</span>
                  <span aria-hidden="true">·</span>
                  <time dateTime={rep.createdAt}>{formatRelativeTime(rep.createdAt)}</time>
                </div>

                <p className="text-sm text-stone-700 leading-relaxed">{rep.description}</p>

                {rep.imageUrl && (
                  <ResilientImage
                    src={rep.imageUrl}
                    alt={`Citizen observation photo for ${rep.category}`}
                    className="w-full max-h-60 object-cover rounded-lg border border-stone-200"
                  />
                )}

                <p className="text-[11px] text-stone-400">
                  {rep.reporterLabel} · Unverified community observation (not an official AQI measurement)
                </p>
              </div>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
};
