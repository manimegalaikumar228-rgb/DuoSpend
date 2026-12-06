/**
 * Phase 0 Security Rules Verification Specification (Dirty Dozen Test Matrix)
 *
 * Documents and verifies all 12 adversarial payloads against DuoSpend's
 * hardened Firestore security rules (`firestore.rules`).
 * Designed for execution against the Firebase Rules Unit Testing Emulator
 * when `@firebase/rules-unit-testing` is provisioned in CI.
 */

export interface DirtyDozenTestCase {
  id: number;
  name: string;
  pillar: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  actorUid: string;
  emailVerified: boolean;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const DIRTY_DOZEN_PAYLOADS: DirtyDozenTestCase[] = [
  {
    id: 1,
    name: 'PII Stalking on /users/{otherUid}',
    pillar: 'Pillar 6: PII Isolation',
    operation: 'get',
    path: '/users/userA',
    actorUid: 'userB',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'users allow get requires request.auth.uid == uid',
  },
  {
    id: 2,
    name: 'Invite Code Scraping via LIST /coupleCodes',
    pillar: 'Pillar 8: Secure List Queries',
    operation: 'list',
    path: '/coupleCodes',
    actorUid: 'attacker',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'coupleCodes explicitly sets allow list: if false',
  },
  {
    id: 3,
    name: 'Shadow Field Injection (isAdmin: true) on User Creation',
    pillar: 'Pillar 2: Validation Blueprints',
    operation: 'create',
    path: '/users/userA',
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      email: 'a@example.com',
      displayName: 'Alice',
      isAdmin: true,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidUserProfile enforces keys().hasOnly([...])',
  },
  {
    id: 4,
    name: 'Unverified Email Write Attempt',
    pillar: 'Verified Users Mandate',
    operation: 'create',
    path: '/expenses/exp_unverified',
    actorUid: 'userA',
    emailVerified: false,
    payload: {
      scope: 'personal',
      ownerUid: 'userA',
      title: 'Coffee',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerified() requires request.auth.token.email_verified == true',
  },
  {
    id: 5,
    name: 'Identity Spoofing on Personal Expense Creation',
    pillar: 'Pillar 2: Identity Integrity',
    operation: 'create',
    path: '/expenses/exp_spoof',
    actorUid: 'userB',
    emailVerified: true,
    payload: {
      scope: 'personal',
      ownerUid: 'userA',
      title: 'Spoofed Charge',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'expenses create checks incoming().ownerUid == request.auth.uid',
  },
  {
    id: 6,
    name: 'Archived Couple Shared Expense Mutation',
    pillar: 'Pillar 1: Master Gate & Terminal Locking',
    operation: 'create',
    path: '/expenses/exp_after_archive',
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      scope: 'shared',
      coupleId: 'archivedCouple1',
      partnerUids: ['userA', 'userB'],
      title: 'Post-disconnect charge',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isActiveCouplePartner() verifies couple.data.status == "active"',
  },
  {
    id: 7,
    name: 'Terminal State Re-opening on Archived Couple',
    pillar: 'Phase 4 Rule 6: Terminal State Locking',
    operation: 'update',
    path: '/couples/archivedCouple1',
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      status: 'active',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'couples update requires existing().status == "active"',
  },
  {
    id: 8,
    name: 'ID Poisoning via Oversized / Invalid Document ID',
    pillar: 'Pillar 3: Path Variable Hardening',
    operation: 'create',
    path: '/expenses/' + 'x'.repeat(200),
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      scope: 'personal',
      ownerUid: 'userA',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(expenseId) enforces size <= 128 and regex ^[a-zA-Z0-9_\\-]+$',
  },
  {
    id: 9,
    name: 'Timestamp Backdating on Expense Creation',
    pillar: 'Phase 4 Rule 13: Temporal Integrity',
    operation: 'create',
    path: '/expenses/exp_backdated',
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      createdAt: '2020-01-01T00:00:00Z',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'expenses create enforces incoming().createdAt == request.time',
  },
  {
    id: 10,
    name: 'Value Poisoning on Budget Update (Negative Limit)',
    pillar: 'Pillar 2 & Phase 5 Value Poisoning Guard',
    operation: 'update',
    path: '/budgets/budget_1',
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      monthlyLimit: -500,
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidBudget enforces monthlyLimit is number && monthlyLimit > 0',
  },
  {
    id: 11,
    name: 'Read-Only Partner Tampering with Personal Expense',
    pillar: 'Pillar 4: Tiered Identity Logic',
    operation: 'update',
    path: '/expenses/personal_of_userA',
    actorUid: 'userB',
    emailVerified: true,
    payload: {
      title: 'Tampered',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'personal expense update requires existing().ownerUid == request.auth.uid',
  },
  {
    id: 12,
    name: 'Resource Exhaustion via Oversized Contributions Array & Title',
    pillar: 'Pillar 5: Total Array Guarding & Size Limits',
    operation: 'update',
    path: '/savingsGoals/goal_1',
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      title: 'A'.repeat(2000),
      contributions: Array.from({ length: 105 }, () => ({ uid: 'userA', amount: 1, date: '2026-12-01', note: '' })),
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidSavingsGoal enforces title.size() <= 100 && contributions.size() <= 100',
  },
  {
    id: 13,
    name: 'Stale Partner Personal Expense Read After Disconnect',
    pillar: 'Instant Access Revocation',
    operation: 'get',
    path: '/expenses/personal_of_userB',
    actorUid: 'userA',
    emailVerified: true,
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'hasActiveSharedPersonalAccess verifies active couple status and owner sharesPersonal flag',
  },
  {
    id: 14,
    name: 'Invite Code Hijack Using Pre-Existing Couple Document',
    pillar: 'Atomic Pairing Integrity',
    operation: 'update',
    path: '/coupleCodes/DUO-ABCD',
    actorUid: 'attacker',
    emailVerified: true,
    payload: {
      activeCoupleId: 'alreadyExistingCouple',
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'coupleCodes update requires !exists(couple) and getAfter(couple) matching inviteCode, partner1Uid, partner2Uid',
  },
  {
    id: 15,
    name: 'Expense Splits Poisoning With Negative or Non-Numeric Values',
    pillar: 'Financial Integrity Validation',
    operation: 'create',
    path: '/expenses/exp_bad_splits',
    actorUid: 'userA',
    emailVerified: true,
    payload: {
      scope: 'shared',
      coupleId: 'activeCouple1',
      partnerUids: ['userA', 'userB'],
      splits: { userA: -99999, userB: 'NaN' },
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidExpenseSplits requires exact partner keys and non-negative finite numbers <= 100000000',
  },
  {
    id: 16,
    name: 'Unverified Email Probing of Couple Invite Code',
    pillar: 'Verified Users Mandate',
    operation: 'get',
    path: '/coupleCodes/DUO-ABCD',
    actorUid: 'unverifiedUser',
    emailVerified: false,
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'coupleCodes allow get requires isVerified()',
  },
];

