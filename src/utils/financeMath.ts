import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  SUPPORTED_CURRENCIES,
  type BudgetItem,
  type CoupleWorkspace,
  type CurrencyCode,
  type ExpenseItem,
  type SavingsGoalItem,
  type SettlementItem,
  type SplitType,
} from '../types/finance';

export function roundMoney(val: number): number {
  return Math.round((val + Number.EPSILON) * 100) / 100;
}

export function getCurrencySymbol(code: string): string {
  const found = SUPPORTED_CURRENCIES.find((c) => c.code === code);
  return found ? found.symbol : code;
}

export function formatCurrency(amount: number, currency: CurrencyCode | string = 'EUR'): string {
  const decimals = currency === 'JPY' ? 0 : 2;
  try {
    return new Intl.NumberFormat('en-IE', {
      style: 'currency',
      currency,
      minimumFractionDigits: decimals,
      maximumFractionDigits: decimals,
    }).format(amount);
  } catch {
    const sym = getCurrencySymbol(currency);
    return `${sym}${amount.toFixed(decimals)}`;
  }
}

export function getCurrentMonthKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
}

export function formatMonthLabel(monthKey: string): string {
  const [y, m] = monthKey.split('-').map(Number);
  if (!y || !m) return monthKey;
  const date = new Date(y, m - 1, 1);
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

export function generateCoupleCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let result = '';
  const randomValues = new Uint32Array(12);
  crypto.getRandomValues(randomValues);
  for (let i = 0; i < 12; i++) {
    result += chars[randomValues[i] % chars.length];
  }
  return result;
}

export function generateDocId(prefix: string): string {
  const bytes = new Uint8Array(8);
  crypto.getRandomValues(bytes);
  const hex = Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  return `${prefix}_${Date.now().toString(36)}_${hex}`;
}

export function computeSharedSplits(params: {
  baseAmount: number;
  splitType: SplitType;
  partner1Uid: string;
  partner2Uid: string;
  paidByUid: string;
  partner1Pct?: number;
  exactPartner1?: number;
  exactPartner2?: number;
}): Record<string, number> {
  const total = roundMoney(params.baseAmount);
  const { splitType, partner1Uid, partner2Uid, paidByUid } = params;

  if (splitType === 'equal') {
    const half = roundMoney(total / 2);
    const remainder = roundMoney(total - half);
    return {
      [partner1Uid]: half,
      [partner2Uid]: remainder,
    };
  }

  if (splitType === 'percentage') {
    const pct1 = Math.max(0, Math.min(100, params.partner1Pct ?? 50));
    const p1Share = roundMoney((total * pct1) / 100);
    const p2Share = roundMoney(total - p1Share);
    return {
      [partner1Uid]: p1Share,
      [partner2Uid]: p2Share,
    };
  }

  if (splitType === 'exact') {
    const p1 = roundMoney(Math.max(0, params.exactPartner1 ?? 0));
    const p2 = roundMoney(Math.max(0, params.exactPartner2 ?? roundMoney(total - p1)));
    return {
      [partner1Uid]: p1,
      [partner2Uid]: p2,
    };
  }

  // full_partner: 100% owed by the partner who did NOT pay
  const otherUid = paidByUid === partner1Uid ? partner2Uid : partner1Uid;
  return {
    [paidByUid]: 0,
    [otherUid]: total,
  };
}

export interface CoupleBalanceSummary {
  partner1Paid: number;
  partner2Paid: number;
  partner1OwedShare: number;
  partner2OwedShare: number;
  partner1SettledOut: number;
  partner2SettledOut: number;
  /** Positive means partner2 owes partner1; negative means partner1 owes partner2 */
  netBalance: number;
  debtorUid: string | null;
  creditorUid: string | null;
  amountOwed: number;
  totalSharedSpent: number;
  unsettledCount: number;
}

