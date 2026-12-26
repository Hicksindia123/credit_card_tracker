import { useCallback, useEffect, useState } from 'react';
import type {
  AddPaymentPayload,
  AuthUser,
  CreditCard,
  FileUploadPayload,
  Payment,
  PrimarySection,
  ToastMessage,
} from './types';
import { api, ApiError } from './services/api';
import {
  clearSession,
  isEmailAllowlisted,
  isTokenExpired,
  loadSession,
  parseAuthUserFromToken,
  saveSession,
} from './utils/auth';
import { buildCardLast4Map, formatCardLabel, formatINRFull } from './utils/format';
import { LoginScreen } from './components/LoginScreen';
import { AccessDeniedScreen } from './components/AccessDeniedScreen';
import { Header } from './components/Header';
import { EntryForm } from './components/EntryForm';
import { RecordsSection } from './components/records/RecordsSection';
import { ToastContainer } from './components/Toast';

export function App() {
  const [user, setUser] = useState<AuthUser | null>(() => loadSession());
  const [deniedState, setDeniedState] = useState<{ email?: string; reason: string } | null>(null);
  const [verifyingLogin, setVerifyingLogin] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [activeSection, setActiveSection] = useState<PrimarySection>('entry');
  const [creditCards, setCreditCards] = useState<CreditCard[]>([]);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  const pushToast = useCallback(
    (type: ToastMessage['type'], title: string, description?: string) => {
      const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev, { id, type, title, description }]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, 5000);
    },
    []
  );

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const handleSignOut = useCallback(() => {
    clearSession();
    setUser(null);
    setDeniedState(null);
    setAuthError(null);
    setCreditCards([]);
    setPayments([]);
    setDataError(null);
  }, []);

  const fetchPortalData = useCallback(
    async (activeUser: AuthUser) => {
      if (isTokenExpired(activeUser.exp, 10)) {
        handleSignOut();
        setAuthError('Your Google sign-in session expired. Please sign in again.');
        return;
      }

      setLoadingData(true);
      setDataError(null);
      try {
        const [cards, rows] = await Promise.all([
          api.listCreditCards(activeUser.idToken),
          api.listPayments(activeUser.idToken),
        ]);
        setCreditCards(cards);
        setPayments(rows);
      } catch (err) {
        if (err instanceof ApiError && err.status === 403) {
          clearSession();
          setUser(null);
          setDeniedState({
            email: activeUser.email,
            reason: err.message,
          });
          return;
        }
        const msg = err instanceof Error ? err.message : 'Failed to load data from backend.';
        setDataError(msg);
        pushToast('error', 'Sync failed', msg);
      } finally {
        setLoadingData(false);
      }
    },
    [handleSignOut, pushToast]
  );

  // Load data on initial mount if a valid session exists
  useEffect(() => {
    if (user) {
      if (!isEmailAllowlisted(user.email)) {
        clearSession();
        setUser(null);
        setDeniedState({
          email: user.email,
          reason: 'Account is not in the authorized team allowlist.',
        });
        return;
      }
      void fetchPortalData(user);
    }
  }, [user, fetchPortalData]);

  const handleGoogleCredential = useCallback(
    async (idToken: string) => {
      setAuthError(null);
      setDeniedState(null);

      let parsed: AuthUser;
      try {
        parsed = parseAuthUserFromToken(idToken);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Invalid Google sign-in token.');
        return;
      }

      // Frontend allowlist gate (UI-level)
      if (!isEmailAllowlisted(parsed.email)) {
        clearSession();
        setDeniedState({
          email: parsed.email,
          reason: 'Only easg@hicksindia.com, yatharth@hicksindia.com, and sg@hicksindia.com are permitted.',
        });
        return;
      }

      // Backend allowlist + signature verification gate
      setVerifyingLogin(true);
      try {
        await api.verifySession(idToken);
        saveSession(parsed);
        setUser(parsed);
      } catch (err) {
        clearSession();
        if (err instanceof ApiError && err.status === 403) {
          setDeniedState({
            email: parsed.email,
            reason: err.message,
          });
        } else {
          setAuthError(
            err instanceof Error
              ? err.message
              : 'Could not verify your session with the Apps Script backend.'
          );
        }
      } finally {
        setVerifyingLogin(false);
      }
    },
    []
  );

  const handleAddPayment = async (payload: AddPaymentPayload) => {
    if (!user) return;
    if (isTokenExpired(user.exp, 10)) {
      handleSignOut();
      setAuthError('Your Google session expired. Please sign in again to submit.');
      throw new Error('Session expired');
    }

    try {
      const created = await api.addPayment(user.idToken, payload);
      setPayments((prev) => [created, ...prev]);
      const cardLabel = formatCardLabel(created.credit_card, buildCardLast4Map(creditCards));
      pushToast(
        'success',
        `Payment logged (${created.id})`,
        `${formatINRFull(created.amount)} on ${cardLabel} · Req. by ${created.requested_by} · Status: ${created.status}`
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        clearSession();
        setUser(null);
        setDeniedState({ email: user.email, reason: err.message });
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to save payment.';
        pushToast('error', 'Could not save payment', msg);
      }
      throw err;
    }
  };

  const handleAttachInvoice = async (paymentId: string, file: FileUploadPayload) => {
    if (!user) return;
    if (isTokenExpired(user.exp, 10)) {
      handleSignOut();
      setAuthError('Your Google session expired. Please sign in again.');
      throw new Error('Session expired');
    }

    try {
      const updated = await api.attachInvoice(user.idToken, { id: paymentId, file });
      setPayments((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
      pushToast(
        'success',
        `Invoice attached (${updated.id})`,
        'Payment status updated to Done.'
      );
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        clearSession();
        setUser(null);
        setDeniedState({ email: user.email, reason: err.message });
      } else {
        const msg = err instanceof Error ? err.message : 'Failed to attach invoice.';
        pushToast('error', 'Upload failed', msg);
      }
      throw err;
    }
  };

  if (deniedState) {
    return (
      <AccessDeniedScreen
        email={deniedState.email}
        reason={deniedState.reason}
        onSignOut={handleSignOut}
      />
    );
  }

  if (!user) {
    return (
      <LoginScreen
        onCredential={handleGoogleCredential}
        authError={authError}
        verifying={verifyingLogin}
      />
    );
  }

  const pendingCount = payments.filter((p) => p.status === 'Pending').length;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <Header
        user={user}
        activeSection={activeSection}
        onSelectSection={setActiveSection}
        pendingCount={pendingCount}
        loading={loadingData}
        onRefresh={() => void fetchPortalData(user)}
        onSignOut={handleSignOut}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
        {activeSection === 'entry' ? (
          <EntryForm
            creditCards={creditCards}
            cardsLoading={loadingData && creditCards.length === 0}
            onSubmit={handleAddPayment}
          />
        ) : (
          <RecordsSection
            payments={payments}
            creditCards={creditCards}
            loading={loadingData}
            error={dataError}
            onRetry={() => void fetchPortalData(user)}
            onAttachInvoice={handleAttachInvoice}
          />
        )}
      </main>

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}

export default App;
