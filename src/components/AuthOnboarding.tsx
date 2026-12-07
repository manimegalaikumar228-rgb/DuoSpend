import React, { useState } from 'react';
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  ArrowRight,
  Check,
  Copy,
  Eye,
  EyeOff,
  Lock,
  Mail,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Users,
} from 'lucide-react';
import { auth, googleProvider } from '../lib/firebase';
import { SUPPORTED_CURRENCIES, type CurrencyCode } from '../types/finance';

export const AVATAR_PRESETS = [
  { id: 'sage', label: 'Steel Blue', bg: '#5B88B3', fg: '#FFFFFF' },
  { id: 'blush', label: 'Blush', bg: '#C97B74', fg: '#FFFFFF' },
  { id: 'ochre', label: 'Ochre', bg: '#B88746', fg: '#FFFFFF' },
  { id: 'slate', label: 'Slate', bg: '#4E6774', fg: '#FFFFFF' },
  { id: 'plum', label: 'Plum', bg: '#7A5468', fg: '#FFFFFF' },
  { id: 'forest', label: 'Navy', bg: '#2E4A66', fg: '#FFFFFF' },
];

export function UserAvatar({
  name,
  avatarUrl,
  size = 'md',
}: {
  name: string;
  avatarUrl: string | null | undefined;
  size?: 'sm' | 'md' | 'lg';
}) {
  const sizeClass =
    size === 'sm' ? 'w-8 h-8 text-xs' : size === 'lg' ? 'w-12 h-12 text-base' : 'w-10 h-10 text-sm';
  const initials = (name || 'U')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() || '')
    .join('');

  if (avatarUrl && avatarUrl.startsWith('preset:')) {
    const presetId = avatarUrl.replace('preset:', '');
    const preset = AVATAR_PRESETS.find((p) => p.id === presetId) ?? AVATAR_PRESETS[0];
    return (
      <div
        className={`${sizeClass} rounded-full flex items-center justify-center font-display font-bold shrink-0 select-none`}
        style={{ backgroundColor: preset.bg, color: preset.fg }}
        aria-label={name}
      >
        {initials}
      </div>
    );
  }

  if (avatarUrl && /^https:\/\//.test(avatarUrl)) {
    return (
      <img
        src={avatarUrl}
        alt={name}
        referrerPolicy="no-referrer"
        className={`${sizeClass} rounded-full object-cover shrink-0 border border-[#DEE6EE]`}
      />
    );
  }

  return (
    <div
      className={`${sizeClass} rounded-full bg-[#5B88B3] text-white flex items-center justify-center font-display font-bold shrink-0 select-none`}
      aria-label={name}
    >
      {initials}
    </div>
  );
}

function mapFirebaseAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code || '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Switch to Sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Choose a stronger password with at least 8 characters.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Incorrect email or password. Please check your credentials and try again.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a few minutes before trying again.';
    case 'auth/operation-not-allowed':
      return 'This sign-in method is not enabled in your Firebase project yet. Enable Google or Email/Password in Firebase Console → Authentication → Sign-in method.';
    case 'auth/unauthorized-domain': {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
      return `Google sign-in is blocked because "${host}" is not listed in Firebase Console → Authentication → Settings → Authorized domains.`;
    }
    case 'auth/popup-blocked':
      return 'Your browser blocked the Google sign-in popup. Allow popups for this site and try again, or sign in with email & password.';
    case 'auth/popup-closed-by-user':
    case 'auth/cancelled-popup-request':
      return '';
    default:
      return err instanceof Error ? err.message : 'Unable to complete authentication.';
  }
}

