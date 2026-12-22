'use client';

import { CASSETTE_ACCENTS } from './VhsTapeRackView';

export interface VinylDiscProps {
  guestName: string;
  caption?: string;
  durationLabel?: string;
  accentIndex?: number;
  compact?: boolean;
  spinning?: boolean;
  paused?: boolean;
  showKraftSleeve?: boolean;
  className?: string;
}

/**
 * Grooved 12-inch vinyl record with colored center paper label and optional kraft sleeve peek.
 */
export function VinylDisc({
  guestName,
  caption,
  durationLabel,
  accentIndex = 0,
  compact = false,
  spinning = false,
  paused = false,
  showKraftSleeve = false,
  className = '',
}: VinylDiscProps) {
  const accent = CASSETTE_ACCENTS[Math.abs(accentIndex) % CASSETTE_ACCENTS.length];
  const displayName = guestName.trim() || 'Wedding Guest';
  const displayTitle = caption?.trim() || 'Voice Wish';

  return (
    <div className={`relative aspect-square w-full select-none ${className}`}>
      {showKraftSleeve && (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-1 -translate-x-2.5 translate-y-1.5 rounded-xl border border-[#dfd5c8] bg-[#f3ebe0] shadow-md"
        >
          <span className="absolute inset-y-2 left-1.5 w-px bg-[#d6c8b6]/80" />
        </div>
      )}

      <div
        className={[
          'relative flex h-full w-full items-center justify-center overflow-hidden rounded-full bg-[#161412] ring-1 ring-white/10 shadow-[0_14px_28px_-10px_rgba(20,16,13,0.58)]',
          spinning ? 'vinyl-disc-spin' : '',
          spinning && paused ? 'vinyl-disc-spin-paused' : '',
        ].join(' ')}
        style={{
          backgroundImage:
            'repeating-radial-gradient(circle, rgba(255,255,255,0.045) 0px, rgba(255,255,255,0.045) 1px, transparent 1px, transparent 4px)',
        }}
      >
        {/* Subtle diagonal specular sheen across vinyl grooves */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-full"
          style={{
            backgroundImage:
              'conic-gradient(from 35deg, transparent 0deg, rgba(255,255,255,0.09) 40deg, transparent 82deg, transparent 180deg, rgba(255,255,255,0.06) 220deg, transparent 262deg)',
          }}
        />

        {/* Lead-out groove ring */}
        <span
          aria-hidden="true"
          className="pointer-events-none absolute h-[52%] w-[52%] rounded-full border border-white/10"
        />

        {/* Center Paper Label (44% diameter) */}
        <div
          style={{ backgroundColor: accent.bg, color: accent.text }}
          className="relative z-10 flex h-[44%] w-[44%] flex-col items-center justify-between rounded-full border border-black/25 px-2 py-2 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.22)]"
        >
          <div className="w-full min-w-0">
            <p
              className={`truncate font-bold leading-tight ${
                compact ? 'text-[8px]' : 'text-[9px] sm:text-[10px]'
              }`}
            >
              {displayName}
            </p>
            <p
              className={`truncate leading-tight opacity-85 ${
                compact ? 'text-[7px]' : 'text-[8px] sm:text-[9px]'
              }`}
            >
              {displayTitle}
            </p>
          </div>

          {/* 6px Center Spindle Hole */}
          <span
            aria-hidden="true"
            className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#faf8f5] ring-1 ring-[#1f1c1a]/40"
          />

          <span
            className={`font-mono font-semibold tracking-tight tabular-nums opacity-90 ${
              compact ? 'text-[7px]' : 'text-[8px] sm:text-[9px]'
            }`}
          >
            {durationLabel || '0:15'}
          </span>
        </div>
      </div>
    </div>
  );
}
