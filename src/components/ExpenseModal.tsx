import React, { useEffect, useMemo, useState } from 'react';
import { RefreshCw, Trash2, X } from 'lucide-react';
import { getAuthHeaders } from '../lib/firebase';
import {
  EXPENSE_CATEGORIES,
  SUPPORTED_CURRENCIES,
  type CoupleWorkspace,
  type CurrencyCode,
  type ExpenseItem,
  type ExpenseScope,
  type SplitType,
  type UserProfile,
} from '../types/finance';
import { computeSharedSplits, formatCurrency, roundMoney } from '../utils/financeMath';

interface ExpenseModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  activeCouple: CoupleWorkspace | null;
  defaultScope: ExpenseScope;
  editingExpense: ExpenseItem | null;
  onSave: (payload: {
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
  }) => Promise<void>;
  onDelete?: (expenseId: string) => Promise<void>;
}

export function ExpenseModal({
  isOpen,
  onClose,
  profile,
  activeCouple,
  defaultScope,
  editingExpense,
  onSave,
  onDelete,
}: ExpenseModalProps) {
  const canUseShared = activeCouple !== null && activeCouple.status === 'active';
  const initialScope: ExpenseScope = editingExpense
    ? editingExpense.scope
    : canUseShared
      ? defaultScope
      : 'personal';

  const [scope, setScope] = useState<ExpenseScope>(initialScope);
  const [title, setTitle] = useState(editingExpense?.title || '');
  const [category, setCategory] = useState(editingExpense?.category || 'Groceries');
  const [date, setDate] = useState(
    editingExpense?.date || new Date().toISOString().slice(0, 10)
  );
  const [originalAmount, setOriginalAmount] = useState(
    editingExpense ? String(editingExpense.originalAmount) : ''
  );

  const workspaceBaseCurrency: CurrencyCode =
    scope === 'shared' && activeCouple ? activeCouple.baseCurrency : profile.baseCurrency;

  const [originalCurrency, setOriginalCurrency] = useState<CurrencyCode>(
    editingExpense?.originalCurrency || workspaceBaseCurrency
  );
  const [exchangeRate, setExchangeRate] = useState<string>(
    editingExpense ? String(editingExpense.exchangeRate) : '1'
  );
  const [fxLoading, setFxLoading] = useState(false);
  const [fxNote, setFxNote] = useState<string | null>(null);

  const [paidByUid, setPaidByUid] = useState(
    editingExpense?.paidByUid || profile.uid
  );
  const [splitType, setSplitType] = useState<SplitType>(
    editingExpense?.splitType || 'equal'
  );

  const initialP1Pct = useMemo(() => {
    if (
      editingExpense &&
      editingExpense.scope === 'shared' &&
      activeCouple &&
      editingExpense.baseAmount > 0
    ) {
      const p1 = editingExpense.splits[activeCouple.partner1Uid] ?? 0;
      return Math.round((p1 / editingExpense.baseAmount) * 100);
    }
    return activeCouple?.defaultSplitRatio.partner1 ?? 50;
  }, [editingExpense, activeCouple]);

  const [partner1Pct, setPartner1Pct] = useState<number>(initialP1Pct);
  const [saveRatioDefault, setSaveRatioDefault] = useState(false);

  const [exactPartner1, setExactPartner1] = useState<string>(() => {
    if (editingExpense && activeCouple) {
      return String(editingExpense.splits[activeCouple.partner1Uid] ?? '');
    }
    return '';
  });
  const [exactPartner2, setExactPartner2] = useState<string>(() => {
    if (editingExpense && activeCouple) {
      return String(editingExpense.splits[activeCouple.partner2Uid] ?? '');
    }
    return '';
  });

  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const nextScope: ExpenseScope = editingExpense
      ? editingExpense.scope
      : canUseShared
        ? defaultScope
        : 'personal';
    const nextBase =
      nextScope === 'shared' && activeCouple ? activeCouple.baseCurrency : profile.baseCurrency;

    setScope(nextScope);
    setTitle(editingExpense?.title || '');
    setCategory(editingExpense?.category || 'Groceries');
    setDate(editingExpense?.date || new Date().toISOString().slice(0, 10));
    setOriginalAmount(editingExpense ? String(editingExpense.originalAmount) : '');
    setOriginalCurrency(editingExpense?.originalCurrency || nextBase);
    setExchangeRate(editingExpense ? String(editingExpense.exchangeRate) : '1');
    setFxNote(editingExpense && editingExpense.originalCurrency !== nextBase ? 'Locked rate' : null);
    setPaidByUid(editingExpense?.paidByUid || profile.uid);
    setSplitType(editingExpense?.splitType || 'equal');
    setPartner1Pct(initialP1Pct);
    setSaveRatioDefault(false);
    setExactPartner1(
      editingExpense && activeCouple
        ? String(editingExpense.splits[activeCouple.partner1Uid] ?? '')
        : ''
    );
    setExactPartner2(
      editingExpense && activeCouple
        ? String(editingExpense.splits[activeCouple.partner2Uid] ?? '')
        : ''
    );
    setConfirmDelete(false);
    setError(null);
  }, [isOpen, editingExpense, defaultScope, canUseShared, activeCouple, profile, initialP1Pct]);

  const fetchLiveFx = async (fromCur: CurrencyCode, toCur: CurrencyCode) => {
    if (fromCur === toCur) {
      setExchangeRate('1');
      setFxNote(null);
      return;
    }
    setFxLoading(true);
    setFxNote(null);
    try {
      const headers = await getAuthHeaders();
      const resp = await fetch(
        `/api/fx-rate?from=${encodeURIComponent(fromCur)}&to=${encodeURIComponent(toCur)}`,
        { headers }
      );
      const data = (await resp.json()) as { rate?: number; date?: string; error?: string };
      if (!resp.ok || typeof data.rate !== 'number') {
        throw new Error(data.error || 'Could not fetch live rate');
      }
      setExchangeRate(String(data.rate));
      setFxNote(`Live Frankfurter rate (${data.date}) — editable`);
    } catch {
      setFxNote('Live rate unavailable — enter your bank conversion rate manually');
    } finally {
      setFxLoading(false);
    }
  };

  const handleCurrencyChange = (nextCurrency: CurrencyCode) => {
    setOriginalCurrency(nextCurrency);
    void fetchLiveFx(nextCurrency, workspaceBaseCurrency);
  };

  const handleScopeSwitch = (nextScope: ExpenseScope) => {
    if (editingExpense && editingExpense.scope === 'shared' && nextScope === 'personal') {
      return;
    }
    setScope(nextScope);
    const nextBase =
      nextScope === 'shared' && activeCouple ? activeCouple.baseCurrency : profile.baseCurrency;
    if (originalCurrency !== nextBase) {
      void fetchLiveFx(originalCurrency, nextBase);
    } else {
      setExchangeRate('1');
      setFxNote(null);
    }
  };

  const numericOriginal = parseFloat(originalAmount) || 0;
  const numericRate = parseFloat(exchangeRate) || 0;
  const convertedBase = roundMoney(numericOriginal * numericRate);

  const previewSplits = useMemo(() => {
    if (scope !== 'shared' || !activeCouple || convertedBase <= 0) {
      return { [profile.uid]: convertedBase };
    }
    return computeSharedSplits({
      baseAmount: convertedBase,
      splitType,
      partner1Uid: activeCouple.partner1Uid,
      partner2Uid: activeCouple.partner2Uid,
      paidByUid,
      partner1Pct,
      exactPartner1: parseFloat(exactPartner1) || 0,
      exactPartner2: parseFloat(exactPartner2) || 0,
    });
  }, [
    scope,
    activeCouple,
    convertedBase,
    profile.uid,
    splitType,
    paidByUid,
    partner1Pct,
    exactPartner1,
    exactPartner2,
  ]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!title.trim()) {
      setError('Please enter a short description for this expense.');
      return;
    }
    if (numericOriginal <= 0 || !Number.isFinite(numericOriginal)) {
      setError('Enter an amount greater than 0.');
      return;
    }
    if (numericRate <= 0 || !Number.isFinite(numericRate)) {
      setError('Exchange rate must be greater than 0.');
      return;
    }
    if (convertedBase <= 0) {
      setError('Converted amount must be greater than 0.');
      return;
    }

    if (scope === 'shared' && activeCouple && splitType === 'exact') {
      const p1 = roundMoney(parseFloat(exactPartner1) || 0);
      const p2 = roundMoney(parseFloat(exactPartner2) || 0);
      if (Math.abs(roundMoney(p1 + p2) - convertedBase) > 0.02) {
        setError(
          `Exact split amounts (${formatCurrency(p1 + p2, workspaceBaseCurrency)}) must add up to ${formatCurrency(convertedBase, workspaceBaseCurrency)}.`
        );
        return;
      }
    }

    setSaving(true);
    try {
      await onSave({
        scope,
        title: title.trim(),
        category,
        date,
        paidByUid: scope === 'shared' ? paidByUid : profile.uid,
        originalAmount: roundMoney(numericOriginal),
        originalCurrency,
        exchangeRate: Number(numericRate.toFixed(6)),
        baseAmount: convertedBase,
        splitType: scope === 'shared' ? splitType : 'equal',
        splits: previewSplits,
        saveAsDefaultRatio:
          scope === 'shared' && splitType === 'percentage' && saveRatioDefault
            ? { partner1: partner1Pct, partner2: 100 - partner1Pct }
            : undefined,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save expense.');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteClick = async () => {
    if (!editingExpense || !onDelete) return;
    setSaving(true);
    try {
      await onDelete(editingExpense.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to delete expense.');
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="expense-modal-title"
    >
      <div className="w-full sm:max-w-xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] max-h-[92vh] flex flex-col overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#EFF4F8] flex items-center justify-between">
          <h2 id="expense-modal-title" className="text-lg font-bold text-[#1B2836]">
            {editingExpense ? 'Edit Expense' : 'Add Expense'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8] transition-colors"
            aria-label="Close modal"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto px-6 py-5 space-y-5">
          {canUseShared && (
            <div>
              <span className="block text-xs font-medium text-[#53697E] mb-2">Ledger scope</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-[#EFF4F8] rounded-xl">
                <button
                  type="button"
                  disabled={editingExpense?.scope === 'shared'}
                  onClick={() => handleScopeSwitch('personal')}
                  className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    scope === 'personal'
                      ? 'bg-white text-[#1B2836] shadow-xs'
                      : 'text-[#53697E] hover:text-[#1B2836]'
                  } disabled:opacity-45`}
                >
                  Personal ({profile.displayName})
                </button>
                <button
                  type="button"
                  onClick={() => handleScopeSwitch('shared')}
                  className={`min-h-[40px] rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                    scope === 'shared'
                      ? 'bg-white text-[#1B2836] shadow-xs'
                      : 'text-[#53697E] hover:text-[#1B2836]'
                  }`}
                >
                  Shared Couple
                </button>
              </div>
              {editingExpense?.scope === 'personal' && scope === 'shared' && (
                <p className="text-xs text-[#5B88B3] mt-1.5">
                  This personal expense will move into your Shared Couple ledger.
                </p>
              )}
            </div>
          )}

          <div className="grid sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label htmlFor="exp-title" className="block text-xs font-medium text-[#53697E] mb-1.5">
                Description
              </label>
              <input
                id="exp-title"
                type="text"
                required
                maxLength={140}
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., Trader Joe's groceries, train tickets"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
              />
            </div>

            <div>
              <label htmlFor="exp-cat" className="block text-xs font-medium text-[#53697E] mb-1.5">
                Category
              </label>
              <select
                id="exp-cat"
                value={category}
                onChange={(e) => setCategory(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
              >
                {EXPENSE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="exp-date" className="block text-xs font-medium text-[#53697E] mb-1.5">
                Date
              </label>
              <input
                id="exp-date"
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none tabular-nums"
              />
            </div>
          </div>

          {/* Multi-Currency & Locked FX Rate */}
          <div className="p-4 rounded-2xl bg-[#EFF4F8]/75 border border-[#DEE6EE] space-y-3">
            <div className="grid grid-cols-12 gap-3">
              <div className="col-span-7">
                <label htmlFor="exp-amt" className="block text-xs font-medium text-[#53697E] mb-1">
                  Amount
                </label>
                <input
                  id="exp-amt"
                  type="number"
                  step="0.01"
                  min="0.01"
                  required
                  value={originalAmount}
                  onChange={(e) => setOriginalAmount(e.target.value)}
                  placeholder="0.00"
                  className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-white border border-[#D2DFEB] text-base font-semibold tabular-nums text-[#1B2836] focus:border-[#5B88B3] outline-none"
                />
              </div>
              <div className="col-span-5">
                <label htmlFor="exp-cur" className="block text-xs font-medium text-[#53697E] mb-1">
                  Currency
                </label>
                <select
                  id="exp-cur"
                  value={originalCurrency}
                  onChange={(e) => handleCurrencyChange(e.target.value as CurrencyCode)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-white border border-[#D2DFEB] text-sm font-medium text-[#1B2836] focus:border-[#5B88B3] outline-none"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} ({c.symbol})
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {originalCurrency !== workspaceBaseCurrency && (
              <div className="pt-2 border-t border-[#D2DFEB] space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <label htmlFor="exp-rate" className="text-xs font-medium text-[#495E73]">
                    Locked FX rate (1 {originalCurrency} → {workspaceBaseCurrency})
                  </label>
                  <button
                    type="button"
                    onClick={() => void fetchLiveFx(originalCurrency, workspaceBaseCurrency)}
                    disabled={fxLoading}
                    className="inline-flex items-center gap-1 text-xs font-medium text-[#5B88B3] hover:underline whitespace-nowrap"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${fxLoading ? 'animate-spin' : ''}`} />
                    Refresh live rate
                  </button>
                </div>
                <div className="flex items-center gap-3">
                  <input
                    id="exp-rate"
                    type="number"
                    step="0.000001"
                    min="0.000001"
                    required
                    value={exchangeRate}
                    onChange={(e) => setExchangeRate(e.target.value)}
                    className="w-36 min-h-[40px] px-3 py-1.5 rounded-lg bg-white border border-[#D2DFEB] text-sm font-mono tabular-nums text-[#1B2836] focus:border-[#5B88B3] outline-none"
                  />
                  <div className="text-sm text-[#1B2836] tabular-nums">
                    <span className="text-[#687D91]">Locked total: </span>
                    <span className="font-semibold">
                      {formatCurrency(convertedBase, workspaceBaseCurrency)}
                    </span>
                  </div>
                </div>
                {fxNote && <p className="text-xs text-[#53697E]">{fxNote}</p>}
              </div>
            )}
          </div>

          {/* Shared Split Engine */}
          {scope === 'shared' && activeCouple && (
            <div className="space-y-4 pt-1">
              <div>
                <span className="block text-xs font-medium text-[#53697E] mb-2">Paid by</span>
                <div className="grid grid-cols-2 gap-2">
                  {[
                    { uid: activeCouple.partner1Uid, name: activeCouple.partner1Name },
                    { uid: activeCouple.partner2Uid, name: activeCouple.partner2Name },
                  ].map((partner) => (
                    <button
                      key={partner.uid}
                      type="button"
                      onClick={() => setPaidByUid(partner.uid)}
                      className={`min-h-[42px] px-3.5 py-2 rounded-xl border text-sm font-medium transition-colors truncate ${
                        paidByUid === partner.uid
                          ? 'bg-[#5B88B3] text-white border-[#5B88B3]'
                          : 'bg-white text-[#1B2836] border-[#D2DFEB] hover:bg-[#EFF4F8]/60'
                      }`}
                    >
                      {partner.name}
                      {partner.uid === profile.uid ? ' (You)' : ''}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <span className="block text-xs font-medium text-[#53697E] mb-2">Split mode</span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 p-1 bg-[#EFF4F8] rounded-xl">
                  {(
                    [
                      { key: 'equal', label: '50 / 50' },
                      { key: 'percentage', label: 'Custom %' },
                      { key: 'exact', label: 'Exact' },
                      { key: 'full_partner', label: '100% Partner' },
                    ] as const
                  ).map((mode) => (
                    <button
                      key={mode.key}
                      type="button"
                      onClick={() => {
                        setSplitType(mode.key);
                        if (mode.key === 'exact' && convertedBase > 0) {
                          const half = roundMoney(convertedBase / 2);
                          setExactPartner1(String(half));
                          setExactPartner2(String(roundMoney(convertedBase - half)));
                        }
                      }}
                      className={`min-h-[38px] px-2 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                        splitType === mode.key
                          ? 'bg-white text-[#1B2836] shadow-xs'
                          : 'text-[#53697E] hover:text-[#1B2836]'
                      }`}
                    >
                      {mode.label}
                    </button>
                  ))}
                </div>
              </div>

              {splitType === 'percentage' && (
                <div className="p-4 rounded-2xl border border-[#DEE6EE] space-y-3">
                  <div className="flex items-center justify-between text-xs font-medium text-[#1B2836]">
                    <span>
                      {activeCouple.partner1Name}: {partner1Pct}%
                    </span>
                    <span>
                      {activeCouple.partner2Name}: {100 - partner1Pct}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={partner1Pct}
                    onChange={(e) => setPartner1Pct(Number(e.target.value))}
                    className="w-full accent-[#5B88B3]"
                    aria-label="Partner 1 split percentage"
                  />
                  <label className="flex items-center gap-2 text-xs text-[#495E73] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={saveRatioDefault}
                      onChange={(e) => setSaveRatioDefault(e.target.checked)}
                      className="rounded accent-[#5B88B3]"
                    />
                    Remember {partner1Pct}% / {100 - partner1Pct}% as couple default split ratio
                  </label>
                </div>
              )}

              {splitType === 'exact' && (
                <div className="grid grid-cols-2 gap-3 p-4 rounded-2xl border border-[#DEE6EE]">
                  <div>
                    <label className="block text-xs font-medium text-[#53697E] mb-1 truncate">
                      {activeCouple.partner1Name} ({workspaceBaseCurrency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={exactPartner1}
                      onChange={(e) => {
                        setExactPartner1(e.target.value);
                        const p1 = parseFloat(e.target.value);
                        if (Number.isFinite(p1) && convertedBase > 0) {
                          setExactPartner2(String(roundMoney(Math.max(0, convertedBase - p1))));
                        }
                      }}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm font-semibold tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-[#53697E] mb-1 truncate">
                      {activeCouple.partner2Name} ({workspaceBaseCurrency})
                    </label>
                    <input
                      type="number"
                      step="0.01"
                      min="0"
                      value={exactPartner2}
                      onChange={(e) => setExactPartner2(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-lg bg-[#EFF4F8]/60 border border-[#D2DFEB] text-sm font-semibold tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                    />
                  </div>
                </div>
              )}

              {/* Split Summary */}
              {convertedBase > 0 && (
                <div className="flex items-center justify-between text-xs text-[#495E73] px-1">
                  <span>
                    {activeCouple.partner1Name}'s share:{' '}
                    <strong className="text-[#1B2836] tabular-nums">
                      {formatCurrency(
                        previewSplits[activeCouple.partner1Uid] ?? 0,
                        workspaceBaseCurrency
                      )}
                    </strong>
                  </span>
                  <span>
                    {activeCouple.partner2Name}'s share:{' '}
                    <strong className="text-[#1B2836] tabular-nums">
                      {formatCurrency(
                        previewSplits[activeCouple.partner2Uid] ?? 0,
                        workspaceBaseCurrency
                      )}
                    </strong>
                  </span>
                </div>
              )}
            </div>
          )}

          {error && (
            <div className="p-3.5 rounded-xl bg-[#FDF2F2] border border-[#F2CACA] text-xs text-[#A93838]">
              {error}
            </div>
          )}

          <div className="pt-2 border-t border-[#EFF4F8] flex items-center justify-between gap-3">
            {editingExpense && onDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleDeleteClick}
                    disabled={saving}
                    className="min-h-[42px] px-3.5 py-2 rounded-xl bg-[#C84B4B] text-white text-xs font-semibold hover:opacity-95 whitespace-nowrap"
                  >
                    Confirm delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="min-h-[42px] px-3 py-2 rounded-xl text-xs font-medium text-[#53697E] hover:bg-[#EFF4F8]"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="min-h-[42px] px-3.5 py-2 rounded-xl text-xs font-medium text-[#C84B4B] hover:bg-[#FDF2F2] inline-flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Trash2 className="w-4 h-4" />
                  Delete
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D2DFEB] text-sm font-medium text-[#495E73] hover:bg-[#EFF4F8] transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="min-h-[44px] px-5 py-2 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 transition-opacity disabled:opacity-60 whitespace-nowrap"
              >
                {saving ? 'Saving…' : editingExpense ? 'Save changes' : 'Add expense'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
