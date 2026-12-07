import { deleteUser, type User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Unsubscribe,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import type {
  BudgetItem,
  CoupleCodeRecord,
  CoupleWorkspace,
  CurrencyCode,
  ExpenseItem,
  ExpenseScope,
  ExpenseSource,
  GoalContribution,
  RolloverMode,
  SavingsGoalItem,
  SettlementItem,
  SplitType,
  StagedStatementItem,
} from '../types/finance';
import type { UserProfile } from '../types/finance';
import {
  computeSharedSplits,
  generateCoupleCode,
  generateDocId,
  roundMoney,
} from '../utils/financeMath';

// ============================================================================
// User Profile & Account Lifecycle
// ============================================================================

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `users/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'users', uid));
    if (!snap.exists()) return null;
    return { uid: snap.id, ...(snap.data() as Omit<UserProfile, 'uid'>) };
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

function reportSnapshotError(
  error: unknown,
  operationType: OperationType,
  path: string,
  onError?: (err: Error) => void
): void {
  try {
    handleFirestoreError(error, operationType, path);
  } catch (wrapped) {
    if (onError) {
      onError(wrapped instanceof Error ? wrapped : new Error(String(wrapped)));
    }
  }
}

function sanitizeAvatarUrl(avatarUrl: string | null | undefined): string | null {
  if (!avatarUrl) return null;
  const trimmed = avatarUrl.trim().slice(0, 500);
  if (/^preset:[a-z]+$/.test(trimmed)) return trimmed;
  if (/^https:\/\/.+/.test(trimmed)) return trimmed;
  return null;
}

async function commitChunkedOps(
  ops: Array<(batch: ReturnType<typeof writeBatch>) => void>
): Promise<void> {
  const CHUNK_SIZE = 450;
  for (let i = 0; i < ops.length; i += CHUNK_SIZE) {
    const batch = writeBatch(db);
    for (const op of ops.slice(i, i + CHUNK_SIZE)) {
      op(batch);
    }
    await batch.commit();
  }
}

export async function createUserProfile(params: {
  user: User;
  displayName: string;
  avatarUrl: string | null;
  baseCurrency: CurrencyCode;
}): Promise<UserProfile> {
  const { user, displayName, avatarUrl, baseCurrency } = params;
  const cleanName = displayName.trim().slice(0, 60) || 'Member';
  const cleanAvatar = sanitizeAvatarUrl(avatarUrl);
  const email = user.email || '';
  const coupleCode = generateCoupleCode();

  const userPath = `users/${user.uid}`;
  const codePath = `coupleCodes/${coupleCode}`;

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'users', user.uid), {
      email,
      displayName: cleanName,
      avatarUrl: cleanAvatar,
      baseCurrency,
      coupleCode,
      activeCoupleId: null,
      archivedCoupleIds: [],
      sharePersonalTabWithPartner: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    batch.set(doc(db, 'coupleCodes', coupleCode), {
      ownerUid: user.uid,
      ownerName: cleanName,
      ownerAvatar: cleanAvatar,
      baseCurrency,
      activeCoupleId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      uid: user.uid,
      email,
      displayName: cleanName,
      avatarUrl: cleanAvatar,
      baseCurrency,
      coupleCode,
      activeCoupleId: null,
      archivedCoupleIds: [],
      sharePersonalTabWithPartner: false,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `${userPath} & ${codePath}`);
  }
}

export async function updateUserProfile(params: {
  profile: UserProfile;
  activeCouple: CoupleWorkspace | null;
  displayName: string;
  avatarUrl: string | null;
  baseCurrency: CurrencyCode;
}): Promise<void> {
  const { profile, activeCouple, displayName, avatarUrl, baseCurrency } = params;
  const cleanName = displayName.trim().slice(0, 60) || profile.displayName;
  const cleanAvatar = sanitizeAvatarUrl(avatarUrl);
  const path = `users/${profile.uid}`;

  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'users', profile.uid), {
      displayName: cleanName,
      avatarUrl: cleanAvatar,
      baseCurrency,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'coupleCodes', profile.coupleCode), {
      ownerName: cleanName,
      ownerAvatar: cleanAvatar,
      baseCurrency,
      updatedAt: serverTimestamp(),
    });

    if (activeCouple && activeCouple.status === 'active') {
      const isP1 = activeCouple.partner1Uid === profile.uid;
      batch.update(doc(db, 'couples', activeCouple.id), {
        ...(isP1
          ? { partner1Name: cleanName, partner1Avatar: cleanAvatar }
          : { partner2Name: cleanName, partner2Avatar: cleanAvatar }),
        updatedAt: serverTimestamp(),
      });
    }

    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserProfile(
  uid: string,
  onData: (profile: UserProfile | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
      } else {
        onData({ uid: snap.id, ...(snap.data() as Omit<UserProfile, 'uid'>) });
      }
    },
    (error) => {
      reportSnapshotError(error, OperationType.GET, path, onError);
    }
  );
}

// ============================================================================
// Couple Pairing, Privacy Toggle & Disconnection
// ============================================================================

export function subscribeUserCouples(
  uid: string,
  onData: (couples: CoupleWorkspace[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'couples';
  const q = query(collection(db, 'couples'), where('partnerUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      const list: CoupleWorkspace[] = snap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as Omit<CoupleWorkspace, 'id'>),
      }));
      onData(list);
    },
    (error) => {
      reportSnapshotError(error, OperationType.LIST, path, onError);
    }
  );
}

export async function syncUserCoupleState(
  profile: UserProfile,
  activeCouple: CoupleWorkspace | null,
  archivedCouples: CoupleWorkspace[],
  personalExpenses: ExpenseItem[] = [],
  personalBudgets: BudgetItem[] = [],
  personalGoals: SavingsGoalItem[] = []
): Promise<void> {
  const expectedActiveId = activeCouple ? activeCouple.id : null;
  const archivedIds = Array.from(
    new Set([...profile.archivedCoupleIds, ...archivedCouples.map((c) => c.id)])
  ).slice(0, 50);

  const archivedChanged =
    archivedIds.length !== profile.archivedCoupleIds.length ||
    archivedIds.some((id, idx) => id !== profile.archivedCoupleIds[idx]);

  const activeChanged = profile.activeCoupleId !== expectedActiveId;

  const staleExpenses =
    expectedActiveId === null
      ? personalExpenses.filter((e) => e.ownerUid === profile.uid && e.sharedViewerUid !== null)
      : [];
  const staleBudgets =
    expectedActiveId === null
      ? personalBudgets.filter((b) => b.ownerUid === profile.uid && b.sharedViewerUid !== null)
      : [];
  const staleGoals =
    expectedActiveId === null
      ? personalGoals.filter((g) => g.ownerUid === profile.uid && g.sharedViewerUid !== null)
      : [];

  const hasStaleSharing =
    staleExpenses.length > 0 || staleBudgets.length > 0 || staleGoals.length > 0;

  if (!activeChanged && !archivedChanged && !hasStaleSharing) return;

  const path = `users/${profile.uid}`;
  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    if (activeChanged || archivedChanged) {
      ops.push((batch) =>
        batch.update(doc(db, 'users', profile.uid), {
          activeCoupleId: expectedActiveId,
          archivedCoupleIds: archivedIds,
          ...(expectedActiveId === null ? { sharePersonalTabWithPartner: false } : {}),
          updatedAt: serverTimestamp(),
        })
      );
      if (expectedActiveId === null) {
        ops.push((batch) =>
          batch.update(doc(db, 'coupleCodes', profile.coupleCode), {
            activeCoupleId: null,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    // Revoke any stale sharedViewerUid on personal documents after partner-initiated disconnect
    for (const exp of staleExpenses) {
      ops.push((batch) =>
        batch.update(doc(db, 'expenses', exp.id), {
          sharedViewerUid: null,
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const b of staleBudgets) {
      ops.push((batch) =>
        batch.update(doc(db, 'budgets', b.id), {
          sharedViewerUid: null,
          updatedAt: serverTimestamp(),
        })
      );
    }
    for (const g of staleGoals) {
      ops.push((batch) =>
        batch.update(doc(db, 'savingsGoals', g.id), {
          sharedViewerUid: null,
          updatedAt: serverTimestamp(),
        })
      );
    }

    await commitChunkedOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function joinCoupleByCode(
  profile: UserProfile,
  rawCode: string
): Promise<CoupleWorkspace> {
  const code = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (code.length < 8 || code.length > 24) {
    throw new Error('Please enter a valid couple invite code.');
  }
  if (code === profile.coupleCode) {
    throw new Error('You cannot pair with your own couple code.');
  }
  if (profile.activeCoupleId) {
    throw new Error('You are already connected to an active couple workspace.');
  }

  let codeSnap;
  try {
    codeSnap = await getDoc(doc(db, 'coupleCodes', code));
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, `coupleCodes/${code}`);
  }

  if (!codeSnap.exists()) {
    throw new Error('No account was found with that couple code.');
  }

  const codeData = codeSnap.data() as Omit<CoupleCodeRecord, 'code'>;
  if (codeData.ownerUid === profile.uid) {
    throw new Error('You cannot pair with your own couple code.');
  }
  if (codeData.activeCoupleId) {
    throw new Error('That partner is already connected to an active couple space.');
  }

  const newCoupleId = generateDocId('cpl');
  const partnerUids: [string, string] = [codeData.ownerUid, profile.uid];

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'couples', newCoupleId), {
      status: 'active',
      inviteCode: code,
      partner1Uid: codeData.ownerUid,
      partner2Uid: profile.uid,
      partnerUids,
      partner1Name: codeData.ownerName,
      partner2Name: profile.displayName,
      partner1Avatar: codeData.ownerAvatar ?? null,
      partner2Avatar: profile.avatarUrl ?? null,
      partner1SharesPersonal: false,
      partner2SharesPersonal: false,
      baseCurrency: codeData.baseCurrency,
      defaultSplitRatio: { partner1: 50, partner2: 50 },
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      archivedAt: null,
    });

    batch.update(doc(db, 'coupleCodes', code), {
      activeCoupleId: newCoupleId,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'coupleCodes', profile.coupleCode), {
      activeCoupleId: newCoupleId,
      updatedAt: serverTimestamp(),
    });

    batch.update(doc(db, 'users', profile.uid), {
      activeCoupleId: newCoupleId,
      updatedAt: serverTimestamp(),
    });

    await batch.commit();

    return {
      id: newCoupleId,
      status: 'active',
      inviteCode: code,
      partner1Uid: codeData.ownerUid,
      partner2Uid: profile.uid,
      partnerUids,
      partner1Name: codeData.ownerName,
      partner2Name: profile.displayName,
      partner1Avatar: codeData.ownerAvatar ?? null,
      partner2Avatar: profile.avatarUrl ?? null,
      partner1SharesPersonal: false,
      partner2SharesPersonal: false,
      baseCurrency: codeData.baseCurrency,
      defaultSplitRatio: { partner1: 50, partner2: 50 },
      archivedAt: null,
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `couples/${newCoupleId}`);
  }
}

export async function updateCoupleSettings(params: {
  coupleId: string;
  defaultSplitRatio: { partner1: number; partner2: number };
  baseCurrency: CurrencyCode;
}): Promise<void> {
  const path = `couples/${params.coupleId}`;
  try {
    await updateDoc(doc(db, 'couples', params.coupleId), {
      defaultSplitRatio: params.defaultSplitRatio,
      baseCurrency: params.baseCurrency,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function toggleSharePersonalTab(params: {
  profile: UserProfile;
  activeCouple: CoupleWorkspace;
  enabled: boolean;
  personalExpenses: ExpenseItem[];
  personalBudgets: BudgetItem[];
  personalGoals: SavingsGoalItem[];
}): Promise<void> {
  const { profile, activeCouple, enabled, personalExpenses, personalBudgets, personalGoals } = params;
  const partnerUid =
    activeCouple.partner1Uid === profile.uid ? activeCouple.partner2Uid : activeCouple.partner1Uid;
  const isP1 = activeCouple.partner1Uid === profile.uid;
  const nextViewer = enabled ? partnerUid : null;

  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
      (batch) =>
        batch.update(doc(db, 'users', profile.uid), {
          sharePersonalTabWithPartner: enabled,
          updatedAt: serverTimestamp(),
        }),
      (batch) =>
        batch.update(doc(db, 'couples', activeCouple.id), {
          ...(isP1 ? { partner1SharesPersonal: enabled } : { partner2SharesPersonal: enabled }),
          updatedAt: serverTimestamp(),
        }),
    ];

    // Propagate sharedViewerUid to personal items (chunked for >450 docs)
    for (const exp of personalExpenses) {
      if (exp.ownerUid === profile.uid && exp.scope === 'personal') {
        ops.push((batch) =>
          batch.update(doc(db, 'expenses', exp.id), {
            sharedViewerUid: nextViewer,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
    for (const b of personalBudgets) {
      if (b.ownerUid === profile.uid && b.scope === 'personal') {
        ops.push((batch) =>
          batch.update(doc(db, 'budgets', b.id), {
            sharedViewerUid: nextViewer,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
    for (const g of personalGoals) {
      if (g.ownerUid === profile.uid && g.scope === 'personal') {
        ops.push((batch) =>
          batch.update(doc(db, 'savingsGoals', g.id), {
            sharedViewerUid: nextViewer,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    await commitChunkedOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `couples/${activeCouple.id}`);
  }
}

export async function disconnectCouple(params: {
  profile: UserProfile;
  activeCouple: CoupleWorkspace;
  personalExpenses: ExpenseItem[];
  personalBudgets: BudgetItem[];
  personalGoals: SavingsGoalItem[];
}): Promise<void> {
  const { profile, activeCouple, personalExpenses, personalBudgets, personalGoals } = params;
  const nextArchived = Array.from(new Set([...profile.archivedCoupleIds, activeCouple.id])).slice(0, 50);

  try {
    // Keep couple archive + user activeCoupleId + coupleCode reset in the FIRST atomic batch
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [
      (batch) =>
        batch.update(doc(db, 'couples', activeCouple.id), {
          status: 'archived',
          archivedAt: serverTimestamp(),
          partner1SharesPersonal: false,
          partner2SharesPersonal: false,
          updatedAt: serverTimestamp(),
        }),
      (batch) =>
        batch.update(doc(db, 'users', profile.uid), {
          activeCoupleId: null,
          archivedCoupleIds: nextArchived,
          sharePersonalTabWithPartner: false,
          updatedAt: serverTimestamp(),
        }),
      (batch) =>
        batch.update(doc(db, 'coupleCodes', profile.coupleCode), {
          activeCoupleId: null,
          updatedAt: serverTimestamp(),
        }),
    ];

    // Revoke any partner read-only access on personal items
    for (const exp of personalExpenses) {
      if (exp.ownerUid === profile.uid && exp.sharedViewerUid !== null) {
        ops.push((batch) =>
          batch.update(doc(db, 'expenses', exp.id), {
            sharedViewerUid: null,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
    for (const b of personalBudgets) {
      if (b.ownerUid === profile.uid && b.sharedViewerUid !== null) {
        ops.push((batch) =>
          batch.update(doc(db, 'budgets', b.id), {
            sharedViewerUid: null,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }
    for (const g of personalGoals) {
      if (g.ownerUid === profile.uid && g.sharedViewerUid !== null) {
        ops.push((batch) =>
          batch.update(doc(db, 'savingsGoals', g.id), {
            sharedViewerUid: null,
            updatedAt: serverTimestamp(),
          })
        );
      }
    }

    await commitChunkedOps(ops);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `couples/${activeCouple.id}`);
  }
}

export async function regenerateCoupleCode(profile: UserProfile): Promise<string> {
  if (profile.activeCoupleId) {
    throw new Error('Disconnect from your current couple before generating a new invite code.');
  }
  const newCode = generateCoupleCode();
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'coupleCodes', profile.coupleCode));
    batch.set(doc(db, 'coupleCodes', newCode), {
      ownerUid: profile.uid,
      ownerName: profile.displayName,
      ownerAvatar: profile.avatarUrl,
      baseCurrency: profile.baseCurrency,
      activeCoupleId: null,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'users', profile.uid), {
      coupleCode: newCode,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return newCode;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `coupleCodes/${newCode}`);
  }
}

export async function deleteAccountCascade(params: {
  profile: UserProfile;
  activeCouple: CoupleWorkspace | null;
  personalExpenses: ExpenseItem[];
  personalBudgets: BudgetItem[];
  personalGoals: SavingsGoalItem[];
}): Promise<void> {
  const { profile, activeCouple, personalExpenses, personalBudgets, personalGoals } = params;

  if (activeCouple && activeCouple.status === 'active') {
    await disconnectCouple({
      profile,
      activeCouple,
      personalExpenses,
      personalBudgets,
      personalGoals,
    });
  }

  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const exp of personalExpenses) {
      if (exp.ownerUid === profile.uid && exp.scope === 'personal') {
        ops.push((batch) => batch.delete(doc(db, 'expenses', exp.id)));
      }
    }
    for (const b of personalBudgets) {
      if (b.ownerUid === profile.uid && b.scope === 'personal') {
        ops.push((batch) => batch.delete(doc(db, 'budgets', b.id)));
      }
    }
    for (const g of personalGoals) {
      if (g.ownerUid === profile.uid && g.scope === 'personal') {
        ops.push((batch) => batch.delete(doc(db, 'savingsGoals', g.id)));
      }
    }
    ops.push((batch) => batch.delete(doc(db, 'coupleCodes', profile.coupleCode)));
    ops.push((batch) => batch.delete(doc(db, 'users', profile.uid)));
    await commitChunkedOps(ops);

    if (auth.currentUser) {
      await deleteUser(auth.currentUser);
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `users/${profile.uid}`);
  }
}

// ============================================================================
// Expenses CRUD & Statement Import
// ============================================================================

export function subscribePersonalExpenses(
  uid: string,
  onData: (expenses: ExpenseItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'expenses'),
    where('scope', '==', 'personal'),
    where('ownerUid', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'expenses(personal)', onError)
  );
}

export function subscribeSharedExpenses(
  uid: string,
  onData: (expenses: ExpenseItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'expenses'),
    where('scope', '==', 'shared'),
    where('partnerUids', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'expenses(shared)', onError)
  );
}

export function subscribePartnerPersonalExpenses(
  viewerUid: string,
  ownerUid: string,
  onData: (expenses: ExpenseItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'expenses'),
    where('scope', '==', 'personal'),
    where('ownerUid', '==', ownerUid),
    where('sharedViewerUid', '==', viewerUid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'expenses(partner_personal)', onError)
  );
}

export async function createExpense(params: {
  scope: ExpenseScope;
  ownerUid: string;
  sharedViewerUid: string | null;
  couple: CoupleWorkspace | null;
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
  source: ExpenseSource;
}): Promise<string> {
  const id = generateDocId('exp');
  const path = `expenses/${id}`;
  const isShared = params.scope === 'shared' && params.couple !== null;

  try {
    await setDoc(doc(db, 'expenses', id), {
      scope: isShared ? 'shared' : 'personal',
      ownerUid: params.ownerUid,
      sharedViewerUid: isShared ? null : params.sharedViewerUid,
      coupleId: isShared ? params.couple!.id : null,
      partnerUids: isShared ? params.couple!.partnerUids : [],
      title: params.title.trim().slice(0, 140) || 'Expense',
      category: params.category.trim().slice(0, 40) || 'Other',
      date: params.date,
      paidByUid: isShared ? params.paidByUid : params.ownerUid,
      originalAmount: roundMoney(params.originalAmount),
      originalCurrency: params.originalCurrency,
      exchangeRate: Number(params.exchangeRate.toFixed(6)),
      baseAmount: roundMoney(params.baseAmount),
      splitType: isShared ? params.splitType : 'equal',
      splits: isShared ? params.splits : { [params.ownerUid]: roundMoney(params.baseAmount) },
      isSettled: false,
      source: params.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateExpense(params: {
  existing: ExpenseItem;
  couple: CoupleWorkspace | null;
  nextScope: ExpenseScope;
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
}): Promise<void> {
  const { existing, couple, nextScope } = params;
  const path = `expenses/${existing.id}`;
  const convertingToShared = existing.scope === 'personal' && nextScope === 'shared' && couple !== null;

  try {
    if (convertingToShared) {
      await updateDoc(doc(db, 'expenses', existing.id), {
        scope: 'shared',
        sharedViewerUid: null,
        coupleId: couple!.id,
        partnerUids: couple!.partnerUids,
        title: params.title.trim().slice(0, 140) || 'Expense',
        category: params.category.trim().slice(0, 40) || 'Other',
        date: params.date,
        paidByUid: params.paidByUid,
        originalAmount: roundMoney(params.originalAmount),
        originalCurrency: params.originalCurrency,
        exchangeRate: Number(params.exchangeRate.toFixed(6)),
        baseAmount: roundMoney(params.baseAmount),
        splitType: params.splitType,
        splits: params.splits,
        isSettled: false,
        updatedAt: serverTimestamp(),
      });
    } else if (existing.scope === 'shared') {
      await updateDoc(doc(db, 'expenses', existing.id), {
        title: params.title.trim().slice(0, 140) || 'Expense',
        category: params.category.trim().slice(0, 40) || 'Other',
        date: params.date,
        paidByUid: params.paidByUid,
        originalAmount: roundMoney(params.originalAmount),
        originalCurrency: params.originalCurrency,
        exchangeRate: Number(params.exchangeRate.toFixed(6)),
        baseAmount: roundMoney(params.baseAmount),
        splitType: params.splitType,
        splits: params.splits,
        updatedAt: serverTimestamp(),
      });
    } else {
      await updateDoc(doc(db, 'expenses', existing.id), {
        title: params.title.trim().slice(0, 140) || 'Expense',
        category: params.category.trim().slice(0, 40) || 'Other',
        date: params.date,
        originalAmount: roundMoney(params.originalAmount),
        originalCurrency: params.originalCurrency,
        exchangeRate: Number(params.exchangeRate.toFixed(6)),
        baseAmount: roundMoney(params.baseAmount),
        splits: { [existing.ownerUid]: roundMoney(params.baseAmount) },
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteExpense(expenseId: string): Promise<void> {
  const path = `expenses/${expenseId}`;
  try {
    await deleteDoc(doc(db, 'expenses', expenseId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function importStagedExpenses(params: {
  items: StagedStatementItem[];
  ownerUid: string;
  sharedViewerUid: string | null;
  activeCouple: CoupleWorkspace | null;
}): Promise<number> {
  const { items, ownerUid, sharedViewerUid, activeCouple } = params;
  const selected = items.filter((item) => item.selected && item.amount > 0);
  if (selected.length === 0) return 0;

  try {
    const ops: Array<(batch: ReturnType<typeof writeBatch>) => void> = [];
    for (const item of selected) {
      const id = generateDocId('exp');
      const isShared = item.scope === 'shared' && activeCouple !== null;
      const baseAmount = roundMoney(item.amount * item.exchangeRate);

      const splits = isShared
        ? computeSharedSplits({
            baseAmount,
            splitType: item.splitType,
            partner1Uid: activeCouple!.partner1Uid,
            partner2Uid: activeCouple!.partner2Uid,
            paidByUid: ownerUid,
            partner1Pct: item.partner1Pct,
          })
        : { [ownerUid]: baseAmount };

      ops.push((batch) =>
        batch.set(doc(db, 'expenses', id), {
          scope: isShared ? 'shared' : 'personal',
          ownerUid,
          sharedViewerUid: isShared ? null : sharedViewerUid,
          coupleId: isShared ? activeCouple!.id : null,
          partnerUids: isShared ? activeCouple!.partnerUids : [],
          title: item.title.trim().slice(0, 140) || 'Imported Expense',
          category: item.category.trim().slice(0, 40) || 'Other',
          date: item.date,
          paidByUid: ownerUid,
          originalAmount: roundMoney(item.amount),
          originalCurrency: item.currency,
          exchangeRate: Number(item.exchangeRate.toFixed(6)),
          baseAmount,
          splitType: isShared ? item.splitType : 'equal',
          splits,
          isSettled: false,
          source: 'statement_import',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
    }
    await commitChunkedOps(ops);
    return selected.length;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'expenses(batch_import)');
  }
}

// ============================================================================
// Settlements
// ============================================================================

export function subscribeSettlements(
  uid: string,
  onData: (settlements: SettlementItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(collection(db, 'settlements'), where('partnerUids', 'array-contains', uid));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SettlementItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'settlements', onError)
  );
}

export async function createSettlement(params: {
  couple: CoupleWorkspace;
  fromUid: string;
  toUid: string;
  amount: number;
  date: string;
  note: string;
}): Promise<string> {
  const id = generateDocId('stl');
  const path = `settlements/${id}`;
  try {
    await setDoc(doc(db, 'settlements', id), {
      coupleId: params.couple.id,
      partnerUids: params.couple.partnerUids,
      fromUid: params.fromUid,
      toUid: params.toUid,
      amount: roundMoney(params.amount),
      date: params.date,
      note: params.note.trim().slice(0, 200),
      createdAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteSettlement(settlementId: string): Promise<void> {
  const path = `settlements/${settlementId}`;
  try {
    await deleteDoc(doc(db, 'settlements', settlementId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Monthly Category Budgets
// ============================================================================

export function subscribePersonalBudgets(
  uid: string,
  onData: (budgets: BudgetItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'budgets'),
    where('scope', '==', 'personal'),
    where('ownerUid', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BudgetItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'budgets(personal)', onError)
  );
}

export function subscribeSharedBudgets(
  uid: string,
  onData: (budgets: BudgetItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'budgets'),
    where('scope', '==', 'shared'),
    where('partnerUids', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BudgetItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'budgets(shared)', onError)
  );
}

export function subscribePartnerPersonalBudgets(
  viewerUid: string,
  ownerUid: string,
  onData: (budgets: BudgetItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'budgets'),
    where('scope', '==', 'personal'),
    where('ownerUid', '==', ownerUid),
    where('sharedViewerUid', '==', viewerUid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<BudgetItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'budgets(partner_personal)', onError)
  );
}

export async function createBudget(params: {
  scope: ExpenseScope;
  ownerUid: string;
  sharedViewerUid: string | null;
  couple: CoupleWorkspace | null;
  category: string;
  monthlyLimit: number;
  rolloverMode: RolloverMode;
}): Promise<string> {
  const id = generateDocId('bdg');
  const path = `budgets/${id}`;
  const isShared = params.scope === 'shared' && params.couple !== null;

  try {
    await setDoc(doc(db, 'budgets', id), {
      scope: isShared ? 'shared' : 'personal',
      ownerId: isShared ? params.couple!.id : params.ownerUid,
      ownerUid: params.ownerUid,
      sharedViewerUid: isShared ? null : params.sharedViewerUid,
      partnerUids: isShared ? params.couple!.partnerUids : [],
      category: params.category.trim().slice(0, 40),
      monthlyLimit: roundMoney(params.monthlyLimit),
      rolloverMode: params.rolloverMode,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateBudget(params: {
  budgetId: string;
  category: string;
  monthlyLimit: number;
  rolloverMode: RolloverMode;
}): Promise<void> {
  const path = `budgets/${params.budgetId}`;
  try {
    await updateDoc(doc(db, 'budgets', params.budgetId), {
      category: params.category.trim().slice(0, 40),
      monthlyLimit: roundMoney(params.monthlyLimit),
      rolloverMode: params.rolloverMode,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteBudget(budgetId: string): Promise<void> {
  const path = `budgets/${budgetId}`;
  try {
    await deleteDoc(doc(db, 'budgets', budgetId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// ============================================================================
// Savings Goals (Personal & Shared)
// ============================================================================

export function subscribePersonalGoals(
  uid: string,
  onData: (goals: SavingsGoalItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'savingsGoals'),
    where('scope', '==', 'personal'),
    where('ownerUid', '==', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavingsGoalItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'savingsGoals(personal)', onError)
  );
}

export function subscribeSharedGoals(
  uid: string,
  onData: (goals: SavingsGoalItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'savingsGoals'),
    where('scope', '==', 'shared'),
    where('partnerUids', 'array-contains', uid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavingsGoalItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'savingsGoals(shared)', onError)
  );
}

export function subscribePartnerPersonalGoals(
  viewerUid: string,
  ownerUid: string,
  onData: (goals: SavingsGoalItem[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const q = query(
    collection(db, 'savingsGoals'),
    where('scope', '==', 'personal'),
    where('ownerUid', '==', ownerUid),
    where('sharedViewerUid', '==', viewerUid)
  );
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SavingsGoalItem, 'id'>) })));
    },
    (error) => reportSnapshotError(error, OperationType.LIST, 'savingsGoals(partner_personal)', onError)
  );
}

export async function createSavingsGoal(params: {
  scope: ExpenseScope;
  ownerUid: string;
  sharedViewerUid: string | null;
  couple: CoupleWorkspace | null;
  title: string;
  targetAmount: number;
  initialAmount: number;
  targetDate: string | null;
}): Promise<string> {
  const id = generateDocId('gol');
  const path = `savingsGoals/${id}`;
  const isShared = params.scope === 'shared' && params.couple !== null;
  const cleanInitial = roundMoney(Math.max(0, params.initialAmount));
  const initialContributions: GoalContribution[] =
    cleanInitial > 0
      ? [
          {
            uid: params.ownerUid,
            amount: cleanInitial,
            date: new Date().toISOString().slice(0, 10),
            note: 'Initial deposit',
          },
        ]
      : [];

  try {
    await setDoc(doc(db, 'savingsGoals', id), {
      scope: isShared ? 'shared' : 'personal',
      ownerId: isShared ? params.couple!.id : params.ownerUid,
      ownerUid: params.ownerUid,
      sharedViewerUid: isShared ? null : params.sharedViewerUid,
      partnerUids: isShared ? params.couple!.partnerUids : [],
      title: params.title.trim().slice(0, 100) || 'Savings Goal',
      targetAmount: roundMoney(params.targetAmount),
      currentAmount: cleanInitial,
      targetDate: params.targetDate || null,
      contributions: initialContributions,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function logGoalContribution(params: {
  goal: SavingsGoalItem;
  uid: string;
  deltaAmount: number; // positive deposit or negative withdrawal
  date: string;
  note: string;
}): Promise<void> {
  const { goal, uid, deltaAmount, date, note } = params;
  const nextCurrent = roundMoney(Math.max(0, goal.currentAmount + deltaAmount));
  const nextEntry: GoalContribution = {
    uid,
    amount: roundMoney(deltaAmount),
    date,
    note: note.trim().slice(0, 120),
  };
  // Enforce blueprint max 100 entries on contributions array
  const nextContributions = [...goal.contributions, nextEntry].slice(-100);
  const path = `savingsGoals/${goal.id}`;

  try {
    await updateDoc(doc(db, 'savingsGoals', goal.id), {
      currentAmount: nextCurrent,
      contributions: nextContributions,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateSavingsGoal(params: {
  goalId: string;
  title: string;
  targetAmount: number;
  targetDate: string | null;
}): Promise<void> {
  const path = `savingsGoals/${params.goalId}`;
  try {
    await updateDoc(doc(db, 'savingsGoals', params.goalId), {
      title: params.title.trim().slice(0, 100) || 'Savings Goal',
      targetAmount: roundMoney(params.targetAmount),
      targetDate: params.targetDate || null,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteSavingsGoal(goalId: string): Promise<void> {
  const path = `savingsGoals/${goalId}`;
  try {
    await deleteDoc(doc(db, 'savingsGoals', goalId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// Helper for fetching archived couple data cleanly when exporting
export async function fetchCoupleExpensesOnce(coupleId: string, uid: string): Promise<ExpenseItem[]> {
  try {
    const q = query(
      collection(db, 'expenses'),
      where('scope', '==', 'shared'),
      where('partnerUids', 'array-contains', uid)
    );
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => ({ id: d.id, ...(d.data() as Omit<ExpenseItem, 'id'>) }))
      .filter((e) => e.coupleId === coupleId);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, `expenses(couple:${coupleId})`);
  }
}
