import { ENV, isConfiguredValue } from '../config/env';
import type {
  AddPaymentPayload,
  ApiResponse,
  AttachInvoicePayload,
  CreditCard,
  Payment,
} from '../types';

export class ApiError extends Error {
  status: number;

  constructor(message: string, status = 500) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * Calls the Google Apps Script Web App backend.
 *
 * IMPORTANT: Uses Content-Type `text/plain;charset=utf-8` intentionally so the browser
 * sends a CORS-safelisted "simple request" without triggering an OPTIONS preflight
 * (which Google Apps Script Web Apps do not handle).
 */
async function callAppsScript<T>(
  action: string,
  idToken: string,
  payload?: unknown
): Promise<T> {
  if (!isConfiguredValue(ENV.APPS_SCRIPT_URL)) {
    throw new ApiError('Apps Script Web App URL is not configured.', 500);
  }

  let response: Response;
  try {
    response = await fetch(ENV.APPS_SCRIPT_URL, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/plain;charset=utf-8',
      },
      body: JSON.stringify({
        action,
        idToken,
        payload: payload ?? {},
      }),
      redirect: 'follow',
    });
  } catch (networkErr) {
    throw new ApiError(
      networkErr instanceof Error
        ? `Network error reaching backend: ${networkErr.message}`
        : 'Network error reaching backend.',
      0
    );
  }

  if (!response.ok) {
    throw new ApiError(`HTTP ${response.status} from Apps Script backend.`, response.status);
  }

  let json: ApiResponse<T>;
  try {
    json = (await response.json()) as ApiResponse<T>;
  } catch {
    throw new ApiError(
      'Backend returned an unexpected non-JSON response. Check your Apps Script deployment URL and permissions ("Who has access: Anyone").',
      502
    );
  }

  if (!json.ok || json.status === 403 || json.status >= 400) {
    throw new ApiError(json.error || 'Request rejected by backend.', json.status || 400);
  }

  return json.data as T;
}

export const api = {
  verifySession(idToken: string): Promise<{ user: { email: string; name: string } }> {
    return callAppsScript('whoami', idToken);
  },

  listCreditCards(idToken: string): Promise<CreditCard[]> {
    return callAppsScript('listCreditCards', idToken);
  },

  listPayments(idToken: string): Promise<Payment[]> {
    return callAppsScript('listPayments', idToken);
  },

  addPayment(idToken: string, payload: AddPaymentPayload): Promise<Payment> {
    return callAppsScript('addPayment', idToken, payload);
  },

  attachInvoice(idToken: string, payload: AttachInvoicePayload): Promise<Payment> {
    return callAppsScript('attachInvoice', idToken, payload);
  },
};
