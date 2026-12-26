import React, { useRef, useState } from 'react';
import { Upload, X, Loader2, Paperclip } from 'lucide-react';
import type { FileUploadPayload, Payment } from '../types';
import {
  fileToBase64Payload,
  formatCardLabel,
  formatDateDisplay,
  formatFileSize,
  formatINRFull,
  validateInvoiceFile,
} from '../utils/format';

interface AttachInvoiceModalProps {
  payment: Payment | null;
  last4ByCard: Map<string, string>;
  onClose: () => void;
  onAttach: (paymentId: string, file: FileUploadPayload) => Promise<void>;
}

export const AttachInvoiceModal: React.FC<AttachInvoiceModalProps> = ({
  payment,
  last4ByCard,
  onClose,
  onAttach,
}) => {
  const [file, setFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  if (!payment) return null;

  const handlePick = (picked: File | null) => {
    if (!picked) return;
    const err = validateInvoiceFile(picked);
    if (err) {
      setError(err);
      return;
    }
    setError(null);
    setFile(picked);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!file || uploading) return;
    setUploading(true);
    setError(null);
    try {
      const payload = await fileToBase64Payload(file);
      await onAttach(payment.id, payload);
      setFile(null);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload invoice.');
    } finally {
      setUploading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-xs p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="attach-modal-title"
    >
      <div className="w-full max-w-md bg-white rounded-2xl shadow-2xl border border-slate-200 overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div className="flex items-center gap-2">
            <Paperclip className="h-4 w-4 text-indigo-600" />
            <h3 id="attach-modal-title" className="text-base font-bold text-slate-900">
              Attach Invoice
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={uploading}
            className="rounded-lg p-1.5 text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-5">
          <div className="rounded-xl bg-slate-50 border border-slate-200/80 p-4 text-xs space-y-1.5">
            <div className="flex justify-between">
              <span className="text-slate-500">Payment ID</span>
              <span className="font-mono font-semibold text-slate-800">{payment.id}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Date</span>
              <span className="font-medium text-slate-800">{formatDateDisplay(payment.date)}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Card</span>
              <span className="font-medium text-slate-800">
                {formatCardLabel(payment.credit_card, last4ByCard)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">Amount</span>
              <span className="font-bold text-slate-900">{formatINRFull(payment.amount)}</span>
            </div>
            {payment.requested_by && (
              <div className="flex justify-between gap-2">
                <span className="text-slate-500">Payment Requested By</span>
                <span className="font-medium text-slate-800 text-right">{payment.requested_by}</span>
              </div>
            )}
            <div className="pt-1 border-t border-slate-200/70">
              <span className="text-slate-500">Purpose: </span>
              <span className="font-medium text-slate-800">{payment.purpose}</span>
            </div>
          </div>

          <div>
            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,image/gif,application/pdf"
              className="hidden"
              onChange={(e) => handlePick(e.target.files?.[0] ?? null)}
            />

            {!file ? (
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                className="w-full rounded-xl border-2 border-dashed border-slate-200 hover:border-indigo-400 hover:bg-indigo-50/40 p-6 text-center transition-colors cursor-pointer"
              >
                <Upload className="h-7 w-7 text-indigo-500 mx-auto mb-2" />
                <p className="text-sm font-semibold text-slate-700">
                  Choose invoice image or PDF
                </p>
                <p className="mt-1 text-xs text-slate-500">JPG, PNG, WEBP, GIF, PDF · Max 10 MB</p>
              </button>
            ) : (
              <div className="flex items-center justify-between gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 px-4 py-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-emerald-950 truncate">{file.name}</p>
                  <p className="text-xs text-emerald-700">{formatFileSize(file.size)}</p>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null);
                    if (inputRef.current) inputRef.current.value = '';
                  }}
                  disabled={uploading}
                  className="rounded-lg p-1.5 text-emerald-700 hover:bg-emerald-100 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            )}

            {error && <p className="mt-2 text-xs text-rose-600">{error}</p>}
          </div>

          <div className="flex items-center justify-end gap-3 pt-1">
            <button
              type="button"
              onClick={onClose}
              disabled={uploading}
              className="rounded-xl border border-slate-200 px-4 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!file || uploading}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {uploading ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span>Uploading...</span>
                </>
              ) : (
                <span>Upload &amp; Mark Done</span>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
