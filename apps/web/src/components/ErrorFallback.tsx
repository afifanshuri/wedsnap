'use client';

import Link from 'next/link';
import { AlertCircle, Camera, Compass, RefreshCw } from 'lucide-react';
import { WedSnapBrand } from '@/components/WedSnapBrand';

export type ErrorFallbackVariant = 'not-found' | 'gallery-not-found' | 'error';

export interface ErrorFallbackProps {
  /** Visual & copy preset for the fallback state. */
  variant?: ErrorFallbackVariant;
  /** Optional small uppercase eyebrow label rendered above the heading. */
  eyebrow?: string;
  /** Custom serif heading overriding the variant default. */
  title?: string;
  /** Custom reassuring description overriding the variant default. */
  description?: string;
  /** Optional retry handler (e.g. Next.js error boundary `reset`). Renders a `Try Again` button. */
  onRetry?: () => void;
  /** Primary navigation destination. Defaults to `/`. */
  primaryHref?: string;
  /** Primary navigation label. Defaults to `Back to Home`. */
  primaryLabel?: string;
  /** Optional secondary navigation destination. */
  secondaryHref?: string;
  /** Optional secondary navigation label. */
  secondaryLabel?: string;
}

const VARIANT_DEFAULTS: Record<
  ErrorFallbackVariant,
  { title: string; description: string; Icon: typeof Compass }
> = {
  'not-found': {
    title: 'Page Not Found',
    description:
      'We couldn’t find the page you’re looking for. The link may have moved or been mistyped.',
    Icon: Compass,
  },
  'gallery-not-found': {
    title: 'Wedding Gallery Not Found',
    description:
      'We couldn’t find a celebration at this link. Please double-check the QR code or ask the couple for their gallery link.',
    Icon: Camera,
  },
  error: {
    title: 'Something Went Wrong',
    description:
      'We hit a brief hiccup loading this page. Your photos and memories are safe—please try again in a moment.',
    Icon: AlertCircle,
  },
};

const PRIMARY_BUTTON_CLASS =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-medium text-white shadow-sm transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] cursor-pointer';

const SECONDARY_BUTTON_CLASS =
  'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full border border-[#e5dacb] bg-white px-6 py-2.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#f5efe6] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]';

/**
 * Shared warm-ivory keepsake fallback view for 404 and error boundaries.
 * Never renders raw error messages, digests, or stack traces.
 */
export function ErrorFallback({
  variant = 'error',
  eyebrow,
  title,
  description,
  onRetry,
  primaryHref = '/',
  primaryLabel = 'Back to Home',
  secondaryHref,
  secondaryLabel,
}: ErrorFallbackProps) {
  const defaults = VARIANT_DEFAULTS[variant];
  const Icon = defaults.Icon;
  const heading = title ?? defaults.title;
  const body = description ?? defaults.description;

  return (
    <main className="flex min-h-[100dvh] flex-col items-center justify-center bg-[var(--bg-ivory)] px-4 py-10">
      <div className="mb-6 text-center">
        <Link
          href="/"
          className="inline-flex min-h-[44px] items-center rounded-full px-3 text-[#1f1c1a] transition hover:text-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
        >
          <WedSnapBrand size="md" tone="dark" />
        </Link>
      </div>

      <section
        aria-labelledby="error-fallback-heading"
        className="w-full max-w-md rounded-3xl border border-[#e5dacb] bg-[#fffdf9] p-6 text-center shadow-sm sm:p-10"
      >
        <div
          className="mx-auto mb-5 flex h-14 w-14 items-center justify-center rounded-2xl bg-[#b86b52]/10 text-[#b86b52]"
          aria-hidden="true"
        >
          <Icon className="h-7 w-7" />
        </div>

        {eyebrow && (
          <p className="mb-2 text-xs font-semibold tracking-wider text-[#b86b52] uppercase">
            {eyebrow}
          </p>
        )}

        <h1
          id="error-fallback-heading"
          className="font-serif-display text-2xl font-semibold tracking-tight text-[#1f1c1a] sm:text-3xl"
        >
          {heading}
        </h1>

        <p className="mt-3 text-sm leading-relaxed text-[#665e57] sm:text-base">
          {body}
        </p>

        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:justify-center">
          {onRetry && (
            <button type="button" onClick={onRetry} className={PRIMARY_BUTTON_CLASS}>
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Try Again</span>
            </button>
          )}

          {primaryHref && primaryLabel && (
            <Link
              href={primaryHref}
              className={onRetry ? SECONDARY_BUTTON_CLASS : PRIMARY_BUTTON_CLASS}
            >
              {primaryLabel}
            </Link>
          )}

          {secondaryHref && secondaryLabel && (
            <Link href={secondaryHref} className={SECONDARY_BUTTON_CLASS}>
              {secondaryLabel}
            </Link>
          )}
        </div>
      </section>
    </main>
  );
}
