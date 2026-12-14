'use client';

import { useEffect, useId, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { Check, Copy, X } from 'lucide-react';
import { useDialogLightDismissFallback } from '@/lib/dialog';

interface QrShareModalProps {
  open: boolean;
  onClose: () => void;
  coupleNames: string;
  slug: string;
}

export function QrShareModal({ open, onClose, coupleNames, slug }: QrShareModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [qrDataUrl, setQrDataUrl] = useState<string>('');
  const [shareUrl, setShareUrl] = useState<string>('');
  const [copied, setCopied] = useState(false);

  useDialogLightDismissFallback(dialogRef, open);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    if (!open || typeof window === 'undefined') return;
    const url = `${window.location.origin}/e/${slug}`;
    setShareUrl(url);
    QRCode.toDataURL(url, {
      width: 320,
      margin: 2,
      color: { dark: '#1f1c1a', light: '#ffffff' },
    })
      .then(setQrDataUrl)
      .catch(() => {});
  }, [open, slug]);

  async function copyLink() {
    if (!shareUrl) return;
    await navigator.clipboard.writeText(shareUrl);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      onClose={onClose}
      {...({ closedby: 'any' } as Record<string, string>)}
      className="w-full max-w-md rounded-3xl"
    >
      <div className="rounded-3xl bg-white p-6 text-center shadow-2xl sm:p-8">
        <div className="flex items-start justify-between">
          <div className="text-left">
            <h1 id={titleId} className="font-serif-display text-2xl font-semibold text-[#1f1c1a]">
              Share with Guests
            </h1>
            <p className="mt-1 text-sm text-[#665e57]">
              Print on table cards or display at {coupleNames}&apos;s reception.
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close QR share dialog"
            className="rounded-full p-2 text-[#665e57] transition hover:bg-[#faf8f5] hover:text-[#1f1c1a]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="my-6 flex justify-center">
          <div className="rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] p-4">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt={`QR code for ${coupleNames} wedding gallery`}
                width={224}
                height={224}
                fetchPriority="low"
                className="h-56 w-56 rounded-xl"
              />
            ) : (
              <div className="flex h-56 w-56 items-center justify-center text-sm text-[#665e57]">
                Generating QR…
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-[#e9e2d8] bg-[#faf8f5] p-1.5 pl-4">
          <span className="truncate text-xs text-[#665e57]">{shareUrl}</span>
          <button
            type="button"
            autoFocus
            onClick={copyLink}
            className="ml-auto inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#1f1c1a] px-4 py-2 text-xs font-medium text-white transition hover:bg-[#3a3531]"
          >
            {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy link'}
          </button>
        </div>
      </div>
    </dialog>
  );
}
