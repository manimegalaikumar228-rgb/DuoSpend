import React, { useState } from 'react';
import { signInWithPopup, type User } from 'firebase/auth';
import { ArrowRight, Check, Lock, ShieldCheck, Sparkles, Users } from 'lucide-react';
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

  if (avatarUrl && /^https?:\/\//.test(avatarUrl)) {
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

export function SignInScreen() {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setLoading(true);
    setError(null);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to sign in right now.';
      if (!msg.includes('popup-closed-by-user')) {
        setError(msg);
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
          onClick={handleGoogleSignIn}
          disabled={loading}
          className="min-h-[44px] px-5 py-2.5 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 transition-opacity whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          {loading ? 'Signing in…' : 'Sign in'}
        </button>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 lg:py-14 grid lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        <div className="lg:col-span-7 space-y-6">
          <p className="text-sm font-medium text-[#5B88B3]">
            Personal & couples finance, kept calm and clear
          </p>
          <h1 className="text-4xl sm:text-5xl lg:text-[3.35rem] font-bold tracking-tight text-[#1B2836] leading-[1.08] max-w-2xl">
            Shared money without giving up personal space.
          </h1>
          <p className="text-base sm:text-lg text-[#495E73] leading-relaxed max-w-xl">
            Track your own spending privately in Solo Mode, then link with your partner whenever
            you are ready for custom expense splits, multi-currency FX locking, rollover budgets,
            joint savings goals, and clean monthly statements.
          </p>

          <div className="pt-2 flex flex-col sm:flex-row sm:items-center gap-4">
            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="min-h-[52px] px-7 py-3.5 rounded-2xl sage-gradient text-white font-semibold text-base flex items-center justify-center gap-3 shadow-sm hover:opacity-95 active:scale-[0.99] transition-all whitespace-nowrap disabled:opacity-60"
            >
              <svg className="w-5 h-5 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="currentColor"
                  d="M21.35 11.1h-9.18v2.98h5.27c-.23 1.48-1.74 4.35-5.27 4.35-3.17 0-5.76-2.63-5.76-5.88s2.59-5.88 5.76-5.88c1.81 0 3.02.77 3.71 1.43l2.53-2.44C16.79 4.14 14.69 3.2 12.17 3.2 7.21 3.2 3.2 7.21 3.2 12.17s4.01 8.97 8.97 8.97c5.18 0 8.62-3.64 8.62-8.77 0-.59-.07-1.04-.15-1.27z"
                />
              </svg>
              <span>{loading ? 'Connecting to Google…' : 'Continue with Google'}</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <p className="text-xs text-[#687D91]">
              Free workspace · Private by default · Real-time sync
            </p>
          </div>

          {error && (
            <div className="p-4 rounded-2xl bg-[#FDF2F2] border border-[#F2CACA] text-sm text-[#A93838]">
              {error}
            </div>
          )}

          <div className="pt-6 border-t border-[#E6D6D3] grid sm:grid-cols-3 gap-6">
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1B2836] mb-1">
                <Lock className="w-4 h-4 text-[#5B88B3]" />
                <span>Private Personal Tab</span>
              </div>
              <p className="text-xs text-[#53697E] leading-relaxed">
                Your personal ledger stays strictly private unless you explicitly toggle partner visibility.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1B2836] mb-1">
                <Users className="w-4 h-4 text-[#5B88B3]" />
                <span>4 Custom Split Modes</span>
              </div>
              <p className="text-xs text-[#53697E] leading-relaxed">
                Split 50/50, by income percentage, exact base amounts, or 100% owed by partner.
              </p>
            </div>
            <div>
              <div className="flex items-center gap-2 text-sm font-semibold text-[#1B2836] mb-1">
                <Sparkles className="w-4 h-4 text-[#5B88B3]" />
                <span>AI Statement Inbox</span>
              </div>
              <p className="text-xs text-[#53697E] leading-relaxed">
                Upload PDF or CSV bank statements and review every line item before importing.
              </p>
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <div className="bg-white rounded-3xl border border-[#DEE6EE] p-6 sm:p-8 shadow-sm space-y-6">
            <div className="flex items-center justify-between">
              <img
                src="/assets/aistudio/DuoSpend_Logo_3c8262c2.png"
                alt="DuoSpend illustration"
                className="h-20 w-auto object-contain mix-blend-multiply"
              />
              <div className="text-right">
                <p className="text-xs text-[#687D91]">Example Shared Space</p>
                <p className="text-sm font-semibold text-[#1B2836]">December Overview</p>
              </div>
            </div>

            <div className="rounded-2xl sage-gradient text-white p-5 space-y-3">
              <div className="flex items-center justify-between text-xs text-white/80">
                <span>Monthly Shared Spend</span>
                <span>60 / 40 Default Split</span>
              </div>
              <p className="text-3xl font-bold tabular-nums tracking-tight">€1,842.50</p>
              <div className="pt-2 border-t border-white/15 flex items-center justify-between text-xs">
                <span className="text-white/85">Net Settlement</span>
                <span className="font-semibold tabular-nums">All square · €0.00</span>
              </div>
            </div>

            <div className="space-y-3">
              <div className="flex items-center justify-between py-2.5 border-b border-[#EFF4F8]">
                <div>
                  <p className="text-sm font-semibold text-[#1B2836]">Weekly Market & Produce</p>
                  <p className="text-xs text-[#687D91]">Groceries · 50/50 Split</p>
                </div>
                <p className="text-sm font-semibold tabular-nums text-[#1B2836]">€114.20</p>
              </div>
              <div className="flex items-center justify-between py-2.5 border-b border-[#EFF4F8]">
                <div>
                  <p className="text-sm font-semibold text-[#1B2836]">Lisbon Flight Deposit</p>
                  <p className="text-xs text-[#687D91]">Travel · $420.00 locked @ 0.92</p>
                </div>
                <p className="text-sm font-semibold tabular-nums text-[#1B2836]">€386.40</p>
              </div>
              <div className="flex items-center justify-between pt-1">
                <div>
                  <p className="text-sm font-semibold text-[#1B2836]">Apartment Deposit Goal</p>
                  <p className="text-xs text-[#687D91]">Shared Savings · 74% reached</p>
                </div>
                <p className="text-sm font-semibold tabular-nums text-[#5B88B3]">€7,400 / €10k</p>
              </div>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#53697E] pt-2 border-t border-[#DEE6EE]">
              <ShieldCheck className="w-4 h-4 text-[#5B88B3] shrink-0" />
              <span>Immutable archive preserved if a couple disconnects.</span>
            </div>
          </div>
        </div>
      </main>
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
