'use client';

import type { CSSProperties } from 'react';
import { Heart } from 'lucide-react';
import type { WeddingPhoto } from '@wedsnap/shared';

interface PolaroidCardProps {
  photo: WeddingPhoto;
  onSelect: () => void;
  onLike: (photoId: string) => void;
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
}

export function PolaroidCard({
  photo,
  onSelect,
  onLike,
  priority = false,
  variant = 'grid',
  tiltDeg = 0,
  compact = false,
  density,
  isJustStuck = false,
  eagerSync = false,
}: PolaroidCardProps) {
  const isAlbum = variant === 'album';
  const resolvedDensity = density ?? (compact ? 'compact' : 'default');
  const isScrapbook = resolvedDensity === 'scrapbook';
  const isCompact = resolvedDensity === 'compact';
  const articleStyle = isAlbum
    ? ({ '--polaroid-tilt': `${tiltDeg}deg` } as CSSProperties)
    : undefined;

  return (
    <article
      style={articleStyle}
      className={[
        'polaroid-paper-frame group rounded-[3px] transition-transform duration-200',
        isAlbum
          ? 'album-polaroid-tilt polaroid-paper-frame-album'
          : 'hover:-translate-y-0.5 hover:shadow-md',
        isAlbum && isJustStuck ? 'album-polaroid-stick' : '',
        isScrapbook
          ? 'polaroid-paper-frame-scrapbook p-2 pb-2.5'
          : isCompact
            ? 'p-2.5 pb-4'
            : 'p-3 pb-6',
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
          className="aspect-[4/3] w-full object-cover select-none transition duration-500 group-hover:scale-[1.02]"
        />
      </button>

      <div
        className={
          isScrapbook
            ? 'mt-1.5 flex items-center justify-between gap-1 px-0.5'
            : isCompact
              ? 'mt-2 flex items-start justify-between gap-1.5 px-0.5'
              : 'mt-2.5 flex items-start justify-between gap-2.5 px-1'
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

        <button
          type="button"
          data-no-flip="true"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={(e) => {
            e.stopPropagation();
            onLike(photo.id);
          }}
          aria-label={`Like photo by ${photo.guestName}`}
          className={
            isScrapbook
              ? '-my-2 -mr-1 inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]'
              : [
                  'inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-full bg-[#faf8f5] py-1.5 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#f2e6df] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                  isCompact ? 'px-2.5' : 'px-3',
                ].join(' ')
          }
        >
          {isScrapbook ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#faf8f5] px-2 py-1 text-[11px] font-medium text-[#1f1c1a] transition hover:bg-[#f2e6df]">
              <Heart className="h-3 w-3 text-[#b86b52]" aria-hidden="true" />
              <span className="tabular-nums">{photo.likes}</span>
            </span>
          ) : (
            <>
              <Heart className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
              {photo.likes}
            </>
          )}
        </button>
      </div>
    </article>
  );
}
