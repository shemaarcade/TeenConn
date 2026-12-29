import React, { useState } from 'react';
import { Eye, EyeOff, ArrowLeft, X } from 'lucide-react';
import { useApp, type SavedDeviceAccount } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import { BrandLogo } from './BrandLogo';
import { Avatar } from './Avatar';
import { LanguageFooter } from './LanguageFooter';

export function WelcomeScreen() {
  const { signUp, logIn, settings, t, showToast, savedAccounts, removeSavedAccount } = useApp();
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [selectedSaved, setSelectedSaved] = useState<SavedDeviceAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Login / Forgot fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Signup fields
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [contactInput, setContactInput] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [password, setPassword] = useState('');
  const [gender, setGender] = useState('');
  const [broadLocation, setBroadLocation] = useState('');
  const [bio, setBio] = useState('');

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const targetId = selectedSaved ? selectedSaved.username : identifier.trim();
    if (!targetId || !loginPassword) {
      setError(
        selectedSaved
          ? `Enter the password for @${selectedSaved.username}.`
          : 'Enter your mobile number, username, or email and your password.'
      );
      return;
    }
    setBusy(true);
    try {
      await logIn(targetId, loginPassword);
    } catch (err: any) {
      setError(err?.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    if (!identifier.trim()) {
      setError('Enter your username, email, or phone number.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ message: string }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: identifier.trim() }),
      });
      setInfo(res.message);
      showToast('Recovery request noted.', 'success');
    } catch (err: any) {
      setError(err?.message || 'Could not process request.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!displayName.trim() || !username.trim() || !contactInput.trim() || !birthDate || !password) {
      setError('Please fill in all required account fields.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    const isEmail = contactInput.includes('@');
    const cleanPhone = contactInput.replace(/[^\d+]/g, '');
    if (!isEmail && cleanPhone.length < 7) {
      setError('Enter a valid email address or phone number.');
      return;
    }

    setBusy(true);
    try {
      await signUp({
        displayName: displayName.trim(),
        username: username.trim().toLowerCase(),
        email: isEmail ? contactInput.trim().toLowerCase() : undefined,
        phone: !isEmail ? contactInput.trim() : undefined,
        birthDate,
        password,
        gender: gender || undefined,
        broadLocation: broadLocation.trim() || undefined,
        bio: bio.trim() || undefined,
      });
    } catch (err: any) {
      setError(err?.message || 'Could not create your account.');
    } finally {
      setBusy(false);
    }
  };

  const maxDob = new Date(new Date().setFullYear(new Date().getFullYear() - 13)).toISOString().slice(0, 10);

  return (
    <div className="min-h-screen flex flex-col bg-[#080a08] text-white">
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Left Reference Showcase (matching image_79c59acd layout with image_f47ca590 photo!) */}
        <div className="lg:w-[56%] flex flex-col justify-between p-6 sm:p-10 lg:p-14 border-b lg:border-b-0 lg:border-r border-white/10">
          <div className="flex items-center justify-between tc-enter-up">
            <BrandLogo size={38} showWordmark={false} appName={settings.appName || 'teenConn'} logoUrl={settings.logoUrl} />
            <span className="text-[11px] font-bold uppercase tracking-widest text-[var(--tc-accent)]">
              Official Lime Edition
            </span>
          </div>

          <div className="my-8 lg:my-0 flex flex-col items-center text-center max-w-2xl mx-auto tc-enter-up">
            <h1 className="font-display text-3xl sm:text-5xl font-semibold leading-[1.12] tracking-tight text-white">
              See everyday moments from your{' '}
              <span className="text-[var(--tc-accent)] font-extrabold">close friends</span>.
            </h1>

            <div className="mt-8 w-full max-w-xl rounded-3xl overflow-hidden border border-white/10 shadow-[0_24px_80px_rgba(163,230,53,0.12)] bg-black tc-enter-scale">
              <img
                src="/assets/aistudio/image_f47ca590.png"
                alt="teenConn moments preview"
                className="w-full h-auto max-h-[380px] object-cover transition-transform duration-700 hover:scale-[1.03]"
              />
            </div>
          </div>

          <div className="hidden lg:block text-xs text-zinc-500 text-center">
            {settings.appName || 'teenConn'} · Ages 13+ community
          </div>
        </div>

        {/* Right Clean Auth Form (matching image_79c59acd right column!) */}
        <div className="lg:w-[44%] flex flex-col justify-center p-6 sm:p-10 lg:p-14 bg-[#10130f]">
          <div className="w-full max-w-sm mx-auto space-y-5">
            <div className="flex items-center gap-2.5">
              {mode !== 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setInfo('');
                  }}
                  className="p-1.5 -ml-1.5 rounded-full hover:bg-white/10 text-zinc-300"
                  aria-label="Back to login"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-white">
                {mode === 'login'
                  ? `Log into ${settings.appName || 'teenConn'}`
                  : mode === 'signup'
                  ? `Join ${settings.appName || 'teenConn'}`
                  : 'Recover your password'}
              </h2>
            </div>

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300">
                {error}
              </div>
            )}
            {info && (
              <div className="rounded-xl border border-[var(--tc-accent)]/40 bg-[var(--tc-accent-soft)] px-3.5 py-2.5 text-xs text-[var(--tc-accent)]">
                {info}
              </div>
            )}

            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-3 tc-enter-up">
                {/* Saved Accounts on this device — pick account, then enter password only */}
                {savedAccounts.length > 0 && !selectedSaved && (
                  <div className="space-y-2 pb-2 border-b border-white/10">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                      Saved on this device
                    </div>
                    <div className="space-y-1.5 max-h-40 overflow-y-auto">
                      {savedAccounts.map((acc) => (
                        <div
                          key={acc.uid}
                          className="flex items-center justify-between gap-2 p-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 transition-colors"
                        >
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedSaved(acc);
                              setLoginPassword('');
                              setError('');
                            }}
                            className="flex items-center gap-2.5 flex-1 min-w-0 text-left"
                          >
                            <Avatar name={acc.displayName} photoUrl={acc.photoUrl} size={36} ring />
                            <div className="min-w-0">
                              <div className="text-xs font-bold text-white truncate">{acc.displayName}</div>
                              <div className="text-[11px] text-zinc-400 truncate">@{acc.username} · Tap to sign in</div>
                            </div>
                          </button>
                          <button
                            type="button"
                            onClick={() => removeSavedAccount(acc.uid)}
                            className="p-1.5 rounded-lg text-zinc-500 hover:text-red-400"
                            title="Remove saved account"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {selectedSaved ? (
                  <div className="p-3 rounded-2xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/40 flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <Avatar name={selectedSaved.displayName} photoUrl={selectedSaved.photoUrl} size={40} ring />
                      <div className="min-w-0">
                        <div className="text-xs font-extrabold text-white truncate">{selectedSaved.displayName}</div>
                        <div className="text-[11px] text-[var(--tc-accent)] truncate">@{selectedSaved.username}</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedSaved(null);
                        setLoginPassword('');
                      }}
                      className="text-[11px] font-bold text-zinc-300 hover:text-white underline shrink-0"
                    >
                      Switch
                    </button>
                  </div>
                ) : (
                  <input
                    type="text"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    placeholder="Mobile number, username or email"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                    autoComplete="username"
                    required
                  />
                )}

                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-3 pr-11 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                    autoComplete="current-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 transition disabled:opacity-60 mt-1"
                >
                  {busy ? 'Logging in...' : t('login', 'Log in')}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setMode('forgot');
                    setError('');
                    setInfo('');
                  }}
                  className="w-full py-2 text-xs font-semibold text-zinc-300 hover:text-[var(--tc-accent)] transition-colors"
                >
                  Forgot password?
                </button>

                <div className="pt-6 border-t border-white/10 space-y-3">
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setError('');
                    }}
                    className="w-full rounded-full py-2.5 text-sm font-semibold border border-[var(--tc-accent)] text-[var(--tc-accent)] hover:bg-[var(--tc-accent-soft)] transition-colors"
                  >
                    {t('signup', 'Create new account')}
                  </button>
                </div>
              </form>
            )}

            {mode === 'forgot' && (
              <form onSubmit={handleForgot} className="space-y-3">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Enter your mobile number, username, or email to request account recovery.
                </p>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="Mobile number, username or email"
                  className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105"
                >
                  {busy ? 'Sending...' : 'Request recovery'}
                </button>
              </form>
            )}

            {mode === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-2.5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={displayName}
                    onChange={(e) => setDisplayName(e.target.value)}
                    placeholder="Nickname *"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                    required
                  />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''))}
                    placeholder="Username *"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                    required
                  />
                </div>

                <input
                  type="text"
                  value={contactInput}
                  onChange={(e) => setContactInput(e.target.value)}
                  placeholder="Email or phone number *"
                  className="w-full rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                  required
                />

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="date"
                    max={maxDob}
                    value={birthDate}
                    onChange={(e) => setBirthDate(e.target.value)}
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-xs text-white focus:outline-none focus:border-[var(--tc-accent)]"
                    required
                  />
                  <select
                    value={gender}
                    onChange={(e) => setGender(e.target.value)}
                    className="w-full rounded-xl bg-[#181d16] border border-white/15 px-3 py-2.5 text-xs text-white focus:outline-none focus:border-[var(--tc-accent)]"
                  >
                    <option value="">Gender (optional)</option>
                    <option value="female">Female</option>
                    <option value="male">Male</option>
                    <option value="non-binary">Non-binary</option>
                    <option value="other">Other</option>
                  </select>
                </div>

                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Password (min 6 chars) *"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 pr-10 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((v) => !v)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    aria-label={showPass ? 'Hide password' : 'Show password'}
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <input
                    type="text"
                    value={broadLocation}
                    onChange={(e) => setBroadLocation(e.target.value)}
                    placeholder="City / Region (optional)"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                  />
                  <input
                    type="text"
                    value={bio}
                    onChange={(e) => setBio(e.target.value)}
                    placeholder="Short bio (optional)"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                  />
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 transition disabled:opacity-60 mt-2"
                >
                  {busy ? 'Creating account...' : t('signup', 'Create new account')}
                </button>
              </form>
            )}

            <div className="pt-4 flex justify-center">
              <span className="font-display font-bold text-sm text-zinc-500 flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-[var(--tc-accent)]" />
                {settings.appName || 'teenConn'}
              </span>
            </div>
          </div>
        </div>
      </div>

      <LanguageFooter compact />
    </div>
  );
}
