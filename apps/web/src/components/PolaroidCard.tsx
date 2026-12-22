'use client';

import type { CSSProperties } from 'react';
import type { WeddingPhoto } from '@wedsnap/shared';

interface PolaroidCardProps {
  photo: WeddingPhoto;
  onSelect: () => void;
  /** Prioritize LCP images (first visible photos). */
  priority?: boolean;
  /** 'album' adds archival corner mounts and optional gentle tilt. */
  variant?: 'grid' | 'album';
  /** Deterministic tilt angle in degrees (used in 'album' variant). */
  tiltDeg?: number;
  /** Compact spacing for 2-up desktop/tablet album pages. */
  compact?: boolean;
  /** Layout density: 'scrapbook' fits 3–4 Polaroids per desktop album page cleanly. */
  density?: 'default' | 'compact' | 'scrapbook';
  /** Triggers one-shot "Stick into the Album" press-down & corner-mount snap animation. */
  isJustStuck?: boolean;
  /** Eagerly load & synchronously decode inside active 3D turning leaves to prevent Frame-0 white flash. */
  eagerSync?: boolean;
  /** Omit the guest name/caption block and keep a clean white Polaroid bottom lip. */
  hideCaption?: boolean;
}

export function PolaroidCard({
  photo,
  onSelect,
  priority = false,
  variant = 'grid',
  tiltDeg = 0,
  compact = false,
  density,
  isJustStuck = false,
  eagerSync = false,
  hideCaption = false,
}: PolaroidCardProps) {
  const isAlbum = variant === 'album';
  const resolvedDensity = density ?? (compact ? 'compact' : 'default');
  const isScrapbook = resolvedDensity === 'scrapbook';
  const isCompact = resolvedDensity === 'compact';
  const articleStyle = isAlbum
    ? ({ '--polaroid-tilt': `${tiltDeg}deg` } as CSSProperties)
    : undefined;
  const paddingClass = hideCaption
    ? isScrapbook
      ? 'polaroid-paper-frame-scrapbook p-1.5 pb-3 sm:p-2 sm:pb-3.5'
      : isCompact
        ? 'p-2.5 pb-5'
        : 'p-3 pb-7'
    : isScrapbook
      ? 'polaroid-paper-frame-scrapbook p-1.5 pb-2 sm:p-2 sm:pb-2.5'
      : isCompact
        ? 'p-2.5 pb-4'
        : 'p-3 pb-6';

  return (
    <article
      style={articleStyle}
      className={[
        'polaroid-paper-frame group rounded-[3px] transition-transform duration-200',
        isAlbum
          ? 'album-polaroid-tilt polaroid-paper-frame-album'
          : 'hover:-translate-y-0.5 hover:shadow-md',
        isAlbum && isJustStuck ? 'album-polaroid-stick' : '',
        paddingClass,
      ].join(' ')}
    >
      {isAlbum && isJustStuck && (
        <span
          aria-hidden="true"
          className="album-stick-glow-ring pointer-events-none absolute -inset-1 rounded-[4px]"
        />
      )}
      {isAlbum && (
        <>
          <span
            aria-hidden="true"
            className="album-mount-tl pointer-events-none absolute -top-1 -left-1 z-10 h-4 w-4 rounded-tl-[2px]"
          />
          <span
            aria-hidden="true"
            className="album-mount-br pointer-events-none absolute -right-1 -bottom-1 z-10 h-4 w-4 rounded-br-[2px]"
          />
        </>
      )}

      <button
        type="button"
        onClick={onSelect}
        className="polaroid-photo-window block w-full overflow-hidden rounded-[1px] bg-[#f2ece4] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
      >
        <img
          src={photo.url}
          alt={photo.caption || `Wedding photo shared by ${photo.guestName}`}
          width={photo.width ?? 1200}
          height={photo.height ?? 800}
          fetchPriority={priority ? 'high' : undefined}
          loading={priority || eagerSync ? 'eager' : 'lazy'}
          decoding={eagerSync ? 'sync' : 'async'}
          draggable={false}
          className={[
            'w-full object-cover select-none transition duration-500 group-hover:scale-[1.02]',
            isAlbum && isScrapbook ? 'aspect-[16/10] lg:aspect-[4/3]' : 'aspect-[4/3]',
          ].join(' ')}
        />
      </button>

      {!hideCaption && (
        <div
          className={
            isScrapbook
              ? 'mt-1 px-0.5 sm:mt-1.5'
              : isCompact
                ? 'mt-2 px-0.5'
                : 'mt-2.5 px-1'
          }
        >
          <div className="min-w-0">
            <p
              className={
                isScrapbook
                  ? 'truncate text-xs font-semibold text-[#1f1c1a]'
                  : 'truncate text-sm font-semibold text-[#1f1c1a]'
              }
            >
              {photo.guestName}
            </p>
            {photo.caption && (
              <p
                className={
                  isScrapbook
                    ? 'font-serif-display mt-0.5 line-clamp-1 text-[11px] italic text-[#665e57]'
                    : 'font-serif-display mt-0.5 line-clamp-2 text-xs italic text-[#665e57]'
                }
              >
                {photo.caption}
              </p>
            )}
          </div>
        </div>
      )}
    </article>
  );
}
