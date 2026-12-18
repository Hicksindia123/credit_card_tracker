import React from 'react';
import { ShieldAlert, LogOut } from 'lucide-react';

interface AccessDeniedScreenProps {
  email?: string;
  reason?: string;
  onSignOut: () => void;
}

export const AccessDeniedScreen: React.FC<AccessDeniedScreenProps> = ({
  email,
  reason,
  onSignOut,
}) => {
  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="max-w-md w-full bg-white rounded-2xl shadow-2xl border border-rose-200 p-8 text-center">
        <div className="mx-auto h-14 w-14 rounded-2xl bg-rose-100 flex items-center justify-center mb-5">
          <ShieldAlert className="h-7 w-7 text-rose-600" />
        </div>
        <h1 className="text-xl font-bold text-slate-900">Access Denied (403)</h1>
        <p className="mt-2 text-sm text-slate-600 leading-relaxed">
          {email ? (
            <>
              The account <span className="font-semibold text-slate-900">{email}</span> is not
              authorized to access the Hicks India Credit Card Payment Tracker.
            </>
          ) : (
            'Your Google account is not authorized to access this portal.'
          )}
        </p>

        {reason && (
          <div className="mt-4 rounded-xl bg-rose-50 border border-rose-100 px-3.5 py-2.5 text-xs text-rose-700">
            {reason}
          </div>
        )}

        <button
          type="button"
          onClick={onSignOut}
          className="mt-6 inline-flex items-center justify-center gap-2 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <LogOut className="h-4 w-4" />
          Sign out &amp; try another Google account
        </button>
      </div>
    </div>
  );
};
