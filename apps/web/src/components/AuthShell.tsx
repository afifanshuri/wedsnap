import type { ReactNode } from 'react';
import Link from 'next/link';
import { QrCode } from 'lucide-react';
import { WedSnapBrand } from '@/components/WedSnapBrand';

interface AuthShellProps {
  children: ReactNode;
}

export function AuthShell({ children }: AuthShellProps) {
  return (
    <main className="flex min-h-screen flex-col items-center justify-center bg-[#faf8f5] bg-[radial-gradient(circle_at_top,_rgba(242,230,223,0.75),_transparent_60%)] px-4 py-10 sm:px-6">
      <div className="mx-auto w-full max-w-md">
        <div className="mb-6 text-center">
          <Link
            href="/"
            className="inline-flex min-h-[44px] items-center text-[#1f1c1a] transition hover:text-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
          >
            <WedSnapBrand size="lg" />
          </Link>
        </div>

        <div className="rounded-3xl border border-[#e9e2d8] bg-white p-6 shadow-[0_12px_36px_-18px_rgba(31,28,26,0.16)] sm:p-8">
          {children}

          <div className="mt-6 flex items-center justify-center gap-2 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] px-4 py-3 text-center text-xs text-[#665e57]">
            <QrCode className="h-4 w-4 shrink-0 text-[#9e533b]" aria-hidden="true" />
            <span>Private QR access · Full-res originals · Zero guest sign-up</span>
          </div>
        </div>
      </div>
    </main>
  );
}
