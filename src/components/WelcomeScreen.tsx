import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  ArrowLeft,
  X,
  ShieldCheck,
  KeyRound,
  CheckCircle2,
  AlertCircle,
  Lock,
} from 'lucide-react';
import { useApp, type SavedDeviceAccount } from '../contexts/AppContext';
import { apiFetch } from '../lib/api';
import {
  SECURITY_QUESTIONS,
  normalizeEmailInput,
  normalizePhoneInput,
  normalizeSecurityAnswerInput,
} from '../lib/securityQuestions';
import { BrandLogo } from './BrandLogo';
import { Avatar } from './Avatar';
import { LanguageFooter } from './LanguageFooter';

type AuthMode = 'login' | 'signup' | 'forgot-step1' | 'forgot-step2' | 'forgot-step3' | 'forgot-done';
type AvailabilityState = { status: 'idle' | 'checking' | 'available' | 'taken' | 'invalid'; message?: string };

export function WelcomeScreen() {
  const { signUp, logIn, savedLogin, resumeSavedLogin, settings, t, showToast, savedAccounts, removeSavedAccount } = useApp();
  const [mode, setMode] = useState<AuthMode>('login');
  const [selectedSaved, setSelectedSaved] = useState<SavedDeviceAccount | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [showConfirmPass, setShowConfirmPass] = useState(false);

  // Login / Forgot fields
  const [identifier, setIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [requirePasswordNextTime, setRequirePasswordNextTime] = useState(false);

  // Security-question self-service recovery state (no email or admin required)
  const [recoveryId, setRecoveryId] = useState('');
  const [recoveryQuestion, setRecoveryQuestion] = useState('');
  const [recoveryAnswer, setRecoveryAnswer] = useState('');
  const [needsAdminFallback, setNeedsAdminFallback] = useState(false);
  const [resetToken, setResetToken] = useState('');
  const [newResetPassword, setNewResetPassword] = useState('');
  const [confirmResetPassword, setConfirmResetPassword] = useState('');

  // Signup fields
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [gender, setGender] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [securityQuestion, setSecurityQuestion] = useState<string>(SECURITY_QUESTIONS[0]);
  const [securityAnswer, setSecurityAnswer] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Live duplicate checks for username / email / phone
  const [usernameAvail, setUsernameAvail] = useState<AvailabilityState>({ status: 'idle' });
  const [emailAvail, setEmailAvail] = useState<AvailabilityState>({ status: 'idle' });
  const [phoneAvail, setPhoneAvail] = useState<AvailabilityState>({ status: 'idle' });

  const checkFieldAvailability = async (
    field: 'username' | 'email' | 'phone',
    rawValue: string,
    setter: React.Dispatch<React.SetStateAction<AvailabilityState>>
  ) => {
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setter({ status: 'idle' });
      return;
    }
    if (field === 'username' && trimmed.length < 3) {
      setter({ status: 'invalid', message: 'Use at least 3 characters.' });
      return;
    }
    if (field === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizeEmailInput(trimmed))) {
      setter({ status: 'invalid', message: 'Enter a valid email address.' });
      return;
    }
    if (field === 'phone' && normalizePhoneInput(trimmed).replace(/\+/g, '').length < 7) {
      setter({ status: 'invalid', message: 'Enter at least 7 digits.' });
      return;
    }
    setter({ status: 'checking' });
    try {
      const res = await apiFetch<{ available: boolean; message: string }>('/api/auth/check-availability', {
        method: 'POST',
        body: JSON.stringify({ field, value: trimmed }),
      });
      setter({ status: res.available ? 'available' : 'taken', message: res.message });
      if (!res.available) {
        setFieldErrors((prev) => ({ ...prev, [field]: res.message }));
      } else {
        setFieldErrors((prev) => {
          const next = { ...prev };
          delete next[field];
          return next;
        });
      }
    } catch {
      setter({ status: 'idle' });
    }
  };

  // Debounced live duplicate checking on signup
  useEffect(() => {
    if (mode !== 'signup' || !username.trim()) {
      setUsernameAvail({ status: 'idle' });
      return;
    }
    const timer = setTimeout(() => {
      checkFieldAvailability('username', username, setUsernameAvail);
    }, 400);
    return () => clearTimeout(timer);
  }, [username, mode]);

  useEffect(() => {
    if (mode !== 'signup' || !email.trim()) {
      setEmailAvail({ status: 'idle' });
      return;
    }
    const timer = setTimeout(() => {
      checkFieldAvailability('email', email, setEmailAvail);
    }, 450);
    return () => clearTimeout(timer);
  }, [email, mode]);

  useEffect(() => {
    if (mode !== 'signup' || !phone.trim()) {
      setPhoneAvail({ status: 'idle' });
      return;
    }
    const timer = setTimeout(() => {
      checkFieldAvailability('phone', phone, setPhoneAvail);
    }, 450);
    return () => clearTimeout(timer);
  }, [phone, mode]);

  const resetRecoveryState = () => {
    setRecoveryId('');
    setRecoveryQuestion('');
    setRecoveryAnswer('');
    setNeedsAdminFallback(false);
    setResetToken('');
    setNewResetPassword('');
    setConfirmResetPassword('');
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    const targetId = selectedSaved ? selectedSaved.username : identifier.trim();
    if (!targetId || !loginPassword) {
      setError(
        selectedSaved
          ? `Enter the password for @${selectedSaved.username}.`
          : 'Enter your username, email, or phone number and your password.'
      );
      return;
    }
    setBusy(true);
    try {
      await logIn(targetId, loginPassword, {
        rememberMe: !requirePasswordNextTime && rememberMe,
        requirePasswordNextTime,
      });
    } catch (err: any) {
      setError(err?.message || 'Could not sign in.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const nextFieldErrors: Record<string, string> = {};

    const cleanFirst = firstName.trim();
    const cleanLast = lastName.trim();
    const cleanUser = username.trim().toLowerCase();
    const cleanEmail = normalizeEmailInput(email);
    const cleanPhone = normalizePhoneInput(phone);

    if (!cleanFirst) nextFieldErrors.firstName = 'First name is required.';
    if (!cleanLast) nextFieldErrors.lastName = 'Last name is required.';
    if (!/^[a-z0-9_]{3,30}$/.test(cleanUser)) {
      nextFieldErrors.username = 'Use 3–30 letters, numbers, or underscores.';
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      nextFieldErrors.email = 'Please enter a valid email address.';
    }
    if (cleanPhone.replace(/\+/g, '').length < 7) {
      nextFieldErrors.phone = 'Please enter a valid phone number.';
    }
    if (!birthDate) {
      nextFieldErrors.birthDate = 'Date of birth is required.';
    }
    if (password.length < 6) {
      nextFieldErrors.password = 'Password must be at least 6 characters.';
    }
    if (password !== confirmPassword) {
      nextFieldErrors.confirmPassword = 'Passwords do not match.';
    }
    if (!securityQuestion) {
      nextFieldErrors.securityQuestion = 'Please select a security question.';
    }
    if (normalizeSecurityAnswerInput(securityAnswer).length < 2) {
      nextFieldErrors.securityAnswer = 'Security answer must be at least 2 characters.';
    }
    if (usernameAvail.status === 'taken') nextFieldErrors.username = 'This username is already taken.';
    if (emailAvail.status === 'taken') nextFieldErrors.email = 'This email address is already registered.';
    if (phoneAvail.status === 'taken') {
      nextFieldErrors.phone = 'This phone number is already associated with another account.';
    }

    if (Object.keys(nextFieldErrors).length > 0) {
      setFieldErrors(nextFieldErrors);
      setError(Object.values(nextFieldErrors)[0]);
      return;
    }

    setFieldErrors({});
    setBusy(true);
    try {
      await signUp({
        firstName: cleanFirst,
        lastName: cleanLast,
        displayName: `${cleanFirst} ${cleanLast}`.trim(),
        username: cleanUser,
        email: cleanEmail,
        phone: cleanPhone,
        birthDate,
        gender: gender || undefined,
        password,
        confirmPassword,
        securityQuestion,
        securityAnswer: securityAnswer.trim(),
      });
    } catch (err: any) {
      const msg = err?.message || 'Could not create your account.';
      setError(msg);
      if (err?.field) {
        setFieldErrors((prev) => ({ ...prev, [err.field]: msg }));
      }
      // Re-run duplicate hint if backend reported a conflict
      if (/username/i.test(msg)) setUsernameAvail({ status: 'taken', message: msg });
      if (/email/i.test(msg)) setEmailAvail({ status: 'taken', message: msg });
      if (/phone/i.test(msg)) setPhoneAvail({ status: 'taken', message: msg });
    } finally {
      setBusy(false);
    }
  };

  // Recovery Step 1: Look up account & load registered security question (no email or admin required)
  const handleRecoveryLookup = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setNeedsAdminFallback(false);
    const cleanId = identifier.trim();
    if (!cleanId || cleanId.length < 3) {
      setError('Enter your username, email, or phone number.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        recoveryId: string;
        securityQuestion: string;
        message?: string;
      }>('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ identifier: cleanId }),
      });
      setRecoveryId(res.recoveryId);
      setRecoveryQuestion(res.securityQuestion);
      setRecoveryAnswer('');
      setInfo('');
      setMode('forgot-step2');
    } catch (err: any) {
      const msg = err?.message || 'Could not start password recovery right now.';
      setError(msg);
      if (err?.code === 'NO_SECURITY_QUESTION' || /no security question/i.test(msg)) {
        setNeedsAdminFallback(true);
      }
    } finally {
      setBusy(false);
    }
  };

  // Optional fallback only for legacy accounts that never set a security question
  const handleRequestAdminReset = async () => {
    setError('');
    setInfo('');
    const cleanId = identifier.trim();
    if (!cleanId || cleanId.length < 3) {
      setError('Enter your username, email, or phone number first.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/request-admin-reset', {
        method: 'POST',
        body: JSON.stringify({ identifier: cleanId }),
      });
      setInfo(res.message);
      setMode('forgot-done');
    } catch (err: any) {
      setError(err?.message || 'Could not submit reset request.');
    } finally {
      setBusy(false);
    }
  };

  // Recovery Step 2: Verify security question answer
  const handleVerifySecurityAnswer = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    const cleanAns = normalizeSecurityAnswerInput(recoveryAnswer);
    if (cleanAns.length < 2) {
      setError('Enter your answer to the security question.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{
        ok: boolean;
        recoveryId: string;
        resetToken: string;
        message: string;
      }>('/api/auth/verify-security-answer', {
        method: 'POST',
        body: JSON.stringify({
          recoveryId,
          answer: recoveryAnswer.trim(),
        }),
      });
      setResetToken(res.resetToken);
      setNewResetPassword('');
      setConfirmResetPassword('');
      setInfo(res.message);
      setMode('forgot-step3');
    } catch (err: any) {
      setError(err?.message || 'That security answer did not match.');
    } finally {
      setBusy(false);
    }
  };

  // Recovery Step 3: Set new password twice
  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (newResetPassword.length < 6) {
      setError('New password must be at least 6 characters.');
      return;
    }
    if (newResetPassword !== confirmResetPassword) {
      setError('New passwords do not match.');
      return;
    }
    setBusy(true);
    try {
      const res = await apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({
          recoveryId,
          resetToken,
          newPassword: newResetPassword,
          confirmPassword: confirmResetPassword,
        }),
      });
      resetRecoveryState();
      setLoginPassword('');
      setInfo(res.message || 'Password updated! You can now log in with your new password.');
      setMode('forgot-done');
      showToast('Password reset successfully.', 'success');
    } catch (err: any) {
      setError(err?.message || 'Could not reset password.');
    } finally {
      setBusy(false);
    }
  };

  const maxDob = new Date(new Date().setFullYear(new Date().getFullYear() - 13)).toISOString().slice(0, 10);
  const isRecoveryMode = mode.startsWith('forgot-');

  const renderAvailabilityHint = (state: AvailabilityState) => {
    if (state.status === 'idle') return null;
    if (state.status === 'checking') {
      return <span className="text-[11px] text-zinc-400">Checking availability...</span>;
    }
    if (state.status === 'available') {
      return (
        <span className="text-[11px] text-[var(--tc-accent)] flex items-center gap-1">
          <CheckCircle2 className="w-3 h-3 shrink-0" /> {state.message}
        </span>
      );
    }
    return (
      <span className="text-[11px] text-red-400 flex items-center gap-1">
        <AlertCircle className="w-3 h-3 shrink-0" /> {state.message}
      </span>
    );
  };

  const inputClass = (field?: string) =>
    `w-full rounded-xl bg-white/5 border px-3.5 py-2.5 text-xs text-white placeholder:text-zinc-400 focus:outline-none ${
      field && fieldErrors[field]
        ? 'border-red-500/70 focus:border-red-400'
        : 'border-white/15 focus:border-[var(--tc-accent)]'
    }`;

  return (
    <div className="min-h-screen flex flex-col bg-[#080a08] text-white">
      <div className="flex-1 flex flex-col lg:flex-row">
        {/* Left Reference Showcase */}
        <div className="lg:w-[52%] flex flex-col justify-between p-6 sm:p-10 lg:p-14 border-b lg:border-b-0 lg:border-r border-white/10">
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

        {/* Right Clean Auth Form */}
        <div className="lg:w-[48%] flex flex-col justify-center p-6 sm:p-10 lg:p-12 bg-[#10130f]">
          <div className="w-full max-w-md mx-auto space-y-5">
            <div className="flex items-center gap-2.5">
              {mode !== 'login' && (
                <button
                  type="button"
                  onClick={() => {
                    if (mode === 'forgot-step2') {
                      setMode('forgot-step1');
                    } else if (mode === 'forgot-step3') {
                      setMode('forgot-step2');
                    } else {
                      resetRecoveryState();
                      setMode('login');
                    }
                    setError('');
                    setInfo('');
                  }}
                  className="p-1.5 -ml-1.5 rounded-full hover:bg-white/10 text-zinc-300"
                  aria-label="Go back"
                >
                  <ArrowLeft className="w-5 h-5" />
                </button>
              )}
              <h2 className="font-display text-lg sm:text-xl font-bold tracking-tight text-white">
                {mode === 'login'
                  ? `Log into ${settings.appName || 'teenConn'}`
                  : mode === 'signup'
                  ? `Create your ${settings.appName || 'teenConn'} account`
                  : mode === 'forgot-done'
                  ? 'All set!'
                  : 'Recover your password'}
              </h2>
            </div>

            {isRecoveryMode && mode !== 'forgot-done' && (
              <div className="rounded-xl border border-[var(--tc-accent)]/30 bg-[var(--tc-accent-soft)] px-3 py-2 text-[11px] font-semibold text-zinc-200">
                Reset your password directly using your security question — no email or admin approval required.
              </div>
            )}

            {error && (
              <div className="rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 py-2.5 text-xs text-red-300 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}
            {info && (
              <div className="rounded-xl border border-[var(--tc-accent)]/40 bg-[var(--tc-accent-soft)] px-3.5 py-2.5 text-xs text-[var(--tc-accent)] flex items-start gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{info}</span>
              </div>
            )}

            {/* LOGIN */}
            {mode === 'login' && (
              <form onSubmit={handleLogin} className="space-y-3 tc-enter-up">
                {savedLogin && !selectedSaved && (
                  <div className="p-3.5 rounded-2xl bg-[var(--tc-accent-soft)] border border-[var(--tc-accent)]/45 space-y-2.5">
                    <div className="flex items-center gap-2.5">
                      <Avatar name={savedLogin.displayName} photoUrl={savedLogin.photoUrl} size={42} ring />
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-extrabold text-white truncate">{savedLogin.displayName}</div>
                        <div className="text-[11px] text-[var(--tc-accent)] truncate">@{savedLogin.username} · Saved trusted session</div>
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        setError('');
                        setBusy(true);
                        try {
                          await resumeSavedLogin();
                        } catch (err: any) {
                          setError(err?.message || 'Saved login expired. Please sign in with your password.');
                        } finally {
                          setBusy(false);
                        }
                      }}
                      className="w-full rounded-full py-2.5 text-xs font-extrabold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 disabled:opacity-60"
                    >
                      {busy ? 'Resuming...' : `Continue as @${savedLogin.username}`}
                    </button>
                  </div>
                )}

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
                    placeholder="Username, email, or phone number"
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

                <div className="flex flex-col gap-2 pt-1 text-[11px] text-zinc-300">
                  <label className="flex items-center gap-2 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={!requirePasswordNextTime && rememberMe}
                      disabled={requirePasswordNextTime}
                      onChange={(e) => setRememberMe(e.target.checked)}
                      className="rounded accent-[#a3e635] w-3.5 h-3.5"
                    />
                    <span>Keep me signed in on this device</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none text-zinc-400">
                    <input
                      type="checkbox"
                      checked={requirePasswordNextTime}
                      onChange={(e) => {
                        setRequirePasswordNextTime(e.target.checked);
                        if (e.target.checked) setRememberMe(false);
                      }}
                      className="rounded accent-[#a3e635] w-3.5 h-3.5"
                    />
                    <span>Require password next time (session ends on close)</span>
                  </label>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 transition disabled:opacity-60 mt-1"
                >
                  {busy ? 'Signing in...' : t('login', 'Log in')}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    resetRecoveryState();
                    setError('');
                    setInfo('');
                    setMode('forgot-step1');
                  }}
                  className="w-full py-2 text-xs font-semibold text-zinc-300 hover:text-[var(--tc-accent)] transition-colors"
                >
                  Forgot password?
                </button>

                <div className="pt-6 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setFieldErrors({});
                      setError('');
                      setInfo('');
                      setMode('signup');
                    }}
                    className="w-full rounded-full py-2.5 text-sm font-semibold border border-[var(--tc-accent)] text-[var(--tc-accent)] hover:bg-[var(--tc-accent-soft)] transition-colors"
                  >
                    {t('signup', 'Create new account')}
                  </button>
                </div>
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 1: IDENTIFIER LOOKUP */}
            {mode === 'forgot-step1' && (
              <form onSubmit={handleRecoveryLookup} className="space-y-4 tc-enter-up">
                <p className="text-xs text-zinc-400 leading-relaxed">
                  Enter your username, email, or phone number to load your saved security question.
                </p>
                <input
                  type="text"
                  value={identifier}
                  onChange={(e) => {
                    setIdentifier(e.target.value);
                    setNeedsAdminFallback(false);
                  }}
                  placeholder="Username, email, or phone number"
                  className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                  autoComplete="username"
                  required
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 disabled:opacity-60"
                >
                  {busy ? 'Checking account...' : 'Continue to Security Question'}
                </button>
                {needsAdminFallback && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleRequestAdminReset}
                    className="w-full rounded-full py-2.5 text-xs font-semibold border border-white/20 text-zinc-200 hover:bg-white/10 disabled:opacity-60"
                  >
                    Request One-Time Admin Reset Instead
                  </button>
                )}
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 2: SECURITY QUESTION */}
            {mode === 'forgot-step2' && (
              <form onSubmit={handleVerifySecurityAnswer} className="space-y-4 tc-enter-up">
                <div className="rounded-2xl border border-white/10 bg-white/5 p-4 space-y-1.5">
                  <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-[var(--tc-accent)]">
                    <KeyRound className="w-3.5 h-3.5" />
                    Your security question
                  </div>
                  <p className="text-sm font-semibold text-white leading-snug">
                    {recoveryQuestion}
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                    Your answer
                  </label>
                  <input
                    type="text"
                    value={recoveryAnswer}
                    onChange={(e) => setRecoveryAnswer(e.target.value)}
                    placeholder="Type your saved answer"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-3 text-sm text-white placeholder:text-zinc-500 focus:outline-none focus:border-[var(--tc-accent)]"
                    autoFocus
                    required
                  />
                  <p className="text-[11px] text-zinc-500 mt-1.5">
                    Answers are not case-sensitive.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 disabled:opacity-60"
                >
                  {busy ? 'Verifying...' : 'Verify Answer'}
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD — STEP 3: NEW PASSWORD (TWICE) */}
            {mode === 'forgot-step3' && (
              <form onSubmit={handleCompleteReset} className="space-y-3 tc-enter-up">
                <div className="flex items-center gap-2 text-xs text-zinc-300 mb-1">
                  <Lock className="w-4 h-4 text-[var(--tc-accent)]" />
                  Choose a strong new password (at least 6 characters).
                </div>
                <div className="relative">
                  <input
                    type={showPass ? 'text' : 'password'}
                    value={newResetPassword}
                    onChange={(e) => setNewResetPassword(e.target.value)}
                    placeholder="New password"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-3 pr-11 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                    autoComplete="new-password"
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

                <div className="relative">
                  <input
                    type={showConfirmPass ? 'text' : 'password'}
                    value={confirmResetPassword}
                    onChange={(e) => setConfirmResetPassword(e.target.value)}
                    placeholder="Confirm new password"
                    className="w-full rounded-xl bg-white/5 border border-white/15 px-4 py-3 pr-11 text-sm text-white placeholder:text-zinc-400 focus:outline-none focus:border-[var(--tc-accent)]"
                    autoComplete="new-password"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowConfirmPass((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                    aria-label={showConfirmPass ? 'Hide password' : 'Show password'}
                  >
                    {showConfirmPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>

                {confirmResetPassword && newResetPassword !== confirmResetPassword && (
                  <p className="text-[11px] text-red-400">New passwords do not match.</p>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 disabled:opacity-60 mt-1"
                >
                  {busy ? 'Resetting password...' : 'Update Password'}
                </button>
              </form>
            )}

            {/* FORGOT PASSWORD — CONFIRMATION */}
            {mode === 'forgot-done' && (
              <div className="space-y-4 tc-enter-up">
                <div className="rounded-2xl border border-[var(--tc-accent)]/40 bg-[var(--tc-accent-soft)] p-5 text-center space-y-2">
                  <CheckCircle2 className="w-9 h-9 text-[var(--tc-accent)] mx-auto" />
                  <h3 className="font-display font-bold text-base text-white">Done!</h3>
                  <p className="text-xs text-zinc-300 leading-relaxed">
                    {info ||
                      'Your password has been updated. You can now log in with your new password.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setInfo('');
                    setError('');
                    setMode('login');
                  }}
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105"
                >
                  Go to Log in
                </button>
              </div>
            )}

            {/* SIGN UP */}
            {mode === 'signup' && (
              <form onSubmit={handleSignup} className="space-y-2.5 tc-enter-up">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <input
                      type="text"
                      value={firstName}
                      onChange={(e) => {
                        setFirstName(e.target.value);
                        setFieldErrors((p) => ({ ...p, firstName: '' }));
                      }}
                      placeholder="First name *"
                      className={inputClass('firstName')}
                      autoComplete="given-name"
                      required
                    />
                  </div>
                  <div>
                    <input
                      type="text"
                      value={lastName}
                      onChange={(e) => {
                        setLastName(e.target.value);
                        setFieldErrors((p) => ({ ...p, lastName: '' }));
                      }}
                      placeholder="Last name *"
                      className={inputClass('lastName')}
                      autoComplete="family-name"
                      required
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => {
                      setUsername(e.target.value.replace(/[^a-zA-Z0-9_]/g, ''));
                      setFieldErrors((p) => ({ ...p, username: '' }));
                    }}
                    placeholder="Username *"
                    className={inputClass('username')}
                    autoComplete="username"
                    required
                  />
                  {renderAvailabilityHint(usernameAvail)}
                </div>

                <div className="space-y-1">
                  <input
                    type="email"
                    value={email}
                    onChange={(e) => {
                      setEmail(e.target.value);
                      setFieldErrors((p) => ({ ...p, email: '' }));
                    }}
                    placeholder="Email address *"
                    className={inputClass('email')}
                    autoComplete="email"
                    required
                  />
                  {renderAvailabilityHint(emailAvail)}
                </div>

                <div className="space-y-1">
                  <input
                    type="tel"
                    value={phone}
                    onChange={(e) => {
                      setPhone(e.target.value);
                      setFieldErrors((p) => ({ ...p, phone: '' }));
                    }}
                    placeholder="Phone number (e.g. +250788123456) *"
                    className={inputClass('phone')}
                    autoComplete="tel"
                    required
                  />
                  {renderAvailabilityHint(phoneAvail)}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <input
                      type="date"
                      max={maxDob}
                      value={birthDate}
                      onChange={(e) => {
                        setBirthDate(e.target.value);
                        setFieldErrors((p) => ({ ...p, birthDate: '' }));
                      }}
                      className={inputClass('birthDate')}
                      required
                    />
                  </div>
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

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="relative">
                    <input
                      type={showPass ? 'text' : 'password'}
                      value={password}
                      onChange={(e) => {
                        setPassword(e.target.value);
                        setFieldErrors((p) => ({ ...p, password: '' }));
                      }}
                      placeholder="Password (min 6) *"
                      className={`${inputClass('password')} pr-9`}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                      aria-label={showPass ? 'Hide password' : 'Show password'}
                    >
                      {showPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>

                  <div className="relative">
                    <input
                      type={showConfirmPass ? 'text' : 'password'}
                      value={confirmPassword}
                      onChange={(e) => {
                        setConfirmPassword(e.target.value);
                        setFieldErrors((p) => ({ ...p, confirmPassword: '' }));
                      }}
                      placeholder="Confirm password *"
                      className={`${inputClass('confirmPassword')} pr-9`}
                      autoComplete="new-password"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setShowConfirmPass((v) => !v)}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-white"
                      aria-label={showConfirmPass ? 'Hide password' : 'Show password'}
                    >
                      {showConfirmPass ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                  </div>
                </div>
                {confirmPassword && password !== confirmPassword && (
                  <p className="text-[11px] text-red-400">Passwords do not match.</p>
                )}

                <div className="rounded-xl border border-white/10 bg-white/[0.03] p-3 space-y-2 pt-2.5">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-zinc-300">
                    <ShieldCheck className="w-3.5 h-3.5 shrink-0 text-[var(--tc-accent)]" />
                    Self-service password recovery (no email needed)
                  </div>
                  <select
                    value={securityQuestion}
                    onChange={(e) => {
                      setSecurityQuestion(e.target.value);
                      setFieldErrors((p) => ({ ...p, securityQuestion: '' }));
                    }}
                    className="w-full rounded-xl bg-[#181d16] border border-white/15 px-3 py-2 text-xs text-white focus:outline-none focus:border-[var(--tc-accent)]"
                    required
                  >
                    {SECURITY_QUESTIONS.map((q) => (
                      <option key={q} value={q}>
                        {q}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={securityAnswer}
                    onChange={(e) => {
                      setSecurityAnswer(e.target.value);
                      setFieldErrors((p) => ({ ...p, securityAnswer: '' }));
                    }}
                    placeholder="Your secret answer (remember this!) *"
                    className={inputClass('securityAnswer')}
                    required
                  />
                  <p className="text-[10px] text-zinc-400 leading-snug">
                    Stored securely (hashed). Used if you ever forget your password — no admin or email required.
                  </p>
                </div>

                <button
                  type="submit"
                  disabled={
                    busy ||
                    usernameAvail.status === 'taken' ||
                    emailAvail.status === 'taken' ||
                    phoneAvail.status === 'taken'
                  }
                  className="w-full rounded-full py-3 text-sm font-bold bg-[var(--tc-accent)] text-[var(--tc-accent-ink)] hover:brightness-105 transition disabled:opacity-60 mt-1"
                >
                  {busy ? 'Creating account...' : t('signup', 'Create new account')}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setError('');
                    setMode('login');
                  }}
                  className="w-full py-1.5 text-xs font-semibold text-zinc-400 hover:text-[var(--tc-accent)]"
                >
                  Already have an account? Log in
                </button>
              </form>
            )}

            <div className="pt-3 flex justify-center">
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
