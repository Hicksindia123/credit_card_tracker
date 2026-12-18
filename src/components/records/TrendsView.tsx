import React, { useMemo } from 'react';
import { TrendingUp, TrendingDown, Minus, Activity } from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  Bar,
  Line,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from 'recharts';
import type { Payment } from '../../types';
import {
  formatDateDisplay,
  formatINR,
  formatINRCompact,
  formatINRFull,
  formatMonthLabel,
} from '../../utils/format';

interface TrendsViewProps {
  payments: Payment[];
}

interface MonthlyPoint {
  month: string;
  label: string;
  total: number;
  count: number;
  pendingCount: number;
  momPct: number | null;
  rolling3MoAvg: number;
}

export const TrendsView: React.FC<TrendsViewProps> = ({ payments }) => {
  const monthlyData = useMemo<MonthlyPoint[]>(() => {
    const grouped: Record<string, { total: number; count: number; pendingCount: number }> = {};

    for (const p of payments) {
      if (!p.date || p.date.length < 7) continue;
      const month = p.date.slice(0, 7);
      if (!grouped[month]) {
        grouped[month] = { total: 0, count: 0, pendingCount: 0 };
      }
      grouped[month].total += p.amount;
      grouped[month].count += 1;
      if (p.status === 'Pending') grouped[month].pendingCount += 1;
    }

    const months = Object.keys(grouped).sort();
    return months.map((month, idx) => {
      const cur = grouped[month];
      const prev = idx > 0 ? grouped[months[idx - 1]] : null;
      const momPct =
        prev && prev.total > 0 ? ((cur.total - prev.total) / prev.total) * 100 : null;

      const windowStart = Math.max(0, idx - 2);
      const windowSlice = months.slice(windowStart, idx + 1);
      const rolling3MoAvg =
        windowSlice.reduce((s, m) => s + grouped[m].total, 0) / windowSlice.length;

      return {
        month,
        label: formatMonthLabel(month),
        total: Math.round(cur.total * 100) / 100,
        count: cur.count,
        pendingCount: cur.pendingCount,
        momPct,
        rolling3MoAvg: Math.round(rolling3MoAvg * 100) / 100,
      };
    });
  }, [payments]);

  const rollingCumulative = useMemo(() => {
    const byDate: Record<string, number> = {};
    for (const p of payments) {
      if (!p.date) continue;
      byDate[p.date] = (byDate[p.date] || 0) + p.amount;
    }
    const sortedDates = Object.keys(byDate).sort();
    let running = 0;
    return sortedDates.map((date) => {
      running += byDate[date];
      return {
        date,
        label: formatDateDisplay(date),
        daily: Math.round(byDate[date] * 100) / 100,
        cumulative: Math.round(running * 100) / 100,
      };
    });
  }, [payments]);

  const summary = useMemo(() => {
    const latest = monthlyData[monthlyData.length - 1] || null;
    const totalAll = payments.reduce((s, p) => s + p.amount, 0);
    const avgMonthly = monthlyData.length > 0 ? totalAll / monthlyData.length : 0;
    const avgTicket = payments.length > 0 ? totalAll / payments.length : 0;
    const peakMonth =
      monthlyData.length > 0
        ? [...monthlyData].sort((a, b) => b.total - a.total)[0]
        : null;

    return { latest, totalAll, avgMonthly, avgTicket, peakMonth };
  }, [monthlyData, payments]);

  if (payments.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
        <Activity className="h-10 w-10 text-slate-300 mx-auto mb-3" />
        <p className="text-sm font-semibold text-slate-800">Not enough data for trends yet</p>
        <p className="mt-1 text-xs text-slate-500">
          Add payments across dates and months to track month-over-month spend and rolling totals.
        </p>
      </div>
    );
  }

  const latestMom = summary.latest?.momPct ?? null;

  return (
    <div className="space-y-6">
      {/* Trend KPI Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Latest Month ({summary.latest?.label || '—'})
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.latest?.total ?? 0, false)}
          </p>
          <div className="mt-1.5 flex items-center gap-1.5 text-xs">
            {latestMom === null ? (
              <span className="text-slate-400 inline-flex items-center gap-1">
                <Minus className="h-3.5 w-3.5" /> First recorded month
              </span>
            ) : latestMom >= 0 ? (
              <span className="text-rose-600 font-semibold inline-flex items-center gap-1">
                <TrendingUp className="h-3.5 w-3.5" /> +{latestMom.toFixed(1)}% vs prior month
              </span>
            ) : (
              <span className="text-emerald-600 font-semibold inline-flex items-center gap-1">
                <TrendingDown className="h-3.5 w-3.5" /> {latestMom.toFixed(1)}% vs prior month
              </span>
            )}
          </div>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Average Monthly Spend
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.avgMonthly, false)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Across {monthlyData.length} active {monthlyData.length === 1 ? 'month' : 'months'}
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Avg Payment Size
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {formatINR(summary.avgTicket, false)}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            Across {payments.length} total transactions
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Peak Spend Month
          </p>
          <p className="mt-2 text-2xl font-bold text-slate-900 tabular-nums">
            {summary.peakMonth ? formatINR(summary.peakMonth.total, false) : '—'}
          </p>
          <p className="mt-1.5 text-xs text-slate-500">
            {summary.peakMonth
              ? `${summary.peakMonth.label} (${summary.peakMonth.count} txns)`
              : '—'}
          </p>
        </div>
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Month-over-Month & 3-Mo Rolling Average */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">
              Month-over-Month Spend &amp; Rolling Average
            </h3>
            <p className="text-xs text-slate-500">
              Monthly total bars with 3-month rolling average trendline
            </p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <ComposedChart data={monthlyData} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  width={68}
                />
                <Tooltip
                  formatter={(value, name) => [
                    formatINRFull(Number(value)),
                    name === 'total' ? 'Monthly Spend' : '3-Mo Rolling Avg',
                  ]}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Legend
                  formatter={(val) =>
                    val === 'total' ? 'Monthly Spend' : '3-Mo Rolling Avg'
                  }
                />
                <Bar dataKey="total" fill="#6366f1" radius={[8, 8, 0, 0]} maxBarSize={48} />
                <Line
                  type="monotone"
                  dataKey="rolling3MoAvg"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  dot={{ r: 3.5, fill: '#f59e0b' }}
                />
              </ComposedChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Cumulative Rolling Total */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-xs">
          <div className="mb-4">
            <h3 className="text-sm font-bold text-slate-900">Cumulative Rolling Spend</h3>
            <p className="text-xs text-slate-500">Running total expenditure over time</p>
          </div>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={rollingCumulative} margin={{ top: 8, right: 12, left: 0, bottom: 4 }}>
                <defs>
                  <linearGradient id="cumulativeGrad" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                    <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                  </linearGradient>
                </defs>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis
                  tickFormatter={(v) => formatINRCompact(Number(v))}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                  width={68}
                />
                <Tooltip
                  formatter={(value) => [formatINRFull(Number(value)), 'Cumulative Total']}
                  contentStyle={{
                    borderRadius: '12px',
                    borderColor: '#e2e8f0',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="cumulative"
                  stroke="#10b981"
                  strokeWidth={2.5}
                  fill="url(#cumulativeGrad)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Monthly Breakdown Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-xs overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">Monthly Summary Breakdown</h3>
        </div>
        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 text-left">
            <thead className="bg-slate-50">
              <tr>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Month
                </th>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Transactions
                </th>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Total Spend
                </th>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  MoM Change
                </th>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  3-Mo Rolling Avg
                </th>
                <th className="px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Pending
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {[...monthlyData].reverse().map((m) => (
                <tr key={m.month} className="hover:bg-slate-50/70">
                  <td className="px-5 py-3 text-sm font-semibold text-slate-900">{m.label}</td>
                  <td className="px-5 py-3 text-sm text-slate-600">{m.count}</td>
                  <td className="px-5 py-3 text-sm font-bold text-slate-900 tabular-nums">
                    {formatINRFull(m.total)}
                  </td>
                  <td className="px-5 py-3 text-xs font-semibold">
                    {m.momPct === null ? (
                      <span className="text-slate-400">—</span>
                    ) : m.momPct >= 0 ? (
                      <span className="text-rose-600">+{m.momPct.toFixed(1)}%</span>
                    ) : (
                      <span className="text-emerald-600">{m.momPct.toFixed(1)}%</span>
                    )}
                  </td>
                  <td className="px-5 py-3 text-sm text-slate-700 tabular-nums">
                    {formatINRFull(m.rolling3MoAvg)}
                  </td>
                  <td className="px-5 py-3 text-xs">
                    {m.pendingCount > 0 ? (
                      <span className="inline-flex items-center rounded-full bg-amber-50 border border-amber-200 px-2 py-0.5 font-semibold text-amber-800">
                        {m.pendingCount} pending
                      </span>
                    ) : (
                      <span className="text-emerald-600 font-medium">All done</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
