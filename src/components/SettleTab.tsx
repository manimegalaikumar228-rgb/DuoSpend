import React, { useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  FileText,
  Scale,
  Trash2,
  X,
} from 'lucide-react';
import type {
  BudgetItem,
  CoupleWorkspace,
  ExpenseItem,
  SavingsGoalItem,
  SettlementItem,
  UserProfile,
} from '../types/finance';
import {
  calculateCoupleBalance,
  downloadMonthlyCsv,
  downloadMonthlyPdf,
  formatCurrency,
  formatMonthLabel,
} from '../utils/financeMath';
import { UserAvatar } from './AuthOnboarding';

interface SettleTabProps {
  profile: UserProfile;
  couple: CoupleWorkspace;
  sharedExpenses: ExpenseItem[];
  settlements: SettlementItem[];
  sharedBudgets: BudgetItem[];
  sharedGoals: SavingsGoalItem[];
  selectedMonth: string;
  onMonthChange: (month: string) => void;
  onRecordSettlement: (data: {
    fromUid: string;
    toUid: string;
    amount: number;
    date: string;
    note: string;
  }) => Promise<void>;
  onDeleteSettlement: (settlementId: string) => Promise<void>;
}

export function SettleTab({
  profile,
  couple,
  sharedExpenses,
  settlements,
  sharedBudgets,
  sharedGoals,
  selectedMonth,
  onMonthChange,
  onRecordSettlement,
  onDeleteSettlement,
}: SettleTabProps) {
  const coupleExpenses = sharedExpenses.filter((e) => e.coupleId === couple.id);
  const coupleSettlements = settlements
    .filter((s) => s.coupleId === couple.id)
    .sort((a, b) => b.date.localeCompare(a.date));

  const balance = calculateCoupleBalance(couple, coupleExpenses, coupleSettlements);
  const currency = couple.baseCurrency;

  const nameFor = (uid: string) =>
    uid === couple.partner1Uid ? couple.partner1Name : couple.partner2Name;

  const [modalOpen, setModalOpen] = useState(false);
  const [fromUid, setFromUid] = useState(balance.debtorUid || profile.uid);
  const [toUid, setToUid] = useState(
    balance.creditorUid ||
      (profile.uid === couple.partner1Uid ? couple.partner2Uid : couple.partner1Uid)
  );
  const [amount, setAmount] = useState(balance.amountOwed > 0 ? String(balance.amountOwed) : '');
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openSettlementModal = () => {
    const defaultFrom = balance.debtorUid || profile.uid;
    const defaultTo =
      balance.creditorUid ||
      (defaultFrom === couple.partner1Uid ? couple.partner2Uid : couple.partner1Uid);
    setFromUid(defaultFrom);
    setToUid(defaultTo);
    setAmount(balance.amountOwed > 0 ? balance.amountOwed.toFixed(2) : '');
    setDate(new Date().toISOString().slice(0, 10));
    setNote('');
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const amt = parseFloat(amount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter a reimbursement amount greater than 0.');
      return;
    }
    if (fromUid === toUid) {
      setError('Payer and recipient must be different partners.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await onRecordSettlement({
        fromUid,
        toUid,
        amount: amt,
        date,
        note,
      });
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record settlement.');
    } finally {
      setSaving(false);
    }
  };

  const monthExpenseCount = coupleExpenses.filter((e) => e.date.startsWith(selectedMonth)).length;

  return (
    <div className="space-y-6">
      {/* Primary Deterministic Balance Hero */}
      <section className="rounded-3xl sage-gradient text-white p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="space-y-2">
            <div className="flex items-center gap-2 text-xs text-white/80">
              <Scale className="w-4 h-4" />
              <span>Deterministic Net Balance · {couple.baseCurrency}</span>
            </div>

            {balance.debtorUid && balance.creditorUid ? (
              <>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight">
                  {nameFor(balance.debtorUid)} owes {nameFor(balance.creditorUid)}{' '}
                  <span className="tabular-nums">
                    {formatCurrency(balance.amountOwed, currency)}
                  </span>
                </h1>
                <p className="text-sm text-white/80 max-w-xl">
                  Calculated strictly from total paid minus split shares across{' '}
                  {balance.unsettledCount} shared expense{balance.unsettledCount === 1 ? '' : 's'}{' '}
                  and {coupleSettlements.length} recorded settlement
                  {coupleSettlements.length === 1 ? '' : 's'}.
                </p>
              </>
            ) : (
              <>
                <h1 className="text-2xl sm:text-3xl font-bold tracking-tight flex items-center gap-2.5">
                  <CheckCircle2 className="w-7 h-7 shrink-0" />
                  <span>All settled up</span>
                </h1>
                <p className="text-sm text-white/80">
                  Neither partner owes a balance. Shared expenses and reimbursements are completely even.
                </p>
              </>
            )}
          </div>

          <button
            type="button"
            onClick={openSettlementModal}
            className="min-h-[48px] px-6 py-3 rounded-2xl bg-white text-[#1B2836] text-sm font-semibold hover:bg-[#EFF4F8] transition-colors shrink-0 whitespace-nowrap"
          >
            Record settlement
          </button>
        </div>

        {/* Partner Contribution Ledger Breakdown */}
        <div className="mt-7 pt-6 border-t border-white/15 grid sm:grid-cols-2 gap-4">
          {[
            {
              uid: couple.partner1Uid,
              name: couple.partner1Name,
              avatar: couple.partner1Avatar,
              paid: balance.partner1Paid,
              share: balance.partner1OwedShare,
              settledOut: balance.partner1SettledOut,
            },
            {
              uid: couple.partner2Uid,
              name: couple.partner2Name,
              avatar: couple.partner2Avatar,
              paid: balance.partner2Paid,
              share: balance.partner2OwedShare,
              settledOut: balance.partner2SettledOut,
            },
          ].map((p) => (
            <div
              key={p.uid}
              className="rounded-2xl bg-white/10 px-4 py-3.5 flex items-center justify-between gap-4"
            >
              <div className="flex items-center gap-3 min-w-0">
                <UserAvatar name={p.name} avatarUrl={p.avatar} size="md" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold truncate">
                    {p.name}
                    {p.uid === profile.uid ? ' (You)' : ''}
                  </p>
                  <p className="text-xs text-white/75 tabular-nums">
                    Share owed: {formatCurrency(p.share, currency)}
                  </p>
                </div>
              </div>
              <div className="text-right shrink-0 tabular-nums">
                <p className="text-base font-bold">{formatCurrency(p.paid, currency)}</p>
                <p className="text-xs text-white/75">
                  Paid{p.settledOut > 0 ? ` · +${formatCurrency(p.settledOut, currency)} sent` : ''}
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>

      <div className="grid lg:grid-cols-12 gap-6 items-start">
        {/* Monthly Statement Export Card */}
        <section className="lg:col-span-5 bg-white rounded-3xl border border-[#DEE6EE] p-6 space-y-5">
          <div>
            <h2 className="text-lg font-bold text-[#1B2836]">Monthly Statements</h2>
            <p className="text-xs text-[#53697E]">
              Export detailed shared spreadsheets or clean printable monthly summaries.
            </p>
          </div>

          <div>
            <label htmlFor="export-month" className="block text-xs font-medium text-[#53697E] mb-1.5">
              Statement period
            </label>
            <input
              id="export-month"
              type="month"
              value={selectedMonth}
              onChange={(e) => onMonthChange(e.target.value)}
              className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm font-medium text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none tabular-nums"
            />
            <p className="text-xs text-[#687D91] mt-1.5">
              {formatMonthLabel(selectedMonth)} · {monthExpenseCount} shared expense
              {monthExpenseCount === 1 ? '' : 's'}
            </p>
          </div>

          <div className="space-y-2.5">
            <button
              type="button"
              onClick={() =>
                downloadMonthlyCsv({
                  couple,
                  monthKey: selectedMonth,
                  expenses: coupleExpenses,
                  settlements: coupleSettlements,
                })
              }
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl bg-[#EFF4F8] hover:bg-[#E1EAF2] text-[#1B2836] text-sm font-semibold flex items-center justify-between transition-colors"
            >
              <span className="inline-flex items-center gap-2.5">
                <FileSpreadsheet className="w-4 h-4 text-[#5B88B3]" />
                Download CSV
              </span>
              <Download className="w-4 h-4 text-[#53697E]" />
            </button>

            <button
              type="button"
              onClick={() =>
                downloadMonthlyPdf({
                  couple,
                  monthKey: selectedMonth,
                  expenses: coupleExpenses,
                  settlements: coupleSettlements,
                  budgets: sharedBudgets,
                  goals: sharedGoals,
                })
              }
              className="w-full min-h-[46px] px-4 py-2.5 rounded-xl sage-gradient text-white text-sm font-semibold flex items-center justify-between hover:opacity-95 transition-opacity"
            >
              <span className="inline-flex items-center gap-2.5">
                <FileText className="w-4 h-4" />
                Download PDF Summary
              </span>
              <Download className="w-4 h-4 text-white/85" />
            </button>
          </div>
        </section>

        {/* Settlement History Ledger */}
        <section className="lg:col-span-7 bg-white rounded-3xl border border-[#DEE6EE] p-6">
          <div className="flex items-center justify-between gap-4 mb-5">
            <div>
              <h2 className="text-lg font-bold text-[#1B2836]">Settlement History</h2>
              <p className="text-xs text-[#53697E]">
                Recorded full and partial reimbursements between partners
              </p>
            </div>
            <span className="text-xs text-[#687D91] tabular-nums">
              {coupleSettlements.length} total
            </span>
          </div>

          {coupleSettlements.length === 0 ? (
            <div className="py-10 text-center rounded-2xl bg-[#EFF4F8]/45 px-4">
              <p className="text-sm font-medium text-[#1B2836] mb-1">No settlements recorded yet</p>
              <p className="text-xs text-[#53697E]">
                When one partner transfers money to settle up, log it here to zero out or reduce the
                balance.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-[#EFF4F8]">
              {coupleSettlements.map((stl) => (
                <div
                  key={stl.id}
                  className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-semibold text-[#1B2836]">
                      <span>{nameFor(stl.fromUid)}</span>
                      <ArrowRight className="w-3.5 h-3.5 text-[#5B88B3] shrink-0" />
                      <span>{nameFor(stl.toUid)}</span>
                    </div>
                    <p className="text-xs text-[#687D91] mt-0.5 tabular-nums">
                      {stl.date}
                      {stl.note ? ` · ${stl.note}` : ''}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-sm font-bold tabular-nums text-[#3E6891]">
                      {formatCurrency(stl.amount, currency)}
                    </span>
                    <button
                      type="button"
                      onClick={() => void onDeleteSettlement(stl.id)}
                      className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#687D91] hover:text-[#C84B4B] hover:bg-[#FDF2F2]"
                      aria-label="Remove settlement entry"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Record Settlement Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] p-6 space-y-5 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#1B2836]">Record Settlement</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
                aria-label="Close settlement modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#53697E] mb-1.5">Who paid</label>
                  <select
                    value={fromUid}
                    onChange={(e) => {
                      const nextFrom = e.target.value;
                      setFromUid(nextFrom);
                      setToUid(
                        nextFrom === couple.partner1Uid ? couple.partner2Uid : couple.partner1Uid
                      );
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836]"
                  >
                    <option value={couple.partner1Uid}>{couple.partner1Name}</option>
                    <option value={couple.partner2Uid}>{couple.partner2Name}</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#53697E] mb-1.5">Paid to</label>
                  <select
                    value={toUid}
                    onChange={(e) => {
                      const nextTo = e.target.value;
                      setToUid(nextTo);
                      setFromUid(
                        nextTo === couple.partner1Uid ? couple.partner2Uid : couple.partner1Uid
                      );
                    }}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836]"
                  >
                    <option value={couple.partner1Uid}>{couple.partner1Name}</option>
                    <option value={couple.partner2Uid}>{couple.partner2Name}</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                    Amount ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    required
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-base font-semibold tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#53697E] mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm tabular-nums text-[#1B2836]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={200}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="e.g., Bank transfer, Revolut"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                />
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#F2CACA] text-xs text-[#A93838]">
                  {error}
                </div>
              )}

              <div className="pt-2 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D2DFEB] text-sm font-medium text-[#495E73]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[44px] px-5 py-2 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60"
                >
                  {saving ? 'Recording…' : 'Confirm settlement'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
