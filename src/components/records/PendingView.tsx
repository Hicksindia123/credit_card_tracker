import React, { useMemo } from 'react';
import { Paperclip, CheckCircle2, Clock, AlertCircle } from 'lucide-react';
import type { Payment } from '../../types';
import { formatCardLabel, formatDateDisplay, formatINRFull } from '../../utils/format';

interface PendingViewProps {
  payments: Payment[];
  last4ByCard: Map<string, string>;
  onAttachClick: (payment: Payment) => void;
}

export const PendingView: React.FC<PendingViewProps> = ({ payments, last4ByCard, onAttachClick }) => {
  const pendingRows = useMemo(
    () => payments.filter((p) => p.status === 'Pending'),
    [payments]
  );

  const pendingTotal = useMemo(
    () => pendingRows.reduce((sum, p) => sum + p.amount, 0),
    [pendingRows]
  );

  if (pendingRows.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-emerald-200 p-12 text-center shadow-xs">
        <div className="mx-auto h-12 w-12 rounded-2xl bg-emerald-50 flex items-center justify-center mb-3">
          <CheckCircle2 className="h-6 w-6 text-emerald-600" />
        </div>
        <h3 className="text-base font-bold text-slate-900">All caught up!</h3>
        <p className="mt-1 text-sm text-slate-500">
          Every logged credit card payment currently has an invoice attached.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Banner */}
      <div className="rounded-2xl border border-amber-200 bg-amber-50/80 px-5 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
        <div className="flex items-start gap-3">
          <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="text-sm font-bold text-amber-950">
              {pendingRows.length}{' '}
              {pendingRows.length === 1 ? 'payment needs an invoice' : 'payments need invoices'}
            </p>
            <p className="text-xs text-amber-800">
              Total value awaiting invoice upload:{' '}
              <span className="font-bold">{formatINRFull(pendingTotal)}</span>
            </p>
          </div>
        </div>
        <span className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-full bg-amber-100 border border-amber-300 px-3 py-1 text-xs font-semibold text-amber-900">
          <Clock className="h-3.5 w-3.5" />
          Action Required
        </span>
      </div>

      {/* Pending Cards List */}
      <div className="grid grid-cols-1 gap-3">
        {pendingRows.map((p) => (
          <div
            key={p.id}
            className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs hover:border-indigo-200 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4"
          >
            <div className="space-y-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold text-slate-500 bg-slate-100 px-2 py-0.5 rounded-md">
                  {p.id}
                </span>
                <span className="text-xs font-medium text-slate-500">
                  {formatDateDisplay(p.date)}
                </span>
                <span className="text-xs text-slate-300">•</span>
                <span className="text-xs font-semibold text-indigo-700">
                  {formatCardLabel(p.credit_card, last4ByCard)}
                </span>
              </div>

              <p className="text-sm font-semibold text-slate-900 break-words">{p.purpose}</p>

              <div className="flex flex-wrap items-center gap-3 text-xs text-slate-500">
                {p.requested_by && (
                  <span>
                    Requested by: <strong className="font-semibold text-slate-700">{p.requested_by}</strong>
                  </span>
                )}
                <span>Logged by {p.created_by}</span>
                {p.otp && (
                  <span>
                    OTP: <code className="font-mono text-slate-700">{p.otp}</code>
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-4 shrink-0 pt-2 sm:pt-0 border-t sm:border-t-0 border-slate-100">
              <div className="text-left sm:text-right">
                <p className="text-xs text-slate-400">Amount</p>
                <p className="text-lg font-bold text-slate-900 tabular-nums">
                  {formatINRFull(p.amount)}
                </p>
              </div>

              <button
                type="button"
                onClick={() => onAttachClick(p)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2.5 text-xs font-semibold text-white shadow-xs hover:bg-indigo-700 transition-colors cursor-pointer"
              >
                <Paperclip className="h-3.5 w-3.5" />
                Attach invoice
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};
