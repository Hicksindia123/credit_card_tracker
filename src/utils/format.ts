import type { CreditCard, FileUploadPayload } from '../types';

const inrFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const inrWholeFormatter = new Intl.NumberFormat('en-IN', {
  style: 'currency',
  currency: 'INR',
  maximumFractionDigits: 0,
});

export function formatINR(amount: number, showDecimals = true): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (!showDecimals || Number.isInteger(safe)) {
    return inrWholeFormatter.format(safe);
  }
  return inrFormatter.format(safe);
}

export function formatINRFull(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return inrFormatter.format(safe);
}

export function formatINRCompact(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  if (Math.abs(safe) >= 10000000) {
    return `₹${(safe / 10000000).toFixed(2)} Cr`;
  }
  if (Math.abs(safe) >= 100000) {
    return `₹${(safe / 100000).toFixed(2)} L`;
  }
  if (Math.abs(safe) >= 1000) {
    return `₹${(safe / 1000).toFixed(1)}k`;
  }
  return inrWholeFormatter.format(safe);
}

/**
 * Maps card name -> last 4 digits. Payments only store the card name, so names shared by
 * cards with different digits are left out rather than showing the wrong number.
 */
export function buildCardLast4Map(cards: CreditCard[]): Map<string, string> {
  const map = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const { card_name, last4 } of cards) {
    if (!last4) continue;
    const existing = map.get(card_name);
    if (existing !== undefined && existing !== last4) ambiguous.add(card_name);
    map.set(card_name, last4);
  }
  ambiguous.forEach((name) => map.delete(name));
  return map;
}

export function formatCardLabel(cardName: string, last4ByCard: Map<string, string>): string {
  const last4 = last4ByCard.get(cardName);
  return last4 ? `${cardName} (•••• ${last4})` : cardName;
}

export function getTodayYYYYMMDD(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDateDisplay(yyyyMmDd: string): string {
  if (!yyyyMmDd || !/^\d{4}-\d{2}-\d{2}/.test(yyyyMmDd)) return yyyyMmDd || '—';
  const [y, m, d] = yyyyMmDd.slice(0, 10).split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  return dt.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function formatMonthLabel(yyyyMm: string): string {
  const [y, m] = yyyyMm.split('-').map(Number);
  if (!y || !m) return yyyyMm;
  const dt = new Date(y, m - 1, 1);
  return dt.toLocaleDateString('en-IN', { month: 'short', year: 'numeric' });
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export const ALLOWED_INVOICE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'application/pdf',
];

export const MAX_INVOICE_BYTES = 10 * 1024 * 1024; // 10 MB

export function validateInvoiceFile(file: File): string | null {
  if (!ALLOWED_INVOICE_MIME_TYPES.includes(file.type.toLowerCase())) {
    return 'Unsupported file type. Please upload a JPG, PNG, WEBP, GIF, or PDF.';
  }
  if (file.size > MAX_INVOICE_BYTES) {
    return `File is too large (${formatFileSize(file.size)}). Maximum allowed size is 10 MB.`;
  }
  return null;
}

export function fileToBase64Payload(file: File): Promise<FileUploadPayload> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      const base64 = commaIdx !== -1 ? result.slice(commaIdx + 1) : result;
      resolve({
        fileName: file.name,
        mimeType: file.type || 'application/octet-stream',
        base64,
      });
    };
    reader.onerror = () => reject(new Error('Failed to read selected file.'));
    reader.readAsDataURL(file);
  });
}