export function calculateCoupleBalance(
  couple: CoupleWorkspace,
  sharedExpenses: ExpenseItem[],
  settlements: SettlementItem[]
): CoupleBalanceSummary {
  const { partner1Uid, partner2Uid } = couple;

  let partner1Paid = 0;
  let partner2Paid = 0;
  let partner1OwedShare = 0;
  let partner2OwedShare = 0;
  let totalSharedSpent = 0;
  let unsettledCount = 0;

  for (const exp of sharedExpenses) {
    if (exp.scope !== 'shared' || exp.coupleId !== couple.id) continue;
    totalSharedSpent += exp.baseAmount;
    if (exp.isSettled) continue;

    unsettledCount += 1;
    if (exp.paidByUid === partner1Uid) {
      partner1Paid += exp.baseAmount;
    } else if (exp.paidByUid === partner2Uid) {
      partner2Paid += exp.baseAmount;
    }
    partner1OwedShare += exp.splits[partner1Uid] ?? 0;
    partner2OwedShare += exp.splits[partner2Uid] ?? 0;
  }

  let partner1SettledOut = 0;
  let partner2SettledOut = 0;

  for (const s of settlements) {
    if (s.coupleId !== couple.id) continue;
    if (s.fromUid === partner1Uid && s.toUid === partner2Uid) {
      partner1SettledOut += s.amount;
    } else if (s.fromUid === partner2Uid && s.toUid === partner1Uid) {
      partner2SettledOut += s.amount;
    }
  }

  // Partner1 net position = (what P1 paid - P1's share) + (what P1 already reimbursed P2) - (what P2 already reimbursed P1)
  const netBalance = roundMoney(
    partner1Paid - partner1OwedShare + partner1SettledOut - partner2SettledOut
  );

  const amountOwed = Math.abs(netBalance);
  let debtorUid: string | null = null;
  let creditorUid: string | null = null;

  if (amountOwed >= 0.01) {
    if (netBalance > 0) {
      // Partner 1 overpaid -> Partner 2 owes Partner 1
      debtorUid = partner2Uid;
      creditorUid = partner1Uid;
    } else {
      // Partner 2 overpaid -> Partner 1 owes Partner 2
      debtorUid = partner1Uid;
      creditorUid = partner2Uid;
    }
  }

  return {
    partner1Paid: roundMoney(partner1Paid),
    partner2Paid: roundMoney(partner2Paid),
    partner1OwedShare: roundMoney(partner1OwedShare),
    partner2OwedShare: roundMoney(partner2OwedShare),
    partner1SettledOut: roundMoney(partner1SettledOut),
    partner2SettledOut: roundMoney(partner2SettledOut),
    netBalance,
    debtorUid,
    creditorUid,
    amountOwed: amountOwed >= 0.01 ? roundMoney(amountOwed) : 0,
    totalSharedSpent: roundMoney(totalSharedSpent),
    unsettledCount,
  };
}

export interface BudgetStatus {
  budget: BudgetItem;
  spentThisMonth: number;
  carryOverAmount: number;
  effectiveLimit: number;
  remaining: number;
  percentUsed: number;
  tier: 'healthy' | 'warning' | 'exceeded';
}

function listMonthsBetween(startMonth: string, endMonth: string): string[] {
  const [sy, sm] = startMonth.split('-').map(Number);
  const [ey, em] = endMonth.split('-').map(Number);
  if (!sy || !sm || !ey || !em) return [endMonth];
  const months: string[] = [];
  let y = sy;
  let m = sm;
  let guard = 0;
  while ((y < ey || (y === ey && m <= em)) && guard < 36) {
    months.push(`${y}-${String(m).padStart(2, '0')}`);
    m += 1;
    if (m > 12) {
      m = 1;
      y += 1;
    }
    guard += 1;
  }
  return months;
}

