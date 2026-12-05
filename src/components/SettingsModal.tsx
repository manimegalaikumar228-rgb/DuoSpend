import React, { useState } from 'react';
import {
  Archive,
  Check,
  Copy,
  Download,
  Eye,
  Link2,
  LogOut,
  RefreshCw,
  ShieldAlert,
  Trash2,
  Unlink,
  X,
} from 'lucide-react';
import {
  SUPPORTED_CURRENCIES,
  type CoupleWorkspace,
  type CurrencyCode,
  type ExpenseItem,
  type SettlementItem,
  type UserProfile,
} from '../types/finance';
import { downloadMonthlyCsv } from '../utils/financeMath';
import { AVATAR_PRESETS, UserAvatar } from './AuthOnboarding';

interface SettingsModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialSection?: 'profile' | 'couple' | 'account';
  profile: UserProfile;
  activeCouple: CoupleWorkspace | null;
  archivedCouples: CoupleWorkspace[];
  sharedExpenses: ExpenseItem[];
  settlements: SettlementItem[];
  onSaveProfile: (data: {
    displayName: string;
    avatarUrl: string | null;
    baseCurrency: CurrencyCode;
  }) => Promise<void>;
  onJoinCouple: (code: string) => Promise<void>;
  onRegenerateCode: () => Promise<void>;
  onUpdateCoupleSettings: (data: {
    defaultSplitRatio: { partner1: number; partner2: number };
    baseCurrency: CurrencyCode;
  }) => Promise<void>;
  onToggleSharePersonal: (enabled: boolean) => Promise<void>;
  onDisconnectCouple: () => Promise<void>;
  onInspectArchive: (couple: CoupleWorkspace) => void;
  onSignOut: () => Promise<void>;
  onDeleteAccount: () => Promise<void>;
}

