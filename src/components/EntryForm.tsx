import React, { useRef, useState } from 'react';
import {
  Calendar,
  CreditCard as CreditCardIcon,
  FileText,
  KeyRound,
  User,
  Upload,
  CheckCircle2,
  Clock,
  X,
  IndianRupee,
  Loader2,
  Sparkles,
} from 'lucide-react';
import type { AddPaymentPayload, CreditCard, PaymentStatus } from '../types';
import {
  fileToBase64Payload,
  formatFileSize,
  formatINRFull,
  getTodayYYYYMMDD,
  validateInvoiceFile,
} from '../utils/format';

interface EntryFormProps {
  creditCards: CreditCard[];
  cardsLoading: boolean;
  onSubmit: (payload: AddPaymentPayload) => Promise<void>;
}

const PURPOSE_SUGGESTIONS = [
  'Cloud / SaaS Subscription',
  'Meta / Google Ads',
  'Travel & Hotels',
  'Office Supplies',
  'Courier & Logistics',
  'Client Entertainment',
];

export const EntryForm: React.FC<EntryFormProps> = ({
  creditCards,
  cardsLoading,
  onSubmit,
}) => {
  const [date, setDate] = useState<string>(getTodayYYYYMMDD());
  const [amountStr, setAmountStr] = useState<string>('');
  const [creditCard, setCreditCard] = useState<string>('');
  const [purpose, setPurpose] = useState<string>('');
  const [requestedBy, setRequestedBy] = useState<string>('');
  const [invoiceMode, setInvoiceMode] = useState<PaymentStatus>('Done');
  const [file, setFile] = useState<File | null>(null);
  const [otp, setOtp] = useState<string>('');
  const [submitting, setSubmitting] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const parsedAmount = Number(amountStr);
  const showFormattedPreview = amountStr.trim() !== '' && Number.isFinite(parsedAmount) && parsedAmount > 0;

  const handleFilePick = (picked: File | null) => {
    if (!picked) return;
    const err = validateInvoiceFile(picked);
    if (err) {
      setErrors((prev) => ({ ...prev, file: err }));
      return;
    }
    setErrors((prev) => {
      const next = { ...prev };
      delete next.file;
      return next;
    });
    setFile(picked);
  };

  const validate = (): boolean => {
    const nextErrors: Record<string, string> = {};

    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      nextErrors.date = 'Please choose a valid payment date.';
    }

    if (!amountStr.trim() || !Number.isFinite(parsedAmount) || parsedAmount <= 0) {
      nextErrors.amount = 'Enter a valid payment amount greater than ₹0.';
    }

    if (!creditCard) {
      nextErrors.creditCard = 'Please select the credit card used.';
    }

    if (!purpose.trim()) {
      nextErrors.purpose = 'Purpose is required.';
    } else if (purpose.trim().length > 500) {
      nextErrors.purpose = 'Purpose must be 500 characters or less.';
    }

    if (!requestedBy.trim()) {
      nextErrors.requestedBy = 'Payment Requested By is required.';
    } else if (requestedBy.trim().length > 120) {
      nextErrors.requestedBy = 'Payment Requested By must be 120 characters or less.';
    }

    if (invoiceMode === 'Done' && !file) {
      nextErrors.file = 'Please upload an invoice image or PDF, or switch to "Mark Pending".';
    }

    if (otp.trim().length > 50) {
      nextErrors.otp = 'OTP must be 50 characters or less.';
    }

    setErrors(nextErrors);
    return Object.keys(nextErrors).length === 0;
  };

  const resetForm = () => {
    setDate(getTodayYYYYMMDD());
    setAmountStr('');
    setCreditCard('');
    setPurpose('');
    setRequestedBy('');
    setInvoiceMode('Done');
    setFile(null);
    setOtp('');
    setErrors({});
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handleFormSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!validate() || submitting) return;

    setSubmitting(true);
    try {
      const payload: AddPaymentPayload = {
        date,
        amount: Math.round(parsedAmount * 100) / 100,
        credit_card: creditCards[Number(creditCard)]?.card_name ?? '',
        purpose: purpose.trim(),
        requested_by: requestedBy.trim(),
        status: invoiceMode,
        otp: otp.trim(),
      };

      if (invoiceMode === 'Done' && file) {
        payload.file = await fileToBase64Payload(file);
      }

      await onSubmit(payload);
      resetForm();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-2xl mx-auto">
      <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
        {/* Card Header */}
        <div className="px-6 sm:px-8 py-5 border-b border-slate-100 bg-gradient-to-r from-slate-50 to-indigo-50/40">
          <h2 className="text-lg font-bold text-slate-900">Log Credit Card Payment</h2>
          <p className="mt-1 text-sm text-slate-500">
            Record a transaction and attach its invoice, or mark it pending to upload later.
          </p>
        </div>

        <form onSubmit={handleFormSubmit} className="p-6 sm:p-8 space-y-6" noValidate>
          {/* Row 1: Date & Amount */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div>
              <label
                htmlFor="payment-date"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                Payment Date <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <Calendar className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="payment-date"
                  type="date"
                  value={date}
                  onChange={(e) => {
                    setDate(e.target.value);
                    setErrors((prev) => ({ ...prev, date: '' }));
                  }}
                  className={`w-full rounded-xl border bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 transition-shadow ${
                    errors.date
                      ? 'border-rose-300 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20'
                  }`}
                />
              </div>
              {errors.date && <p className="mt-1 text-xs text-rose-600">{errors.date}</p>}
            </div>

            <div>
              <label
                htmlFor="payment-amount"
                className="block text-sm font-semibold text-slate-700 mb-1.5"
              >
                Amount (INR) <span className="text-rose-500">*</span>
              </label>
              <div className="relative">
                <IndianRupee className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="payment-amount"
                  type="number"
                  inputMode="decimal"
                  step="0.01"
                  min="0.01"
                  placeholder="0.00"
                  value={amountStr}
                  onChange={(e) => {
                    setAmountStr(e.target.value);
                    setErrors((prev) => ({ ...prev, amount: '' }));
                  }}
                  className={`w-full rounded-xl border bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 transition-shadow ${
                    errors.amount
                      ? 'border-rose-300 focus:ring-rose-500/20'
                      : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20'
                  }`}
                />
              </div>
              {showFormattedPreview && (
                <p className="mt-1 text-xs font-medium text-indigo-600">
                  Formatted: {formatINRFull(parsedAmount)}
                </p>
              )}
              {errors.amount && <p className="mt-1 text-xs text-rose-600">{errors.amount}</p>}
            </div>
          </div>

          {/* Row 2: Credit Card Dropdown */}
          <div>
            <label
              htmlFor="payment-card"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              Credit Card <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <CreditCardIcon className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <select
                id="payment-card"
                value={creditCard}
                disabled={cardsLoading}
                onChange={(e) => {
                  setCreditCard(e.target.value);
                  setErrors((prev) => ({ ...prev, creditCard: '' }));
                }}
                className={`w-full rounded-xl border bg-white pl-10 pr-8 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 transition-shadow disabled:bg-slate-50 disabled:text-slate-400 ${
                  errors.creditCard
                    ? 'border-rose-300 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20'
                }`}
              >
                <option value="">
                  {cardsLoading
                    ? 'Loading active cards from sheet...'
                    : creditCards.length === 0
                      ? 'No active cards found in CreditCards tab'
                      : 'Select a credit card'}
                </option>
                {creditCards.map((card, idx) => (
                  <option key={idx} value={String(idx)}>
                    {card.card_name}
                    {card.last4 ? ` (•••• ${card.last4})` : ''}
                    {card.issuer ? ` — ${card.issuer}` : ''}
                  </option>
                ))}
              </select>
            </div>
            {errors.creditCard && (
              <p className="mt-1 text-xs text-rose-600">{errors.creditCard}</p>
            )}
          </div>

          {/* Row 3: Purpose */}
          <div>
            <label
              htmlFor="payment-purpose"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              Purpose / Merchant <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <FileText className="h-4 w-4 text-slate-400 absolute left-3.5 top-3 pointer-events-none" />
              <input
                id="payment-purpose"
                type="text"
                maxLength={500}
                placeholder="e.g., AWS Cloud Hosting Dec, Client Flight, Meta Ads..."
                value={purpose}
                onChange={(e) => {
                  setPurpose(e.target.value);
                  setErrors((prev) => ({ ...prev, purpose: '' }));
                }}
                className={`w-full rounded-xl border bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 transition-shadow ${
                  errors.purpose
                    ? 'border-rose-300 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20'
                }`}
              />
            </div>
            <div className="mt-2 flex flex-wrap gap-1.5">
              {PURPOSE_SUGGESTIONS.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => {
                    setPurpose(tag);
                    setErrors((prev) => ({ ...prev, purpose: '' }));
                  }}
                  className="inline-flex items-center gap-1 rounded-lg bg-slate-100 hover:bg-indigo-50 hover:text-indigo-700 px-2.5 py-1 text-[11px] font-medium text-slate-600 transition-colors cursor-pointer"
                >
                  <Sparkles className="h-3 w-3 opacity-60" />
                  {tag}
                </button>
              ))}
            </div>
            {errors.purpose && <p className="mt-1 text-xs text-rose-600">{errors.purpose}</p>}
          </div>

          {/* Row 3b: Payment Requested By */}
          <div>
            <label
              htmlFor="payment-requested-by"
              className="block text-sm font-semibold text-slate-700 mb-1.5"
            >
              Payment Requested By <span className="text-rose-500">*</span>
            </label>
            <div className="relative">
              <User className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="payment-requested-by"
                type="text"
                maxLength={120}
                placeholder="e.g., Himanshu"
                value={requestedBy}
                onChange={(e) => {
                  setRequestedBy(e.target.value);
                  setErrors((prev) => ({ ...prev, requestedBy: '' }));
                }}
                className={`w-full rounded-xl border bg-white pl-10 pr-3.5 py-2.5 text-sm text-slate-900 focus:outline-none focus:ring-2 transition-shadow ${
                  errors.requestedBy
                    ? 'border-rose-300 focus:ring-rose-500/20'
                    : 'border-slate-200 focus:border-indigo-500 focus:ring-indigo-500/20'
                }`}
              />
            </div>
            {errors.requestedBy && (
              <p className="mt-1 text-xs text-rose-600">{errors.requestedBy}</p>
            )}
          </div>

          {/* Row 4: Invoice Toggle & Upload */}
          <div>
            <span className="block text-sm font-semibold text-slate-700 mb-2">
              Invoice Status <span className="text-rose-500">*</span>
            </span>

            <div className="grid grid-cols-2 gap-3 mb-3">
              <button
                type="button"
                onClick={() => {
                  setInvoiceMode('Done');
                  setErrors((prev) => ({ ...prev, file: '' }));
                }}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  invoiceMode === 'Done'
                    ? 'border-emerald-500 bg-emerald-50/70 ring-2 ring-emerald-500/15'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <CheckCircle2
                  className={`h-5 w-5 shrink-0 ${
                    invoiceMode === 'Done' ? 'text-emerald-600' : 'text-slate-400'
                  }`}
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Have invoice</p>
                  <p className="text-xs text-slate-500">Upload image or PDF now</p>
                </div>
              </button>

              <button
                type="button"
                onClick={() => {
                  setInvoiceMode('Pending');
                  setFile(null);
                  setErrors((prev) => ({ ...prev, file: '' }));
                }}
                className={`flex items-center gap-2.5 rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                  invoiceMode === 'Pending'
                    ? 'border-amber-500 bg-amber-50/70 ring-2 ring-amber-500/15'
                    : 'border-slate-200 hover:border-slate-300 bg-white'
                }`}
              >
                <Clock
                  className={`h-5 w-5 shrink-0 ${
                    invoiceMode === 'Pending' ? 'text-amber-600' : 'text-slate-400'
                  }`}
                />
                <div>
                  <p className="text-sm font-semibold text-slate-900">Mark Pending</p>
                  <p className="text-xs text-slate-500">Attach invoice later</p>
                </div>
              </button>
            </div>

            {invoiceMode === 'Done' ? (
              <div>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
                  className="hidden"
                  onChange={(e) => handleFilePick(e.target.files?.[0] ?? null)}
                />

                {!file ? (
                  <div
                    role="button"
                    tabIndex={0}
                    onClick={() => fileInputRef.current?.click()}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        fileInputRef.current?.click();
                      }
                    }}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDragActive(true);
                    }}
                    onDragLeave={() => setDragActive(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragActive(false);
                      handleFilePick(e.dataTransfer.files?.[0] ?? null);
                    }}
                    className={`rounded-xl border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                      dragActive
                        ? 'border-indigo-500 bg-indigo-50/60'
                        : errors.file
                          ? 'border-rose-300 bg-rose-50/40'
                          : 'border-slate-200 hover:border-indigo-400 hover:bg-slate-50/60'
                    }`}
                  >
                    <Upload className="h-7 w-7 text-indigo-500 mx-auto mb-2" />
                    <p className="text-sm font-semibold text-slate-700">
                      Click to upload or drag &amp; drop invoice
                    </p>
                    <p className="mt-1 text-xs text-slate-500">
                      JPG, PNG, WEBP, GIF, or PDF (max 10 MB) — saved to team Drive
                    </p>
                  </div>
                ) : (
                  <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/60 px-4 py-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-emerald-950 truncate">
                        {file.name}
                      </p>
                      <p className="text-xs text-emerald-700">
                        {formatFileSize(file.size)} · Ready to upload to Drive
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setFile(null);
                        if (fileInputRef.current) fileInputRef.current.value = '';
                      }}
                      className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-100 transition-colors cursor-pointer"
                      aria-label="Remove selected file"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                {errors.file && <p className="mt-1.5 text-xs text-rose-600">{errors.file}</p>}
              </div>
            ) : (
              <div className="rounded-xl border border-amber-200 bg-amber-50/70 px-4 py-3 text-xs text-amber-800">
                This payment will be saved with status <strong>Pending</strong>. You can upload its
                invoice anytime from <strong>Records → Pending</strong>.
              </div>
            )}
          </div>

          {/* Row 5: OTP */}
          <div>
            <label htmlFor="payment-otp" className="block text-sm font-semibold text-slate-700 mb-1.5">
              OTP Used <span className="text-xs font-normal text-slate-400">(optional, stored as-is)</span>
            </label>
            <div className="relative">
              <KeyRound className="h-4 w-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                id="payment-otp"
                type="text"
                inputMode="text"
                maxLength={50}
                placeholder="e.g., 048291"
                value={otp}
                onChange={(e) => {
                  setOtp(e.target.value);
                  setErrors((prev) => ({ ...prev, otp: '' }));
                }}
                className="w-full rounded-xl border border-slate-200 bg-white pl-10 pr-3.5 py-2.5 text-sm font-mono text-slate-900 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
            {errors.otp && <p className="mt-1 text-xs text-rose-600">{errors.otp}</p>}
          </div>

          {/* Submit */}
          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={resetForm}
              disabled={submitting}
              className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 transition-colors cursor-pointer"
            >
              Clear
            </button>

            <button
              type="submit"
              disabled={submitting || cardsLoading}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:from-indigo-700 hover:to-blue-700 disabled:opacity-60 transition-all cursor-pointer"
            >
              {submitting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>{invoiceMode === 'Done' ? 'Uploading & Saving...' : 'Saving...'}</span>
                </>
              ) : (
                <span>Log Payment</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
