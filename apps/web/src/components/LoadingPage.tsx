import React from 'react';
import { LogoLoader } from '@/components/LogoLoader';

interface LoadingPageProps {
  /** Visible status label rendered below the animated logo mark. */
  label?: string;
  /** Use full viewport height (`min-h-screen`) vs section height (`min-h-[60vh]`). */
  fullScreen?: boolean;
  /** Pixel width and height of the LogoLoader mark. Defaults to 56. */
  size?: number;
  /** Optional additional classes for the outer container. */
  className?: string;
}

/**
 * Full-page or section-level centered loading state using the animated WedSnap LogoLoader.
 */
export function LoadingPage({
  label = 'Loading…',
  fullScreen = true,
  size = 56,
  className = '',
}: LoadingPageProps) {
  const heightClass = fullScreen ? 'min-h-screen' : 'min-h-[60vh]';

  return (
    <div
      className={`flex ${heightClass} flex-col items-center justify-center bg-[var(--bg-ivory)] px-4 ${className}`.trim()}
    >
      <LogoLoader size={size} label={label} showLabel />
    </div>
  );
}
