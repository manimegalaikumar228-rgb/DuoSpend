import React from 'react';
import { Archive, Download, FileSpreadsheet, Lock, X } from 'lucide-react';
import type { CoupleWorkspace, ExpenseItem, SettlementItem } from '../types/finance';
import {
  calculateCoupleBalance,
  downloadMonthlyCsv,
  formatCurrency,
} from '../utils/financeMath';

interface ArchivedCoupleModalProps {
  couple: CoupleWorkspace | null;
  sharedExpenses: ExpenseItem[];
  settlements: SettlementItem[];
  onClose: () => void;
}

export function ArchivedCoupleModal({
  couple,
  sharedExpenses,
  settlements,
  onClose,
}: ArchivedCoupleModalProps) {
  if (!couple) return null;

  const coupleExpenses = sharedExpenses
    .filter((e) => e.coupleId === couple.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const coupleSettlements = settlements
    .filter((s) => s.coupleId === couple.id)
    .sort((a, b) => b.date.localeCompare(a.date));
  const balance = calculateCoupleBalance(couple, coupleExpenses, coupleSettlements);
  const currency = couple.baseCurrency;

  const nameFor = (uid: string) =>
    uid === couple.partner1Uid ? couple.partner1Name : couple.partner2Name;

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full sm:max-w-3xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] max-h-[90vh] flex flex-col overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#EFF4F8] flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#EFF4F8] text-[#5B88B3] flex items-center justify-center shrink-0">
              <Archive className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-[#1B2836]">
                {couple.partner1Name} & {couple.partner2Name} — Archive
              </h2>
              <p className="text-xs text-[#53697E] inline-flex items-center gap-1">
                <Lock className="w-3 h-3" />
                Permanent read-only financial record · {currency}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
            aria-label="Close archive viewer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          <div className="p-5 rounded-2xl bg-[#EFF4F8]/75 border border-[#DEE6EE] flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1">
              <p className="text-xs text-[#53697E]">Archived Balance Summary</p>
              <p className="text-lg font-bold text-[#1B2836] tabular-nums">
                {balance.debtorUid && balance.creditorUid
                  ? `${nameFor(balance.debtorUid)} owed ${nameFor(balance.creditorUid)} ${formatCurrency(balance.amountOwed, currency)}`
                  : 'Settled at €0.00'}
              </p>
              <p className="text-xs text-[#687D91] tabular-nums">
                Total historical shared spend: {formatCurrency(balance.totalSharedSpent, currency)} ·{' '}
                {coupleExpenses.length} expenses · {coupleSettlements.length} settlements
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                downloadMonthlyCsv({
                  couple,
                  monthKey: 'ALL',
                  expenses: coupleExpenses,
                  settlements: coupleSettlements,
                })
              }
              className="min-h-[44px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold inline-flex items-center gap-2 hover:opacity-95 whitespace-nowrap"
            >
              <FileSpreadsheet className="w-4 h-4" />
              Export All CSV
              <Download className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="divide-y divide-[#EFF4F8]">
            {coupleExpenses.length === 0 ? (
              <p className="py-8 text-center text-sm text-[#53697E]">
                No shared expenses were recorded in this archived couple space.
              </p>
            ) : (
              coupleExpenses.map((exp) => (
                <div key={exp.id} className="py-3 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#1B2836] truncate">{exp.title}</p>
                    <p className="text-xs text-[#687D91] tabular-nums">
                      {exp.date} · {exp.category} · Paid by {nameFor(exp.paidByUid)}
                    </p>
                  </div>
                  <p className="text-sm font-bold tabular-nums text-[#1B2836] shrink-0">
                    {formatCurrency(exp.baseAmount, currency)}
                  </p>
                </div>
              ))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
