export interface WedSnapBrandProps {
  /** Visual scale of the mark + wordmark pair. */
  size?: 'sm' | 'md' | 'lg';
  /** Use 'light' on dark backgrounds (e.g. admin charcoal header). */
  tone?: 'dark' | 'light';
  /** Render the "WedSnap" serif wordmark alongside the mark. */
  showWordmark?: boolean;
  className?: string;
}

const ICON_SIZE_CLASSES: Record<NonNullable<WedSnapBrandProps['size']>, string> = {
  sm: 'h-5 w-5 sm:h-6 sm:w-6',
  md: 'h-6 w-6 sm:h-7 sm:w-7',
  lg: 'h-7 w-7 sm:h-8 sm:w-8',
};

const WORDMARK_SIZE_CLASSES: Record<NonNullable<WedSnapBrandProps['size']>, string> = {
  sm: 'text-base min-[380px]:text-lg sm:text-xl',
  md: 'text-xl sm:text-2xl',
  lg: 'text-3xl tracking-tight',
};

export function WedSnapBrand({
  size = 'md',
  tone = 'dark',
  showWordmark = true,
  className = '',
}: WedSnapBrandProps) {
  const iconToneClass = tone === 'light' ? 'brightness-0 invert' : '';

  return (
    <span className={`inline-flex items-center gap-2 ${className}`.trim()}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src="/logo.png"
        alt={showWordmark ? '' : 'WedSnap'}
        aria-hidden={showWordmark ? true : undefined}
        width={28}
        height={28}
        loading="eager"
        decoding="async"
        className={`shrink-0 object-contain ${ICON_SIZE_CLASSES[size]} ${iconToneClass}`.trim()}
      />
      {showWordmark && (
        <span
          className={`font-serif-display font-semibold ${WORDMARK_SIZE_CLASSES[size]}`}
        >
          WedSnap
        </span>
      )}
    </span>
  );
}
