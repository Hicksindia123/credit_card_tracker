import React, { useMemo, useState } from 'react';
import {
  Table as TableIcon,
  LayoutDashboard,
  Clock,
  TrendingUp,
  AlertTriangle,
  RefreshCw,
} from 'lucide-react';
import type { CreditCard, FileUploadPayload, Payment, RecordsTab } from '../../types';
import { buildCardLast4Map } from '../../utils/format';
import { TableView } from './TableView';
import { DashboardView } from './DashboardView';
import { PendingView } from './PendingView';
import { TrendsView } from './TrendsView';
import { AttachInvoiceModal } from '../AttachInvoiceModal';

interface RecordsSectionProps {
  payments: Payment[];
  creditCards: CreditCard[];
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onAttachInvoice: (paymentId: string, file: FileUploadPayload) => Promise<void>;
}

export const RecordsSection: React.FC<RecordsSectionProps> = ({
  payments,
  creditCards,
  loading,
  error,
  onRetry,
  onAttachInvoice,
}) => {
  const [activeTab, setActiveTab] = useState<RecordsTab>('dashboard');
  const [attachingPayment, setAttachingPayment] = useState<Payment | null>(null);

  const last4ByCard = useMemo(() => buildCardLast4Map(creditCards), [creditCards]);

  const pendingCount = payments.filter((p) => p.status === 'Pending').length;

  const tabs: { id: RecordsTab; label: string; icon: React.ReactNode; badge?: number }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'table', label: 'Table', icon: <TableIcon className="h-4 w-4" /> },
    { id: 'pending', label: 'Pending', icon: <Clock className="h-4 w-4" />, badge: pendingCount },
    { id: 'trends', label: 'Trends', icon: <TrendingUp className="h-4 w-4" /> },
  ];

  return (
    <div className="space-y-6">
      {/* Records Sub-Navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Payment Records &amp; Analytics</h2>
          <p className="text-sm text-slate-500">
            Filter transactions, attach pending invoices, and review team spend.
          </p>
        </div>

        <div
          role="tablist"
          aria-label="Records views"
          className="inline-flex flex-wrap items-center bg-white border border-slate-200 p-1 rounded-xl shadow-xs self-start sm:self-auto"
        >
          {tabs.map((tab) => {
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(tab.id)}
                className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer ${
                  active
                    ? 'bg-indigo-600 text-white shadow-xs'
                    : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.badge === 'number' && tab.badge > 0 && (
                  <span
                    className={`ml-0.5 inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold ${
                      active
                        ? 'bg-white text-indigo-700'
                        : 'bg-amber-100 text-amber-800 border border-amber-200'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      {/* Error State */}
      {error && (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-semibold text-rose-900">Unable to load payment records</p>
              <p className="text-xs text-rose-700 mt-0.5">{error}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 rounded-xl bg-rose-600 px-4 py-2 text-xs font-semibold text-white hover:bg-rose-700 cursor-pointer self-start sm:self-auto"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Initial Loading Skeleton */}
      {loading && payments.length === 0 ? (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {[1, 2, 3, 4].map((n) => (
              <div
                key={n}
                className="h-28 rounded-2xl bg-white border border-slate-200 p-5 animate-pulse"
              >
                <div className="h-3 w-24 bg-slate-200 rounded" />
                <div className="mt-4 h-7 w-32 bg-slate-200 rounded" />
                <div className="mt-2 h-3 w-20 bg-slate-100 rounded" />
              </div>
            ))}
          </div>
          <div className="h-72 rounded-2xl bg-white border border-slate-200 animate-pulse" />
        </div>
      ) : (
        <>
          {activeTab === 'dashboard' && (
            <DashboardView
              payments={payments}
              last4ByCard={last4ByCard}
              onGoToPending={() => setActiveTab('pending')}
            />
          )}
          {activeTab === 'table' && (
            <TableView
              payments={payments}
              last4ByCard={last4ByCard}
              onAttachClick={setAttachingPayment}
            />
          )}
          {activeTab === 'pending' && (
            <PendingView
              payments={payments}
              last4ByCard={last4ByCard}
              onAttachClick={setAttachingPayment}
            />
          )}
          {activeTab === 'trends' && <TrendsView payments={payments} />}
        </>
      )}

      <AttachInvoiceModal
        payment={attachingPayment}
        last4ByCard={last4ByCard}
        onClose={() => setAttachingPayment(null)}
        onAttach={onAttachInvoice}
      />
    </div>
  );
};