export function SettingsModal({
  isOpen,
  onClose,
  initialSection = 'couple',
  profile,
  activeCouple,
  archivedCouples,
  sharedExpenses,
  settlements,
  onSaveProfile,
  onJoinCouple,
  onRegenerateCode,
  onUpdateCoupleSettings,
  onToggleSharePersonal,
  onDisconnectCouple,
  onInspectArchive,
  onSignOut,
  onDeleteAccount,
}: SettingsModalProps) {
  const [section, setSection] = useState<'profile' | 'couple' | 'account'>(initialSection);
  const [displayName, setDisplayName] = useState(profile.displayName);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(profile.avatarUrl);
  const [baseCurrency, setBaseCurrency] = useState<CurrencyCode>(profile.baseCurrency);

  const [partnerCodeInput, setPartnerCodeInput] = useState('');
  const [copied, setCopied] = useState(false);

  const [coupleP1Ratio, setCoupleP1Ratio] = useState<number>(
    activeCouple?.defaultSplitRatio.partner1 ?? 50
  );
  const [coupleCurrency, setCoupleCurrency] = useState<CurrencyCode>(
    activeCouple?.baseCurrency ?? profile.baseCurrency
  );

  const [confirmDisconnect, setConfirmDisconnect] = useState(false);
  const [confirmDeleteAccount, setConfirmDeleteAccount] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  React.useEffect(() => {
    if (!isOpen) return;
    setSection(initialSection);
    setDisplayName(profile.displayName);
    setAvatarUrl(profile.avatarUrl);
    setBaseCurrency(profile.baseCurrency);
    setCoupleP1Ratio(activeCouple?.defaultSplitRatio.partner1 ?? 50);
    setCoupleCurrency(activeCouple?.baseCurrency ?? profile.baseCurrency);
    setConfirmDisconnect(false);
    setConfirmDeleteAccount(false);
    setMessage(null);
    setError(null);
  }, [isOpen, initialSection, profile, activeCouple]);

  if (!isOpen) return null;

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(profile.coupleCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setMessage(`Your couple code: ${profile.coupleCode}`);
    }
  };

  const runAction = async (fn: () => Promise<void>, successMsg?: string) => {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      await fn();
      if (successMsg) setMessage(successMsg);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action failed.');
    } finally {
      setBusy(false);
    }
  };

  const partnerName = activeCouple
    ? activeCouple.partner1Uid === profile.uid
      ? activeCouple.partner2Name
      : activeCouple.partner1Name
    : null;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="settings-title"
    >
      <div className="w-full sm:max-w-2xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] max-h-[92vh] flex flex-col overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#EFF4F8] flex items-center justify-between">
          <h2 id="settings-title" className="text-lg font-bold text-[#1B2836]">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
            aria-label="Close settings"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Section Tabs */}
        <div className="px-6 pt-4">
          <div className="grid grid-cols-3 gap-1.5 p-1 bg-[#EFF4F8] rounded-xl">
            {(
              [
                { key: 'couple', label: 'Couple & connections' },
                { key: 'profile', label: 'Profile' },
                { key: 'account', label: 'Account' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => {
                  setSection(tab.key);
                  setError(null);
                  setMessage(null);
                }}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors truncate ${
                  section === tab.key
                    ? 'bg-white text-[#1B2836] shadow-xs'
                    : 'text-[#53697E] hover:text-[#1B2836]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {message && (
            <div className="p-3.5 rounded-2xl bg-[#EFF4F8] border border-[#C6D8E8] text-xs font-medium text-[#3E6891]">
              {message}
            </div>
          )}
          {error && (
            <div className="p-3.5 rounded-2xl bg-[#FDF2F2] border border-[#F2CACA] text-xs font-medium text-[#A93838]">
              {error}
            </div>
          )}

          {/* COUPLE & CONNECTIONS */}
          {section === 'couple' && (
            <div className="space-y-6">
              {!activeCouple ? (
                <>
                  {/* Share your code */}
                  <div className="p-5 rounded-2xl bg-[#EFF4F8]/75 border border-[#DEE6EE] space-y-3">
                    <div>
                      <h3 className="text-sm font-bold text-[#1B2836]">Your unique couple code</h3>
                      <p className="text-xs text-[#53697E] mt-0.5">
                        Share this code with your partner so they can link directly to your workspace.
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <code className="flex-1 px-4 py-3 rounded-xl bg-white border border-[#D2DFEB] font-mono text-base font-semibold tracking-wider text-[#1B2836] select-all">
                        {profile.coupleCode}
                      </code>
                      <button
                        type="button"
                        onClick={() => void copyCode()}
                        className="min-h-[46px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                        {copied ? 'Copied' : 'Copy'}
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        void runAction(onRegenerateCode, 'Generated a fresh couple invite code.')
                      }
                      className="text-xs font-medium text-[#5B88B3] hover:underline inline-flex items-center gap-1"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      Generate new code
                    </button>
                  </div>

                  {/* Join partner code */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAction(async () => {
                        await onJoinCouple(partnerCodeInput);
                        setPartnerCodeInput('');
                        onClose();
                      });
                    }}
                    className="p-5 rounded-2xl border border-[#DEE6EE] space-y-3"
                  >
                    <div>
                      <h3 className="text-sm font-bold text-[#1B2836]">Join a partner's code</h3>
                      <p className="text-xs text-[#53697E] mt-0.5">
                        All of your existing personal expenses, budgets, and savings goals stay
                        completely intact and private.
                      </p>
                    </div>
                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        value={partnerCodeInput}
                        onChange={(e) => setPartnerCodeInput(e.target.value.toUpperCase())}
                        placeholder="Enter 12-character code"
                        maxLength={24}
                        className="flex-1 min-h-[46px] px-4 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] font-mono text-sm uppercase tracking-wider text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                      />
                      <button
                        type="submit"
                        disabled={busy || partnerCodeInput.trim().length < 8}
                        className="min-h-[46px] px-5 py-2.5 rounded-xl sage-gradient text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
                      >
                        <Link2 className="w-4 h-4" />
                        Link Partner
                      </button>
                    </div>
                  </form>
                </>
              ) : (
                <>
                  {/* Active Couple Info */}
                  <div className="p-5 rounded-2xl bg-[#EFF4F8]/75 border border-[#DEE6EE] flex items-center justify-between gap-4">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex -space-x-2">
                        <UserAvatar
                          name={activeCouple.partner1Name}
                          avatarUrl={activeCouple.partner1Avatar}
                          size="md"
                        />
                        <UserAvatar
                          name={activeCouple.partner2Name}
                          avatarUrl={activeCouple.partner2Avatar}
                          size="md"
                        />
                      </div>
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-[#1B2836] truncate">
                          {activeCouple.partner1Name} & {activeCouple.partner2Name}
                        </p>
                        <p className="text-xs text-[#53697E]">
                          Connected workspace · Base currency {activeCouple.baseCurrency}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Personal Tab Privacy Toggle */}
                  <div className="p-5 rounded-2xl border border-[#DEE6EE] flex items-start justify-between gap-4">
                    <div>
                      <h3 className="text-sm font-bold text-[#1B2836]">
                        Allow {partnerName} to view my Personal tab
                      </h3>
                      <p className="text-xs text-[#53697E] mt-1 leading-relaxed">
                        Private by default. When turned on, {partnerName} gets read-only visibility
                        into your personal expenses, personal budgets, and personal savings goals.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={profile.sharePersonalTabWithPartner}
                      disabled={busy}
                      onClick={() =>
                        void runAction(
                          () => onToggleSharePersonal(!profile.sharePersonalTabWithPartner),
                          !profile.sharePersonalTabWithPartner
                            ? `${partnerName} can now view your Personal tab (read-only).`
                            : 'Your Personal tab is now strictly private again.'
                        )
                      }
                      className={`relative w-12 h-7 rounded-full transition-colors shrink-0 mt-0.5 ${
                        profile.sharePersonalTabWithPartner ? 'bg-[#5B88B3]' : 'bg-[#C5D2DF]'
                      }`}
                    >
                      <span
                        className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
                          profile.sharePersonalTabWithPartner ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Shared Defaults */}
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      void runAction(
                        () =>
                          onUpdateCoupleSettings({
                            defaultSplitRatio: {
                              partner1: coupleP1Ratio,
                              partner2: 100 - coupleP1Ratio,
                            },
                            baseCurrency: coupleCurrency,
                          }),
                        'Couple workspace defaults updated.'
                      );
                    }}
                    className="p-5 rounded-2xl border border-[#DEE6EE] space-y-4"
                  >
                    <h3 className="text-sm font-bold text-[#1B2836]">Shared workspace defaults</h3>

                    <div>
                      <div className="flex items-center justify-between text-xs font-medium text-[#1B2836] mb-2">
                        <span>
                          {activeCouple.partner1Name}: {coupleP1Ratio}%
                        </span>
                        <span>
                          {activeCouple.partner2Name}: {100 - coupleP1Ratio}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={coupleP1Ratio}
                        onChange={(e) => setCoupleP1Ratio(Number(e.target.value))}
                        className="w-full accent-[#5B88B3]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                        Shared base currency
                      </label>
                      <select
                        value={coupleCurrency}
                        onChange={(e) => setCoupleCurrency(e.target.value as CurrencyCode)}
                        className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836]"
                      >
                        {SUPPORTED_CURRENCIES.map((c) => (
                          <option key={c.code} value={c.code}>
                            {c.code} ({c.symbol}) — {c.name}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex justify-end">
                      <button
                        type="submit"
                        disabled={busy}
                        className="min-h-[40px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold hover:opacity-95"
                      >
                        Save workspace defaults
                      </button>
                    </div>
                  </form>

                  {/* Disconnect Couple */}
                  <div className="p-5 rounded-2xl border border-[#F2CACA] bg-[#FDF2F2]/40 space-y-3">
                    <div className="flex items-start gap-2.5">
                      <Unlink className="w-4 h-4 text-[#A93838] mt-0.5 shrink-0" />
                      <div>
                        <h3 className="text-sm font-bold text-[#7F2323]">Disconnect Couple</h3>
                        <p className="text-xs text-[#7F2323]/80 mt-0.5 leading-relaxed">
                          Moves this couple workspace into a permanent Read-Only Archive. Neither
                          partner can add, edit, or delete historical shared records, and both
                          retain permanent read-only access and CSV exports.
                        </p>
                      </div>
                    </div>

                    {!confirmDisconnect ? (
                      <button
                        type="button"
                        onClick={() => setConfirmDisconnect(true)}
                        className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E5A7A7] bg-white text-xs font-semibold text-[#A93838] hover:bg-[#FDF2F2]"
                      >
                        Disconnect Couple
                      </button>
                    ) : (
                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() =>
                            void runAction(async () => {
                              await onDisconnectCouple();
                              setConfirmDisconnect(false);
                              onClose();
                            })
                          }
                          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#C84B4B] text-white text-xs font-semibold hover:opacity-95"
                        >
                          Confirm archive & disconnect
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDisconnect(false)}
                          className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-[#53697E]"
                        >
                          Cancel
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}

              {/* Archived Couples */}
              {archivedCouples.length > 0 && (
                <div className="space-y-3 pt-2 border-t border-[#EFF4F8]">
                  <div className="flex items-center gap-2">
                    <Archive className="w-4 h-4 text-[#53697E]" />
                    <h3 className="text-sm font-bold text-[#1B2836]">Archived Couple Spaces</h3>
                  </div>
                  <div className="divide-y divide-[#EFF4F8] rounded-2xl border border-[#DEE6EE] px-4">
                    {archivedCouples.map((arch) => (
                      <div
                        key={arch.id}
                        className="py-3.5 flex flex-wrap items-center justify-between gap-3"
                      >
                        <div>
                          <p className="text-sm font-semibold text-[#1B2836]">
                            {arch.partner1Name} & {arch.partner2Name}
                          </p>
                          <p className="text-xs text-[#687D91]">
                            Read-only archive · {arch.baseCurrency}
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onInspectArchive(arch);
                              onClose();
                            }}
                            className="min-h-[36px] px-3 py-1.5 rounded-xl bg-[#EFF4F8] text-xs font-semibold text-[#3E6891] hover:bg-[#E1EAF2] inline-flex items-center gap-1.5"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            View archive
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              downloadMonthlyCsv({
                                couple: arch,
                                monthKey: 'ALL',
                                expenses: sharedExpenses,
                                settlements,
                              })
                            }
                            className="min-h-[36px] px-3 py-1.5 rounded-xl border border-[#D2DFEB] text-xs font-medium text-[#495E73] hover:bg-[#EFF4F8] inline-flex items-center gap-1.5"
                          >
                            <Download className="w-3.5 h-3.5" />
                            Export CSV
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* PROFILE */}
          {section === 'profile' && (
            <form
              onSubmit={(e) => {
                e.preventDefault();
                void runAction(
                  () =>
                    onSaveProfile({
                      displayName,
                      avatarUrl,
                      baseCurrency,
                    }),
                  'Profile updated.'
                );
              }}
              className="space-y-5"
            >
              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                  Display name
                </label>
                <input
                  type="text"
                  required
                  maxLength={60}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#53697E] mb-2">Avatar color</span>
                <div className="flex flex-wrap items-center gap-3">
                  {AVATAR_PRESETS.map((preset) => {
                    const val = `preset:${preset.id}`;
                    const selected = avatarUrl === val;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => setAvatarUrl(val)}
                        className={`p-0.5 rounded-full border-2 ${
                          selected ? 'border-[#1B2836]' : 'border-transparent'
                        }`}
                        aria-label={preset.label}
                      >
                        <UserAvatar name={displayName || profile.displayName} avatarUrl={val} />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                  Personal base currency
                </label>
                <select
                  value={baseCurrency}
                  onChange={(e) => setBaseCurrency(e.target.value as CurrencyCode)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836]"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol}) — {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={busy}
                  className="min-h-[44px] px-5 py-2 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60"
                >
                  {busy ? 'Saving…' : 'Save profile'}
                </button>
              </div>
            </form>
          )}

          {/* ACCOUNT */}
          {section === 'account' && (
            <div className="space-y-5">
              <div className="p-5 rounded-2xl bg-[#EFF4F8]/60 border border-[#DEE6EE] flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-[#1B2836]">{profile.displayName}</p>
                  <p className="text-xs text-[#53697E]">{profile.email}</p>
                </div>
                <button
                  type="button"
                  onClick={() => void runAction(onSignOut)}
                  className="min-h-[42px] px-4 py-2 rounded-xl bg-white border border-[#D2DFEB] text-xs font-semibold text-[#1B2836] hover:bg-[#EFF4F8] inline-flex items-center gap-1.5"
                >
                  <LogOut className="w-4 h-4" />
                  Sign out
                </button>
              </div>

              <div className="p-5 rounded-2xl border border-[#F2CACA] bg-[#FDF2F2]/40 space-y-3">
                <div className="flex items-start gap-2.5">
                  <ShieldAlert className="w-4 h-4 text-[#A93838] mt-0.5 shrink-0" />
                  <div>
                    <h3 className="text-sm font-bold text-[#7F2323]">Delete Account</h3>
                    <p className="text-xs text-[#7F2323]/80 mt-0.5 leading-relaxed">
                      Permanently deletes your personal expenses, personal budgets, personal savings
                      goals, profile record, and authentication account. Any active couple space is
                      archived first so shared records remain intact for your partner.
                    </p>
                  </div>
                </div>

                {!confirmDeleteAccount ? (
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteAccount(true)}
                    className="min-h-[40px] px-4 py-2 rounded-xl border border-[#E5A7A7] bg-white text-xs font-semibold text-[#A93838] hover:bg-[#FDF2F2] inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    Delete my account
                  </button>
                ) : (
                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void runAction(onDeleteAccount)}
                      className="min-h-[40px] px-4 py-2 rounded-xl bg-[#C84B4B] text-white text-xs font-semibold hover:opacity-95"
                    >
                      Permanently delete account
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteAccount(false)}
                      className="min-h-[40px] px-3 py-2 rounded-xl text-xs font-medium text-[#53697E]"
                    >
                      Cancel
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
