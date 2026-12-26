import React, { useMemo, useState } from 'react';
import {
  Search,
  ArrowUpDown,
  ArrowUp,
  ArrowDown,
  ExternalLink,
  Paperclip,
  FilterX,
  Download,
  CheckCircle2,
  Clock,
  Inbox,
} from 'lucide-react';
import type { Payment } from '../../types';
import { formatCardLabel, formatDateDisplay, formatINRFull } from '../../utils/format';

interface TableViewProps {
  payments: Payment[];
  last4ByCard: Map<string, string>;
  onAttachClick: (payment: Payment) => void;
}

type SortField =
  | 'date'
  | 'amount'
  | 'credit_card'
  | 'purpose'
  | 'requested_by'
  | 'status'
  | 'created_by';
type SortDir = 'asc' | 'desc';

export const TableView: React.FC<TableViewProps> = ({ payments, last4ByCard, onAttachClick }) => {
  const [search, setSearch] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [cardFilter, setCardFilter] = useState('ALL');
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'Done' | 'Pending'>('ALL');
  const [requesterFilter, setRequesterFilter] = useState('ALL');
  const [creatorFilter, setCreatorFilter] = useState('ALL');
  const [sortField, setSortField] = useState<SortField>('date');
  const [sortDir, setSortDir] = useState<SortDir>('desc');

  const uniqueCards = useMemo(
    () => Array.from(new Set(payments.map((p) => p.credit_card).filter(Boolean))).sort(),
    [payments]
  );

  const uniqueRequesters = useMemo(
    () => Array.from(new Set(payments.map((p) => p.requested_by).filter(Boolean))).sort(),
    [payments]
  );

  const uniqueCreators = useMemo(
    () => Array.from(new Set(payments.map((p) => p.created_by).filter(Boolean))).sort(),
    [payments]
  );

  const hasActiveFilters =
    search.trim() !== '' ||
    dateFrom !== '' ||
    dateTo !== '' ||
    cardFilter !== 'ALL' ||
    statusFilter !== 'ALL' ||
    requesterFilter !== 'ALL' ||
    creatorFilter !== 'ALL';

  const clearFilters = () => {
    setSearch('');
    setDateFrom('');
    setDateTo('');
    setCardFilter('ALL');
    setStatusFilter('ALL');
    setRequesterFilter('ALL');
    setCreatorFilter('ALL');
  };

  const toggleSort = (field: SortField) => {
    if (sortField === field) {
      setSortDir((prev) => (prev === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortField(field);
      setSortDir(field === 'date' || field === 'amount' ? 'desc' : 'asc');
    }
  };

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = payments.filter((p) => {
      if (dateFrom && p.date < dateFrom) return false;
      if (dateTo && p.date > dateTo) return false;
      if (cardFilter !== 'ALL' && p.credit_card !== cardFilter) return false;
      if (statusFilter !== 'ALL' && p.status !== statusFilter) return false;
      if (requesterFilter !== 'ALL' && p.requested_by !== requesterFilter) return false;
      if (creatorFilter !== 'ALL' && p.created_by !== creatorFilter) return false;
      if (q) {
        const haystack = [
          p.id,
          p.purpose,
          p.credit_card,
          last4ByCard.get(p.credit_card) ?? '',
          p.requested_by,
          p.otp,
          p.created_by,
          p.status,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(q)) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      let cmp = 0;
      if (sortField === 'amount') {
        cmp = a.amount - b.amount;
      } else {
        cmp = String(a[sortField] || '').localeCompare(String(b[sortField] || ''));
      }
      if (cmp === 0 && sortField !== 'date') {
        cmp = a.date.localeCompare(b.date);
      }
      return sortDir === 'asc' ? cmp : -cmp;
    });
  }, [
    payments,
    last4ByCard,
    search,
    dateFrom,
    dateTo,
    cardFilter,
    statusFilter,
    requesterFilter,
    creatorFilter,
    sortField,
    sortDir,
  ]);

  const totalAmount = useMemo(
    () => filteredAndSorted.reduce((sum, p) => sum + p.amount, 0),
    [filteredAndSorted]
  );

  const exportCsv = () => {
    const headers = [
      'id',
      'timestamp',
      'date',
      'amount',
      'credit_card',
      'purpose',
      'status',
      'invoice_url',
      'otp',
      'created_by',
      'requested_by',
      'card_last4',
    ];
    const escapeCell = (v: string | number) => {
      const s = String(v ?? '');
      return `"${s.replace(/"/g, '""')}"`;
    };
    // Prefixed so spreadsheets keep it as text; a bare 0042 would open as 42.
    const csvLast4 = (cardName: string) => {
      const last4 = last4ByCard.get(cardName);
      return last4 ? `XXXX${last4}` : '';
    };
    const rows = filteredAndSorted.map((p) =>
      [
        p.id,
        p.timestamp,
        p.date,
        p.amount,
        p.credit_card,
        p.purpose,
        p.status,
        p.invoice_url,
        p.otp,
        p.created_by,
        p.requested_by,
        csvLast4(p.credit_card),
      ]
        .map(escapeCell)
        .join(',')
    );
    const csv = [headers.join(','), ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `credit-card-payments-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const renderSortIcon = (field: SortField) => {
    if (sortField !== field) {
      return <ArrowUpDown className="h-3.5 w-3.5 text-slate-300" />;
    }
    return sortDir === 'asc' ? (
      <ArrowUp className="h-3.5 w-3.5 text-indigo-600" />
    ) : (
      <ArrowDown className="h-3.5 w-3.5 text-indigo-600" />
    );
  };

  return (
    <div className="space-y-4">
      {/* Filter Controls */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          {/* Search */}
          <div className="relative flex-1">
            <Search className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search purpose, requester, card, OTP, ID, or team member..."
              className="w-full rounded-xl border border-slate-200 bg-slate-50/50 pl-10 pr-3.5 py-2 text-sm text-slate-900 focus:bg-white focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
            />
          </div>

          {/* Date Range */}
          <div className="flex items-center gap-2">
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              aria-label="From date"
              title="From date"
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:border-indigo-500"
            />
            <span className="text-xs text-slate-400">to</span>
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              aria-label="To date"
              title="To date"
              className="rounded-xl border border-slate-200 bg-slate-50/50 px-3 py-2 text-xs font-medium text-slate-700 focus:bg-white focus:outline-none focus:border-indigo-500"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5">
            <select
              value={cardFilter}
              onChange={(e) => setCardFilter(e.target.value)}
              aria-label="Filter by credit card"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Cards</option>
              {uniqueCards.map((c) => (
                <option key={c} value={c}>
                  {formatCardLabel(c, last4ByCard)}
                </option>
              ))}
            </select>

            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'ALL' | 'Done' | 'Pending')}
              aria-label="Filter by status"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Statuses</option>
              <option value="Done">Done (Has Invoice)</option>
              <option value="Pending">Pending Invoice</option>
            </select>

            <select
              value={requesterFilter}
              onChange={(e) => setRequesterFilter(e.target.value)}
              aria-label="Filter by payment requested by"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Requesters</option>
              {uniqueRequesters.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </select>

            <select
              value={creatorFilter}
              onChange={(e) => setCreatorFilter(e.target.value)}
              aria-label="Filter by created by"
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 focus:outline-none focus:border-indigo-500"
            >
              <option value="ALL">All Team Members</option>
              {uniqueCreators.map((email) => (
                <option key={email} value={email}>
                  {email}
                </option>
              ))}
            </select>

            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearFilters}
                className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-100 cursor-pointer"
              >
                <FilterX className="h-3.5 w-3.5" />
                Reset
              </button>
            )}
          </div>

          <div className="flex items-center gap-3">
            <p className="text-xs text-slate-500">
              Showing <span className="font-semibold text-slate-900">{filteredAndSorted.length}</span>{' '}
              {filteredAndSorted.length === 1 ? 'record' : 'records'} ·{' '}
              <span className="font-bold text-indigo-700">{formatINRFull(totalAmount)}</span>
            </p>
            <button
              type="button"
              onClick={exportCsv}
              disabled={filteredAndSorted.length === 0}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 cursor-pointer"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>
          </div>
        </div>
      </div>

      {/* Table / Empty State */}
      {filteredAndSorted.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <Inbox className="h-10 w-10 text-slate-300 mx-auto mb-3" />
          <p className="text-sm font-semibold text-slate-800">No matching payments found</p>
          <p className="mt-1 text-xs text-slate-500">
            {hasActiveFilters
              ? 'Try adjusting or resetting your search and filter criteria.'
              : 'Log your first payment in the Entry section to see it here.'}
          </p>
        </div>
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="min-w-full divide-y divide-slate-200 text-left">
              <thead className="bg-slate-50/80">
                <tr>
                  {(
                    [
                      ['date', 'Date'],
                      ['credit_card', 'Credit Card'],
                      ['purpose', 'Purpose'],
                      ['requested_by', 'Payment Requested By'],
                      ['amount', 'Amount'],
                      ['status', 'Status'],
                      ['created_by', 'Logged By'],
                    ] as [SortField, string][]
                  ).map(([field, label]) => (
                    <th
                      key={field}
                      scope="col"
                      className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 select-none"
                    >
                      <button
                        type="button"
                        onClick={() => toggleSort(field)}
                        className="inline-flex items-center gap-1.5 hover:text-slate-900 cursor-pointer"
                      >
                        <span>{label}</span>
                        {renderSortIcon(field)}
                      </button>
                    </th>
                  ))}
                  <th
                    scope="col"
                    className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500"
                  >
                    OTP
                  </th>
                  <th
                    scope="col"
                    className="px-4 py-3.5 text-xs font-semibold uppercase tracking-wider text-slate-500 text-right"
                  >
                    Invoice
                  </th>
                </tr>
              </thead>

              <tbody className="divide-y divide-slate-100 bg-white">
                {filteredAndSorted.map((p) => (
                  <tr key={p.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      <div className="text-sm font-medium text-slate-900">
                        {formatDateDisplay(p.date)}
                      </div>
                      <div className="text-[11px] font-mono text-slate-400">{p.id}</div>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-sm font-medium text-slate-800">
                      <div>{p.credit_card}</div>
                      {last4ByCard.has(p.credit_card) && (
                        <div className="text-[11px] font-mono text-slate-400">
                          •••• {last4ByCard.get(p.credit_card)}
                        </div>
                      )}
                    </td>
                    <td className="px-4 py-3.5 text-sm text-slate-700 max-w-xs">
                      <p className="line-clamp-2">{p.purpose}</p>
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-sm text-slate-700">
                      {p.requested_by || '—'}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-sm font-bold text-slate-900 tabular-nums">
                      {formatINRFull(p.amount)}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap">
                      {p.status === 'Done' ? (
                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 border border-emerald-200 px-2.5 py-0.5 text-xs font-semibold text-emerald-700">
                          <CheckCircle2 className="h-3 w-3" />
                          Done
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-2.5 py-0.5 text-xs font-semibold text-amber-800">
                          <Clock className="h-3 w-3" />
                          Pending
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs text-slate-600">
                      {p.created_by}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-xs font-mono text-slate-500">
                      {p.otp || '—'}
                    </td>
                    <td className="px-4 py-3.5 whitespace-nowrap text-right">
                      {p.status === 'Done' && p.invoice_url ? (
                        <a
                          href={p.invoice_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 transition-colors"
                        >
                          <span>View</span>
                          <ExternalLink className="h-3 w-3" />
                        </a>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onAttachClick(p)}
                          className="inline-flex items-center gap-1 rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-800 hover:bg-amber-100 transition-colors cursor-pointer"
                        >
                          <Paperclip className="h-3 w-3" />
                          <span>Attach</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