export function calculateBudgetStatus(
  budget: BudgetItem,
  scopedExpenses: ExpenseItem[],
  selectedMonth: string,
  userUidForPersonalShare?: string
): BudgetStatus {
  const categoryExpenses = scopedExpenses.filter((e) => e.category === budget.category);

  const amountForExpense = (e: ExpenseItem): number => {
    if (budget.scope === 'personal' && e.scope === 'shared' && userUidForPersonalShare) {
      return e.splits[userUidForPersonalShare] ?? 0;
    }
    return e.baseAmount;
  };

  const spendByMonth = new Map<string, number>();
  let earliestMonth = selectedMonth;

  for (const exp of categoryExpenses) {
    const mk = exp.date.slice(0, 7);
    if (!mk || mk > selectedMonth) continue;
    if (mk < earliestMonth) earliestMonth = mk;
    spendByMonth.set(mk, (spendByMonth.get(mk) ?? 0) + amountForExpense(exp));
  }

  const spentThisMonth = roundMoney(spendByMonth.get(selectedMonth) ?? 0);
  let carryOverAmount = 0;

  if (budget.rolloverMode === 'rollover' && earliestMonth < selectedMonth) {
    const timeline = listMonthsBetween(earliestMonth, selectedMonth);
    let runningBalance = 0;
    for (let i = 0; i < timeline.length - 1; i++) {
      const mk = timeline[i];
      const spent = spendByMonth.get(mk) ?? 0;
      runningBalance = roundMoney(runningBalance + budget.monthlyLimit - spent);
    }
    carryOverAmount = runningBalance;
  }

  const effectiveLimit = roundMoney(Math.max(0.01, budget.monthlyLimit + carryOverAmount));
  const remaining = roundMoney(effectiveLimit - spentThisMonth);
  const percentUsed = effectiveLimit > 0 ? Math.round((spentThisMonth / effectiveLimit) * 100) : 100;

  let tier: 'healthy' | 'warning' | 'exceeded' = 'healthy';
  if (percentUsed >= 100) {
    tier = 'exceeded';
  } else if (percentUsed >= 80) {
    tier = 'warning';
  }

  return {
    budget,
    spentThisMonth,
    carryOverAmount,
    effectiveLimit,
    remaining,
    percentUsed,
    tier,
  };
}

