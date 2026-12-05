import React, { useState } from 'react';
import { ArrowDownLeft, ArrowUpRight, Pencil, Plus, Target, Trash2, X } from 'lucide-react';
import type {
  CoupleWorkspace,
  CurrencyCode,
  ExpenseScope,
  SavingsGoalItem,
} from '../types/finance';
import { formatCurrency, roundMoney } from '../utils/financeMath';

interface SavingsGoalsSectionProps {
  scope: ExpenseScope;
  goals: SavingsGoalItem[];
  currency: CurrencyCode;
  couple?: CoupleWorkspace | null;
  readOnly?: boolean;
  onCreate: (data: {
    title: string;
    targetAmount: number;
    initialAmount: number;
    targetDate: string | null;
  }) => Promise<void>;
  onUpdate: (data: {
    goalId: string;
    title: string;
    targetAmount: number;
    targetDate: string | null;
  }) => Promise<void>;
  onContribute: (data: {
    goal: SavingsGoalItem;
    deltaAmount: number;
    date: string;
    note: string;
  }) => Promise<void>;
  onDelete: (goalId: string) => Promise<void>;
}

export function SavingsGoalsSection({
  scope,
  goals,
  currency,
  couple,
  readOnly = false,
  onCreate,
  onUpdate,
  onContribute,
  onDelete,
}: SavingsGoalsSectionProps) {
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsGoalItem | null>(null);
  const [title, setTitle] = useState('');
  const [targetAmount, setTargetAmount] = useState('');
  const [initialAmount, setInitialAmount] = useState('0');
  const [targetDate, setTargetDate] = useState('');

  const [contribGoal, setContribGoal] = useState<SavingsGoalItem | null>(null);
  const [contribMode, setContribMode] = useState<'deposit' | 'withdraw'>('deposit');
  const [contribAmount, setContribAmount] = useState('');
  const [contribDate, setContribDate] = useState(new Date().toISOString().slice(0, 10));
  const [contribNote, setContribNote] = useState('');

  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setTargetAmount('');
    setInitialAmount('0');
    setTargetDate('');
    setError(null);
    setFormOpen(true);
  };

  const openEdit = (goal: SavingsGoalItem) => {
    setEditing(goal);
    setTitle(goal.title);
    setTargetAmount(String(goal.targetAmount));
    setInitialAmount(String(goal.currentAmount));
    setTargetDate(goal.targetDate || '');
    setError(null);
    setFormOpen(true);
  };

  const openContribute = (goal: SavingsGoalItem, mode: 'deposit' | 'withdraw') => {
    setContribGoal(goal);
    setContribMode(mode);
    setContribAmount('');
    setContribDate(new Date().toISOString().slice(0, 10));
    setContribNote('');
    setError(null);
  };

  const handleSaveGoal = async (e: React.FormEvent) => {
    e.preventDefault();
    const targetNum = parseFloat(targetAmount);
    const initNum = parseFloat(initialAmount) || 0;
    if (!title.trim()) {
      setError('Enter a goal title.');
      return;
    }
    if (!Number.isFinite(targetNum) || targetNum <= 0) {
      setError('Target amount must be greater than 0.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      if (editing) {
        await onUpdate({
          goalId: editing.id,
          title: title.trim(),
          targetAmount: targetNum,
          targetDate: targetDate || null,
        });
      } else {
        await onCreate({
          title: title.trim(),
          targetAmount: targetNum,
          initialAmount: Math.max(0, initNum),
          targetDate: targetDate || null,
        });
      }
      setFormOpen(false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save goal.');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveContribution = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!contribGoal) return;
    const amt = parseFloat(contribAmount);
    if (!Number.isFinite(amt) || amt <= 0) {
      setError('Enter an amount greater than 0.');
      return;
    }
    const delta = contribMode === 'deposit' ? amt : -amt;
    setSaving(true);
    setError(null);
    try {
      await onContribute({
        goal: contribGoal,
        deltaAmount: delta,
        date: contribDate,
        note: contribNote || (contribMode === 'deposit' ? 'Deposit' : 'Withdrawal'),
      });
      setContribGoal(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to record transfer.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <section className="bg-white rounded-3xl border border-[#DEE6EE] p-6">
      <div className="flex items-center justify-between gap-4 mb-5">
        <div>
          <h2 className="text-lg font-bold text-[#1B2836]">
            {scope === 'shared' ? 'Shared Savings Goals' : 'Personal Savings Goals'}
          </h2>
          <p className="text-xs text-[#53697E]">
            {scope === 'shared'
              ? 'Joint milestones with individual partner contribution breakdown'
              : 'Private savings targets funded at your own pace'}
          </p>
        </div>
        {!readOnly && (
          <button
            type="button"
            onClick={openCreate}
            className="min-h-[40px] px-3.5 py-2 rounded-xl bg-[#EFF4F8] text-[#3E6891] text-xs font-semibold hover:bg-[#E1EAF2] transition-colors inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <Plus className="w-4 h-4" />
            New goal
          </button>
        )}
      </div>

      {goals.length === 0 ? (
        <div className="py-8 text-center rounded-2xl bg-[#EFF4F8]/50 px-4">
          <Target className="w-6 h-6 text-[#5B88B3] mx-auto mb-2" />
          <p className="text-sm font-medium text-[#1B2836] mb-1">No savings goals yet</p>
          <p className="text-xs text-[#53697E] mb-4">
            {scope === 'shared'
              ? 'Create a joint goal like Summer Trip or Apartment Deposit.'
              : 'Track private savings like Emergency Fund or New Laptop.'}
          </p>
          {!readOnly && (
            <button
              type="button"
              onClick={openCreate}
              className="min-h-[40px] px-4 py-2 rounded-xl sage-gradient text-white text-xs font-semibold hover:opacity-95"
            >
              Add savings goal
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-5">
          {goals.map((goal) => {
            const pct = Math.min(
              100,
              Math.round((goal.currentAmount / Math.max(0.01, goal.targetAmount)) * 100)
            );
            const p1Contrib =
              scope === 'shared' && couple
                ? roundMoney(
                    goal.contributions
                      .filter((c) => c.uid === couple.partner1Uid)
                      .reduce((sum, c) => sum + c.amount, 0)
                  )
                : 0;
            const p2Contrib =
              scope === 'shared' && couple
                ? roundMoney(
                    goal.contributions
                      .filter((c) => c.uid === couple.partner2Uid)
                      .reduce((sum, c) => sum + c.amount, 0)
                  )
                : 0;

            return (
              <div
                key={goal.id}
                className="p-4 rounded-2xl bg-[#EFF4F8]/60 border border-[#DEE6EE] space-y-3"
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="text-sm font-bold text-[#1B2836]">{goal.title}</h3>
                    <p className="text-xs text-[#53697E] mt-0.5 tabular-nums">
                      {pct}% funded
                      {goal.targetDate ? ` · Target ${goal.targetDate}` : ' · Flexible timeline'}
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="text-right tabular-nums">
                      <p className="text-sm font-bold text-[#1B2836]">
                        {formatCurrency(goal.currentAmount, currency)}
                      </p>
                      <p className="text-xs text-[#687D91]">
                        of {formatCurrency(goal.targetAmount, currency)}
                      </p>
                    </div>
                    {!readOnly && (
                      <button
                        type="button"
                        onClick={() => openEdit(goal)}
                        className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-[#53697E] hover:bg-white"
                        aria-label={`Edit ${goal.title}`}
                      >
                        <Pencil className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                <div className="h-2.5 w-full rounded-full bg-white overflow-hidden">
                  <div
                    className="h-full rounded-full sage-gradient transition-all duration-300"
                    style={{ width: `${pct}%` }}
                  />
                </div>

                {scope === 'shared' && couple && (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#495E73] pt-0.5 tabular-nums">
                    <span>
                      {couple.partner1Name}:{' '}
                      <strong className="text-[#1B2836]">
                        {formatCurrency(Math.max(0, p1Contrib), currency)}
                      </strong>
                    </span>
                    <span>
                      {couple.partner2Name}:{' '}
                      <strong className="text-[#1B2836]">
                        {formatCurrency(Math.max(0, p2Contrib), currency)}
                      </strong>
                    </span>
                  </div>
                )}

                {!readOnly && (
                  <div className="pt-1 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => openContribute(goal, 'deposit')}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-[#D2DFEB] text-xs font-semibold text-[#3E6891] hover:bg-[#E1EAF2]/60 inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <ArrowDownLeft className="w-3.5 h-3.5" />
                      Deposit
                    </button>
                    <button
                      type="button"
                      onClick={() => openContribute(goal, 'withdraw')}
                      disabled={goal.currentAmount <= 0}
                      className="min-h-[36px] px-3 py-1.5 rounded-xl bg-white border border-[#D2DFEB] text-xs font-medium text-[#53697E] hover:bg-[#FDF2F2] hover:text-[#A93838] inline-flex items-center gap-1 whitespace-nowrap disabled:opacity-45"
                    >
                      <ArrowUpRight className="w-3.5 h-3.5" />
                      Withdraw
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Goal Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] p-6 space-y-5 shadow-lg">
            <div className="flex items-center justify-between">
              <h3 className="text-lg font-bold text-[#1B2836]">
                {editing ? 'Edit Savings Goal' : 'New Savings Goal'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
                aria-label="Close goal modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveGoal} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                  Goal title
                </label>
                <input
                  type="text"
                  required
                  maxLength={100}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={scope === 'shared' ? 'e.g., Summer Trip to Kyoto' : 'e.g., Emergency Fund'}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                    Target ({currency})
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min="1"
                    required
                    value={targetAmount}
                    onChange={(e) => setTargetAmount(e.target.value)}
                    placeholder="5000"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm font-semibold tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                  />
                </div>
                {!editing && (
                  <div>
                    <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                      Starting amount
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={initialAmount}
                      onChange={(e) => setInitialAmount(e.target.value)}
                      className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm font-semibold tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                    />
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                  Target date (optional)
                </label>
                <input
                  type="date"
                  value={targetDate}
                  onChange={(e) => setTargetDate(e.target.value)}
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                />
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
                    onClick={async () => {
                      setSaving(true);
                      try {
                        await onDelete(editing.id);
                        setFormOpen(false);
                      } finally {
                        setSaving(false);
                      }
                    }}
                    className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium text-[#C84B4B] hover:bg-[#FDF2F2] inline-flex items-center gap-1.5"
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
                    onClick={() => setFormOpen(false)}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D2DFEB] text-sm font-medium text-[#495E73]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="min-h-[42px] px-5 py-2 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60"
                  >
                    {saving ? 'Saving…' : 'Save goal'}
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Deposit / Withdraw Modal */}
      {contribGoal && (
        <div
          className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] p-6 space-y-5 shadow-lg">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-[#1B2836]">
                  {contribMode === 'deposit' ? 'Log Deposit' : 'Log Withdrawal'}
                </h3>
                <p className="text-xs text-[#53697E]">{contribGoal.title}</p>
              </div>
              <button
                type="button"
                onClick={() => setContribGoal(null)}
                className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
                aria-label="Close transfer modal"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleSaveContribution} className="space-y-4">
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
                    value={contribAmount}
                    onChange={(e) => setContribAmount(e.target.value)}
                    placeholder="100.00"
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-base font-semibold tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-[#53697E] mb-1.5">Date</label>
                  <input
                    type="date"
                    required
                    value={contribDate}
                    onChange={(e) => setContribDate(e.target.value)}
                    className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#53697E] mb-1.5">
                  Note (optional)
                </label>
                <input
                  type="text"
                  maxLength={120}
                  value={contribNote}
                  onChange={(e) => setContribNote(e.target.value)}
                  placeholder="e.g., Monthly transfer"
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
                  onClick={() => setContribGoal(null)}
                  className="min-h-[42px] px-4 py-2 rounded-xl border border-[#D2DFEB] text-sm font-medium text-[#495E73]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="min-h-[42px] px-5 py-2 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 disabled:opacity-60"
                >
                  {saving ? 'Saving…' : contribMode === 'deposit' ? 'Record deposit' : 'Record withdrawal'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </section>
  );
}
