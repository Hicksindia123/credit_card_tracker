import React from 'react';
import {
  CreditCard,
  PlusCircle,
  BarChart3,
  RefreshCw,
  LogOut,
} from 'lucide-react';
import type { AuthUser, PrimarySection } from '../types';

interface HeaderProps {
  user: AuthUser;
  activeSection: PrimarySection;
  onSelectSection: (section: PrimarySection) => void;
  pendingCount: number;
  loading: boolean;
  onRefresh: () => void;
  onSignOut: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  user,
  activeSection,
  onSelectSection,
  pendingCount,
  loading,
  onRefresh,
  onSignOut,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-white/90 backdrop-blur-md border-b border-slate-200">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3 py-3">
          {/* Brand */}
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-gradient-to-br from-indigo-600 to-blue-600 flex items-center justify-center shadow-sm">
              <CreditCard className="h-5 w-5 text-white" />
            </div>
            <div>
              <h1 className="text-base font-bold text-slate-900 leading-tight">
                CardPay Tracker
              </h1>
              <p className="text-[11px] font-medium text-slate-500">Hicks India Team</p>
            </div>
          </div>

          {/* Primary Two-Section Switcher: ENTRY vs RECORDS */}
          <nav
            aria-label="Primary sections"
            className="order-3 sm:order-2 w-full sm:w-auto flex items-center bg-slate-100 p-1 rounded-xl border border-slate-200/80"
          >
            <button
              type="button"
              onClick={() => onSelectSection('entry')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeSection === 'entry'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <PlusCircle className="h-4 w-4" />
              <span>Entry</span>
            </button>

            <button
              type="button"
              onClick={() => onSelectSection('records')}
              className={`flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-semibold transition-all cursor-pointer ${
                activeSection === 'records'
                  ? 'bg-white text-indigo-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="h-4 w-4" />
              <span>Records</span>
              {pendingCount > 0 && (
                <span className="inline-flex items-center justify-center min-w-[20px] h-5 px-1.5 rounded-full text-[11px] font-bold bg-amber-100 text-amber-800 border border-amber-200">
                  {pendingCount}
                </span>
              )}
            </button>
          </nav>

          {/* Right actions */}
          <div className="order-2 sm:order-3 flex items-center gap-2">
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              title="Sync latest data from Google Sheet"
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span className="hidden md:inline">Sync</span>
            </button>

            <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 pl-2 pr-1.5 py-1">
              {user.picture ? (
                <img
                  src={user.picture}
                  alt={user.name}
                  className="h-6 w-6 rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="h-6 w-6 rounded-full bg-indigo-600 text-white text-xs font-bold flex items-center justify-center">
                  {user.email.charAt(0).toUpperCase()}
                </div>
              )}
              <span className="hidden lg:inline text-xs font-medium text-slate-700 max-w-[160px] truncate">
                {user.email}
              </span>
              <button
                type="button"
                onClick={onSignOut}
                title="Sign out"
                className="rounded-lg p-1.5 text-slate-500 hover:text-rose-600 hover:bg-rose-50 transition-colors cursor-pointer"
                aria-label="Sign out"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
};
