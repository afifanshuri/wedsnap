'use client';

import { useEffect, useState } from 'react';
import { ArrowRight, Calendar, MapPin } from 'lucide-react';
import type { AlbumFrameStyle, AlbumThemeConfig } from '@wedsnap/shared';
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

function AlbumFrameOverlay({
  frameStyle,
  borderColor,
  compact,
}: {
  frameStyle: AlbumFrameStyle;
  borderColor: string;
  compact: boolean;
}) {
  if (frameStyle === 'none') return null;

  const insetClass = compact ? 'inset-2' : 'inset-2.5 sm:inset-4';

  if (frameStyle === 'minimal-line') {
    return (
      <div
        aria-hidden="true"
        style={{ borderColor }}
        className={`pointer-events-none absolute ${insetClass} rounded-lg border`}
      />
    );
  }

  if (frameStyle === 'velvet-inset') {
    return (
      <div
        aria-hidden="true"
        style={{ borderColor }}
        className={`pointer-events-none absolute ${insetClass} rounded-xl border-2 shadow-[inset_0_2px_10px_rgba(0,0,0,0.22)]`}
      />
    );
  }

  if (frameStyle === 'botanical-arch') {
    return (
      <div
        aria-hidden="true"
        style={{ borderColor }}
        className={`pointer-events-none absolute ${insetClass} rounded-t-full rounded-b-lg border`}
      >
        <div
          style={{ borderColor }}
          className="absolute inset-1 rounded-t-full rounded-b-md border border-dashed opacity-70"
        />
      </div>
    );
  }

  if (frameStyle === 'ornate-corner') {
    const cornerSize = compact ? 'h-2.5 w-2.5' : 'h-3.5 w-3.5 sm:h-4 sm:w-4';
    return (
      <div
        aria-hidden="true"
        style={{ borderColor }}
        className={`pointer-events-none absolute ${insetClass} rounded-sm border`}
      >
        <span
          style={{ borderColor }}
          className={`absolute -top-0.5 -left-0.5 ${cornerSize} border-t-2 border-l-2`}
        />
        <span
          style={{ borderColor }}
          className={`absolute -top-0.5 -right-0.5 ${cornerSize} border-t-2 border-r-2`}
        />
        <span
          style={{ borderColor }}
          className={`absolute -bottom-0.5 -left-0.5 ${cornerSize} border-b-2 border-l-2`}
        />
        <span
          style={{ borderColor }}
          className={`absolute -right-0.5 -bottom-0.5 ${cornerSize} border-r-2 border-b-2`}
        />
      </div>
    );
  }

  // 'classic-double'
  return (
    <div
      aria-hidden="true"
      style={{ borderColor }}
      className={`pointer-events-none absolute ${insetClass} rounded-lg border shadow-[inset_0_1px_0_rgba(255,253,249,0.22)]`}
    >
      <div
        style={{ borderColor }}
        className="absolute inset-1 rounded-md border opacity-55"
      />
    </div>
  );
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

  const ink = getAlbumInkPalette(theme.coverColor, theme.textColor);
  const textureClass = getAlbumTextureClass(theme.texture);
  const fonts = getAlbumFontClasses(theme.fontStyle);
  const displaySubtitle = (theme.subtitle?.trim() || welcomeMessage?.trim() || '').trim();
  const hasArtwork = Boolean(theme.coverImageUrl && !imageBroken);
  const isLikelyPng = Boolean(
    theme.coverImageUrl && /\.png(?:[?#].*)?$/i.test(theme.coverImageUrl)
  );

  const textAlign = theme.textAlign ?? 'center';
  const alignItemsClass =
    textAlign === 'left'
      ? 'items-start text-left'
      : textAlign === 'right'
        ? 'items-end text-right'
        : 'items-center text-center';
  const flexJustifyClass =
    textAlign === 'left'
      ? 'justify-start'
      : textAlign === 'right'
        ? 'justify-end'
        : 'justify-center';

  const titleScale = theme.titleScale ?? 1;
  const subtitleScale = theme.subtitleScale ?? 1;
  const offsetY = Math.round((theme.textOffsetY ?? 0) * (compact ? 0.65 : 1));
  const showDate = theme.showDate ?? true;
  const showLocation = theme.showLocation ?? true;
  const frameStyle = theme.frameStyle ?? 'classic-double';

  const baseTitlePx = compact ? 18 : 30;
  const baseSubtitlePx = compact ? 10 : 13;

  return (
    <div
      onClick={interactive ? onOpenAlbum : undefined}
      style={{ backgroundColor: theme.coverColor }}
      className={[
        textureClass,
        'relative flex h-full w-full min-w-0 max-w-full overflow-hidden rounded-l-md rounded-r-2xl border border-black/10 select-none transition-colors duration-150 motion-reduce:transition-none',
        interactive ? 'cursor-pointer' : '',
      ].join(' ')}
    >
      {/* Hardbound left spine */}
      <div
        aria-hidden="true"
        style={{ backgroundColor: theme.spineColor }}
        className={[
          'relative shrink-0 transition-colors duration-150 motion-reduce:transition-none',
          compact ? 'w-4 sm:w-5' : 'w-5 sm:w-8 lg:w-9',
        ].join(' ')}
      >
        <div className="absolute inset-y-0 right-0 w-[2px] bg-gradient-to-r from-black/25 to-white/20" />
      </div>

      {/* Main cover face */}
      <div
        className={[
          'relative flex min-w-0 flex-1 flex-col justify-between',
          alignItemsClass,
          compact ? 'gap-1.5 p-3 sm:p-4' : 'gap-2.5 p-4 sm:gap-4 sm:p-6',
        ].join(' ')}
      >
        <AlbumFrameOverlay
          frameStyle={frameStyle}
          borderColor={ink.frameBorder}
          compact={compact}
        />

        <div className={compact ? 'relative z-10 mt-1 w-full' : 'relative z-10 mt-0.5 w-full sm:mt-3'}>
          <p
            style={{ color: ink.accent }}
            className={[
              'font-semibold uppercase',
              compact
                ? 'text-[8px] tracking-[0.2em]'
                : 'text-[10px] tracking-[0.22em] sm:text-[11px] sm:tracking-[0.24em]',
            ].join(' ')}
          >
            Keepsake Album
          </p>
        </div>

        <div
          style={{ transform: `translateY(${offsetY}px)` }}
          className={[
            'relative z-10 my-auto flex w-full min-w-0 flex-col transition-transform duration-150 motion-reduce:transition-none',
            alignItemsClass,
            compact ? 'px-2' : 'px-2.5 sm:px-4',
          ].join(' ')}
        >
          {hasArtwork && theme.coverImageUrl && (
            <div
              className={[
                'flex w-full',
                flexJustifyClass,
                compact ? 'mb-2' : 'mb-2 sm:mb-2.5',
              ].join(' ')}
            >
              {isLikelyPng ? (
                <img
                  src={theme.coverImageUrl}
                  alt=""
                  loading="eager"
                  decoding="async"
                  onError={() => setImageBroken(true)}
                  className={
                    compact
                      ? 'max-h-10 max-w-[90px] object-contain'
                      : 'max-h-12 max-w-[120px] object-contain sm:max-h-16 sm:max-w-[140px]'
                  }
                />
              ) : (
                <img
                  src={theme.coverImageUrl}
                  alt=""
                  loading="eager"
                  decoding="async"
                  onError={() => setImageBroken(true)}
                  style={{ borderColor: ink.frameBorder }}
                  className={
                    compact
                      ? 'h-12 w-12 rounded-xl border object-cover shadow-xs'
                      : 'h-14 w-14 rounded-xl border object-cover shadow-xs sm:h-20 sm:w-20'
                  }
                />
              )}
            </div>
          )}

          <h2
            style={{
              color: ink.primary,
              fontSize: `${Math.round(baseTitlePx * titleScale * 10) / 10}px`,
            }}
            className={[
              fonts.heading,
              'w-full break-words font-semibold leading-tight',
            ].join(' ')}
          >
            {coupleNames}
          </h2>

          <div
            aria-hidden="true"
            style={{ color: ink.accent }}
            className={[
              'flex w-full items-center gap-2',
              flexJustifyClass,
              compact ? 'my-2' : 'my-1.5 gap-2.5 sm:my-3 sm:gap-3',
            ].join(' ')}
          >
            <span
              style={{ backgroundColor: ink.frameBorder }}
              className={compact ? 'h-px w-6' : 'h-px w-8 sm:w-10'}
            />
            <span className={compact ? 'text-[9px]' : 'text-xs'}>✦</span>
            <span
              style={{ backgroundColor: ink.frameBorder }}
              className={compact ? 'h-px w-6' : 'h-px w-8 sm:w-10'}
            />
          </div>

          {(showDate || (showLocation && location)) && (
            <div
              style={{ color: ink.muted }}
              className={[
                'flex w-full flex-col',
                alignItemsClass,
                compact ? 'space-y-0.5 text-[10px]' : 'space-y-1 text-xs sm:space-y-1.5 sm:text-sm',
              ].join(' ')}
            >
              {showDate && (
                <p className={`inline-flex items-center gap-1 ${flexJustifyClass}`}>
                  <Calendar
                    style={{ color: ink.accent }}
                    className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
                    aria-hidden="true"
                  />
                  {eventDate}
                </p>
              )}
              {showLocation && location && (
                <p className={`flex min-w-0 max-w-full items-center gap-1 ${flexJustifyClass}`}>
                  <MapPin
                    style={{ color: ink.accent }}
                    className={compact ? 'h-2.5 w-2.5 shrink-0' : 'h-3.5 w-3.5 shrink-0'}
                    aria-hidden="true"
                  />
                  <span className="truncate">{location}</span>
                </p>
              )}
            </div>
          )}

          {displaySubtitle && (
            <p
              style={{
                color: ink.muted,
                fontSize: `${Math.round(baseSubtitlePx * subtitleScale * 10) / 10}px`,
              }}
              className={[
                fonts.subtitle,
                'line-clamp-2 leading-relaxed',
                compact ? 'mt-2 max-w-[165px]' : 'mt-2 max-w-[280px] sm:mt-2.5 sm:max-w-[320px]',
              ].join(' ')}
            >
              “{displaySubtitle}”
            </p>
          )}

          {!compact && (
            <div className="mt-2.5 sm:mt-3.5">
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
          <div className="relative z-10 mb-0.5 flex w-full min-w-0 flex-col items-center gap-1.5 sm:mb-2 sm:gap-2">
            <button
              type="button"
              data-no-flip="true"
              onClick={(e) => {
                e.stopPropagation();
                onOpenAlbum?.();
              }}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-5 py-2 text-sm font-semibold text-white shadow-xs transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#1f1c1a] sm:px-6 sm:py-2.5"
            >
              Open Album
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
            <p style={{ color: ink.muted }} className="hidden text-[11px] opacity-85 lg:block">
              Swipe left or tap cover to open
            </p>
            <p
              style={{ color: ink.muted }}
              className="w-full truncate pr-1 text-right text-[11px] opacity-85 lg:hidden"
            >
              Swipe left to browse album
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
