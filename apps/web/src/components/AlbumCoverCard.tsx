'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Calendar, MapPin } from 'lucide-react';
import type { AlbumThemeConfig } from '@wedsnap/shared';
import {
  getAlbumFontClasses,
  getAlbumInkPalette,
  getAlbumTextureClass,
} from '@/lib/theme';

interface AlbumCoverCardProps {
  coupleNames: string;
  eventDate: string;
  location?: string;
  welcomeMessage?: string;
  totalCount: number;
  theme: AlbumThemeConfig;
  interactive?: boolean;
  compact?: boolean;
  onOpenAlbum?: () => void;
}

export function AlbumCoverCard({
  coupleNames,
  eventDate,
  location,
  welcomeMessage,
  totalCount,
  theme,
  interactive = false,
  compact = false,
  onOpenAlbum,
}: AlbumCoverCardProps) {
  const [imageBroken, setImageBroken] = useState(false);

  useEffect(() => {
    setImageBroken(false);
  }, [theme.coverImageUrl]);

  const ink = getAlbumInkPalette(theme.coverColor);
  const textureClass = getAlbumTextureClass(theme.texture);
  const fonts = getAlbumFontClasses(theme.fontStyle);
  const displaySubtitle = (theme.subtitle?.trim() || welcomeMessage?.trim() || '').trim();
  const hasArtwork = Boolean(theme.coverImageUrl && !imageBroken);
  const isLikelyPng = Boolean(
    theme.coverImageUrl && /\.png(?:[?#].*)?$/i.test(theme.coverImageUrl)
  );

  return (
    <div
      onClick={interactive ? onOpenAlbum : undefined}
      style={{ backgroundColor: theme.coverColor }}
      className={[
        textureClass,
        'relative flex h-full w-full overflow-hidden rounded-l-md rounded-r-2xl border border-black/10 text-center select-none transition-colors duration-150 motion-reduce:transition-none',
        interactive ? 'cursor-pointer' : '',
      ].join(' ')}
    >
      {/* Hardbound left spine */}
      <div
        aria-hidden="true"
        style={{ backgroundColor: theme.spineColor }}
        className={[
          'relative shrink-0 transition-colors duration-150 motion-reduce:transition-none',
          compact ? 'w-4 sm:w-5' : 'w-7 sm:w-9',
        ].join(' ')}
      >
        <div className="absolute inset-y-0 right-0 w-[2px] bg-gradient-to-r from-black/25 to-white/20" />
      </div>

      {/* Main cover face */}
      <div
        className={[
          'relative flex flex-1 flex-col items-center justify-between',
          compact ? 'p-3 sm:p-4' : 'p-5 sm:p-6',
        ].join(' ')}
      >
        {/* Embossed inner frame */}
        <div
          aria-hidden="true"
          style={{ borderColor: ink.frameBorder }}
          className={[
            'pointer-events-none absolute rounded-lg border shadow-[inset_0_1px_0_rgba(255,253,249,0.22)]',
            compact ? 'inset-2' : 'inset-3.5 sm:inset-4',
          ].join(' ')}
        />

        <div className={compact ? 'relative z-10 mt-1' : 'relative z-10 mt-2 sm:mt-3'}>
          <p
            style={{ color: ink.accent }}
            className={[
              'font-semibold uppercase',
              compact ? 'text-[8px] tracking-[0.2em]' : 'text-[11px] tracking-[0.24em]',
            ].join(' ')}
          >
            Keepsake Album
          </p>
        </div>

        <div className={compact ? 'relative z-10 my-auto px-1.5' : 'relative z-10 my-auto px-3'}>
          {hasArtwork && theme.coverImageUrl && (
            <div className={compact ? 'mb-2 flex justify-center' : 'mb-2.5 flex justify-center'}>
              {isLikelyPng ? (
                <img
                  src={theme.coverImageUrl}
                  alt=""
                  onError={() => setImageBroken(true)}
                  className={
                    compact
                      ? 'max-h-10 max-w-[90px] object-contain'
                      : 'max-h-14 max-w-[140px] object-contain sm:max-h-16'
                  }
                />
              ) : (
                <img
                  src={theme.coverImageUrl}
                  alt=""
                  onError={() => setImageBroken(true)}
                  style={{ borderColor: ink.frameBorder }}
                  className={
                    compact
                      ? 'h-12 w-12 rounded-xl border object-cover shadow-xs'
                      : 'h-16 w-16 rounded-xl border object-cover shadow-xs sm:h-20 sm:w-20'
                  }
                />
              )}
            </div>
          )}

          <h2
            style={{ color: ink.primary }}
            className={[
              fonts.heading,
              'font-semibold leading-tight',
              compact ? 'text-base sm:text-xl' : 'text-2xl sm:text-3xl xl:text-4xl',
            ].join(' ')}
          >
            {coupleNames}
          </h2>

          <div
            aria-hidden="true"
            style={{ color: ink.accent }}
            className={[
              'mx-auto flex items-center justify-center gap-2',
              compact ? 'my-2' : 'my-2.5 gap-3 sm:my-3',
            ].join(' ')}
          >
            <span
              style={{ backgroundColor: ink.frameBorder }}
              className={compact ? 'h-px w-6' : 'h-px w-10'}
            />
            <span className={compact ? 'text-[9px]' : 'text-xs'}>✦</span>
            <span
              style={{ backgroundColor: ink.frameBorder }}
              className={compact ? 'h-px w-6' : 'h-px w-10'}
            />
          </div>

          <div
            style={{ color: ink.muted }}
            className={compact ? 'space-y-0.5 text-[10px]' : 'space-y-1.5 text-sm'}
          >
            <p className="inline-flex items-center justify-center gap-1">
              <Calendar
                style={{ color: ink.accent }}
                className={compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5'}
                aria-hidden="true"
              />
              {eventDate}
            </p>
            {location && (
              <p className="flex items-center justify-center gap-1">
                <MapPin
                  style={{ color: ink.accent }}
                  className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
                  aria-hidden="true"
                />
                <span className="truncate">{location}</span>
              </p>
            )}
          </div>

          {displaySubtitle && (
            <p
              style={{ color: ink.muted }}
              className={[
                fonts.subtitle,
                'mx-auto line-clamp-2 leading-relaxed',
                compact ? 'mt-2 max-w-[160px] text-[10px]' : 'mt-2.5 max-w-[320px] text-xs',
              ].join(' ')}
            >
              “{displaySubtitle}”
            </p>
          )}

          {!compact && (
            <div className="mt-3.5">
              <span
                style={{ backgroundColor: ink.badgeBg, color: ink.badgeText }}
                className="inline-flex items-center rounded-full px-3.5 py-1 text-xs font-medium"
              >
                {totalCount} {totalCount === 1 ? 'Memory' : 'Memories'}
              </span>
            </div>
          )}
        </div>

        {!compact ? (
          <div className="relative z-10 mb-1 flex flex-col items-center gap-1.5 sm:mb-2">
            <button
              type="button"
              data-no-flip="true"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAlbum?.();
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 py-2.5 text-sm font-semibold text-white shadow-xs transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f1c1a]"
            >
              Open Album
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <p style={{ color: ink.muted }} className="text-[11px] opacity-85">
              Swipe left or tap cover to open
            </p>
          </div>
        ) : (
          <div className="relative z-10 mb-1">
            <span
              style={{ backgroundColor: ink.badgeBg, color: ink.badgeText }}
              className="inline-flex items-center rounded-full px-2.5 py-0.5 text-[9px] font-medium"
            >
              {totalCount} {totalCount === 1 ? 'Memory' : 'Memories'}
            </span>
          </div>
        )}
      </div>

      {/* Right stacked paper-block edge */}
      <div
        aria-hidden="true"
        className={[
          'album-paper-edge-right shrink-0 border-l border-black/10',
          compact ? 'w-1.5' : 'w-2',
        ].join(' ')}
      />
    </div>
  );
}
