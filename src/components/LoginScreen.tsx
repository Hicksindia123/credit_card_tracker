import React, { useEffect, useRef, useState } from 'react';
import { CreditCard, ShieldCheck, Lock, AlertTriangle } from 'lucide-react';
import { ENV, getConfigIssues } from '../config/env';

interface LoginScreenProps {
  onCredential: (idToken: string) => void;
  authError?: string | null;
  verifying?: boolean;
}

export const LoginScreen: React.FC<LoginScreenProps> = ({
  onCredential,
  authError,
  verifying = false,
}) => {
  const buttonRef = useRef<HTMLDivElement | null>(null);
  const [gsiReady, setGsiReady] = useState(false);
  const configIssues = getConfigIssues();
  const hasConfigIssues = configIssues.length > 0;

  useEffect(() => {
    if (hasConfigIssues) return;

    let cancelled = false;

    const initGsi = () => {
      if (cancelled || !window.google?.accounts?.id || !buttonRef.current) {
        return false;
      }

      window.google.accounts.id.initialize({
        client_id: ENV.GOOGLE_CLIENT_ID,
        callback: (response) => {
          if (response.credential) {
            onCredential(response.credential);
          }
        },
        auto_select: false,
        cancel_on_tap_outside: true,
      });

      buttonRef.current.innerHTML = '';
      window.google.accounts.id.renderButton(buttonRef.current, {
        theme: 'filled_blue',
        size: 'large',
        text: 'signin_with',
        shape: 'pill',
        width: 280,
        logo_alignment: 'left',
      });
      setGsiReady(true);
      return true;
    };

    if (!initGsi()) {
      const interval = window.setInterval(() => {
        if (initGsi()) {
          window.clearInterval(interval);
        }
      }, 150);
      return () => {
        cancelled = true;
        window.clearInterval(interval);
      };
    }

    return () => {
      cancelled = true;
    };
  }, [hasConfigIssues, onCredential]);

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-900 via-slate-800 to-indigo-950 flex items-center justify-center p-4">
      <div className="w-full max-w-md">
        <div className="bg-white rounded-2xl shadow-2xl border border-slate-200/70 overflow-hidden">
          <div className="bg-gradient-to-r from-indigo-600 to-blue-600 px-8 py-7 text-white">
            <div className="flex items-center gap-3">
              <div className="h-11 w-11 rounded-xl bg-white/15 backdrop-blur flex items-center justify-center">
                <CreditCard className="h-6 w-6 text-white" />
              </div>
              <div>
                <p className="text-xs font-medium uppercase tracking-wider text-indigo-100">
                  Hicks India Internal
                </p>
                <h1 className="text-xl font-bold tracking-tight">
                  Credit Card Payment Tracker
                </h1>
              </div>
            </div>
          </div>

          <div className="p-8">
            <div className="flex items-center gap-2 text-sm font-medium text-slate-700 mb-2">
              <Lock className="h-4 w-4 text-indigo-600" />
              <span>Authorized Team Sign-In Required</span>
            </div>
            <p className="text-sm text-slate-500 leading-relaxed mb-6">
              Sign in with your <span className="font-medium text-slate-700">@hicksindia.com</span>{' '}
              Google account to log card payments, upload invoices, and view spend analytics.
            </p>

            {hasConfigIssues ? (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-left">
                <div className="flex items-start gap-2.5">
                  <AlertTriangle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-semibold text-amber-900">
                      Portal setup incomplete
                    </p>
                    <ul className="mt-1.5 space-y-1 text-xs text-amber-800 list-disc list-inside">
                      {configIssues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                    </ul>
                    <p className="mt-2 text-xs text-amber-700">
                      Follow <code className="font-mono bg-amber-100 px-1 rounded">README.md</code>{' '}
                      to configure your <code className="font-mono bg-amber-100 px-1 rounded">.env</code>{' '}
                      or GitHub Actions secrets.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="flex flex-col items-center">
                {verifying ? (
                  <div className="w-full py-3 px-4 rounded-xl bg-indigo-50 border border-indigo-100 flex items-center justify-center gap-3 text-sm font-medium text-indigo-700">
                    <span className="h-4 w-4 rounded-full border-2 border-indigo-600 border-t-transparent animate-spin" />
                    Verifying account &amp; allowlist...
                  </div>
                ) : (
                  <div className="min-h-[44px] flex items-center justify-center">
                    <div ref={buttonRef} />
                    {!gsiReady && (
                      <div className="text-xs text-slate-400 flex items-center gap-2">
                        <span className="h-3.5 w-3.5 rounded-full border-2 border-slate-300 border-t-slate-600 animate-spin" />
                        Loading Google Sign-In...
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}

            {authError && (
              <div className="mt-5 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-xs text-rose-800">
                {authError}
              </div>
            )}

            <div className="mt-7 pt-5 border-t border-slate-100 flex items-start gap-2.5 text-xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
              <span>
                Protected by Google ID token verification and server-side email allowlist
                enforcement.
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
