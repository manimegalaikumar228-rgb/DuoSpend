import React, { useMemo, useState } from 'react';
import { ArrowUpDown, Pencil, Plus, Search, SlidersHorizontal } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  type CoupleWorkspace,
  type CurrencyCode,
  type ExpenseItem,
} from '../types/finance';
import { formatCurrency } from '../utils/financeMath';

interface ExpenseListProps {
  title: string;
  subtitle: string;
  expenses: ExpenseItem[];
  selectedMonth: string;
  currency: CurrencyCode;
  couple?: CoupleWorkspace | null;
  highlightUserUid?: string;
  showPersonalShareForShared?: boolean;
  readOnly?: boolean;
  onAdd?: () => void;
  onEdit?: (expense: ExpenseItem) => void;
}

type SortKey = 'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc';

export function ExpenseList({
  title,
  subtitle,
  expenses,
  selectedMonth,
  currency,
  couple,
  highlightUserUid,
  showPersonalShareForShared = false,
  readOnly = false,
  onAdd,
  onEdit,
}: ExpenseListProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [minAmount, setMinAmount] = useState('');
  const [maxAmount, setMaxAmount] = useState('');
  const [sortBy, setSortBy] = useState<SortKey>('date_desc');
  const [showFilters, setShowFilters] = useState(false);

  const partnerNameFor = (uid: string): string => {
    if (!couple) return 'You';
    if (uid === couple.partner1Uid) return couple.partner1Name;
    if (uid === couple.partner2Uid) return couple.partner2Name;
    return 'Member';
  };

  const displayAmountFor = (e: ExpenseItem): number => {
    if (showPersonalShareForShared && e.scope === 'shared' && highlightUserUid) {
      return e.splits[highlightUserUid] ?? 0;
    }
    return e.baseAmount;
  };

  const filtered = useMemo(() => {
    const min = minAmount ? parseFloat(minAmount) : null;
    const max = maxAmount ? parseFloat(maxAmount) : null;
    const term = search.trim().toLowerCase();

    return expenses
      .filter((e) => {
        if (selectedMonth !== 'ALL' && !e.date.startsWith(selectedMonth)) return false;
        if (categoryFilter !== 'ALL' && e.category !== categoryFilter) return false;
        const amt = displayAmountFor(e);
        if (min !== null && Number.isFinite(min) && amt < min) return false;
        if (max !== null && Number.isFinite(max) && amt > max) return false;
        if (term) {
          const hay = `${e.title} ${e.category} ${e.originalCurrency}`.toLowerCase();
          if (!hay.includes(term)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'date_desc') return b.date.localeCompare(a.date);
        if (sortBy === 'date_asc') return a.date.localeCompare(b.date);
        if (sortBy === 'amount_desc') return displayAmountFor(b) - displayAmountFor(a);
        return displayAmountFor(a) - displayAmountFor(b);
      });
  }, [
    expenses,
    selectedMonth,
    categoryFilter,
    minAmount,
    maxAmount,
    search,
    sortBy,
    showPersonalShareForShared,
    highlightUserUid,
  ]);

  const splitDescription = (e: ExpenseItem): string => {
    if (e.scope !== 'shared' || !couple) return 'Personal';
    const payer = partnerNameFor(e.paidByUid);
    if (e.splitType === 'equal') return `Paid by ${payer} · 50/50`;
    if (e.splitType === 'full_partner') return `Paid by ${payer} · 100% partner`;
    if (e.splitType === 'percentage' && e.baseAmount > 0) {
      const p1Pct = Math.round(((e.splits[couple.partner1Uid] ?? 0) / e.baseAmount) * 100);
      return `Paid by ${payer} · ${p1Pct}/${100 - p1Pct}`;
    }
    return `Paid by ${payer} · Exact split`;
  };

  return (
    <section className="bg-white rounded-3xl border border-[#DEE6EE] p-6">
      <div className="flex flex-wrap items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-lg font-bold text-[#1B2836]">{title}</h2>
          <p className="text-xs text-[#53697E]">{subtitle}</p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setShowFilters((v) => !v)}
            className={`min-h-[40px] px-3 py-2 rounded-xl border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              showFilters || categoryFilter !== 'ALL' || minAmount || maxAmount
                ? 'border-[#5B88B3] bg-[#EFF4F8] text-[#3E6891]'
                : 'border-[#DEE6EE] text-[#495E73] hover:bg-[#EFF4F8]/60'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
            Filter
          </button>

          {!readOnly && onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="min-h-[40px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold hover:opacity-95 transition-opacity inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              Add expense
            </button>
          )}
        </div>
      </div>

      {/* Search & Sort Bar */}
      <div className="flex flex-col sm:flex-row gap-2.5 mb-4">
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#687D91] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search merchant or category…"
            className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#DEE6EE] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
          />
        </div>
        <div className="relative sm:w-52 shrink-0">
          <ArrowUpDown className="w-3.5 h-3.5 text-[#687D91] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            aria-label="Sort expenses"
            className="w-full min-h-[42px] pl-9 pr-3 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#DEE6EE] text-xs font-medium text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
          >
            <option value="date_desc">Newest first</option>
            <option value="date_asc">Oldest first</option>
            <option value="amount_desc">Amount: High to low</option>
            <option value="amount_asc">Amount: Low to high</option>
          </select>
        </div>
      </div>

      {/* Expandable Filter Panel */}
      {showFilters && (
        <div className="mb-4 p-4 rounded-2xl bg-[#EFF4F8]/60 border border-[#DEE6EE] grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-medium text-[#53697E] mb-1">Category</label>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-[#D2DFEB] text-xs text-[#1B2836]"
            >
              <option value="ALL">All categories</option>
              {EXPENSE_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-xs font-medium text-[#53697E] mb-1">
              Min amount ({currency})
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={minAmount}
              onChange={(e) => setMinAmount(e.target.value)}
              placeholder="0.00"
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-[#D2DFEB] text-xs tabular-nums text-[#1B2836]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#53697E] mb-1">
              Max amount ({currency})
            </label>
            <input
              type="number"
              step="0.01"
              min="0"
              value={maxAmount}
              onChange={(e) => setMaxAmount(e.target.value)}
              placeholder="Any"
              className="w-full min-h-[38px] px-3 py-1.5 rounded-lg bg-white border border-[#D2DFEB] text-xs tabular-nums text-[#1B2836]"
            />
          </div>
          {(categoryFilter !== 'ALL' || minAmount || maxAmount || search) && (
            <div className="sm:col-span-3 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setCategoryFilter('ALL');
                  setMinAmount('');
                  setMaxAmount('');
                  setSearch('');
                }}
                className="text-xs font-medium text-[#5B88B3] hover:underline"
              >
                Clear filters
              </button>
            </div>
          )}
        </div>
      )}

      {/* Expense Rows */}
      {filtered.length === 0 ? (
        <div className="py-10 text-center rounded-2xl bg-[#EFF4F8]/45 px-4">
          <p className="text-sm font-medium text-[#1B2836] mb-1">No matching expenses</p>
          <p className="text-xs text-[#53697E] mb-4">
            {expenses.length === 0
              ? 'Log an expense manually or upload a bank statement to get started.'
              : 'Try adjusting your month selector or filter criteria.'}
          </p>
          {!readOnly && onAdd && (
            <button
              type="button"
              onClick={onAdd}
              className="min-h-[40px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold hover:opacity-95"
            >
              Log first expense
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[#EFF4F8]">
          {filtered.map((exp) => {
            const shownAmount = displayAmountFor(exp);
            const isForeign = exp.originalCurrency !== currency;
            const canEditRow =
              !readOnly &&
              onEdit &&
              (exp.scope === 'shared' || exp.ownerUid === highlightUserUid);

            return (
              <div
                key={exp.id}
                className="py-3.5 first:pt-1 last:pb-1 flex items-center justify-between gap-4 hover:bg-[#FBF4F3]/40 -mx-2 px-2 rounded-xl transition-colors"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-semibold text-[#1B2836] truncate">{exp.title}</p>
                    {showPersonalShareForShared && exp.scope === 'shared' && (
                      <span className="text-[11px] font-medium text-[#5B88B3] shrink-0">
                        · Your share
                      </span>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-[#687D91] mt-0.5">
                    <span>{exp.category}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{exp.date}</span>
                    <span aria-hidden="true">·</span>
                    <span>{splitDescription(exp)}</span>
                    {exp.source === 'statement_import' && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Imported</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <div className="text-right tabular-nums">
                    <p className="text-sm font-bold text-[#1B2836]">
                      {formatCurrency(shownAmount, currency)}
                    </p>
                    {showPersonalShareForShared && exp.scope === 'shared' ? (
                      <p className="text-[11px] text-[#687D91]">
                        of {formatCurrency(exp.baseAmount, currency)} total
                      </p>
                    ) : isForeign ? (
                      <p className="text-[11px] text-[#687D91]">
                        {formatCurrency(exp.originalAmount, exp.originalCurrency)} @{' '}
                        {exp.exchangeRate.toFixed(4)}
                      </p>
                    ) : null}
                  </div>
                  {canEditRow && (
                    <button
                      type="button"
                      onClick={() => onEdit(exp)}
                      className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
                      aria-label={`Edit ${exp.title}`}
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
