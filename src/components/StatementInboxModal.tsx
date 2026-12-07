import React, { useRef, useState } from 'react';
import { CheckCircle2, FileSpreadsheet, FileText, Loader2, Trash2, Upload, X } from 'lucide-react';
import { getAuthHeaders } from '../lib/firebase';
import {
  EXPENSE_CATEGORIES,
  type CoupleWorkspace,
  type CurrencyCode,
  type SplitType,
  type StagedStatementItem,
  type UserProfile,
} from '../types/finance';
import { formatCurrency, roundMoney } from '../utils/financeMath';

interface StatementInboxModalProps {
  isOpen: boolean;
  onClose: () => void;
  profile: UserProfile;
  activeCouple: CoupleWorkspace | null;
  onImport: (items: StagedStatementItem[]) => Promise<number>;
}

export function StatementInboxModal({
  isOpen,
  onClose,
  profile,
  activeCouple,
  onImport,
}: StatementInboxModalProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [parsing, setParsing] = useState(false);
  const [importing, setImporting] = useState(false);
  const [fileName, setFileName] = useState<string | null>(null);
  const [items, setItems] = useState<StagedStatementItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [importedCount, setImportedCount] = useState<number | null>(null);

  if (!isOpen) return null;

  const canShare = activeCouple !== null && activeCouple.status === 'active';
  const defaultP1Pct = activeCouple?.defaultSplitRatio.partner1 ?? 50;

  const fetchRateMap = async (currencies: CurrencyCode[], baseCurrency: CurrencyCode) => {
    const rateMap = new Map<CurrencyCode, number>([[baseCurrency, 1]]);
    const uniqueForeign = Array.from(new Set(currencies.filter((c) => c !== baseCurrency)));
    await Promise.all(
      uniqueForeign.map(async (cur) => {
        try {
          const headers = await getAuthHeaders();
          const resp = await fetch(
            `/api/fx-rate?from=${encodeURIComponent(cur)}&to=${encodeURIComponent(baseCurrency)}`,
            { headers }
          );
          const data = (await resp.json()) as { rate?: number };
          if (resp.ok && typeof data.rate === 'number' && data.rate > 0) {
            rateMap.set(cur, data.rate);
          } else {
            rateMap.set(cur, 1);
          }
        } catch {
          rateMap.set(cur, 1);
        }
      })
    );
    return rateMap;
  };

  const handleFileSelected = async (file: File) => {
    setError(null);
    setImportedCount(null);

    const isPdf = file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
    const isCsv =
      file.type === 'text/csv' ||
      file.name.toLowerCase().endsWith('.csv') ||
      file.type === 'text/plain';

    if (!isPdf && !isCsv) {
      setError('Please upload a .pdf bank statement or .csv transaction export.');
      return;
    }

    if (file.size > 10 * 1024 * 1024) {
      setError('File is too large. Please keep bank statements under 10 MB.');
      return;
    }

    setFileName(file.name);
    setParsing(true);

    try {
      let bodyPayload: Record<string, string> = {
        fileName: file.name,
        mimeType: isPdf ? 'application/pdf' : 'text/csv',
        baseCurrency: profile.baseCurrency,
      };

      if (isPdf) {
        const base64Data = await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => {
            const res = String(reader.result || '');
            const commaIdx = res.indexOf(',');
            resolve(commaIdx >= 0 ? res.slice(commaIdx + 1) : res);
          };
          reader.onerror = () => reject(new Error('Failed to read PDF file.'));
          reader.readAsDataURL(file);
        });
        bodyPayload.base64Data = base64Data;
      } else {
        bodyPayload.textContent = await file.text();
      }

      const authHeaders = await getAuthHeaders({ 'Content-Type': 'application/json' });
      const response = await fetch('/api/parse-statement', {
        method: 'POST',
        headers: authHeaders,
        body: JSON.stringify(bodyPayload),
      });

      if (response.status === 413) {
        throw new Error(
          'This file exceeds the server upload limit (~3 MB PDF / 4 MB CSV on serverless hosting). Try splitting the statement or exporting a CSV.'
        );
      }

      const rawBody = await response.text();
      let data: {
        items?: Array<{
          id: string;
          date: string;
          title: string;
          amount: number;
          currency: CurrencyCode;
          category: string;
          isLikelyTransfer: boolean;
        }>;
        error?: string;
      } = {};

      if (rawBody) {
        try {
          data = JSON.parse(rawBody) as typeof data;
        } catch {
          if (!response.ok) {
            throw new Error(
              response.status === 504
                ? 'Statement parsing timed out. Please try a smaller statement or CSV export.'
                : 'Statement parsing failed. Please try again.'
            );
          }
          throw new Error('Received an unexpected response while parsing the statement.');
        }
      }

      if (!response.ok) {
        throw new Error(data.error || 'Statement parsing failed.');
      }

      const rawItems = data.items || [];
      if (rawItems.length === 0) {
        setError('No expense transactions were detected in this file. Try another statement.');
        setItems([]);
        return;
      }

      const rates = await fetchRateMap(
        rawItems.map((i) => i.currency),
        profile.baseCurrency
      );

      setItems(
        rawItems.map((row) => ({
          id: row.id,
          selected: !row.isLikelyTransfer,
          date: row.date,
          title: row.title,
          amount: row.amount,
          currency: row.currency,
          exchangeRate: rates.get(row.currency) ?? 1,
          category: row.category,
          isLikelyTransfer: row.isLikelyTransfer,
          scope: 'personal',
          splitType: defaultP1Pct === 50 ? 'equal' : 'percentage',
          partner1Pct: defaultP1Pct,
        }))
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to extract transactions.');
    } finally {
      setParsing(false);
    }
  };

  const updateRow = (id: string, patch: Partial<StagedStatementItem>) => {
    setItems((prev) => prev.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };

  const removeRow = (id: string) => {
    setItems((prev) => prev.filter((row) => row.id !== id));
  };

  const selectedCount = items.filter((i) => i.selected).length;

  const handleCommit = async () => {
    if (selectedCount === 0) return;
    setImporting(true);
    setError(null);
    try {
      const count = await onImport(items);
      setImportedCount(count);
      setItems([]);
      setFileName(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import transactions.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 bg-[#1B2836]/45 backdrop-blur-[2px] flex items-end sm:items-center justify-center p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="statement-inbox-title"
    >
      <div className="w-full sm:max-w-4xl bg-white rounded-t-3xl sm:rounded-3xl border border-[#DEE6EE] max-h-[92vh] flex flex-col overflow-hidden shadow-lg">
        <div className="px-6 py-4 border-b border-[#EFF4F8] flex items-center justify-between gap-4">
          <div>
            <h2 id="statement-inbox-title" className="text-lg font-bold text-[#1B2836]">
              Statement Review Inbox
            </h2>
            <p className="text-xs text-[#53697E]">
              Upload a PDF or CSV bank statement to extract, edit, and triage transactions before saving.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-w-[40px] min-h-[40px] rounded-xl flex items-center justify-center text-[#53697E] hover:bg-[#EFF4F8]"
            aria-label="Close statement inbox"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {importedCount !== null && (
            <div className="p-4 rounded-2xl bg-[#EFF4F8] border border-[#C6D8E8] flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 text-sm text-[#1B2836]">
                <CheckCircle2 className="w-5 h-5 text-[#5B88B3] shrink-0" />
                <span>
                  Imported <strong>{importedCount}</strong> transaction{importedCount === 1 ? '' : 's'} into your ledger.
                </span>
              </div>
              <button
                type="button"
                onClick={onClose}
                className="min-h-[38px] px-4 py-1.5 rounded-xl sage-gradient text-white text-xs font-semibold whitespace-nowrap"
              >
                Done
              </button>
            </div>
          )}

          {/* Upload Dropzone */}
          {items.length === 0 && !parsing && (
            <div
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const dropped = e.dataTransfer.files?.[0];
                if (dropped) void handleFileSelected(dropped);
              }}
              className="rounded-2xl border-2 border-dashed border-[#C6D8E8] bg-[#EFF4F8]/45 p-8 sm:p-10 text-center space-y-4"
            >
              <div className="w-12 h-12 rounded-2xl bg-white border border-[#DEE6EE] mx-auto flex items-center justify-center text-[#5B88B3]">
                <Upload className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-semibold text-[#1B2836]">
                  Drop your bank statement here
                </p>
                <p className="text-xs text-[#53697E]">
                  Supports PDF statements and CSV transaction exports up to 10 MB
                </p>
              </div>
              <input
                ref={fileInputRef}
                type="file"
                accept=".pdf,.csv,application/pdf,text/csv"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void handleFileSelected(f);
                  e.target.value = '';
                }}
              />
              <div className="flex items-center justify-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[44px] px-5 py-2.5 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 transition-opacity inline-flex items-center gap-2"
                >
                  <FileText className="w-4 h-4" />
                  Choose PDF or CSV
                </button>
              </div>
              <p className="text-xs text-[#687D91]">
                Nothing is written to your ledger until you review and click Import Selected.
              </p>
            </div>
          )}

          {parsing && (
            <div className="py-16 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-[#5B88B3] animate-spin mx-auto" />
              <p className="text-sm font-semibold text-[#1B2836]">
                Extracting transactions from {fileName}…
              </p>
              <p className="text-xs text-[#53697E]">
                Categorizing merchants, normalizing dates, and checking foreign exchange rates.
              </p>
            </div>
          )}

          {error && (
            <div className="p-4 rounded-2xl bg-[#FDF2F2] border border-[#F2CACA] text-sm text-[#A93838]">
              {error}
            </div>
          )}

          {/* Staging Triage List */}
          {items.length > 0 && !parsing && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-[#EFF4F8]">
                <div className="flex items-center gap-2 text-xs text-[#495E73]">
                  <FileSpreadsheet className="w-4 h-4 text-[#5B88B3]" />
                  <span className="font-medium text-[#1B2836]">{fileName}</span>
                  <span>·</span>
                  <span>
                    {selectedCount} of {items.length} selected
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setItems((prev) => prev.map((r) => ({ ...r, selected: true })))
                    }
                    className="text-xs font-medium text-[#5B88B3] hover:underline"
                  >
                    Select all
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setItems([]);
                      setFileName(null);
                    }}
                    className="text-xs font-medium text-[#53697E] hover:underline"
                  >
                    Upload different file
                  </button>
                </div>
              </div>

              <div className="divide-y divide-[#EFF4F8]">
                {items.map((row) => {
                  const baseVal = roundMoney(row.amount * row.exchangeRate);
                  return (
                    <div
                      key={row.id}
                      className={`py-3.5 space-y-2.5 transition-opacity ${
                        row.selected ? 'opacity-100' : 'opacity-50'
                      }`}
                    >
                      <div className="grid grid-cols-12 gap-2.5 items-center">
                        <div className="col-span-1 flex justify-center">
                          <input
                            type="checkbox"
                            checked={row.selected}
                            onChange={(e) => updateRow(row.id, { selected: e.target.checked })}
                            className="w-4 h-4 accent-[#5B88B3] rounded cursor-pointer"
                            aria-label={`Select ${row.title}`}
                          />
                        </div>

                        <div className="col-span-5 sm:col-span-4">
                          <input
                            type="text"
                            value={row.title}
                            maxLength={140}
                            onChange={(e) => updateRow(row.id, { title: e.target.value })}
                            className="w-full min-h-[38px] px-2.5 py-1.5 rounded-lg bg-[#EFF4F8]/50 border border-[#DEE6EE] text-sm font-medium text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                            aria-label="Description"
                          />
                          {row.isLikelyTransfer && (
                            <p className="text-[11px] text-[#B86E14] mt-0.5">
                              Flagged as possible transfer or card payment — unchecked by default
                            </p>
                          )}
                        </div>

                        <div className="col-span-6 sm:col-span-2">
                          <input
                            type="date"
                            value={row.date}
                            onChange={(e) => updateRow(row.id, { date: e.target.value })}
                            className="w-full min-h-[38px] px-2 py-1.5 rounded-lg bg-[#EFF4F8]/50 border border-[#DEE6EE] text-xs tabular-nums text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                            aria-label="Date"
                          />
                        </div>

                        <div className="col-span-5 sm:col-span-2">
                          <select
                            value={row.category}
                            onChange={(e) => updateRow(row.id, { category: e.target.value })}
                            className="w-full min-h-[38px] px-2 py-1.5 rounded-lg bg-[#EFF4F8]/50 border border-[#DEE6EE] text-xs text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                            aria-label="Category"
                          >
                            {EXPENSE_CATEGORIES.map((cat) => (
                              <option key={cat} value={cat}>
                                {cat}
                              </option>
                            ))}
                          </select>
                        </div>

                        <div className="col-span-5 sm:col-span-2">
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              step="0.01"
                              min="0.01"
                              value={row.amount}
                              onChange={(e) =>
                                updateRow(row.id, { amount: parseFloat(e.target.value) || 0 })
                              }
                              className="w-full min-h-[38px] px-2 py-1.5 rounded-lg bg-[#EFF4F8]/50 border border-[#DEE6EE] text-sm font-semibold tabular-nums text-right text-[#1B2836] focus:bg-white focus:border-[#5B88B3] outline-none"
                              aria-label="Amount"
                            />
                            <span className="text-xs font-mono text-[#53697E] shrink-0">
                              {row.currency}
                            </span>
                          </div>
                          {row.currency !== profile.baseCurrency && (
                            <p className="text-[11px] text-[#687D91] text-right tabular-nums mt-0.5">
                              ≈ {formatCurrency(baseVal, profile.baseCurrency)}
                            </p>
                          )}
                        </div>

                        <div className="col-span-2 sm:col-span-1 flex justify-end">
                          <button
                            type="button"
                            onClick={() => removeRow(row.id)}
                            className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-[#687D91] hover:text-[#C84B4B] hover:bg-[#FDF2F2]"
                            aria-label={`Remove ${row.title}`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {canShare && (
                        <div className="pl-0 sm:pl-10 flex flex-wrap items-center gap-3 text-xs">
                          <div className="inline-flex p-0.5 bg-[#EFF4F8] rounded-lg">
                            <button
                              type="button"
                              onClick={() => updateRow(row.id, { scope: 'personal' })}
                              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                                row.scope === 'personal'
                                  ? 'bg-white text-[#1B2836] shadow-xs'
                                  : 'text-[#53697E]'
                              }`}
                            >
                              Keep Personal
                            </button>
                            <button
                              type="button"
                              onClick={() => updateRow(row.id, { scope: 'shared' })}
                              className={`px-2.5 py-1 rounded-md font-medium transition-colors whitespace-nowrap ${
                                row.scope === 'shared'
                                  ? 'bg-[#5B88B3] text-white'
                                  : 'text-[#53697E]'
                              }`}
                            >
                              Move to Shared
                            </button>
                          </div>

                          {row.scope === 'shared' && (
                            <select
                              value={row.splitType}
                              onChange={(e) =>
                                updateRow(row.id, { splitType: e.target.value as SplitType })
                              }
                              className="min-h-[30px] px-2 py-1 rounded-lg bg-white border border-[#D2DFEB] text-xs text-[#1B2836]"
                              aria-label="Split mode for shared item"
                            >
                              <option value="equal">50 / 50 Equal</option>
                              <option value="percentage">
                                Custom ({row.partner1Pct}/{100 - row.partner1Pct})
                              </option>
                              <option value="full_partner">100% Owed by Partner</option>
                            </select>
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {items.length > 0 && !parsing && (
          <div className="px-6 py-4 border-t border-[#EFF4F8] bg-[#FBF4F3]/60 flex items-center justify-between gap-4">
            <p className="text-xs text-[#53697E]">
              {selectedCount} transaction{selectedCount === 1 ? '' : 's'} ready to save
            </p>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] px-4 py-2 rounded-xl border border-[#D2DFEB] bg-white text-sm font-medium text-[#495E73] hover:bg-[#EFF4F8] whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={importing || selectedCount === 0}
                onClick={handleCommit}
                className="min-h-[44px] px-5 py-2 rounded-xl sage-gradient text-white text-sm font-semibold hover:opacity-95 disabled:opacity-50 whitespace-nowrap"
              >
                {importing ? 'Importing…' : `Import Selected (${selectedCount})`}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
