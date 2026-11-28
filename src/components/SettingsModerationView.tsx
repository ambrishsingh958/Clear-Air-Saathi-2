import React, { useEffect, useState } from 'react';
import { Lock, Shield, ShieldAlert, UserCheck, LogOut } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import { UserProfile } from '../types';

interface SettingsModerationViewProps {
  currentUser: UserProfile | null;
  onAuthChanged: (user: UserProfile | null) => void;
  onDataRefresh: () => void;
}

export const SettingsModerationView: React.FC<SettingsModerationViewProps> = ({
  currentUser,
  onAuthChanged,
  onDataRefresh,
}) => {
  const [authMode, setAuthMode] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [email, setEmail] = useState('');
  const [city, setCity] = useState('Delhi');
  const [authMsg, setAuthMsg] = useState<string | null>(null);
  const [authErr, setAuthErr] = useState<string | null>(null);

  const [blocks, setBlocks] = useState<{ blocked_id: string; mode: string; username: string; display_name: string }[]>(
    []
  );

  // Admin moderation state
  const [adminStatus, setAdminStatus] = useState<{
    isAdmin: boolean;
    adminConfigured: boolean;
    usingEnvPasscode: boolean;
  }>({ isAdmin: false, adminConfigured: false, usingEnvPasscode: false });
  const [adminPasscode, setAdminPasscode] = useState('');
  const [adminErr, setAdminErr] = useState<string | null>(null);
  const [adminMsg, setAdminMsg] = useState<string | null>(null);
  const [modReports, setModReports] = useState<Array<Record<string, unknown>>>([]);
  const [pollutionQueue, setPollutionQueue] = useState<Array<Record<string, unknown>>>([]);

  const loadSafetyAndAdmin = async () => {
    const status = await apiRequest<{ isAdmin: boolean; adminConfigured: boolean; usingEnvPasscode: boolean }>(
      '/api/admin/status'
    );
    setAdminStatus(status);
    if (currentUser) {
      const bRes = await apiRequest<{
        blocks: { blocked_id: string; mode: string; username: string; display_name: string }[];
      }>('/api/safety/blocks');
      setBlocks(bRes.blocks);
    }
    if (status.isAdmin) {
      const mRes = await apiRequest<{
        reports: Array<Record<string, unknown>>;
        pollutionReports: Array<Record<string, unknown>>;
      }>('/api/admin/moderation');
      setModReports(mRes.reports);
      setPollutionQueue(mRes.pollutionReports);
    }
  };

  useEffect(() => {
    loadSafetyAndAdmin();
  }, [currentUser?.id, currentUser?.role]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    setAuthMsg(null);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ identifier, password }),
      });
      setAuthToken(res.token);
      onAuthChanged(res.user);
      setPassword('');
      setAuthMsg(`Signed in as @${res.user.username}.`);
      onDataRefresh();
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Sign-in failed.');
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr(null);
    setAuthMsg(null);
    try {
      const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({ username, displayName, email, password, city }),
      });
      setAuthToken(res.token);
      onAuthChanged(res.user);
      setPassword('');
      setAuthMsg(`Account @${res.user.username} created and signed in!`);
      onDataRefresh();
    } catch (err) {
      setAuthErr(err instanceof Error ? err.message : 'Registration failed.');
    }
  };

  const handleLogout = async () => {
    try {
      await apiRequest('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setAuthToken(null);
    onAuthChanged(null);
    setAuthMsg('You have been signed out.');
    onDataRefresh();
  };

  const handleSwitchDemo = async () => {
    const res = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/demo-session', {
      method: 'POST',
    });
    setAuthToken(res.token);
    onAuthChanged(res.user);
    setAuthMsg(`Signed into demo member account @${res.user.username}.`);
    onDataRefresh();
  };

  const handleUnblock = async (targetId: string) => {
    await apiRequest(`/api/safety/block/${targetId}`, { method: 'DELETE' });
    loadSafetyAndAdmin();
    onDataRefresh();
  };

  const handleAdminSetupOrUnlock = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminErr(null);
    setAdminMsg(null);
    try {
      const endpoint = adminStatus.adminConfigured ? '/api/admin/unlock' : '/api/admin/claim';
      const res = await apiRequest<{ user: UserProfile }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ passcode: adminPasscode }),
      });
      setAdminPasscode('');
      onAuthChanged(res.user);
      setAdminMsg('Admin moderation access granted for this account.');
      loadSafetyAndAdmin();
    } catch (err) {
      setAdminErr(err instanceof Error ? err.message : 'Admin authentication failed.');
    }
  };

  const handleModerationAction = async (reportId: string, status: string, hideTarget: boolean) => {
    await apiRequest(`/api/admin/moderation/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, hideTarget }),
    });
    loadSafetyAndAdmin();
    onDataRefresh();
  };

  const handlePollutionStatus = async (reportId: string, status: string) => {
    await apiRequest(`/api/admin/pollution-reports/${reportId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    });
    loadSafetyAndAdmin();
    onDataRefresh();
  };

  return (
    <div className="space-y-6">
      <header className="bg-white border border-stone-200/90 rounded-xl p-6">
        <h1 className="font-serif text-2xl font-semibold text-stone-900">Settings, Account & Safety</h1>
        <p className="text-sm text-stone-600 mt-1">
          Manage your persistent ClearAir Saathi account, privacy blocks/mutes, community standards, and moderation tools.
        </p>
      </header>

      {/* Account Authentication Card */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <UserCheck className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-stone-900">Account Session</h2>
          </div>
          {currentUser && (
            <button
              type="button"
              onClick={handleLogout}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          )}
        </div>

        {currentUser && (
          <p className="text-xs text-stone-600 bg-emerald-50/60 border border-emerald-200 rounded-lg px-3.5 py-2.5">
            Signed in as <strong>{currentUser.displayName}</strong> (@{currentUser.username}) · Role:{' '}
            <strong>{currentUser.role}</strong> · City: {currentUser.city}
          </p>
        )}

        <div className="flex items-center gap-1 p-1 bg-stone-100 rounded-lg w-fit">
          <button
            type="button"
            onClick={() => setAuthMode('login')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              authMode === 'login' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600'
            }`}
          >
            Sign In
          </button>
          <button
            type="button"
            onClick={() => setAuthMode('register')}
            className={`px-3 py-1.5 rounded-md text-xs font-semibold ${
              authMode === 'register' ? 'bg-white text-emerald-900 shadow-xs' : 'text-stone-600'
            }`}
          >
            Create Persistent Account
          </button>
        </div>

        {authMode === 'login' ? (
          <form onSubmit={handleLogin} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label htmlFor="login-id" className="block text-xs font-medium text-stone-700 mb-1">
                Username or Email
              </label>
              <input
                id="login-id"
                type="text"
                required
                value={identifier}
                onChange={(e) => setIdentifier(e.target.value)}
                placeholder="e.g. rohan_lucknowgreen"
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="login-pass" className="block text-xs font-medium text-stone-700 mb-1">
                Password
              </label>
              <input
                id="login-pass"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div className="flex items-center gap-2">
              <button
                type="submit"
                className="flex-1 px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900"
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={handleSwitchDemo}
                className="px-3 py-2 rounded-lg border border-stone-200 text-xs font-medium text-stone-700 hover:bg-stone-50 whitespace-nowrap"
              >
                Demo Member
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleRegister} className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="reg-username" className="block text-xs font-medium text-stone-700 mb-1">
                Username
              </label>
              <input
                id="reg-username"
                type="text"
                required
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="cleanair_arjun"
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="reg-name" className="block text-xs font-medium text-stone-700 mb-1">
                Display Name
              </label>
              <input
                id="reg-name"
                type="text"
                required
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                placeholder="Arjun Singh"
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="reg-email" className="block text-xs font-medium text-stone-700 mb-1">
                Email
              </label>
              <input
                id="reg-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@example.com"
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="reg-pass" className="block text-xs font-medium text-stone-700 mb-1">
                Password (min 6 chars)
              </label>
              <input
                id="reg-pass"
                type="password"
                required
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2"
              />
            </div>
            <div>
              <label htmlFor="reg-city" className="block text-xs font-medium text-stone-700 mb-1">
                City
              </label>
              <select
                id="reg-city"
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full text-sm border border-stone-200 rounded-lg px-3 py-2 bg-stone-50"
              >
                {['Delhi', 'Lucknow', 'Mumbai', 'Bengaluru', 'Pune', 'Kolkata', 'Chennai', 'Hyderabad', 'Jaipur', 'Ahmedabad'].map(
                  (c) => (
                    <option key={c} value={c}>
                      {c}
                    </option>
                  )
                )}
              </select>
            </div>
            <div className="flex items-end">
              <button
                type="submit"
                className="w-full px-4 py-2 rounded-lg bg-emerald-800 text-white text-xs font-semibold hover:bg-emerald-900"
              >
                Create Account
              </button>
            </div>
          </form>
        )}

        {authErr && <p role="alert" className="text-xs text-red-700">{authErr}</p>}
        {authMsg && <p className="text-xs text-emerald-800">{authMsg}</p>}
      </section>

      {/* Muted & Blocked Users + Community Guidelines */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <section className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-emerald-700" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-stone-900">Muted & Blocked Accounts</h2>
          </div>
          {blocks.length === 0 ? (
            <p className="text-xs text-stone-500">You have not muted or blocked any accounts.</p>
          ) : (
            <div className="space-y-2">
              {blocks.map((b) => (
                <div key={b.blocked_id} className="flex items-center justify-between text-xs p-2.5 bg-stone-50 rounded-lg">
                  <span>
                    <strong>{b.display_name}</strong> (@{b.username}) · {b.mode}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleUnblock(b.blocked_id)}
                    className="text-emerald-800 font-semibold hover:underline"
                  >
                    Remove
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="bg-white border border-stone-200/90 rounded-xl p-5 space-y-2.5">
          <h2 className="text-sm font-semibold text-stone-900">ClearAir Saathi Community Guidelines</h2>
          <ul className="space-y-1.5 text-xs text-stone-600 list-disc pl-4 leading-relaxed">
            <li>Never publish fake pollution emergencies or impersonate official health agencies.</li>
            <li>Keep citizen pollution observations respectful and limited to general neighborhoods—protect privacy.</li>
            <li>Avoid unverified medical cure claims; cite trusted sources when sharing health advice.</li>
            <li>Label AI-assisted drafts honestly and verify local facts before publishing.</li>
          </ul>
        </section>
      </div>

      {/* Admin Moderation Dashboard */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-4">
        <div className="flex items-center gap-2">
          <ShieldAlert className="w-4 h-4 text-emerald-700" aria-hidden="true" />
          <h2 className="text-sm font-semibold text-stone-900">Admin Moderation Dashboard</h2>
        </div>

        {!adminStatus.isAdmin ? (
          <form onSubmit={handleAdminSetupOrUnlock} className="space-y-3 max-w-md">
            <p className="text-xs text-stone-600 leading-relaxed">
              {adminStatus.adminConfigured
                ? 'Enter the server-configured admin moderation passcode to review community reports and pollution status queues.'
                : 'First-run Admin Setup: Set an admin moderation passcode (min 8 chars) to claim moderator permissions for this workspace.'}
            </p>
            <div className="flex items-center gap-2">
              <div className="relative flex-1">
                <Lock className="w-3.5 h-3.5 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
                <input
                  type="password"
                  required
                  minLength={6}
                  value={adminPasscode}
                  onChange={(e) => setAdminPasscode(e.target.value)}
                  placeholder={adminStatus.adminConfigured ? 'Admin passcode' : 'Create admin passcode (8+ chars)'}
                  aria-label="Admin moderation passcode"
                  className="w-full pl-8 pr-3 py-2 text-xs border border-stone-200 rounded-lg"
                />
              </div>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-stone-900 text-white text-xs font-semibold hover:bg-stone-800 whitespace-nowrap"
              >
                {adminStatus.adminConfigured ? 'Unlock Admin' : 'Claim Admin Setup'}
              </button>
            </div>
            {adminErr && <p className="text-xs text-red-700">{adminErr}</p>}
            {adminMsg && <p className="text-xs text-emerald-800">{adminMsg}</p>}
          </form>
        ) : (
          <div className="space-y-5">
            <div className="space-y-2">
              <h3 className="text-xs font-semibold text-stone-800">Flagged Content Queue ({modReports.length})</h3>
              {modReports.length === 0 ? (
                <p className="text-xs text-stone-500">No open safety reports.</p>
              ) : (
                <div className="space-y-2">
                  {modReports.map((r) => (
                    <div
                      key={String(r.id)}
                      className="p-3 rounded-lg bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <p className="font-semibold text-stone-900">
                          {String(r.target_type)} ({String(r.target_id)}) · Status: {String(r.status)}
                        </p>
                        <p className="text-stone-600">
                          Reason: {String(r.reason)} · Reported by @{String(r.reporter_username)}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleModerationAction(String(r.id), 'Action Taken', true)}
                          className="px-2.5 py-1 rounded bg-red-700 text-white font-medium"
                        >
                          Hide Content
                        </button>
                        <button
                          type="button"
                          onClick={() => handleModerationAction(String(r.id), 'Dismissed', false)}
                          className="px-2.5 py-1 rounded border border-stone-300 text-stone-700 font-medium"
                        >
                          Dismiss
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="space-y-2 pt-3 border-t border-stone-100">
              <h3 className="text-xs font-semibold text-stone-800">
                Pollution Observation Status Review ({pollutionQueue.length})
              </h3>
              <div className="space-y-2">
                {pollutionQueue.slice(0, 6).map((pr) => (
                  <div
                    key={String(pr.id)}
                    className="p-3 rounded-lg bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="font-semibold text-stone-900">
                        {String(pr.category)} · {String(pr.general_area)}, {String(pr.city)}
                      </p>
                      <p className="text-stone-600 truncate">{String(pr.description)}</p>
                    </div>
                    <select
                      value={String(pr.status)}
                      onChange={(e) => handlePollutionStatus(String(pr.id), e.target.value)}
                      aria-label={`Update status for report ${String(pr.id)}`}
                      className="text-xs bg-white border border-stone-200 rounded px-2 py-1"
                    >
                      <option value="Submitted">Submitted</option>
                      <option value="Under Review">Under Review</option>
                      <option value="Resolved">Resolved</option>
                    </select>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