export function downloadMonthlyCsv(params: {
  couple: CoupleWorkspace;
  monthKey: string;
  expenses: ExpenseItem[];
  settlements: SettlementItem[];
}): void {
  const { couple, monthKey, expenses, settlements } = params;
  const monthExpenses = expenses
    .filter((e) => e.scope === 'shared' && e.coupleId === couple.id && (monthKey === 'ALL' || e.date.startsWith(monthKey)))
    .sort((a, b) => b.date.localeCompare(a.date));

  const nameFor = (uid: string) =>
    uid === couple.partner1Uid ? couple.partner1Name : uid === couple.partner2Uid ? couple.partner2Name : uid;

  const sanitizeFileSegment = (segment: string) =>
    segment.replace(/[^a-zA-Z0-9_-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 40) || 'Export';

  const escapeCsv = (value: string | number | boolean) => {
    let str = String(value);
    // Neutralize spreadsheet formula triggers (=, +, -, @, tab, CR) unless plain numeric value
    if (
      typeof value === 'string' &&
      /^[=+\-@\t\r]/.test(str) &&
      !/^-?\d+(\.\d+)?$/.test(str)
    ) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const headers = [
    'Date',
    'Description',
    'Category',
    'Paid By',
    'Original Amount',
    'Original Currency',
    'Locked FX Rate',
    `Base Amount (${couple.baseCurrency})`,
    'Split Mode',
    `${couple.partner1Name} Share (${couple.baseCurrency})`,
    `${couple.partner2Name} Share (${couple.baseCurrency})`,
    'Status',
  ];

  const rows = monthExpenses.map((e) => [
    e.date,
    e.title,
    e.category,
    nameFor(e.paidByUid),
    e.originalAmount.toFixed(2),
    e.originalCurrency,
    e.exchangeRate.toFixed(6),
    e.baseAmount.toFixed(2),
    e.splitType,
    (e.splits[couple.partner1Uid] ?? 0).toFixed(2),
    (e.splits[couple.partner2Uid] ?? 0).toFixed(2),
    e.isSettled ? 'Settled' : 'Open',
  ]);

  const monthSettlements = settlements.filter(
    (s) => s.coupleId === couple.id && (monthKey === 'ALL' || s.date.startsWith(monthKey))
  );

  const lines = [headers.map(escapeCsv).join(','), ...rows.map((r) => r.map(escapeCsv).join(','))];

  if (monthSettlements.length > 0) {
    lines.push('');
    lines.push(['Settlement Date', 'From', 'To', `Amount (${couple.baseCurrency})`, 'Note'].map(escapeCsv).join(','));
    for (const s of monthSettlements) {
      lines.push(
        [s.date, nameFor(s.fromUid), nameFor(s.toUid), s.amount.toFixed(2), s.note || ''].map(escapeCsv).join(',')
      );
    }
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = `DuoSpend_${sanitizeFileSegment(couple.partner1Name)}_${sanitizeFileSegment(couple.partner2Name)}_${sanitizeFileSegment(monthKey)}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

export function downloadMonthlyPdf(params: {
  couple: CoupleWorkspace;
  monthKey: string;
  expenses: ExpenseItem[];
  settlements: SettlementItem[];
  budgets: BudgetItem[];
  goals: SavingsGoalItem[];
}): void {
  const { couple, monthKey, expenses, settlements, budgets, goals } = params;
  const docPdf = new jsPDF({ unit: 'pt', format: 'a4' });
  const currency = couple.baseCurrency;

  const monthExpenses = expenses
    .filter((e) => e.scope === 'shared' && e.coupleId === couple.id && e.date.startsWith(monthKey))
    .sort((a, b) => b.date.localeCompare(a.date));

  const monthSettlements = settlements.filter(
    (s) => s.coupleId === couple.id && s.date.startsWith(monthKey)
  );

  const balance = calculateCoupleBalance(couple, expenses, settlements);
  const nameFor = (uid: string) =>
    uid === couple.partner1Uid ? couple.partner1Name : uid === couple.partner2Uid ? couple.partner2Name : uid;

  // Header
  docPdf.setFillColor(91, 136, 179);
  docPdf.rect(0, 0, 595, 86, 'F');
  docPdf.setTextColor(255, 255, 255);
  docPdf.setFontSize(20);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text('DuoSpend Monthly Statement', 40, 40);
  docPdf.setFontSize(11);
  docPdf.setFont('helvetica', 'normal');
  docPdf.text(
    `${couple.partner1Name} & ${couple.partner2Name}  ·  ${formatMonthLabel(monthKey)}  ·  Base Currency: ${currency}`,
    40,
    62
  );

  // Summary Block
  const monthlyTotal = roundMoney(monthExpenses.reduce((acc, e) => acc + e.baseAmount, 0));
  docPdf.setTextColor(27, 40, 54);
  docPdf.setFontSize(12);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text('Period Overview', 40, 116);

  docPdf.setFontSize(10);
  docPdf.setFont('helvetica', 'normal');
  const settleLine =
    balance.debtorUid && balance.creditorUid
      ? `${nameFor(balance.debtorUid)} owes ${nameFor(balance.creditorUid)} ${formatCurrency(balance.amountOwed, currency)}`
      : 'All shared balances are settled';

  docPdf.text(`Monthly Shared Spend: ${formatCurrency(monthlyTotal, currency)} (${monthExpenses.length} transactions)`, 40, 136);
  docPdf.text(`Current Net Balance: ${settleLine}`, 40, 152);

  // Category Breakdown
  const byCategory = new Map<string, number>();
  for (const e of monthExpenses) {
    byCategory.set(e.category, (byCategory.get(e.category) ?? 0) + e.baseAmount);
  }
  const catRows = Array.from(byCategory.entries())
    .sort((a, b) => b[1] - a[1])
    .map(([cat, amt]) => {
      const matchedBudget = budgets.find((b) => b.category === cat);
      const budgetStatus = matchedBudget
        ? calculateBudgetStatus(matchedBudget, expenses, monthKey)
        : null;
      return [
        cat,
        formatCurrency(amt, currency),
        budgetStatus ? formatCurrency(budgetStatus.effectiveLimit, currency) : '—',
        budgetStatus ? `${budgetStatus.percentUsed}% (${matchedBudget?.rolloverMode})` : '—',
      ];
    });

  autoTable(docPdf, {
    startY: 172,
    head: [['Category', 'Spent', 'Monthly Budget', 'Status']],
    body: catRows.length > 0 ? catRows : [['No shared expenses in this period', '—', '—', '—']],
    headStyles: { fillColor: [91, 136, 179] },
    styles: { fontSize: 9 },
  });

  // Shared Savings Goals
  const afterCatY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 260;
  if (goals.length > 0) {
    docPdf.setFontSize(12);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text('Shared Savings Goals', 40, afterCatY + 26);

    autoTable(docPdf, {
      startY: afterCatY + 36,
      head: [['Goal', 'Saved', 'Target', 'Progress', 'Target Date']],
      body: goals.map((g) => [
        g.title,
        formatCurrency(g.currentAmount, currency),
        formatCurrency(g.targetAmount, currency),
        `${Math.min(100, Math.round((g.currentAmount / Math.max(1, g.targetAmount)) * 100))}%`,
        g.targetDate || 'Flexible',
      ]),
      headStyles: { fillColor: [91, 136, 179] },
      styles: { fontSize: 9 },
    });
  }

  // Shared Expenses Ledger
  const afterGoalsY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? afterCatY + 40;
  docPdf.setFontSize(12);
  docPdf.setFont('helvetica', 'bold');
  docPdf.text('Shared Expense Ledger', 40, afterGoalsY + 26);

  autoTable(docPdf, {
    startY: afterGoalsY + 36,
    head: [['Date', 'Title', 'Category', 'Paid By', 'Original', `Base (${currency})`, 'Split']],
    body:
      monthExpenses.length > 0
        ? monthExpenses.map((e) => [
            e.date,
            e.title,
            e.category,
            nameFor(e.paidByUid),
            `${e.originalAmount.toFixed(2)} ${e.originalCurrency}`,
            formatCurrency(e.baseAmount, currency),
            e.splitType,
          ])
        : [['—', 'No transactions', '—', '—', '—', '—', '—']],
    headStyles: { fillColor: [91, 136, 179] },
    styles: { fontSize: 8.5 },
  });

  // Settlements
  if (monthSettlements.length > 0) {
    const afterExpY = (docPdf as unknown as { lastAutoTable?: { finalY: number } }).lastAutoTable?.finalY ?? 500;
    docPdf.setFontSize(12);
    docPdf.setFont('helvetica', 'bold');
    docPdf.text('Settlements Recorded', 40, afterExpY + 26);
    autoTable(docPdf, {
      startY: afterExpY + 36,
      head: [['Date', 'From', 'To', 'Amount', 'Note']],
      body: monthSettlements.map((s) => [
        s.date,
        nameFor(s.fromUid),
        nameFor(s.toUid),
        formatCurrency(s.amount, currency),
        s.note || '—',
      ]),
      headStyles: { fillColor: [91, 136, 179] },
      styles: { fontSize: 8.5 },
    });
  }

  const safeMonth = monthKey.replace(/[^a-zA-Z0-9_-]+/g, '_').slice(0, 20) || 'Statement';
  docPdf.save(`DuoSpend_Statement_${safeMonth}.pdf`);
}
