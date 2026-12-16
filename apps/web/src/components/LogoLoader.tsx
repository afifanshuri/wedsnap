import React from 'react';

interface LogoLoaderProps {
  /** Pixel width and height of the SVG mark. Defaults to 48. */
  size?: number;
  /** Accessible status label (screen-reader only unless showLabel is true). */
  label?: string;
  /** Render the label visibly below the animated mark. */
  showLabel?: boolean;
  /** Optional className for the outer wrapper (e.g. text-primary or custom spacing). */
  className?: string;
}

const ANGLES = [0, 90, 180, 270] as const;

/**
 * Animated 4-fold symmetric WedSnap logo loader:
 * outer viewfinder corners gently focus while the inner diamond flash draws in sync.
 */
export function LogoLoader({
  size = 48,
  label = 'Loading…',
  showLabel = false,
  className = '',
}: LogoLoaderProps) {
  return (
    <div
      role="status"
      aria-label={label}
      className={`inline-flex flex-col items-center justify-center gap-3 text-[var(--text-primary)] ${className}`.trim()}
    >
      <svg
        width={size}
        height={size}
        viewBox="0 0 512 512"
        fill="none"
        aria-hidden="true"
      >
        <g
          stroke="currentColor"
          strokeWidth="26"
          strokeLinecap="butt"
          strokeLinejoin="round"
        >
          <g className="wedsnap-loader-frame">
            {ANGLES.map((angle) => (
              <path
                key={`frame-${angle}`}
                d="M 104 214 V 134 Q 104 104 134 104 H 214"
                transform={angle === 0 ? undefined : `rotate(${angle} 256 256)`}
              />
            ))}
          </g>
          <g className="wedsnap-loader-spark">
            {ANGLES.map((angle) => (
              <path
                key={`spark-${angle}`}
                pathLength={100}
                d="M 256 104 Q 256 256 104 256"
                transform={angle === 0 ? undefined : `rotate(${angle} 256 256)`}
              />
            ))}
          </g>
        </g>
      </svg>
      {showLabel ? (
        <span className="text-xs tracking-wide text-[var(--text-muted)]">
          {label}
        </span>
      ) : (
        <span className="sr-only">{label}</span>
      )}
    </div>
  );
}
