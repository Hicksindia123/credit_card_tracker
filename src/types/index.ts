export type PaymentStatus = 'Done' | 'Pending';

export interface Payment {
  id: string;
  timestamp: string;
  date: string; // YYYY-MM-DD
  amount: number;
  credit_card: string;
  purpose: string;
  requested_by: string;
  status: PaymentStatus;
  invoice_url: string;
  otp: string;
  created_by: string;
}

export interface CreditCard {
  card_name: string;
  last4: string;
  issuer: string;
  active: boolean;
}

export interface AuthUser {
  email: string;
  name: string;
  picture: string;
  exp: number; // Unix timestamp in seconds
  idToken: string;
}

export interface FileUploadPayload {
  fileName: string;
  mimeType: string;
  base64: string;
}

export interface AddPaymentPayload {
  date: string;
  amount: number;
  credit_card: string;
  purpose: string;
  requested_by: string;
  status: PaymentStatus;
  otp: string;
  file?: FileUploadPayload;
}

export interface AttachInvoicePayload {
  id: string;
  file: FileUploadPayload;
}

export interface ApiResponse<T> {
  ok: boolean;
  status: number;
  data?: T;
  error?: string;
}

export type PrimarySection = 'entry' | 'records';

export type RecordsTab = 'table' | 'dashboard' | 'pending' | 'trends';

export interface ToastMessage {
  id: string;
  type: 'success' | 'error' | 'info';
  title: string;
  description?: string;
}
