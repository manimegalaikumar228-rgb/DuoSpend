import type { Timestamp } from 'firebase/firestore';

export const SUPPORTED_CURRENCIES = [
  { code: 'EUR', symbol: '€', name: 'Euro' },
  { code: 'USD', symbol: '$', name: 'US Dollar' },
  { code: 'GBP', symbol: '£', name: 'British Pound' },
  { code: 'CHF', symbol: 'CHF', name: 'Swiss Franc' },
  { code: 'JPY', symbol: '¥', name: 'Japanese Yen' },
  { code: 'CAD', symbol: 'CA$', name: 'Canadian Dollar' },
  { code: 'AUD', symbol: 'A$', name: 'Australian Dollar' },
  { code: 'SEK', symbol: 'kr', name: 'Swedish Krona' },
  { code: 'NOK', symbol: 'kr', name: 'Norwegian Krone' },
  { code: 'DKK', symbol: 'kr', name: 'Danish Krone' },
  { code: 'INR', symbol: '₹', name: 'Indian Rupee' },
  { code: 'SGD', symbol: 'S$', name: 'Singapore Dollar' },
  { code: 'NZD', symbol: 'NZ$', name: 'New Zealand Dollar' },
] as const;

export type CurrencyCode = (typeof SUPPORTED_CURRENCIES)[number]['code'];

export const EXPENSE_CATEGORIES = [
  'Groceries',
  'Dining',
  'Housing',
  'Utilities',
  'Transport',
  'Travel',
  'Shopping',
  'Health',
  'Entertainment',
  'Subscriptions',
  'Gifts',
  'Other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export type ExpenseScope = 'personal' | 'shared';
export type SplitType = 'equal' | 'percentage' | 'exact' | 'full_partner';
export type RolloverMode = 'reset' | 'rollover';
export type ExpenseSource = 'manual' | 'statement_import';
export type CoupleStatus = 'active' | 'archived';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  avatarUrl: string | null;
  baseCurrency: CurrencyCode;
  coupleCode: string;
  activeCoupleId: string | null;
  archivedCoupleIds: string[];
  sharePersonalTabWithPartner: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CoupleCodeRecord {
  code: string;
  ownerUid: string;
  ownerName: string;
  ownerAvatar: string | null;
  baseCurrency: CurrencyCode;
  activeCoupleId: string | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface CoupleWorkspace {
  id: string;
  status: CoupleStatus;
  inviteCode: string;
  partner1Uid: string;
  partner2Uid: string;
  partnerUids: [string, string];
  partner1Name: string;
  partner2Name: string;
  partner1Avatar: string | null;
  partner2Avatar: string | null;
  partner1SharesPersonal: boolean;
  partner2SharesPersonal: boolean;
  baseCurrency: CurrencyCode;
  defaultSplitRatio: {
    partner1: number;
    partner2: number;
  };
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
  archivedAt?: Timestamp | null;
}

export interface ExpenseItem {
  id: string;
  scope: ExpenseScope;
  ownerUid: string;
  sharedViewerUid: string | null;
  coupleId: string | null;
  partnerUids: string[];
  title: string;
  category: string;
  date: string; // YYYY-MM-DD
  paidByUid: string;
  originalAmount: number;
  originalCurrency: CurrencyCode;
  exchangeRate: number;
  baseAmount: number;
  splitType: SplitType;
  splits: Record<string, number>;
  isSettled: boolean;
  source: ExpenseSource;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface SettlementItem {
  id: string;
  coupleId: string;
  partnerUids: [string, string];
  fromUid: string;
  toUid: string;
  amount: number;
  date: string; // YYYY-MM-DD
  note: string;
  createdAt?: Timestamp | null;
}

export interface BudgetItem {
  id: string;
  scope: ExpenseScope;
  ownerId: string;
  ownerUid: string;
  sharedViewerUid: string | null;
  partnerUids: string[];
  category: string;
  monthlyLimit: number;
  rolloverMode: RolloverMode;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface GoalContribution {
  uid: string;
  amount: number;
  date: string;
  note: string;
}

export interface SavingsGoalItem {
  id: string;
  scope: ExpenseScope;
  ownerId: string;
  ownerUid: string;
  sharedViewerUid: string | null;
  partnerUids: string[];
  title: string;
  targetAmount: number;
  currentAmount: number;
  targetDate: string | null;
  contributions: GoalContribution[];
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface StagedStatementItem {
  id: string;
  selected: boolean;
  date: string;
  title: string;
  amount: number;
  currency: CurrencyCode;
  exchangeRate: number;
  category: string;
  isLikelyTransfer: boolean;
  scope: ExpenseScope;
  splitType: SplitType;
  partner1Pct: number;
}
