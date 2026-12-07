import React, { useEffect, useMemo, useState } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  AlertTriangle,
  Calendar,
  Eye,
  Home,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Scale,
  Settings,
  Upload,
  User as UserIcon,
} from 'lucide-react';
import { auth } from './lib/firebase';
import {
  createBudget,
  createExpense,
  createSavingsGoal,
  createSettlement,
  createUserProfile,
  deleteAccountCascade,
  deleteBudget,
  deleteExpense,
  deleteSavingsGoal,
  deleteSettlement,
  disconnectCouple,
  importStagedExpenses,
  joinCoupleByCode,
  logGoalContribution,
  regenerateCoupleCode,
  subscribePartnerPersonalBudgets,
  subscribePartnerPersonalExpenses,
  subscribePartnerPersonalGoals,
  subscribePersonalBudgets,
  subscribePersonalExpenses,
  subscribePersonalGoals,
  subscribeSettlements,
  subscribeSharedBudgets,
  subscribeSharedExpenses,
  subscribeSharedGoals,
  subscribeUserCouples,
  subscribeUserProfile,
  syncUserCoupleState,
  toggleSharePersonalTab,
  updateBudget,
  updateCoupleSettings,
  updateExpense,
  updateSavingsGoal,
  updateUserProfile,
} from './services/firestoreService';
import type {
  BudgetItem,
  CoupleWorkspace,
  CurrencyCode,
  ExpenseItem,
  ExpenseScope,
  RolloverMode,
  SavingsGoalItem,
  SettlementItem,
  SplitType,
  StagedStatementItem,
  UserProfile,
} from './types/finance';
import {
  calculateCoupleBalance,
  formatCurrency,
  formatMonthLabel,
  getCurrentMonthKey,
  roundMoney,
} from './utils/financeMath';
import { ArchivedCoupleModal } from './components/ArchivedCoupleModal';
import {
  ProfileSetupScreen,
  SignInScreen,
  UserAvatar,
  VerifyEmailScreen,
} from './components/AuthOnboarding';
import { BudgetsSection } from './components/BudgetsSection';
import { ErrorBoundary } from './components/ErrorBoundary';
import { ExpenseList } from './components/ExpenseList';
import { ExpenseModal } from './components/ExpenseModal';
import { SavingsGoalsSection } from './components/SavingsGoalsSection';
import { SettingsModal } from './components/SettingsModal';
import { SettleTab } from './components/SettleTab';
import { StatementInboxModal } from './components/StatementInboxModal';

type NavTab = 'shared' | 'personal' | 'settle';

interface WorkspaceErrorState {
  title: string;
  message: string;
  detail: string;
}

function formatFirestoreListenerError(err: Error): WorkspaceErrorState {
  let rawMessage = err.message || 'Unable to connect to Firestore.';
  let detail = '';
  try {
    const parsed = JSON.parse(err.message) as {
      error?: string;
      operationType?: string;
      path?: string;
    };
    if (parsed?.error) {
      rawMessage = parsed.error;
      detail = `${parsed.operationType ?? 'read'} on ${parsed.path ?? 'database'}`;
    }
  } catch {
    // Plain error message
  }

  const lower = rawMessage.toLowerCase();
  if (lower.includes('permission') || lower.includes('insufficient')) {
    return {
      title: 'Firestore access blocked',
      message:
        'Your Firebase project denied access to your profile. Publish the updated firestore.rules to your Firebase project (run `npm run firebase:deploy:firestore` or paste firestore.rules in Firebase Console → Firestore → Rules), then click Retry.',
      detail: detail ? `${detail} — ${rawMessage}` : rawMessage,
    };
  }
  if (lower.includes('index') || lower.includes('failed-precondition')) {
    return {
      title: 'Firestore index required',
      message:
        'A required Firestore composite index is missing or still building. Run `npm run firebase:deploy:firestore` to publish firestore.indexes.json, wait a minute, then click Retry.',
      detail: detail ? `${detail} — ${rawMessage}` : rawMessage,
    };
  }
  return {
    title: 'Unable to load your workspace',
    message:
      'Could not reach Cloud Firestore. Confirm Cloud Firestore is enabled in your Firebase project and that VITE_FIREBASE_PROJECT_ID and VITE_FIREBASE_DATABASE_ID match your database.',
    detail: detail ? `${detail} — ${rawMessage}` : rawMessage,
  };
}