export function SignInScreen() {
  const [authMode, setAuthMode] = useState<'register' | 'login'>('register');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [loading, setLoading] = useState(false);
  const [resetSent, setResetSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [unauthorizedHost, setUnauthorizedHost] = useState<string | null>(null);
  const [copiedHost, setCopiedHost] = useState(false);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    setUnauthorizedHost(null);
    setCopiedHost(false);
    setResetSent(false);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/unauthorized-domain' && typeof window !== 'undefined') {
        setUnauthorizedHost(window.location.hostname);
      }
      const msg = mapFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleCopyUnauthorizedHost = async () => {
    if (!unauthorizedHost || typeof navigator === 'undefined' || !navigator.clipboard) return;
    try {
      await navigator.clipboard.writeText(unauthorizedHost);
      setCopiedHost(true);
      setTimeout(() => setCopiedHost(false), 2000);
    } catch {
      // Clipboard write may be blocked in restricted iframes; user can select text directly
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setUnauthorizedHost(null);
    setResetSent(false);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Please enter a valid email address.');
      return;
    }

    if (authMode === 'register') {
      if (password.length < 8) {
        setError('Password must be at least 8 characters long.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }
    } else if (!password) {
      setError('Please enter your password.');
      return;
    }

    setLoading(true);
    try {
      if (authMode === 'register') {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        const trimmedName = fullName.trim().slice(0, 60);
        if (trimmedName) {
          await updateProfile(cred.user, { displayName: trimmedName });
        }
        await sendEmailVerification(cred.user);
      } else {
        await signInWithEmailAndPassword(auth, trimmedEmail, password);
      }
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      if (msg) setError(msg);
    } finally {
      setLoading(false);
    }
  };

  const handleForgotPassword = async () => {
    setError(null);
    setUnauthorizedHost(null);
    setResetSent(false);
    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setError('Enter your email address above first, then click Forgot password.');
      return;
    }
    setLoading(true);
    try {
      await sendPasswordResetEmail(auth, trimmedEmail);
      setResetSent(true);
    } catch (err) {
      const code = (err as { code?: string })?.code || '';
      if (code === 'auth/user-not-found') {
        // Return neutral confirmation to prevent account email enumeration
        setResetSent(true);
      } else {
        const msg = mapFirebaseAuthError(err);
        if (msg) setError(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7EAE8] flex flex-col">
      <header className="max-w-6xl w-full mx-auto px-6 py-6 flex items-center justify-between gap-8">
        <div className="flex items-center gap-3 whitespace-nowrap shrink-0">
          <img
            src="/assets/aistudio/DuoSpend_Logo_3c8262c2.png"
            alt="DuoSpend"
            className="h-11 w-auto object-contain mix-blend-multiply"
          />
        </div>
        <button
          type="button"
          onClick={() => setAuthMode(authMode === 'login' ? 'register' : 'login')}
          className="min-h-[44px] px-5 py-2.5 rounded-xl bg-white border border-[#DEE6EE] text-[#1B2836] text-sm font-semibold hover:bg-[#EFF4F8] transition-colors whitespace-nowrap shrink-0"
        >
          {authMode === 'login' ? 'Create account' : 'Sign in'}
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-6 lg:py-12 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Editorial overview */}
        <div className="lg:col-span-6 space-y-6">
          <p className="text-sm font-medium text-[#5B88B3]">
            Personal & couples finance, kept calm and clear
          </p>
          <h1 className="text-4xl sm:text-5xl font-bold tracking-tight text-[#1B2836] leading-[1.08] max-w-xl">
            Shared money without giving up personal space.
          </h1>
          <p className="text-base text-[#495E73] leading-relaxed max-w-lg">
            Track your own spending privately in Solo Mode, then link with your partner whenever
            you are ready for custom expense splits, multi-currency FX locking, rollover budgets,
            joint savings goals, and clean monthly statements.
          </p>

          <div className="pt-4 border-t border-[#E6D6D3] grid sm:grid-cols-3 gap-5">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1B2836] mb-1">
                <Lock className="w-4 h-4 text-[#5B88B3]" />
                <span>Private Personal Tab</span>
              </div>
              <p className="text-xs text-[#53697E] leading-relaxed">
                Strictly private unless you explicitly toggle partner visibility.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1B2836] mb-1">
                <Users className="w-4 h-4 text-[#5B88B3]" />
                <span>4 Custom Split Modes</span>
              </div>
              <p className="text-xs text-[#53697E] leading-relaxed">
                50/50, income percentage, exact base amounts, or 100% partner.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1B2836] mb-1">
                <Sparkles className="w-4 h-4 text-[#5B88B3]" />
                <span>AI Statement Inbox</span>
              </div>
              <p className="text-xs text-[#53697E] leading-relaxed">
                Upload PDF or CSV statements and review every line before saving.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 text-xs text-[#53697E]">
            <ShieldCheck className="w-4 h-4 text-[#5B88B3] shrink-0" />
            <span>Immutable read-only archive preserved automatically if a couple disconnects.</span>
          </div>
        </div>

        {/* Interactive Registration & Sign-In Card */}
        <div className="lg:col-span-6">
          <div className="bg-white rounded-3xl border border-[#DEE6EE] p-6 sm:p-8 shadow-sm space-y-5 max-w-md mx-auto lg:ml-auto lg:mr-0">
            <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EFF4F8] rounded-xl">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setError(null);
                  setUnauthorizedHost(null);
                  setResetSent(false);
                }}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  authMode === 'register'
                    ? 'bg-white text-[#1B2836] shadow-xs'
                    : 'text-[#53697E] hover:text-[#1B2836]'
                }`}
              >
                Create account
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('login');
                  setError(null);
                  setUnauthorizedHost(null);
                  setResetSent(false);
                }}
                className={`min-h-[40px] rounded-lg text-sm font-semibold transition-colors whitespace-nowrap ${
                  authMode === 'login'
                    ? 'bg-white text-[#1B2836] shadow-xs'
                    : 'text-[#53697E] hover:text-[#1B2836]'
                }`}
              >
                Sign in
              </button>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-white border border-[#D2DFEB] hover:bg-[#EFF4F8] text-[#1B2836] font-semibold text-sm flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
            >
              <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.74 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.14 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.62-3.64 8.62-8.77 0-.59-.07-1.04-.15-1.27z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="w-full border-t border-[#EFF4F8]" />
              <span className="bg-white px-3 text-xs text-[#687D91] whitespace-nowrap">
                or with email & password
              </span>
              <div className="w-full border-t border-[#EFF4F8]" />
            </div>

            <form onSubmit={handleEmailAuth} className="space-y-4">
              {authMode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-name"
                    className="block text-xs font-medium text-[#53697E] mb-1.5"
                  >
                    First name or display name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    maxLength={60}
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g., Maya"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                  />
                </div>
              )}

              <div>
                <label
                  htmlFor="auth-email"
                  className="block text-xs font-medium text-[#53697E] mb-1.5"
                >
                  Email address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                />
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label htmlFor="auth-password" className="block text-xs font-medium text-[#53697E]">
                    Password
                  </label>
                  {authMode === 'login' && (
                    <button
                      type="button"
                      onClick={handleForgotPassword}
                      disabled={loading}
                      className="text-xs font-medium text-[#3E6891] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={authMode === 'register' ? 8 : 1}
                    autoComplete={authMode === 'register' ? 'new-password' : 'current-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={authMode === 'register' ? 'At least 8 characters' : 'Enter password'}
                    className="w-full min-h-[44px] pl-3.5 pr-11 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-1.5 top-1/2 -translate-y-1/2 min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#687D91] hover:text-[#1B2836]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              {authMode === 'register' && (
                <div>
                  <label
                    htmlFor="auth-confirm"
                    className="block text-xs font-medium text-[#53697E] mb-1.5"
                  >
                    Confirm password
                  </label>
                  <input
                    id="auth-confirm"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={8}
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(e) => setConfirmPassword(e.target.value)}
                    placeholder="Re-enter your password"
                    className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                  />
                </div>
              )}

              {resetSent && (
                <div className="p-3.5 rounded-xl bg-[#EFF4F8] border border-[#C6D8E8] text-xs text-[#3E6891]">
                  Password reset link sent to <strong>{email.trim()}</strong>. Check your inbox.
                </div>
              )}

              {error && (
                <div className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#F2CACA] text-xs text-[#A93838] leading-relaxed space-y-2">
                  <p>{error}</p>
                  {unauthorizedHost && (
                    <div className="flex items-center justify-between gap-2 pt-1">
                      <code className="px-2 py-1 rounded-md bg-white/80 border border-[#F2CACA] text-[11px] font-mono text-[#1B2836] break-all select-all">
                        {unauthorizedHost}
                      </code>
                      <button
                        type="button"
                        onClick={handleCopyUnauthorizedHost}
                        className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-[#F2CACA] text-[#1B2836] font-semibold hover:bg-[#FDF8F8] transition-colors"
                      >
                        {copiedHost ? (
                          <>
                            <Check className="w-3.5 h-3.5 text-[#3E6891]" />
                            <span>Copied</span>
                          </>
                        ) : (
                          <>
                            <Copy className="w-3.5 h-3.5" />
                            <span>Copy</span>
                          </>
                        )}
                      </button>
                    </div>
                  )}
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full min-h-[48px] px-5 py-3 rounded-xl sage-gradient text-white font-semibold text-sm flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60"
              >
                <span>
                  {loading
                    ? authMode === 'register'
                      ? 'Creating account…'
                      : 'Signing in…'
                    : authMode === 'register'
                      ? 'Create account with email'
                      : 'Sign in with email'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </main>
    </div>
  );
}

export function VerifyEmailScreen({
  user,
  onVerified,
}: {
  user: User;
  onVerified: () => void;
}) {
  const [checking, setChecking] = useState(false);
  const [resending, setResending] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleCheckVerified = async () => {
    setChecking(true);
    setError(null);
    setStatusMessage(null);
    try {
      await user.reload();
      await user.getIdToken(true);
      if (auth.currentUser?.emailVerified) {
        onVerified();
      } else {
        setError('Your email is not verified yet. Open the link we sent to your inbox, then click again.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to check verification status.');
    } finally {
      setChecking(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setError(null);
    setStatusMessage(null);
    try {
      await sendEmailVerification(user);
      setStatusMessage(`Fresh verification email sent to ${user.email}.`);
    } catch (err) {
      const msg = mapFirebaseAuthError(err);
      setError(msg || 'Unable to resend verification email right now.');
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7EAE8] flex items-center justify-center p-6">
      <div className="w-full max-w-md bg-white rounded-3xl border border-[#DEE6EE] p-7 sm:p-9 shadow-sm space-y-5">
        <div className="w-12 h-12 rounded-2xl bg-[#EFF4F8] text-[#5B88B3] flex items-center justify-center">
          <Mail className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h1 className="text-2xl font-bold text-[#1B2836]">Verify your email</h1>
          <p className="text-sm text-[#53697E] leading-relaxed">
            We sent a confirmation link to{' '}
            <strong className="text-[#1B2836]">{user.email}</strong>. Click the link in your inbox
            to unlock your DuoSpend workspace.
          </p>
        </div>

        {statusMessage && (
          <div className="p-3.5 rounded-xl bg-[#EFF4F8] border border-[#C6D8E8] text-xs text-[#3E6891]">
            {statusMessage}
          </div>
        )}

        {error && (
          <div className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#F2CACA] text-xs text-[#A93838]">
            {error}
          </div>
        )}

        <div className="space-y-2.5 pt-1">
          <button
            type="button"
            disabled={checking}
            onClick={handleCheckVerified}
            className="w-full min-h-[46px] px-5 py-3 rounded-xl sage-gradient text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-60"
          >
            <RefreshCw className={`w-4 h-4 ${checking ? 'animate-spin' : ''}`} />
            <span>{checking ? 'Checking…' : "I've verified my email"}</span>
          </button>

          <button
            type="button"
            disabled={resending}
            onClick={handleResend}
            className="w-full min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EFF4F8] hover:bg-[#E1EAF2] text-[#3E6891] text-sm font-semibold transition-colors disabled:opacity-60"
          >
            {resending ? 'Sending…' : 'Resend verification email'}
          </button>

          <button
            type="button"
            onClick={() => void signOut(auth)}
            className="w-full min-h-[40px] text-xs font-medium text-[#53697E] hover:text-[#1B2836]"
          >
            Sign out and use a different account
          </button>
        </div>
      </div>
    </div>
  );
}

export function ProfileSetupScreen({
  user,
  onComplete,
}: {
  user: User;
  onComplete: (data: {
    displayName: string;
    avatarUrl: string | null;
    baseCurrency: CurrencyCode;
  }) => Promise<void>;
}) {
  const [displayName, setDisplayName] = useState(
    user.displayName?.split(' ')[0] || user.email?.split('@')[0] || ''
  );
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>('EUR');
  const [selectedAvatar, setSelectedAvatar] = useState<string>(
    user.photoURL ? user.photoURL : 'preset:sage'
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!displayName.trim()) {
      setError('Please enter your display name.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onComplete({
        displayName: displayName.trim(),
        avatarUrl: selectedAvatar,
        baseCurrency,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create profile.');
      setSaving(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F7EAE8] flex items-center justify-center p-6">
      <div className="w-full max-w-lg bg-white rounded-3xl border border-[#DEE6EE] p-7 sm:p-9 shadow-sm">
        <div className="flex items-center justify-between mb-6">
          <img
            src="/assets/aistudio/DuoSpend_Logo_3c8262c2.png"
            alt="DuoSpend"
            className="h-11 w-auto object-contain mix-blend-multiply"
          />
          <span className="text-xs font-medium text-[#687D91]">Step 1 of 1</span>
        </div>

        <h1 className="text-2xl font-bold text-[#1B2836] mb-1.5">Set up your workspace</h1>
        <p className="text-sm text-[#53697E] mb-6">
          You will start in private Solo Mode. You can invite or join your partner anytime with a
          unique couple code.
        </p>

        <form onSubmit={handleSubmit} className="space-y-5">
          <div>
            <label htmlFor="setup-name" className="block text-sm font-medium text-[#1B2836] mb-1.5">
              Display name
            </label>
            <input
              id="setup-name"
              type="text"
              required
              maxLength={60}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="e.g., Maya"
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none transition-colors"
            />
          </div>

          <div>
            <span className="block text-sm font-medium text-[#1B2836] mb-2">Avatar</span>
            <div className="flex flex-wrap items-center gap-3">
              {user.photoURL && (
                <button
                  type="button"
                  onClick={() => setSelectedAvatar(user.photoURL!)}
                  className={`relative rounded-full p-0.5 border-2 transition-colors ${
                    selectedAvatar === user.photoURL ? 'border-[#5B88B3]' : 'border-transparent'
                  }`}
                  aria-label="Use Google profile photo"
                >
                  <UserAvatar name={displayName || 'Me'} avatarUrl={user.photoURL} size="md" />
                  {selectedAvatar === user.photoURL && (
                    <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#5B88B3] text-white flex items-center justify-center">
                      <Check className="w-2.5 h-2.5" />
                    </span>
                  )}
                </button>
              )}
              {AVATAR_PRESETS.map((preset) => {
                const value = `preset:${preset.id}`;
                const active = selectedAvatar === value;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => setSelectedAvatar(value)}
                    className={`relative rounded-full p-0.5 border-2 transition-colors ${
                      active ? 'border-[#1B2836]' : 'border-transparent'
                    }`}
                    aria-label={`${preset.label} avatar`}
                  >
                    <UserAvatar name={displayName || 'Me'} avatarUrl={value} size="md" />
                    {active && (
                      <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#1B2836] text-white flex items-center justify-center">
                        <Check className="w-2.5 h-2.5" />
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <label
              htmlFor="setup-currency"
              className="block text-sm font-medium text-[#1B2836] mb-1.5"
            >
              Primary base currency
            </label>
            <select
              id="setup-currency"
              value={baseCurrency}
              onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none transition-colors"
            >
              {SUPPORTED_CURRENCIES.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.code} ({c.symbol}) — {c.name}
                </option>
              ))}
            </select>
            <p className="text-xs text-[#687D91] mt-1.5">
              Foreign currency expenses automatically convert and lock into this currency.
            </p>
          </div>

          {error && (
            <div className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#F2CACA] text-xs text-[#A93838]">
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={saving}
            className="w-full min-h-[48px] px-6 py-3 rounded-xl sage-gradient text-white text-sm font-semibold flex items-center justify-center gap-2 hover:opacity-95 transition-opacity disabled:opacity-60"
          >
            <span>{saving ? 'Creating workspace…' : 'Start using DuoSpend'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
