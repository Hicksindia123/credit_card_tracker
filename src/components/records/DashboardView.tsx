import React, { useMemo } from 'react';
import {
  IndianRupee,
  CalendarRange,
  Clock,
  CreditCard as CreditCardIcon,
  ArrowRight,
  BarChart2,
} from 'lucide-react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { Payment } from '../../types';
import {
  formatCardLabel,
  formatDateDisplay,
  formatINR,
  formatINRCompact,
  formatINRFull,
} from '../../utils/format';

interface DashboardViewProps {
  payments: Payment[];
  last4ByCard: Map<string, string>;
  onGoToPending: () => void;
}

const CHART_COLORS = ['#4f46e5', '#0ea5e9', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];
const STATUS_COLORS = {
  Done: '#10b981',
  Pending: '#f59e0b',
};

export const DashboardView: React.FC<DashboardViewProps> = ({
  payments,
  last4ByCard,
  onGoToPending,
}) => {
  const now = new Date();
  const currentMonthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const currentYearPrefix = `${now.getFullYear()}-`;

  const kpis = useMemo(() => {
    let monthSpend = 0;
    let monthCount = 0;
    let yearSpend = 0;
    let yearCount = 0;
    let pendingCount = 0;
    let pendingAmount = 0;
    const cardTotals: Record<string, number> = {};
    let totalAll = 0;

    for (const p of payments) {
      totalAll += p.amount;
      if (p.date.startsWith(currentMonthPrefix)) {
        monthSpend += p.amount;
        monthCount += 1;
      }
      if (p.date.startsWith(currentYearPrefix)) {
        yearSpend += p.amount;
        yearCount += 1;
      }
      if (p.status === 'Pending') {
        pendingCount += 1;
        pendingAmount += p.amount;
      }
      if (p.credit_card) {
        cardTotals[p.credit_card] = (cardTotals[p.credit_card] || 0) + p.amount;
      }
    }

    const sortedCards = Object.entries(cardTotals).sort((a, b) => b[1] - a[1]);
    const topCard = sortedCards[0]
      ? {
          name: sortedCards[0][0],
          amount: sortedCards[0][1],
          share: totalAll > 0 ? Math.round((sortedCards[0][1] / totalAll) * 100) : 0,
        }
      : null;

    return {
      monthSpend,
      monthCount,
      yearSpend,
      yearCount,
      pendingCount,
      pendingAmount,
      topCard,
    };
  }, [payments, currentMonthPrefix, currentYearPrefix]);

  const spendOverTime = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of payments) {
      if (!p.date) continue;
      map[p.date] = (map[p.date] || 0) + p.amount;
    }
    return Object.entries(map)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([date, amount]) => ({
        date,
        label: formatDateDisplay(date),
        amount: Math.round(amount * 100) / 100,
      }));
  }, [payments]);

  const spendByCard = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of payments) {
      const key = p.credit_card || 'Unknown';
      map[key] = (map[key] || 0) + p.amount;
    }
    return Object.entries(map)
      .map(([card, amount]) => ({
        card,
        amount: Math.round(amount * 100) / 100,
      }))
      .sort((a, b) => b.amount - a.amount);
  }, [payments]);

  const spendByPurpose = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of payments) {
      const key = (p.purpose || 'Other').trim();
      map[key] = (map[key] || 0) + p.amount;
    }
    return Object.entries(map)
      .map(([purpose, amount]) => ({
        purpose: purpose.length > 26 ? `${purpose.slice(0, 24)}…` : purpose,
        fullPurpose: purpose,
        amount: Math.round(amount * 100) / 100,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [payments]);

  const spendByRequester = useMemo(() => {
    const map: Record<string, { amount: number; count: number }> = {};
    for (const p of payments) {
      const key = (p.requested_by || '').trim() || 'Unspecified';
      if (!map[key]) map[key] = { amount: 0, count: 0 };
      map[key].amount += p.amount;
      map[key].count += 1;
    }
    return Object.entries(map)
      .map(([name, info]) => ({
        requester: name.length > 26 ? `${name.slice(0, 24)}…` : name,
        fullRequester: name,
        amount: Math.round(info.amount * 100) / 100,
        count: info.count,
      }))
      .sort((a, b) => b.amount - a.amount)
      .slice(0, 8);
  }, [payments]);

  const statusBreakdown = useMemo(() => {
    let doneCount = 0;
    let doneAmount = 0;
    let pendingCount = 0;
    let pendingAmount = 0;

    for (const p of payments) {
      if (p.status === 'Done') {
        doneCount += 1;
        doneAmount += p.amount;
      } else {
        pendingCount += 1;
        pendingAmount += p.amount;
      }
    }

    return [
      { name: 'Done', count: doneCount, amount: doneAmount, color: STATUS_COLORS.Done },
      { name: 'Pending', count: pendingCount, amount: pendingAmount, color: STATUS_COLORS.Pending },
    ].filter((d) => d.count > 0);
  }, [payments]);

  if (payments.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
        <BarChart2 className="h-10 w-10 text-slate-300 mx-auto mb-3" />
        <p className="text-sm font-semibold text-slate-800">No payment data to visualize yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Log credit card payments in the Entry section to populate KPIs and charts.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Spend This Month
            </span>
            <div className="h-9 w-9 rounded-xl bg-indigo-50 flex items-center justify-center">
              <IndianRupee className="h-4 w-4 text-indigo-600" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(kpis.monthSpend, false)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.monthCount} {kpis.monthCount === 1 ? 'payment' : 'payments'} in {currentMonthPrefix}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Spend This Year
            </span>
            <div className="h-9 w-9 rounded-xl bg-sky-50 flex items-center justify-center">
              <CalendarRange className="h-4 w-4 text-sky-600" />
            </div>
          </div>
          <p className="mt-3 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(kpis.yearSpend, false)}
          </p>
          <p className="mt-1 text-xs text-slate-500">
            {kpis.yearCount} {kpis.yearCount === 1 ? 'payment' : 'payments'} in {now.getFullYear()}
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToPending}
          className="text-left bg-white rounded-2xl border border-slate-200 hover:border-amber-300 p-5 shadow-xs transition-colors cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Pending Invoices
            </span>
            <div className="h-9 w-9 rounded-xl bg-amber-50 flex items-center justify-center">
              <Clock className="h-4 w-4 text-amber-600" />
            </div>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <p className="text-2xl font-bold text-slate-900 tabular-nums">{kpis.pendingCount}</p>
            <span className="text-xs font-semibold text-amber-700">
              ({formatINR(kpis.pendingAmount, false)})
            </span>
          </div>
          <p className="mt-1 text-xs text-indigo-600 font-medium inline-flex items-center gap-1 group-hover:translate-x-0.5 transition-transform">
            Review pending queue <ArrowRight className="h-3 w-3" />
          </p>
        </button>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
              Top Credit Card
            </span>
            <div className="h-9 w-9 rounded-xl bg-emerald-50 flex items-center justify-center">
              <CreditCardIcon className="h-4 w-4 text-emerald-600" />
            </div>
          </div>
          <p className="mt-3 text-lg font-bold text-slate-900 truncate">
            {kpis.topCard ? kpis.topCard.name : '—'}
          </p>
          {kpis.topCard && last4ByCard.has(kpis.topCard.name) && (
            <p className="text-xs font-mono text-slate-500">
              •••• {last4ByCard.get(kpis.topCard.name)}
            </p>
          )}
          <p className="mt-1 text-xs text-slate-500">
            {kpis.topCard
              ? `${formatINR(kpis.topCard.amount, false)} (${kpis.topCard.share}% of total)`
              : 'No card data'}
          </p>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* 1. Spend Over Time */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Spend Over Time</h3>
            <p className="text-xs text-slate-500">Daily payment totals across all cards</p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={spendOverTime} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis
                  dataKey="label"
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  tickMargin={8}
                />
                <YAxis
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  width={68}
                />
                <Tooltip
                  formatter={(value) => [formatINRFull(Number(value)), 'Spend']}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Line
                  type="monotone"
                  dataKey="amount"
                  stroke="#4f46e5"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#4f46e5' }}
                  activeDot={{ r: 5.5 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 2. Spend by Credit Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Spend by Credit Card</h3>
            <p className="text-xs text-slate-500">Cumulative spend per card</p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={spendByCard} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis
                  dataKey="card"
                  height={44}
                  tick={({ x, y, payload }) => (
                    <text x={x} y={y} textAnchor="middle" fontSize={11} fill="#64748b">
                      <tspan x={x} dy="0.71em">
                        {payload.value}
                      </tspan>
                      {last4ByCard.has(payload.value) && (
                        <tspan x={x} dy="1.35em">
                          •••• {last4ByCard.get(payload.value)}
                        </tspan>
                      )}
                    </text>
                  )}
                  tickMargin={8}
                />
                <YAxis
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  width={68}
                />
                <Tooltip
                  formatter={(value) => [formatINRFull(Number(value)), 'Total Spend']}
                  labelFormatter={(label) => formatCardLabel(String(label), last4ByCard)}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" radius={[8, 8, 0, 0]} maxBarSize={56}>
                  {spendByCard.map((entry, idx) => (
                    <Cell key={entry.card} fill={CHART_COLORS[idx % CHART_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 3. Spend by Purpose */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Top Spend by Purpose</h3>
            <p className="text-xs text-slate-500">Highest spend categories / merchants</p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={spendByPurpose}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <YAxis
                  type="category"
                  dataKey="purpose"
                  width={135}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(value) => [formatINRFull(Number(value)), 'Spend']}
                  labelFormatter={(_label, payload) =>
                    payload?.[0]?.payload?.fullPurpose || ''
                  }
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" fill="#0ea5e9" radius={[0, 8, 8, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 4. Pending vs Done Donut */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Invoice Completion (Done vs Pending)</h3>
            <p className="text-xs text-slate-500">Share of transactions with attached invoices</p>
          </div>
          <div className="h-72 flex flex-col">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={statusBreakdown}
                  dataKey="count"
                  nameKey="name"
                  cx="50%"
                  cy="48%"
                  innerRadius={58}
                  outerRadius={92}
                  paddingAngle={4}
                >
                  {statusBreakdown.map((entry) => (
                    <Cell key={entry.name} fill={entry.color} />
                  ))}
                </Pie>
                <Tooltip
                  formatter={(_value, _name, item) => [
                    `${item.payload.count} payments · ${formatINRFull(item.payload.amount)}`,
                    item.payload.name,
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  verticalAlign="bottom"
                  formatter={(value) => {
                    const found = statusBreakdown.find((s) => s.name === value);
                    return `${value} (${found?.count ?? 0} · ${formatINR(found?.amount ?? 0, false)})`;
                  }}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* 5. Spend by Payment Requested By */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs lg:col-span-2">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Spend by Payment Requested By</h3>
            <p className="text-xs text-slate-500">Total spend attributed to each requester</p>
          </div>
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={spendByRequester}
                layout="vertical"
                margin={{ top: 4, right: 20, left: 8, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis
                  type="number"
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <YAxis
                  type="category"
                  dataKey="requester"
                  width={135}
                  tick={{ fontSize: 11, fill: '#334155' }}
                />
                <Tooltip
                  formatter={(value) => [formatINRFull(Number(value)), 'Total Spend']}
                  labelFormatter={(_label, payload) => {
                    const row = payload?.[0]?.payload;
                    if (!row) return '';
                    return `${row.fullRequester} (${row.count} ${row.count === 1 ? 'payment' : 'payments'})`;
                  }}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="amount" fill="#6366f1" radius={[0, 8, 8, 0]} barSize={20} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
};