function DuoSpendApp() {
  const [authReady, setAuthReady] = useState(false);
  const [authUser, setAuthUser] = useState<User | null>(null);
  const [emailVerified, setEmailVerified] = useState(false);
  const [profileReady, setProfileReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [firestoreError, setFirestoreError] = useState<WorkspaceErrorState | null>(null);
  const [loadingSlow, setLoadingSlow] = useState(false);
  const [retryNonce, setRetryNonce] = useState(0);

  const [couples, setCouples] = useState<CoupleWorkspace[]>([]);
  const [personalExpenses, setPersonalExpenses] = useState<ExpenseItem[]>([]);
  const [sharedExpenses, setSharedExpenses] = useState<ExpenseItem[]>([]);
  const [partnerPersonalExpenses, setPartnerPersonalExpenses] = useState<ExpenseItem[]>([]);

  const [personalBudgets, setPersonalBudgets] = useState<BudgetItem[]>([]);
  const [sharedBudgets, setSharedBudgets] = useState<BudgetItem[]>([]);
  const [partnerPersonalBudgets, setPartnerPersonalBudgets] = useState<BudgetItem[]>([]);

  const [personalGoals, setPersonalGoals] = useState<SavingsGoalItem[]>([]);
  const [sharedGoals, setSharedGoals] = useState<SavingsGoalItem[]>([]);
  const [partnerPersonalGoals, setPartnerPersonalGoals] = useState<SavingsGoalItem[]>([]);

  const [settlements, setSettlements] = useState<SettlementItem[]>([]);

  // UI Navigation & Modal State
  const [activeTab, setActiveTab] = useState<NavTab>('personal');
  const [selectedMonth, setSelectedMonth] = useState<string>(getCurrentMonthKey());
  const [personalLedgerView, setPersonalLedgerView] = useState<'mine' | 'partner'>('mine');
  const [includeSharedShareInPersonal, setIncludeSharedShareInPersonal] = useState(true);

  const [expenseModalOpen, setExpenseModalOpen] = useState(false);
  const [expenseDefaultScope, setExpenseDefaultScope] = useState<ExpenseScope>('personal');
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);

  const [statementInboxOpen, setStatementInboxOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsInitialSection, setSettingsInitialSection] = useState<
    'profile' | 'couple' | 'account'
  >('couple');
  const [inspectingArchive, setInspectingArchive] = useState<CoupleWorkspace | null>(null);

  // 1. Firebase Auth Listener
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (user) => {
      setAuthUser(user);
      setEmailVerified(Boolean(user?.emailVerified));
      setAuthReady(true);
      if (!user) {
        setProfile(null);
        setProfileReady(false);
        setFirestoreError(null);
        setLoadingSlow(false);
        setCouples([]);
        setPersonalExpenses([]);
        setSharedExpenses([]);
        setPartnerPersonalExpenses([]);
        setPersonalBudgets([]);
        setSharedBudgets([]);
        setPartnerPersonalBudgets([]);
        setPersonalGoals([]);
        setSharedGoals([]);
        setPartnerPersonalGoals([]);
        setSettlements([]);
      }
    });
    return unsub;
  }, []);

  // 2a. Subscribe to User Profile first once authenticated and email-verified
  useEffect(() => {
    if (!authUser || !emailVerified) return;
    setProfileReady(false);
    setFirestoreError(null);
    setLoadingSlow(false);

    const slowTimer = window.setTimeout(() => {
      setLoadingSlow(true);
    }, 10000);

    const unsub = subscribeUserProfile(
      authUser.uid,
      (p) => {
        window.clearTimeout(slowTimer);
        setLoadingSlow(false);
        setFirestoreError(null);
        setProfile(p);
        setProfileReady(true);
      },
      (err) => {
        window.clearTimeout(slowTimer);
        setLoadingSlow(false);
        setFirestoreError(formatFirestoreListenerError(err));
        setProfileReady(true);
      }
    );

    return () => {
      window.clearTimeout(slowTimer);
      unsub();
    };
  }, [authUser, emailVerified, retryNonce]);

  // 2b. Subscribe to Firestore ledger collections only after profile exists
  const profileUid = profile?.uid ?? null;
  useEffect(() => {
    if (!authUser || !emailVerified || !profileUid) return;

    const handleListenerError = (err: Error) => {
      setFirestoreError((prev) => prev ?? formatFirestoreListenerError(err));
    };

    const unsubs = [
      subscribeUserCouples(profileUid, setCouples, handleListenerError),
      subscribePersonalExpenses(profileUid, setPersonalExpenses, handleListenerError),
      subscribeSharedExpenses(profileUid, setSharedExpenses, handleListenerError),
      subscribePersonalBudgets(profileUid, setPersonalBudgets, handleListenerError),
      subscribeSharedBudgets(profileUid, setSharedBudgets, handleListenerError),
      subscribePersonalGoals(profileUid, setPersonalGoals, handleListenerError),
      subscribeSharedGoals(profileUid, setSharedGoals, handleListenerError),
      subscribeSettlements(profileUid, setSettlements, handleListenerError),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [authUser, emailVerified, profileUid, retryNonce]);

  const activeCouple = useMemo(
    () => couples.find((c) => c.status === 'active') || null,
    [couples]
  );

  const archivedCouples = useMemo(
    () => couples.filter((c) => c.status === 'archived'),
    [couples]
  );

  // Sync user's activeCoupleId / archivedCoupleIds and clear stale sharedViewerUid when disconnected
  useEffect(() => {
    if (!profile) return;
    void syncUserCoupleState(
      profile,
      activeCouple,
      archivedCouples,
      personalExpenses,
      personalBudgets,
      personalGoals
    );
  }, [profile, activeCouple, archivedCouples, personalExpenses, personalBudgets, personalGoals]);

  // Keep Solo Mode locked to Personal tab; default paired users nicely
  useEffect(() => {
    if (!activeCouple && activeTab !== 'personal') {
      setActiveTab('personal');
      setPersonalLedgerView('mine');
    }
  }, [activeCouple, activeTab]);

  const partnerInfo = useMemo(() => {
    if (!activeCouple || !profile) return null;
    const isP1 = activeCouple.partner1Uid === profile.uid;
    return {
      uid: isP1 ? activeCouple.partner2Uid : activeCouple.partner1Uid,
      name: isP1 ? activeCouple.partner2Name : activeCouple.partner1Name,
      avatar: isP1 ? activeCouple.partner2Avatar : activeCouple.partner1Avatar,
      sharesPersonalWithMe: isP1
        ? activeCouple.partner2SharesPersonal
        : activeCouple.partner1SharesPersonal,
    };
  }, [activeCouple, profile]);

  // Only subscribe to partner's Personal ledger when actively paired AND partner enabled sharing
  useEffect(() => {
    if (!authUser || !emailVerified || !activeCouple || !partnerInfo?.sharesPersonalWithMe) {
      setPartnerPersonalExpenses([]);
      setPartnerPersonalBudgets([]);
      setPartnerPersonalGoals([]);
      return;
    }

    const unsubs = [
      subscribePartnerPersonalExpenses(authUser.uid, partnerInfo.uid, setPartnerPersonalExpenses),
      subscribePartnerPersonalBudgets(authUser.uid, partnerInfo.uid, setPartnerPersonalBudgets),
      subscribePartnerPersonalGoals(authUser.uid, partnerInfo.uid, setPartnerPersonalGoals),
    ];

    return () => {
      for (const u of unsubs) u();
    };
  }, [authUser, emailVerified, activeCouple, partnerInfo?.uid, partnerInfo?.sharesPersonalWithMe]);

  useEffect(() => {
    if (!partnerInfo?.sharesPersonalWithMe && personalLedgerView === 'partner') {
      setPersonalLedgerView('mine');
    }
  }, [partnerInfo, personalLedgerView]);

  // Scoped active couple collections
  const activeCoupleExpenses = useMemo(
    () => (activeCouple ? sharedExpenses.filter((e) => e.coupleId === activeCouple.id) : []),
    [activeCouple, sharedExpenses]
  );
  const activeCoupleBudgets = useMemo(
    () => (activeCouple ? sharedBudgets.filter((b) => b.ownerId === activeCouple.id) : []),
    [activeCouple, sharedBudgets]
  );
  const activeCoupleGoals = useMemo(
    () => (activeCouple ? sharedGoals.filter((g) => g.ownerId === activeCouple.id) : []),
    [activeCouple, sharedGoals]
  );
  const activeCoupleSettlements = useMemo(
    () => (activeCouple ? settlements.filter((s) => s.coupleId === activeCouple.id) : []),
    [activeCouple, settlements]
  );

  // Personal tab combined expenses (own personal + own share of active couple shared expenses)
  const myPersonalCombinedExpenses = useMemo(() => {
    if (!profile) return [];
    if (!includeSharedShareInPersonal || !activeCouple) return personalExpenses;
    return [...personalExpenses, ...activeCoupleExpenses];
  }, [profile, includeSharedShareInPersonal, activeCouple, personalExpenses, activeCoupleExpenses]);

  const activeCoupleBalance = useMemo(() => {
    if (!activeCouple) return null;
    return calculateCoupleBalance(activeCouple, activeCoupleExpenses, activeCoupleSettlements);
  }, [activeCouple, activeCoupleExpenses, activeCoupleSettlements]);

  // Actionable Firestore connection / rules error screen
  if (firestoreError) {
    return (
      <div className="min-h-screen bg-[#F7EAE8] flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white rounded-3xl border border-[#DEE6EE] p-8 shadow-sm space-y-4">
          <div className="w-12 h-12 rounded-2xl bg-[#FDF2F2] text-[#C84B4B] flex items-center justify-center">
            <AlertTriangle className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-bold text-[#1B2836]">{firestoreError.title}</h1>
          <p className="text-sm text-[#495E73] leading-relaxed">{firestoreError.message}</p>
          {firestoreError.detail && (
            <p className="text-xs font-mono text-[#687D91] bg-[#EFF4F8] rounded-xl px-3.5 py-2.5 break-all">
              {firestoreError.detail}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => {
                setFirestoreError(null);
                setRetryNonce((n) => n + 1);
              }}
              className="flex-1 min-h-[44px] px-5 py-2.5 rounded-xl sage-gradient text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95"
            >
              <RotateCcw className="w-4 h-4" />
              Retry
            </button>
            <button
              type="button"
              onClick={() => void signOut(auth)}
              className="flex-1 min-h-[44px] px-5 py-2.5 rounded-xl bg-[#EFF4F8] hover:bg-[#E1EAF2] text-[#1B2836] text-sm font-semibold transition-colors"
            >
              Sign out
            </button>
          </div>
        </div>
      </div>
    );
  }

  // Loading states
  if (!authReady || (authUser && emailVerified && !profileReady)) {
    return (
      <div className="min-h-screen bg-[#F7EAE8] flex flex-col items-center justify-center gap-4 p-6">
        <img
          src="/assets/aistudio/DuoSpend_Logo_3c8262c2.png"
          alt="DuoSpend"
          className="h-14 w-auto object-contain mix-blend-multiply"
        />
        <Loader2 className="w-6 h-6 text-[#5B88B3] animate-spin" />
        {loadingSlow && authUser && (
          <div className="max-w-sm bg-white rounded-2xl border border-[#DEE6EE] p-5 shadow-sm text-center space-y-3 mt-2">
            <p className="text-sm font-semibold text-[#1B2836]">
              Taking longer than expected to reach Firestore
            </p>
            <p className="text-xs text-[#53697E] leading-relaxed">
              Check that Cloud Firestore is created in your Firebase project, your security rules
              are published, and your database ID matches.
            </p>
            <div className="flex items-center justify-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setRetryNonce((n) => n + 1)}
                className="min-h-[40px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold hover:opacity-95"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={() => void signOut(auth)}
                className="min-h-[40px] px-4 py-2 rounded-xl bg-[#EFF4F8] hover:bg-[#E1EAF2] text-[#1B2836] text-xs font-semibold"
              >
                Sign out
              </button>
            </div>
          </div>
        )}
      </div>
    );
  }

  if (!authUser) {
    return <SignInScreen />;
  }

  if (!emailVerified) {
    return (
      <VerifyEmailScreen
        user={authUser}
        onVerified={() => setEmailVerified(true)}
      />
    );
  }

  if (!profile) {
    return (
      <ProfileSetupScreen
        user={authUser}
        onComplete={async (data) => {
          await createUserProfile({ user: authUser, ...data });
        }}
      />
    );
  }

  // Monthly Totals
  const personalMonthlyDirect = roundMoney(
    personalExpenses
      .filter((e) => e.date.startsWith(selectedMonth))
      .reduce((sum, e) => sum + e.baseAmount, 0)
  );
  const personalMonthlySharedShare = roundMoney(
    activeCoupleExpenses
      .filter((e) => e.date.startsWith(selectedMonth))
      .reduce((sum, e) => sum + (e.splits[profile.uid] ?? 0), 0)
  );
  const personalMonthlyTotal = roundMoney(
    personalMonthlyDirect + (includeSharedShareInPersonal ? personalMonthlySharedShare : 0)
  );

  const sharedMonthlyTotal = roundMoney(
    activeCoupleExpenses
      .filter((e) => e.date.startsWith(selectedMonth))
      .reduce((sum, e) => sum + e.baseAmount, 0)
  );

  const partnerPersonalMonthlyTotal = roundMoney(
    partnerPersonalExpenses
      .filter((e) => e.date.startsWith(selectedMonth))
      .reduce((sum, e) => sum + e.baseAmount, 0)
  );

  const currentSharedViewerUid =
    profile.sharePersonalTabWithPartner && partnerInfo ? partnerInfo.uid : null;

  const openAddExpense = (scope: ExpenseScope) => {
    setEditingExpense(null);
    setExpenseDefaultScope(scope);
    setExpenseModalOpen(true);
  };

  const openSettings = (sec: 'profile' | 'couple' | 'account') => {
    setSettingsInitialSection(sec);
    setSettingsOpen(true);
  };

  const handleSaveExpense = async (payload: {
    scope: ExpenseScope;
    title: string;
    category: string;
    date: string;
    paidByUid: string;
    originalAmount: number;
    originalCurrency: CurrencyCode;
    exchangeRate: number;
    baseAmount: number;
    splitType: SplitType;
    splits: Record<string, number>;
    saveAsDefaultRatio?: { partner1: number; partner2: number };
  }) => {
    if (editingExpense) {
      await updateExpense({
        existing: editingExpense,
        couple: activeCouple,
        nextScope: payload.scope,
        title: payload.title,
        category: payload.category,
        date: payload.date,
        paidByUid: payload.paidByUid,
        originalAmount: payload.originalAmount,
        originalCurrency: payload.originalCurrency,
        exchangeRate: payload.exchangeRate,
        baseAmount: payload.baseAmount,
        splitType: payload.splitType,
        splits: payload.splits,
      });
    } else {
      await createExpense({
        scope: payload.scope,
        ownerUid: profile.uid,
        sharedViewerUid: currentSharedViewerUid,
        couple: activeCouple,
        title: payload.title,
        category: payload.category,
        date: payload.date,
        paidByUid: payload.paidByUid,
        originalAmount: payload.originalAmount,
        originalCurrency: payload.originalCurrency,
        exchangeRate: payload.exchangeRate,
        baseAmount: payload.baseAmount,
        splitType: payload.splitType,
        splits: payload.splits,
        source: 'manual',
      });
    }

    if (payload.saveAsDefaultRatio && activeCouple) {
      await updateCoupleSettings({
        coupleId: activeCouple.id,
        defaultSplitRatio: payload.saveAsDefaultRatio,
        baseCurrency: activeCouple.baseCurrency,
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#F7EAE8] text-[#1B2836] pb-28">
      {/* Top Bar Contract: Brand wordmark — Navigation links (desktop) — Primary Action */}
      <header className="sticky top-0 z-30 bg-[#F7EAE8]/90 backdrop-blur-md border-b border-[#E8D8D5]">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <button
            type="button"
            onClick={() => setActiveTab(activeCouple ? 'shared' : 'personal')}
            className="flex items-center gap-2 whitespace-nowrap shrink-0"
            aria-label="DuoSpend Home"
          >
            <img
              src="/assets/aistudio/DuoSpend_Logo_3c8262c2.png"
              alt="DuoSpend"
              className="h-9 sm:h-10 w-auto object-contain mix-blend-multiply"
            />
          </button>

          {/* Desktop nav links */}
          <nav className="hidden md:flex items-center gap-7 text-sm font-medium">
            {activeCouple && (
              <button
                type="button"
                onClick={() => setActiveTab('shared')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'shared'
                    ? 'text-[#1B2836] font-semibold underline decoration-2 decoration-[#5B88B3] underline-offset-8'
                    : 'text-[#53697E] hover:text-[#1B2836]'
                }`}
              >
                Home (Shared)
              </button>
            )}
            <button
              type="button"
              onClick={() => setActiveTab('personal')}
              className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                activeTab === 'personal'
                  ? 'text-[#1B2836] font-semibold underline decoration-2 decoration-[#5B88B3] underline-offset-8'
                  : 'text-[#53697E] hover:text-[#1B2836]'
              }`}
            >
              {profile.displayName} (Personal)
            </button>
            {activeCouple && (
              <button
                type="button"
                onClick={() => setActiveTab('settle')}
                className={`py-1 transition-colors whitespace-nowrap shrink-0 ${
                  activeTab === 'settle'
                    ? 'text-[#1B2836] font-semibold underline decoration-2 decoration-[#5B88B3] underline-offset-8'
                    : 'text-[#53697E] hover:text-[#1B2836]'
                }`}
              >
                Settle
              </button>
            )}
            <button
              type="button"
              onClick={() => openSettings('couple')}
              className="py-1 text-[#53697E] hover:text-[#1B2836] transition-colors whitespace-nowrap shrink-0"
            >
              Settings
            </button>
          </nav>

          {/* Single Primary Header CTA + Settings trigger on mobile */}
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => openSettings('couple')}
              className="md:hidden min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#495E73] hover:bg-white/70"
              aria-label="Open settings"
            >
              <Settings className="w-5 h-5" />
            </button>
            <button
              type="button"
              onClick={() =>
                openAddExpense(activeTab === 'shared' && activeCouple ? 'shared' : 'personal')
              }
              className="min-h-[40px] px-4 py-2 rounded-xl sage-gradient text-white text-xs sm:text-sm font-semibold hover:opacity-95 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              Add expense
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Solo Mode Link Partner CTA Banner */}
        {!activeCouple && (
          <div className="bg-white rounded-3xl border border-[#DEE6EE] p-5 sm:p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-sm font-bold text-[#1B2836]">
                Solo Mode · Ready to share finances with your partner?
              </p>
              <p className="text-xs text-[#53697E] leading-relaxed">
                Your couple code is{' '}
                <span className="font-mono font-semibold text-[#1B2836]">{profile.coupleCode}</span>
                . Link anytime to unlock Shared Expenses, Joint Goals, and Settle Up while keeping
                your personal history completely private.
              </p>
            </div>
            <button
              type="button"
              onClick={() => openSettings('couple')}
              className="min-h-[44px] px-5 py-2.5 rounded-xl sage-gradient text-white text-sm font-semibold inline-flex items-center justify-center gap-2 hover:opacity-95 whitespace-nowrap shrink-0"
            >
              <Link2 className="w-4 h-4" />
              Link Partner
            </button>
          </div>
        )}

        {/* Workspace Period Bar (Shared & Personal views) */}
        {activeTab !== 'settle' && (
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-[#1B2836]">
                {activeTab === 'shared' && activeCouple
                  ? `${activeCouple.partner1Name} & ${activeCouple.partner2Name}`
                  : personalLedgerView === 'partner' && partnerInfo
                    ? `${partnerInfo.name}'s Personal Space`
                    : `${profile.displayName}'s Personal Space`}
              </h1>
              <p className="text-xs sm:text-sm text-[#53697E]">
                {activeTab === 'shared'
                  ? `Shared ledger · ${formatMonthLabel(selectedMonth)}`
                  : personalLedgerView === 'partner'
                    ? `Read-only partner view · ${formatMonthLabel(selectedMonth)}`
                    : `Private personal ledger · ${formatMonthLabel(selectedMonth)}`}
              </p>
            </div>

            <div className="flex items-center gap-2.5">
              <label className="relative inline-flex items-center">
                <Calendar className="w-4 h-4 text-[#53697E] absolute left-3 pointer-events-none" />
                <input
                  type="month"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                  aria-label="Select month"
                  className="min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-white border border-[#DEE6EE] text-xs font-semibold text-[#1B2836] tabular-nums focus:border-[#5B88B3] outline-none"
                />
              </label>

              {activeTab === 'personal' && personalLedgerView === 'mine' && (
                <button
                  type="button"
                  onClick={() => setStatementInboxOpen(true)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl bg-white border border-[#DEE6EE] hover:bg-[#EFF4F8] text-xs font-semibold text-[#3E6891] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Upload className="w-4 h-4" />
                  Upload statement
                </button>
              )}
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 1: HOME (SHARED COUPLE)                                       */}
        {/* ================================================================= */}
        {activeTab === 'shared' && activeCouple && (
          <div className="space-y-6">
            {/* Hero Summary Card */}
            <section className="rounded-3xl sage-gradient text-white p-6 sm:p-7 shadow-sm grid md:grid-cols-12 gap-6 items-center">
              <div className="md:col-span-7 space-y-2">
                <p className="text-xs text-white/80">
                  Shared Spending · {formatMonthLabel(selectedMonth)}
                </p>
                <p className="text-4xl font-bold tracking-tight tabular-nums">
                  {formatCurrency(sharedMonthlyTotal, activeCouple.baseCurrency)}
                </p>
                <p className="text-xs text-white/80 tabular-nums">
                  Default custom split: {activeCouple.partner1Name}{' '}
                  {activeCouple.defaultSplitRatio.partner1}% / {activeCouple.partner2Name}{' '}
                  {activeCouple.defaultSplitRatio.partner2}%
                </p>
              </div>

              <div className="md:col-span-5 rounded-2xl bg-white/12 p-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-xs text-white/80">Current Balance</p>
                  <p className="text-base font-bold mt-0.5 tabular-nums">
                    {activeCoupleBalance?.debtorUid && activeCoupleBalance?.creditorUid
                      ? `${
                          activeCoupleBalance.debtorUid === activeCouple.partner1Uid
                            ? activeCouple.partner1Name
                            : activeCouple.partner2Name
                        } owes ${formatCurrency(
                          activeCoupleBalance.amountOwed,
                          activeCouple.baseCurrency
                        )}`
                      : 'All square · 0.00'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setActiveTab('settle')}
                  className="min-h-[40px] px-4 py-2 rounded-xl bg-white text-[#1B2836] text-xs font-semibold hover:bg-[#EFF4F8] whitespace-nowrap"
                >
                  Settle up
                </button>
              </div>
            </section>

            {/* Main 2-Column Content Grid */}
            <div className="grid lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7">
                <ExpenseList
                  title="Shared Expenses"
                  subtitle={`All joint expenses for ${formatMonthLabel(selectedMonth)}`}
                  expenses={activeCoupleExpenses}
                  selectedMonth={selectedMonth}
                  currency={activeCouple.baseCurrency}
                  couple={activeCouple}
                  highlightUserUid={profile.uid}
                  onAdd={() => openAddExpense('shared')}
                  onEdit={(exp) => {
                    setEditingExpense(exp);
                    setExpenseDefaultScope('shared');
                    setExpenseModalOpen(true);
                  }}
                />
              </div>

              <div className="lg:col-span-5 space-y-6">
                <BudgetsSection
                  scope="shared"
                  budgets={activeCoupleBudgets}
                  expenses={activeCoupleExpenses}
                  selectedMonth={selectedMonth}
                  currency={activeCouple.baseCurrency}
                  onCreate={async (data) => {
                    await createBudget({
                      scope: 'shared',
                      ownerUid: profile.uid,
                      sharedViewerUid: null,
                      couple: activeCouple,
                      ...data,
                    });
                  }}
                  onUpdate={updateBudget}
                  onDelete={deleteBudget}
                />

                <SavingsGoalsSection
                  scope="shared"
                  goals={activeCoupleGoals}
                  currency={activeCouple.baseCurrency}
                  couple={activeCouple}
                  onCreate={async (data) => {
                    await createSavingsGoal({
                      scope: 'shared',
                      ownerUid: profile.uid,
                      sharedViewerUid: null,
                      couple: activeCouple,
                      ...data,
                    });
                  }}
                  onUpdate={updateSavingsGoal}
                  onContribute={async (data) => {
                    await logGoalContribution({
                      goal: data.goal,
                      uid: profile.uid,
                      deltaAmount: data.deltaAmount,
                      date: data.date,
                      note: data.note,
                    });
                  }}
                  onDelete={deleteSavingsGoal}
                />
              </div>
            </div>
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 2: PERSONAL (SOLO OR PAIRED + OPTIONAL PARTNER VIEW)          */}
        {/* ================================================================= */}
        {activeTab === 'personal' && (
          <div className="space-y-6">
            {/* Switch to Partner's Personal Tab if Partner explicitly enabled sharing */}
            {partnerInfo?.sharesPersonalWithMe && (
              <div className="flex items-center justify-between gap-3 bg-white rounded-2xl border border-[#DEE6EE] p-3">
                <div className="flex items-center gap-2 text-xs text-[#495E73] pl-1">
                  <Eye className="w-4 h-4 text-[#5B88B3]" />
                  <span>{partnerInfo.name} shared read-only access to their Personal tab</span>
                </div>
                <div className="flex items-center gap-1 p-1 bg-[#EFF4F8] rounded-xl shrink-0">
                  <button
                    type="button"
                    onClick={() => setPersonalLedgerView('mine')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      personalLedgerView === 'mine'
                        ? 'bg-white text-[#1B2836] shadow-xs'
                        : 'text-[#53697E]'
                    }`}
                  >
                    {profile.displayName} (You)
                  </button>
                  <button
                    type="button"
                    onClick={() => setPersonalLedgerView('partner')}
                    className={`min-h-[34px] px-3 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                      personalLedgerView === 'partner'
                        ? 'bg-[#5B88B3] text-white'
                        : 'text-[#53697E]'
                    }`}
                  >
                    {partnerInfo.name} (Read-only)
                  </button>
                </div>
              </div>
            )}

            {personalLedgerView === 'mine' ? (
              <>
                {/* Personal Hero Summary Card */}
                <section className="rounded-3xl sage-gradient text-white p-6 sm:p-7 shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-6">
                  <div className="space-y-2">
                    <p className="text-xs text-white/80">
                      {profile.displayName}'s Total Monthly Spend · {formatMonthLabel(selectedMonth)}
                    </p>
                    <p className="text-4xl font-bold tracking-tight tabular-nums">
                      {formatCurrency(personalMonthlyTotal, profile.baseCurrency)}
                    </p>
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/80 tabular-nums">
                      <span>
                        Personal expenses: {formatCurrency(personalMonthlyDirect, profile.baseCurrency)}
                      </span>
                      {activeCouple && (
                        <span>
                          Your share of shared:{' '}
                          {formatCurrency(personalMonthlySharedShare, profile.baseCurrency)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    {activeCouple && (
                      <button
                        type="button"
                        onClick={() => setIncludeSharedShareInPersonal((v) => !v)}
                        className="min-h-[42px] px-4 py-2 rounded-xl bg-white/15 hover:bg-white/25 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                      >
                        {includeSharedShareInPersonal
                          ? 'Including shared share'
                          : 'Personal only'}
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStatementInboxOpen(true)}
                      className="min-h-[42px] px-4 py-2 rounded-xl bg-white text-[#1B2836] text-xs font-semibold hover:bg-[#EFF4F8] inline-flex items-center gap-1.5 whitespace-nowrap"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      Import PDF / CSV
                    </button>
                  </div>
                </section>

                {/* 2-Column Personal Layout */}
                <div className="grid lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7">
                    <ExpenseList
                      title="Personal Ledger"
                      subtitle={
                        activeCouple && includeSharedShareInPersonal
                          ? 'Your private expenses plus your exact share of shared couple expenses'
                          : 'Strictly private personal expenses'
                      }
                      expenses={myPersonalCombinedExpenses}
                      selectedMonth={selectedMonth}
                      currency={profile.baseCurrency}
                      couple={activeCouple}
                      highlightUserUid={profile.uid}
                      showPersonalShareForShared={true}
                      onAdd={() => openAddExpense('personal')}
                      onEdit={(exp) => {
                        setEditingExpense(exp);
                        setExpenseDefaultScope(exp.scope);
                        setExpenseModalOpen(true);
                      }}
                    />
                  </div>

                  <div className="lg:col-span-5 space-y-6">
                    <BudgetsSection
                      scope="personal"
                      budgets={personalBudgets}
                      expenses={myPersonalCombinedExpenses}
                      selectedMonth={selectedMonth}
                      currency={profile.baseCurrency}
                      userUidForPersonalShare={profile.uid}
                      onCreate={async (data) => {
                        await createBudget({
                          scope: 'personal',
                          ownerUid: profile.uid,
                          sharedViewerUid: currentSharedViewerUid,
                          couple: null,
                          ...data,
                        });
                      }}
                      onUpdate={updateBudget}
                      onDelete={deleteBudget}
                    />

                    <SavingsGoalsSection
                      scope="personal"
                      goals={personalGoals}
                      currency={profile.baseCurrency}
                      onCreate={async (data) => {
                        await createSavingsGoal({
                          scope: 'personal',
                          ownerUid: profile.uid,
                          sharedViewerUid: currentSharedViewerUid,
                          couple: null,
                          ...data,
                        });
                      }}
                      onUpdate={updateSavingsGoal}
                      onContribute={async (data) => {
                        await logGoalContribution({
                          goal: data.goal,
                          uid: profile.uid,
                          deltaAmount: data.deltaAmount,
                          date: data.date,
                          note: data.note,
                        });
                      }}
                      onDelete={deleteSavingsGoal}
                    />
                  </div>
                </div>
              </>
            ) : (
              /* Partner's Personal Tab (Read-Only) */
              <div className="space-y-6">
                <section className="rounded-3xl bg-white border border-[#DEE6EE] p-6 flex items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <UserAvatar
                      name={partnerInfo?.name || 'Partner'}
                      avatarUrl={partnerInfo?.avatar}
                      size="lg"
                    />
                    <div>
                      <p className="text-xs text-[#53697E]">
                        {partnerInfo?.name}'s Personal Spending · {formatMonthLabel(selectedMonth)}
                      </p>
                      <p className="text-3xl font-bold tabular-nums text-[#1B2836]">
                        {formatCurrency(partnerPersonalMonthlyTotal, activeCouple?.baseCurrency || profile.baseCurrency)}
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-medium text-[#53697E]">Read-only</span>
                </section>

                <div className="grid lg:grid-cols-12 gap-6 items-start">
                  <div className="lg:col-span-7">
                    <ExpenseList
                      title={`${partnerInfo?.name}'s Personal Expenses`}
                      subtitle="Shared read-only by your partner"
                      expenses={partnerPersonalExpenses}
                      selectedMonth={selectedMonth}
                      currency={activeCouple?.baseCurrency || profile.baseCurrency}
                      readOnly={true}
                    />
                  </div>
                  <div className="lg:col-span-5 space-y-6">
                    <BudgetsSection
                      scope="personal"
                      budgets={partnerPersonalBudgets}
                      expenses={partnerPersonalExpenses}
                      selectedMonth={selectedMonth}
                      currency={activeCouple?.baseCurrency || profile.baseCurrency}
                      readOnly={true}
                      onCreate={async () => {}}
                      onUpdate={async () => {}}
                      onDelete={async () => {}}
                    />
                    <SavingsGoalsSection
                      scope="personal"
                      goals={partnerPersonalGoals}
                      currency={activeCouple?.baseCurrency || profile.baseCurrency}
                      readOnly={true}
                      onCreate={async () => {}}
                      onUpdate={async () => {}}
                      onContribute={async () => {}}
                      onDelete={async () => {}}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        {/* ================================================================= */}
        {/* TAB 3: SETTLE UP & EXPORTS (NO AI CHATBOT)                        */}
        {/* ================================================================= */}
        {activeTab === 'settle' && activeCouple && (
          <SettleTab
            profile={profile}
            couple={activeCouple}
            sharedExpenses={activeCoupleExpenses}
            settlements={activeCoupleSettlements}
            sharedBudgets={activeCoupleBudgets}
            sharedGoals={activeCoupleGoals}
            selectedMonth={selectedMonth}
            onMonthChange={setSelectedMonth}
            onRecordSettlement={async (data) => {
              await createSettlement({ couple: activeCouple, ...data });
            }}
            onDeleteSettlement={deleteSettlement}
          />
        )}
      </main>

      {/* Bottom Tab Navigation Bar (Exact Spec: Solo vs Paired Couple states) */}
      <nav
        aria-label="Primary navigation"
        className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#DEE6EE]"
      >
        <div
          className={`max-w-lg mx-auto px-4 h-16 grid items-center ${
            activeCouple ? 'grid-cols-3' : 'grid-cols-2'
          }`}
        >
          {activeCouple ? (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('shared')}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'shared' ? 'text-[#5B88B3]' : 'text-[#687D91] hover:text-[#1B2836]'
                }`}
              >
                <Home className="w-5 h-5" strokeWidth={activeTab === 'shared' ? 2.4 : 1.9} />
                <span className="text-[11px] font-semibold whitespace-nowrap">Home</span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('personal')}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'personal'
                    ? 'text-[#5B88B3]'
                    : 'text-[#687D91] hover:text-[#1B2836]'
                }`}
              >
                <UserIcon className="w-5 h-5" strokeWidth={activeTab === 'personal' ? 2.4 : 1.9} />
                <span className="text-[11px] font-semibold truncate max-w-[110px]">
                  {profile.displayName}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setActiveTab('settle')}
                className={`min-h-[48px] flex flex-col items-center justify-center gap-0.5 transition-colors ${
                  activeTab === 'settle' ? 'text-[#5B88B3]' : 'text-[#687D91] hover:text-[#1B2836]'
                }`}
              >
                <Scale className="w-5 h-5" strokeWidth={activeTab === 'settle' ? 2.4 : 1.9} />
                <span className="text-[11px] font-semibold whitespace-nowrap">Settle</span>
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveTab('personal')}
                className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[#5B88B3]"
              >
                <UserIcon className="w-5 h-5" strokeWidth={2.4} />
                <span className="text-[11px] font-semibold truncate max-w-[120px]">
                  {profile.displayName}
                </span>
              </button>

              <button
                type="button"
                onClick={() => openSettings('couple')}
                className="min-h-[48px] flex flex-col items-center justify-center gap-0.5 text-[#495E73] hover:text-[#5B88B3] transition-colors"
              >
                <Link2 className="w-5 h-5" strokeWidth={2} />
                <span className="text-[11px] font-semibold whitespace-nowrap">Link Partner</span>
              </button>
            </>
          )}
        </div>
      </nav>

      {/* Modals */}
      <ExpenseModal
        isOpen={expenseModalOpen}
        onClose={() => {
          setExpenseModalOpen(false);
          setEditingExpense(null);
        }}
        profile={profile}
        activeCouple={activeCouple}
        defaultScope={expenseDefaultScope}
        editingExpense={editingExpense}
        onSave={handleSaveExpense}
        onDelete={deleteExpense}
      />

      <StatementInboxModal
        isOpen={statementInboxOpen}
        onClose={() => setStatementInboxOpen(false)}
        profile={profile}
        activeCouple={activeCouple}
        onImport={async (stagedItems: StagedStatementItem[]) =>
          importStagedExpenses({
            items: stagedItems,
            ownerUid: profile.uid,
            sharedViewerUid: currentSharedViewerUid,
            activeCouple,
          })
        }
      />

      <SettingsModal
        isOpen={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        initialSection={settingsInitialSection}
        profile={profile}
        activeCouple={activeCouple}
        archivedCouples={archivedCouples}
        sharedExpenses={sharedExpenses}
        settlements={settlements}
        onSaveProfile={async (data) => {
          await updateUserProfile({
            profile,
            activeCouple,
            ...data,
          });
        }}
        onJoinCouple={async (code) => {
          await joinCoupleByCode(profile, code);
          setActiveTab('shared');
        }}
        onRegenerateCode={async () => {
          await regenerateCoupleCode(profile);
        }}
        onUpdateCoupleSettings={async (data) => {
          if (!activeCouple) return;
          await updateCoupleSettings({ coupleId: activeCouple.id, ...data });
        }}
        onToggleSharePersonal={async (enabled) => {
          if (!activeCouple) return;
          await toggleSharePersonalTab({
            profile,
            activeCouple,
            enabled,
            personalExpenses,
            personalBudgets,
            personalGoals,
          });
        }}
        onDisconnectCouple={async () => {
          if (!activeCouple) return;
          await disconnectCouple({
            profile,
            activeCouple,
            personalExpenses,
            personalBudgets,
            personalGoals,
          });
          setActiveTab('personal');
        }}
        onInspectArchive={(arch) => setInspectingArchive(arch)}
        onSignOut={async () => {
          await signOut(auth);
        }}
        onDeleteAccount={async () => {
          await deleteAccountCascade({
            profile,
            activeCouple,
            personalExpenses,
            personalBudgets,
            personalGoals,
          });
        }}
      />

      <ArchivedCoupleModal
        couple={inspectingArchive}
        sharedExpenses={sharedExpenses}
        settlements={settlements}
        onClose={() => setInspectingArchive(null)}
      />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <DuoSpendApp />
    </ErrorBoundary>
  );
}
