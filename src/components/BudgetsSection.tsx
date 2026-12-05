import React, { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import {
  EXPENSE_CATEGORIES,
  type BudgetItem,
  type CurrencyCode,
  type ExpenseItem,
  type ExpenseScope,
  type RolloverMode,
} from '../types/finance';
import { calculateBudgetStatus, formatCurrency } from '../utils/financeMath';

interface BudgetsSectionProps {
  scope: ExpenseScope;
  budgets: BudgetItem[];
  expenses: ExpenseItem[];
  selectedMonth: string;
  currency: CurrencyCode;
  userUidForPersonalShare?: string;
  readOnly?: boolean;
  onCreate: (data: {
    category: string;
    monthlyLimit: number;
    rolloverMode: RolloverMode;
  }) => Promise<void>;
  onUpdate: (data: {
    budgetId: string;
    category: string;
    monthlyLimit: number;
    rolloverMode: RolloverMode;
  }) => Promise<void>;
  onDelete: (budgetId: string) => Promise<void>;
}

export function BudgetsSection({
  scope,
  budgets,
  expenses,
  selectedMonth,
  currency,
  userUidForPersonalShare,
  readOnly = false,
  onCreate,
  onUpdate,
  onDelete,
}: BudgetsSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<BudgetItem | null>(null);
  const [category, setCategory] = useState<string>('Groceries');
  const [monthlyLimit, setMonthlyLimit] = useState<string>('400');
  const [rolloverMode, setRolloverMode] = useState<RolloverMode>('reset');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const usedCategories = new Set(budgets.map((b) => b.category));

  const openCreate = () => {
    const firstUnused = EXPENSE_CATEGORIES.find((c) => !usedCategories.has(c)) || 'Groceries';
    setEditing(null);
    setCategory(firstUnused);
    setMonthlyLimit('300');
    setRolloverMode('reset');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (budget: BudgetItem) => {
    setEditing(budget);
    setCategory(budget.category);
    setMonthlyLimit(String(budget.monthlyLimit));
    setRolloverMode(budget.rolloverMode);
    setError(null);
    setModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const limitNum = parseFloat(monthlyLimit);
    if (!Number.isFinite(limitNum) || limitNum <= 0) {
      setError('Enter a monthly limit greater than 0.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await onUpdate({
          budgetId: editing.id,
          category,
          monthlyLimit: limitNum,
          rolloverMode,
        });
      } else {
        await onCreate({
          category,
          monthlyLimit: limitNum,
          rolloverMode,
        });
      }
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save budget.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (budgetId: string) => {
    setSaving(true);
    try {
      await onDelete(budgetId);
      setModalOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete budget.');
    } finally {
      setSaving(false);
    }
  };

  const statuses = budgets
    .map((b) => calculateBudgetStatus(b, expenses, selectedMonth, userUidForPersonalShare))
    .sort((a, b) => b.percentUsed - a.percentUsed);

  return (
    <section className="bg-white rounded-3xl border border-[#DEE6EE] p-6">
      <div className="flex items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-lg font-bold text-[#1B2836]">
            {scope === 'shared' ? 'Shared Monthly Budgets' : 'Personal Monthly Budgets'}
          </h2>
          <p className="text-xs text-[#53697E]">
            Track category limits with per-category monthly reset or rollover carry-forward
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EFF4F8] text-[#3E6891] text-xs font-semibold hover:bg-[#E1EAF2] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            Add budget
          </button>
        )}
      </div>

      {statuses.length === 0 ? (
        <div className="py-8 text-center rounded-2xl bg-[#EFF4F8]/50 px-4">
          <p className="text-sm font-medium text-[#1B2836] mb-1">No category budgets yet</p>
          <p className="text-xs text-[#53697E] mb-4">
            Set monthly limits for Groceries, Dining, or Travel and choose reset or rollover behavior.
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[40px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold hover:opacity-95"
            >
              Create first budget
            </button>
          )}
        </div>
      ) : (
        <div className="divide-y divide-[#EFF4F8]">
          {statuses.map((st) => {
            const barWidth = Math.min(100, Math.max(0, st.percentUsed));
            const barColor =
              st.tier === 'exceeded'
                ? 'bg-[#C84B4B]'
                : st.tier === 'warning'
                  ? 'bg-[#C87A19]'
                  : 'bg-[#5B88B3]';
            const statusText =
              st.tier === 'exceeded'
                ? 'Over budget'
                : st.tier === 'warning'
                  ? 'Near limit'
                  : 'On track';
            const statusTextColor =
              st.tier === 'exceeded'
                ? 'text-[#A93838]'
                : st.tier === 'warning'
                  ? 'text-[#9E5E10]'
                  : 'text-[#3E6891]';

            return (
              <div key={st.budget.id} className="py-4 first:pt-0 last:pb-0 space-y-2">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="text-sm font-semibold text-[#1B2836]">
                        {st.budget.category}
                      </span>
                      <span className="text-xs text-[#687D91]">·</span>
                      <span className={`text-xs font-medium ${statusTextColor}`}>
                        {statusText} ({st.percentUsed}%)
                      </span>
                    </div>
                    <p className="text-xs text-[#687D91] mt-0.5 tabular-nums">
                      {st.budget.rolloverMode === 'rollover'
                        ? st.carryOverAmount !== 0
                          ? `Rollover · ${formatCurrency(st.budget.monthlyLimit, currency)} base ${
                              st.carryOverAmount >= 0 ? '+' : '−'
                            } ${formatCurrency(Math.abs(st.carryOverAmount), currency)} carried over`
                          : `Rollover · ${formatCurrency(st.budget.monthlyLimit, currency)} monthly limit`
                        : `Monthly reset · ${formatCurrency(st.budget.monthlyLimit, currency)} limit`}
                    </p>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="text-right tabular-nums">
                      <p className="text-sm font-semibold text-[#1B2836]">
                        {formatCurrency(st.spentThisMonth, currency)}{' '}
                        <span className="text-xs font-normal text-[#687D91]">
                          / {formatCurrency(st.effectiveLimit, currency)}
                        </span>
                      </p>
                      <p className="text-xs text-[#53697E]">
                        {st.remaining >= 0
                          ? `${formatCurrency(st.remaining, currency)} left`
                          : `${formatCurrency(Math.abs(st.remaining), currency)} over`}
                      </p>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => openEdit(st.budget)}
                        className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
                        aria-label={`Edit ${st.budget.category} budget`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div
                  className="h-2 w-full rounded-full bg-[#EFF4F8] overflow-hidden"
                  role="progressbar"
                  aria-valuenow={st.percentUsed}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-label={`${st.budget.category} budget usage`}
                >
                  <div
                    className={`h-full rounded-full transition-all duration-300 ${barColor}`}
                    style={{ width: `${barWidth}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {modalOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] p-6 space-y-5 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#1B2836]">
                {editing ? 'Edit Category Budget' : 'New Category Budget'}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
                aria-label="Close budget modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">Category</label>
                <select
                  value={category}
                  onChange={(e) => setCategory(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                >
                  {EXPENSE_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                  Monthly limit ({currency})
                </label>
                <input
                  type="number"
                  step="0.01"
                  min="1"
                  required
                  value={monthlyLimit}
                  onChange={(e) => setMonthlyLimit(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-base font-semibold tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                />
              </div>

              <div>
                <span className="block text-xs font-medium text-[#53697E] mb-2">
                  Month-end behavior
                </span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setRolloverMode('reset')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      rolloverMode === 'reset'
                        ? 'border-[#5B88B3] bg-[#EFF4F8]'
                        : 'border-[#DEE6EE] bg-white hover:bg-[#EFF4F8]/40'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#1B2836]">Monthly reset</p>
                    <p className="text-xs text-[#53697E] mt-0.5">
                      Starts fresh at the target limit on the 1st.
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => setRolloverMode('rollover')}
                    className={`p-3 rounded-xl border text-left transition-colors ${
                      rolloverMode === 'rollover'
                        ? 'border-[#5B88B3] bg-[#EFF4F8]'
                        : 'border-[#DEE6EE] bg-white hover:bg-[#EFF4F8]/40'
                    }`}
                  >
                    <p className="text-sm font-semibold text-[#1B2836]">Rollover</p>
                    <p className="text-xs text-[#53697E] mt-0.5">
                      Unspent surplus or deficit carries into next month.
                    </p>
                  </button>
                </div>
              </div>

              {error && (
                <div className="p-3 rounded-xl bg-[#FDF2F2] border border-[#F2CACA] text-xs text-[#A93838]">
                  {error}
                </div>
              )}

              <div className="pt-2 flex items-center justify-between gap-3">
                {editing ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleDelete(editing.id)}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-medium text-[#C84B4B] hover:bg-[#FDF2F2] inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-4 h-4" />
                    Delete
                  </button>
                ) : (
                  <div />
                )}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setModalOpen(false)}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D2DFEB] text-sm font-medium text-[#495E73]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[42px] px-5 py-2 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60"
                  >
                    {saving ? 'Saving…' : 'Save'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
