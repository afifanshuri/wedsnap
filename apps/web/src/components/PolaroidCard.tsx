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
  /** Triggers one-shot "Stick into the Album" press-down & corner-mount snap animation. */
  isJustStuck?: boolean;
}

export function PolaroidCard({
  photo,
  onSelect,
  onLike,
  priority = false,
  variant = 'grid',
  tiltDeg = 0,
  compact = false,
  isJustStuck = false,
}: PolaroidCardProps) {
  const isAlbum = variant === 'album';
  const articleStyle = isAlbum
    ? ({ '--polaroid-tilt': `${tiltDeg}deg` } as CSSProperties)
    : undefined;

  return (
    <article
      style={articleStyle}
      className={[
        'group relative bg-white border border-[#e9e2d8] transition-transform duration-200',
        isAlbum
          ? 'album-polaroid-tilt rounded-xl shadow-[0_10px_24px_-12px_rgba(31,28,26,0.28)]'
          : 'rounded-2xl shadow-xs hover:shadow-md',
        isAlbum && isJustStuck ? 'album-polaroid-stick' : '',
        compact ? 'p-2 pb-3' : 'p-2.5 pb-4',
      ].join(' ')}
    >
      {isAlbum && isJustStuck && (
        <span
          aria-hidden="true"
          className="album-stick-glow-ring pointer-events-none absolute -inset-1 rounded-xl"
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
        className="block w-full overflow-hidden rounded-lg bg-[#f2ece4] text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
      >
        <img
          src={photo.url}
          alt={photo.caption || `Wedding photo shared by ${photo.guestName}`}
          width={photo.width ?? 1200}
          height={photo.height ?? 800}
          fetchPriority={priority ? 'high' : undefined}
          loading={priority ? 'eager' : 'lazy'}
          decoding="async"
          draggable={false}
          className={[
            'w-full object-cover select-none transition duration-500 group-hover:scale-[1.02]',
            compact ? 'aspect-[4/3] max-h-[195px]' : 'aspect-[4/3]',
          ].join(' ')}
        />
      </button>

      <div className="mt-2.5 flex items-start justify-between gap-2.5 px-1">
        <div className="min-w-0">
          <p className="truncate text-sm font-semibold text-[#1f1c1a]">
            {photo.guestName}
          </p>
          {photo.caption && (
            <p className="font-serif-display mt-0.5 line-clamp-2 text-xs italic text-[#665e57]">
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
          className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center gap-1 rounded-full bg-[#faf8f5] px-3 py-1.5 text-xs font-medium text-[#1f1c1a] transition hover:bg-[#f2e6df] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]"
        >
          <Heart className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
          {photo.likes}
        </button>
      </div>
    </article>
  );
}
