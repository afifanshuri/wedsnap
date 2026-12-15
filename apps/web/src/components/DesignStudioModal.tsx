'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
} from 'react';
import {
  BookOpen,
  Camera,
  Check,
  Loader2,
  Maximize2,
  Minimize2,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ALLOWED_THEME_ASSET_MIME_TYPES,
  DEFAULT_EVENT_THEME,
  MAX_THEME_ASSET_BYTES,
  resolveEventTheme,
  type AlbumFontStyle,
  type AlbumTexture,
  type PhotoboothFrameCorners,
  type ResolvedEventThemeConfig,
  type ThemeAssetSlot,
  type UpdateEventThemeInput,
  type WeddingEvent,
} from '@wedsnap/shared';
import { updateEventTheme, uploadThemeAsset } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import {
  ALBUM_COVER_SWATCHES,
  ALBUM_FONT_OPTIONS,
  ALBUM_SPINE_SWATCHES,
  ALBUM_TEXTURE_OPTIONS,
  STRIP_BG_SWATCHES,
  STRIP_INK_SWATCHES,
  getContrastRatio,
  isDarkHex,
  pickAccessibleStripInk,
} from '@/lib/theme';
import { AlbumCoverCard } from './AlbumCoverCard';

interface DesignStudioModalProps {
  open: boolean;
  onClose: () => void;
  event: WeddingEvent;
  totalCount: number;
  onSaved: (updatedEvent: WeddingEvent) => void;
}

type StudioTab = 'album' | 'photobooth';

const ALLOWED_MIME_SET = new Set<string>(ALLOWED_THEME_ASSET_MIME_TYPES);

function isThemeEqual(a: ResolvedEventThemeConfig, b: ResolvedEventThemeConfig): boolean {
  return (
    a.album.coverColor.toLowerCase() === b.album.coverColor.toLowerCase() &&
    a.album.spineColor.toLowerCase() === b.album.spineColor.toLowerCase() &&
    a.album.texture === b.album.texture &&
    a.album.fontStyle === b.album.fontStyle &&
    (a.album.coverImageKey ?? null) === (b.album.coverImageKey ?? null) &&
    (a.album.subtitle ?? '').trim() === (b.album.subtitle ?? '').trim() &&
    a.photobooth.stripBgColor.toLowerCase() === b.photobooth.stripBgColor.toLowerCase() &&
    a.photobooth.textColor.toLowerCase() === b.photobooth.textColor.toLowerCase() &&
    a.photobooth.frameCorners === b.photobooth.frameCorners &&
    a.photobooth.showDate === b.photobooth.showDate &&
    (a.photobooth.footerText ?? '').trim() === (b.photobooth.footerText ?? '').trim() &&
    (a.photobooth.overlayImageKey ?? null) === (b.photobooth.overlayImageKey ?? null)
  );
}

function PhotoboothStripPreview({
  coupleNames,
  eventDate,
  theme,
  compact = false,
}: {
  coupleNames: string;
  eventDate: string;
  theme: ResolvedEventThemeConfig['photobooth'];
  compact?: boolean;
}) {
  const [overlayBroken, setOverlayBroken] = useState(false);

  useEffect(() => {
    setOverlayBroken(false);
  }, [theme.overlayImageUrl]);

  const darkBg = isDarkHex(theme.stripBgColor);
  const borderColor = darkBg ? 'rgba(255, 253, 249, 0.16)' : 'rgba(31, 28, 26, 0.12)';
  const frameBg = darkBg ? 'rgba(255, 253, 249, 0.12)' : 'rgba(184, 107, 82, 0.12)';
  const footerLabel = theme.footerText?.trim() || coupleNames;
  const radiusClass = theme.frameCorners === 'rounded' ? 'rounded-md' : 'rounded-none';

  return (
    <div
      style={{
        backgroundColor: theme.stripBgColor,
        borderColor,
        color: theme.textColor,
      }}
      className={[
        'mx-auto flex flex-col border shadow-lg transition-colors duration-150 motion-reduce:transition-none',
        compact ? 'w-[104px] p-1.5' : 'w-[184px] p-2.5',
      ].join(' ')}
    >
      <div className={compact ? 'space-y-1' : 'space-y-1.5'}>
        {[1, 2, 3, 4].map((idx) => (
          <div
            key={idx}
            style={{ backgroundColor: frameBg, borderColor }}
            className={[
              'relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden border',
              radiusClass,
            ].join(' ')}
          >
            <span className="text-[9px] font-medium opacity-45 tabular-nums">
              {idx}/4
            </span>
          </div>
        ))}
      </div>

      <div
        className={[
          'flex flex-col items-center justify-center text-center',
          compact ? 'mt-2 pb-0.5' : 'mt-3 pb-1',
        ].join(' ')}
      >
        {theme.overlayImageUrl && !overlayBroken && (
          <img
            src={theme.overlayImageUrl}
            alt=""
            onError={() => setOverlayBroken(true)}
            className={
              compact
                ? 'mb-1 max-h-4 max-w-[64px] object-contain'
                : 'mb-1.5 max-h-7 max-w-[110px] object-contain'
            }
          />
        )}
        <p
          className={[
            'font-serif-display max-w-full truncate font-semibold leading-tight',
            compact ? 'text-[8px]' : 'text-xs',
          ].join(' ')}
        >
          {footerLabel}
        </p>
        {theme.showDate && (
          <p
            className={[
              'mt-0.5 uppercase opacity-75',
              compact ? 'text-[6px] tracking-wider' : 'text-[9px] tracking-[0.12em]',
            ].join(' ')}
          >
            {eventDate}
          </p>
        )}
        <p
          className={[
            'mt-1 font-semibold uppercase opacity-60',
            compact ? 'text-[5px] tracking-[0.18em]' : 'text-[7px] tracking-[0.22em]',
          ].join(' ')}
        >
          WEDSNAP 4-CUT
        </p>
      </div>
    </div>
  );
}

export function DesignStudioModal({
  open,
  onClose,
  event,
  totalCount,
  onSaved,
}: DesignStudioModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const coverInputRef = useRef<HTMLInputElement>(null);
  const overlayInputRef = useRef<HTMLInputElement>(null);

  const titleId = useId();
  const descId = useId();
  const subtitleInputId = useId();
  const footerInputId = useId();

  const savedTheme = useMemo(
    () => resolveEventTheme(event.themeConfig),
    [event.themeConfig]
  );

  const [activeTab, setActiveTab] = useState<StudioTab>('album');
  const [draft, setDraft] = useState<ResolvedEventThemeConfig>(savedTheme);
  const [uploadingSlot, setUploadingSlot] = useState<ThemeAssetSlot | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [mobilePreviewExpanded, setMobilePreviewExpanded] = useState(false);

  const isDirty = useMemo(() => !isThemeEqual(draft, savedTheme), [draft, savedTheme]);
  const isBusy = saving || uploadingSlot !== null;

  useDialogLightDismissFallback(dialogRef, open && !isBusy && !isDirty);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      setDraft(resolveEventTheme(event.themeConfig));
      setError(null);
      setInfoNote(null);
      setConfirmDiscard(false);
      setMobilePreviewExpanded(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, event.themeConfig]);

  function requestClose() {
    if (isBusy) return;
    if (isDirty && !confirmDiscard) {
      setConfirmDiscard(true);
      return;
    }
    setConfirmDiscard(false);
    dialogRef.current?.close();
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
      e.preventDefault();
      setActiveTab((curr) => (curr === 'album' ? 'photobooth' : 'album'));
    }
  }

  function updateAlbumField<K extends keyof ResolvedEventThemeConfig['album']>(
    key: K,
    value: ResolvedEventThemeConfig['album'][K]
  ) {
    setError(null);
    setInfoNote(null);
    setConfirmDiscard(false);
    setDraft((prev) => ({
      ...prev,
      album: { ...prev.album, [key]: value },
    }));
  }

  function updatePhotoboothField<K extends keyof ResolvedEventThemeConfig['photobooth']>(
    key: K,
    value: ResolvedEventThemeConfig['photobooth'][K]
  ) {
    setError(null);
    setInfoNote(null);
    setConfirmDiscard(false);
    setDraft((prev) => ({
      ...prev,
      photobooth: { ...prev.photobooth, [key]: value },
    }));
  }

  function handleSelectStripBg(hex: string) {
    setError(null);
    setInfoNote(null);
    setConfirmDiscard(false);
    setDraft((prev) => ({
      ...prev,
      photobooth: {
        ...prev.photobooth,
        stripBgColor: hex,
        textColor: pickAccessibleStripInk(hex, prev.photobooth.textColor),
      },
    }));
  }

  async function handleArtworkUpload(
    e: ChangeEvent<HTMLInputElement>,
    slot: ThemeAssetSlot
  ) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const mime = (file.type || '').split(';')[0]?.trim().toLowerCase();
    if (!ALLOWED_MIME_SET.has(mime) || file.size > MAX_THEME_ASSET_BYTES) {
      setError('Please choose a PNG, JPG, or WebP image under 5 MB.');
      return;
    }

    setError(null);
    setInfoNote(null);
    setConfirmDiscard(false);
    setUploadingSlot(slot);

    try {
      const uploaded = await uploadThemeAsset(event.slug, file, slot);
      if (slot === 'cover') {
        setDraft((prev) => ({
          ...prev,
          album: {
            ...prev.album,
            coverImageKey: uploaded.objectKey,
            coverImageUrl: uploaded.publicUrl,
          },
        }));
      } else {
        setDraft((prev) => ({
          ...prev,
          photobooth: {
            ...prev.photobooth,
            overlayImageKey: uploaded.objectKey,
            overlayImageUrl: uploaded.publicUrl,
          },
        }));
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Artwork upload failed. Please try again.'
      );
    } finally {
      setUploadingSlot(null);
    }
  }

  function handleResetDefaults() {
    setError(null);
    setConfirmDiscard(false);
    setDraft(resolveEventTheme(DEFAULT_EVENT_THEME));
    setInfoNote('Defaults restored — click Save Design to publish.');
  }

  async function handleSave() {
    if (isBusy || !isDirty) return;
    setSaving(true);
    setError(null);
    setInfoNote(null);

    const payload: UpdateEventThemeInput = {
      album: {
        coverColor: draft.album.coverColor,
        spineColor: draft.album.spineColor,
        texture: draft.album.texture,
        fontStyle: draft.album.fontStyle,
        coverImageKey: draft.album.coverImageKey ?? null,
        subtitle: (draft.album.subtitle ?? '').trim(),
      },
      photobooth: {
        stripBgColor: draft.photobooth.stripBgColor,
        textColor: draft.photobooth.textColor,
        frameCorners: draft.photobooth.frameCorners,
        footerText: (draft.photobooth.footerText ?? '').trim(),
        showDate: draft.photobooth.showDate,
        overlayImageKey: draft.photobooth.overlayImageKey ?? null,
      },
    };

    try {
      const updated = await updateEventTheme(event.slug, payload);
      onSaved(updated);
      setConfirmDiscard(false);
      dialogRef.current?.close();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Couldn't save your design. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  const albumSubtitle = draft.album.subtitle ?? '';
  const stripFooter = draft.photobooth.footerText ?? '';

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={titleId}
      aria-describedby={descId}
      onClose={onClose}
      onCancel={(e) => {
        if (isBusy) {
          e.preventDefault();
          return;
        }
        if (isDirty) {
          e.preventDefault();
          setConfirmDiscard(true);
        }
      }}
      {...({ closedby: isBusy || isDirty ? 'none' : 'any' } as Record<string, string>)}
      className="design-studio-dialog w-full rounded-3xl"
    >
      <div className="flex max-h-[94dvh] flex-col overflow-hidden rounded-3xl border border-[#e9e2d8] bg-white shadow-2xl lg:max-h-[92dvh]">
        {/* Hidden file inputs */}
        <input
          ref={coverInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => void handleArtworkUpload(e, 'cover')}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />
        <input
          ref={overlayInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => void handleArtworkUpload(e, 'overlay')}
          className="sr-only"
          aria-hidden="true"
          tabIndex={-1}
        />

        {/* Modal Header */}
        <div className="flex items-start justify-between gap-3 border-b border-[#e9e2d8] bg-white px-5 py-4">
          <div>
            <h2
              id={titleId}
              className="font-serif-display text-xl font-semibold text-[#1f1c1a]"
            >
              Design Studio
            </h2>
            <p id={descId} className="mt-0.5 text-xs text-[#665e57]">
              Customize your live keepsake album &amp; 4-cut strips
            </p>
          </div>

          <button
            type="button"
            disabled={isBusy}
            onClick={requestClose}
            aria-label="Close Design Studio"
            className="inline-flex min-h-[44px] min-w-[44px] shrink-0 items-center justify-center rounded-full border border-[#e9e2d8] bg-[#faf8f5] text-[#1f1c1a] transition hover:bg-[#f3ede4] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Unsaved Changes Guard Banner */}
        {confirmDiscard && (
          <div
            role="alert"
            className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e9d5c8] bg-[#fdf6f0] px-5 py-3 text-xs text-[#1f1c1a]"
          >
            <span className="font-medium">You have unsaved changes.</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setConfirmDiscard(false)}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-4 font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5]"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmDiscard(false);
                  dialogRef.current?.close();
                }}
                className="inline-flex min-h-[44px] items-center justify-center rounded-full bg-[#1f1c1a] px-4 font-semibold text-white transition hover:bg-[#332e2b]"
              >
                Discard
              </button>
            </div>
          </div>
        )}

        {/* Body: Mobile Sticky Preview + Scrollable Controls / Desktop Side-by-Side Split */}
        <div className="flex min-h-0 flex-1 flex-col lg:flex-row">
          {/* Mobile Pinned Live Preview Band */}
          <div className="studio-cardstock relative flex flex-col items-center justify-center border-b border-[#e9e2d8] px-4 py-3 lg:hidden">
            <div className="mb-2 flex w-full items-center justify-between">
              <span className="text-[11px] font-semibold tracking-[0.16em] text-[#9c563f] uppercase">
                Live Preview
              </span>
              <button
                type="button"
                onClick={() => setMobilePreviewExpanded((v) => !v)}
                aria-label={mobilePreviewExpanded ? 'Shrink preview' : 'Expand preview'}
                className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white/90 text-[#1f1c1a]"
              >
                {mobilePreviewExpanded ? (
                  <Minimize2 className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize2 className="h-4 w-4" aria-hidden="true" />
                )}
              </button>
            </div>

            {activeTab === 'album' ? (
              <div
                className={
                  mobilePreviewExpanded
                    ? 'aspect-[3/4] w-[220px] shadow-lg'
                    : 'aspect-[3/4] w-[148px] shadow-md'
                }
              >
                <AlbumCoverCard
                  coupleNames={event.coupleNames}
                  eventDate={event.eventDate}
                  location={event.location}
                  welcomeMessage={event.welcomeMessage}
                  totalCount={totalCount}
                  theme={draft.album}
                  compact
                />
              </div>
            ) : (
              <PhotoboothStripPreview
                coupleNames={event.coupleNames}
                eventDate={event.eventDate}
                theme={draft.photobooth}
                compact={!mobilePreviewExpanded}
              />
            )}
          </div>

          {/* Left Column: Controls */}
          <div className="flex-1 overflow-y-auto px-5 py-4 lg:w-[440px] lg:flex-none lg:border-r lg:border-[#e9e2d8]">
            {/* Tab Bar */}
            <div
              role="tablist"
              aria-label="Design studio sections"
              onKeyDown={handleTabKeyDown}
              className="mb-5 grid grid-cols-2 rounded-full bg-[#f3ede4] p-1"
            >
              <button
                type="button"
                role="tab"
                id="studio-tab-album"
                aria-selected={activeTab === 'album'}
                aria-controls="studio-panel-album"
                onClick={() => setActiveTab('album')}
                className={[
                  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                  activeTab === 'album'
                    ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                    : 'text-[#665e57] hover:text-[#1f1c1a]',
                ].join(' ')}
              >
                <BookOpen className="h-4 w-4 shrink-0" aria-hidden="true" />
                Album Cover
              </button>
              <button
                type="button"
                role="tab"
                id="studio-tab-photobooth"
                aria-selected={activeTab === 'photobooth'}
                aria-controls="studio-panel-photobooth"
                onClick={() => setActiveTab('photobooth')}
                className={[
                  'inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-sm transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                  activeTab === 'photobooth'
                    ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                    : 'text-[#665e57] hover:text-[#1f1c1a]',
                ].join(' ')}
              >
                <Camera className="h-4 w-4 shrink-0" aria-hidden="true" />
                Photobooth Strip
              </button>
            </div>

            {activeTab === 'album' ? (
              <div
                id="studio-panel-album"
                role="tabpanel"
                aria-labelledby="studio-tab-album"
                className="space-y-5"
              >
                {/* 1. Cover Color */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Cover Color</p>
                  <div
                    role="radiogroup"
                    aria-label="Album cover color"
                    className="grid grid-cols-3 gap-2"
                  >
                    {ALBUM_COVER_SWATCHES.map((swatch) => {
                      const active =
                        draft.album.coverColor.toLowerCase() === swatch.hex.toLowerCase();
                      const dark = isDarkHex(swatch.hex);
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateAlbumField('coverColor', swatch.hex)}
                          className={[
                            'flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'border-[#b86b52] bg-[#fdf8f4] ring-1 ring-[#b86b52]'
                              : 'border-[#e9e2d8] bg-white hover:bg-[#faf8f5]',
                          ].join(' ')}
                        >
                          <span
                            style={{ backgroundColor: swatch.hex }}
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-black/15 shadow-2xs"
                          >
                            {active && (
                              <Check
                                className={`h-3.5 w-3.5 ${dark ? 'text-[#fffdf9]' : 'text-[#1f1c1a]'}`}
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span className="text-[11px] font-medium text-[#1f1c1a]">
                            {swatch.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. Spine Accent */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Spine Accent</p>
                  <div
                    role="radiogroup"
                    aria-label="Album spine accent"
                    className="flex flex-wrap gap-2"
                  >
                    {ALBUM_SPINE_SWATCHES.map((swatch) => {
                      const active =
                        draft.album.spineColor.toLowerCase() === swatch.hex.toLowerCase();
                      const dark = isDarkHex(swatch.hex);
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-label={swatch.label}
                          title={swatch.label}
                          onClick={() => updateAlbumField('spineColor', swatch.hex)}
                          className={[
                            'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border p-1 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active ? 'border-[#b86b52] ring-1 ring-[#b86b52]' : 'border-[#e9e2d8]',
                          ].join(' ')}
                        >
                          <span
                            style={{ backgroundColor: swatch.hex }}
                            className="flex h-8 w-8 items-center justify-center rounded-full border border-black/15"
                          >
                            {active && (
                              <Check
                                className={`h-3.5 w-3.5 ${dark ? 'text-[#fffdf9]' : 'text-[#1f1c1a]'}`}
                                aria-hidden="true"
                              />
                            )}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Cover Texture */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Cover Texture</p>
                  <div
                    role="radiogroup"
                    aria-label="Album cover texture"
                    className="grid grid-cols-3 gap-2 rounded-2xl bg-[#f3ede4] p-1"
                  >
                    {ALBUM_TEXTURE_OPTIONS.map((opt) => {
                      const active = draft.album.texture === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateAlbumField('texture', opt.value as AlbumTexture)}
                          className={[
                            'min-h-[44px] rounded-xl text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                              : 'text-[#665e57] hover:text-[#1f1c1a]',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Font Pairing */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Typography Pairing</p>
                  <div
                    role="radiogroup"
                    aria-label="Album typography pairing"
                    className="grid grid-cols-3 gap-2"
                  >
                    {ALBUM_FONT_OPTIONS.map((opt) => {
                      const active = draft.album.fontStyle === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => updateAlbumField('fontStyle', opt.value as AlbumFontStyle)}
                          className={[
                            'flex min-h-[56px] flex-col items-center justify-center rounded-2xl border px-2 py-2 transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'border-[#b86b52] bg-[#fdf8f4] text-[#1f1c1a] ring-1 ring-[#b86b52]'
                              : 'border-[#e9e2d8] bg-white text-[#665e57] hover:bg-[#faf8f5]',
                          ].join(' ')}
                        >
                          <span className={`${opt.previewClass} text-lg text-[#1f1c1a]`}>Aa</span>
                          <span className="mt-0.5 text-[11px] font-medium">{opt.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 5. Custom Cover Artwork */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#1f1c1a]">
                      Cover Photo or Monogram
                    </p>
                    <span className="rounded-full bg-[#f3ede4] px-2 py-0.5 text-[10px] font-medium text-[#665e57]">
                      Optional
                    </span>
                  </div>

                  {draft.album.coverImageUrl ? (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] p-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={draft.album.coverImageUrl}
                          alt="Uploaded album cover artwork"
                          className="h-12 w-12 shrink-0 rounded-xl border border-[#e9e2d8] bg-white object-cover"
                        />
                        <span className="truncate text-xs font-medium text-[#1f1c1a]">
                          Custom artwork active
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={uploadingSlot !== null}
                          onClick={() => coverInputRef.current?.click()}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-3 text-xs font-medium text-[#1f1c1a] hover:bg-[#faf8f5]"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          disabled={uploadingSlot !== null}
                          onClick={() => {
                            setDraft((prev) => ({
                              ...prev,
                              album: {
                                ...prev.album,
                                coverImageKey: null,
                                coverImageUrl: null,
                              },
                            }));
                          }}
                          aria-label="Remove cover artwork"
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#665e57] hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingSlot !== null}
                      onClick={() => coverInputRef.current?.click()}
                      className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#dfd5c8] bg-[#faf8f5] px-4 py-3 text-xs font-medium text-[#1f1c1a] transition hover:border-[#b86b52] hover:bg-[#fdf8f4] disabled:opacity-60"
                    >
                      {uploadingSlot === 'cover' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-[#b86b52]" aria-hidden="true" />
                          Uploading artwork…
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
                          <span>Upload PNG, JPG, or WebP · Max 5 MB</span>
                        </>
                      )}
                    </button>
                  )}
                </div>

                {/* 6. Custom Subtitle */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor={subtitleInputId}
                      className="text-xs font-semibold text-[#1f1c1a]"
                    >
                      Custom Subtitle
                    </label>
                    <span className="text-[11px] text-[#665e57] tabular-nums">
                      {albumSubtitle.length}/80
                    </span>
                  </div>
                  <input
                    id={subtitleInputId}
                    type="text"
                    maxLength={80}
                    value={albumSubtitle}
                    onChange={(e) => updateAlbumField('subtitle', e.target.value)}
                    placeholder="e.g. Our Forever Begins Here"
                    className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 py-2 text-sm text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                  />
                </div>
              </div>
            ) : (
              <div
                id="studio-panel-photobooth"
                role="tabpanel"
                aria-labelledby="studio-tab-photobooth"
                className="space-y-5"
              >
                {/* 1. Strip Background */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Strip Background</p>
                  <div
                    role="radiogroup"
                    aria-label="Photobooth strip background"
                    className="grid grid-cols-3 gap-2"
                  >
                    {STRIP_BG_SWATCHES.map((swatch) => {
                      const active =
                        draft.photobooth.stripBgColor.toLowerCase() === swatch.hex.toLowerCase();
                      const dark = isDarkHex(swatch.hex);
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() => handleSelectStripBg(swatch.hex)}
                          className={[
                            'flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'border-[#b86b52] bg-[#fdf8f4] ring-1 ring-[#b86b52]'
                              : 'border-[#e9e2d8] bg-white hover:bg-[#faf8f5]',
                          ].join(' ')}
                        >
                          <span
                            style={{ backgroundColor: swatch.hex }}
                            className="flex h-7 w-7 items-center justify-center rounded-full border border-black/15"
                          >
                            {active && (
                              <Check
                                className={`h-3.5 w-3.5 ${dark ? 'text-[#fffdf9]' : 'text-[#1f1c1a]'}`}
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          <span className="text-[11px] font-medium text-[#1f1c1a]">
                            {swatch.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 2. WCAG-AA Ink Color */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">
                    Ink Color <span className="font-normal text-[#665e57]">(WCAG AA)</span>
                  </p>
                  <div
                    role="radiogroup"
                    aria-label="Photobooth strip ink color"
                    className="flex flex-wrap gap-2"
                  >
                    {STRIP_INK_SWATCHES.map((swatch) => {
                      const ratio = getContrastRatio(draft.photobooth.stripBgColor, swatch.hex);
                      const disabled = ratio < 4.5;
                      const active =
                        draft.photobooth.textColor.toLowerCase() === swatch.hex.toLowerCase();
                      const dark = isDarkHex(swatch.hex);
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          aria-disabled={disabled}
                          disabled={disabled}
                          title={
                            disabled
                              ? `${swatch.label} — low contrast on this background`
                              : swatch.label
                          }
                          onClick={() => updatePhotoboothField('textColor', swatch.hex)}
                          className={[
                            'inline-flex min-h-[44px] items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'border-[#b86b52] bg-[#fdf8f4] text-[#1f1c1a] ring-1 ring-[#b86b52]'
                              : 'border-[#e9e2d8] bg-white text-[#1f1c1a]',
                            disabled ? 'cursor-not-allowed opacity-35' : 'hover:bg-[#faf8f5]',
                          ].join(' ')}
                        >
                          <span
                            style={{ backgroundColor: swatch.hex }}
                            className="flex h-5 w-5 items-center justify-center rounded-full border border-black/15"
                          >
                            {active && (
                              <Check
                                className={`h-3 w-3 ${dark ? 'text-[#fffdf9]' : 'text-[#1f1c1a]'}`}
                                aria-hidden="true"
                              />
                            )}
                          </span>
                          {swatch.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Frame Corners */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Frame Corners</p>
                  <div
                    role="radiogroup"
                    aria-label="Photobooth frame corners"
                    className="grid grid-cols-2 gap-2 rounded-2xl bg-[#f3ede4] p-1"
                  >
                    {(['rounded', 'sharp'] as const).map((corner) => {
                      const active = draft.photobooth.frameCorners === corner;
                      return (
                        <button
                          key={corner}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            updatePhotoboothField(
                              'frameCorners',
                              corner as PhotoboothFrameCorners
                            )
                          }
                          className={[
                            'min-h-[44px] rounded-xl text-xs font-medium capitalize transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                              : 'text-[#665e57] hover:text-[#1f1c1a]',
                          ].join(' ')}
                        >
                          {corner}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 4. Show Wedding Date Toggle */}
                <div className="flex min-h-[44px] items-center justify-between rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] px-4 py-2.5">
                  <div>
                    <p className="text-xs font-semibold text-[#1f1c1a]">Show Wedding Date</p>
                    <p className="text-[11px] text-[#665e57]">{event.eventDate}</p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={draft.photobooth.showDate}
                    aria-label="Show wedding date on photobooth strip"
                    onClick={() =>
                      updatePhotoboothField('showDate', !draft.photobooth.showDate)
                    }
                    className={[
                      'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                      draft.photobooth.showDate ? 'bg-[#b86b52]' : 'bg-[#d5cbc0]',
                    ].join(' ')}
                  >
                    <span
                      className={[
                        'inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform',
                        draft.photobooth.showDate ? 'translate-x-6' : 'translate-x-1',
                      ].join(' ')}
                    />
                  </button>
                </div>

                {/* 5. Custom Footer Text */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor={footerInputId}
                      className="text-xs font-semibold text-[#1f1c1a]"
                    >
                      Strip Footer Text
                    </label>
                    <span className="text-[11px] text-[#665e57] tabular-nums">
                      {stripFooter.length}/60
                    </span>
                  </div>
                  <input
                    id={footerInputId}
                    type="text"
                    maxLength={60}
                    value={stripFooter}
                    onChange={(e) => updatePhotoboothField('footerText', e.target.value)}
                    placeholder={`Default: ${event.coupleNames}`}
                    className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 py-2 text-sm text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                  />
                </div>

                {/* 6. Monogram / Logo PNG */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#1f1c1a]">
                      Monogram / Logo PNG
                    </p>
                    <span className="rounded-full bg-[#f3ede4] px-2 py-0.5 text-[10px] font-medium text-[#665e57]">
                      Optional
                    </span>
                  </div>

                  {draft.photobooth.overlayImageUrl ? (
                    <div className="flex items-center justify-between gap-3 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] p-2.5">
                      <div className="flex min-w-0 items-center gap-3">
                        <img
                          src={draft.photobooth.overlayImageUrl}
                          alt="Uploaded strip monogram"
                          className="h-11 w-11 shrink-0 rounded-lg border border-[#e9e2d8] bg-white object-contain p-1"
                        />
                        <span className="truncate text-xs font-medium text-[#1f1c1a]">
                          Monogram active
                        </span>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <button
                          type="button"
                          disabled={uploadingSlot !== null}
                          onClick={() => overlayInputRef.current?.click()}
                          className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-3 text-xs font-medium text-[#1f1c1a] hover:bg-[#faf8f5]"
                        >
                          Replace
                        </button>
                        <button
                          type="button"
                          disabled={uploadingSlot !== null}
                          onClick={() => {
                            setDraft((prev) => ({
                              ...prev,
                              photobooth: {
                                ...prev.photobooth,
                                overlayImageKey: null,
                                overlayImageUrl: null,
                              },
                            }));
                          }}
                          aria-label="Remove strip monogram"
                          className="inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white text-[#665e57] hover:text-red-700"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <button
                      type="button"
                      disabled={uploadingSlot !== null}
                      onClick={() => overlayInputRef.current?.click()}
                      className="flex min-h-[60px] w-full items-center justify-center gap-2 rounded-2xl border border-dashed border-[#dfd5c8] bg-[#faf8f5] px-4 py-3 text-xs font-medium text-[#1f1c1a] transition hover:border-[#b86b52] hover:bg-[#fdf8f4] disabled:opacity-60"
                    >
                      {uploadingSlot === 'overlay' ? (
                        <>
                          <Loader2 className="h-4 w-4 animate-spin text-[#b86b52]" aria-hidden="true" />
                          Uploading monogram…
                        </>
                      ) : (
                        <>
                          <Upload className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
                          <span>Upload transparent PNG · Max 5 MB</span>
                        </>
                      )}
                    </button>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Desktop Right Column: Sticky Live Preview Stage */}
          <div className="studio-cardstock hidden flex-1 flex-col items-center justify-center p-8 lg:flex">
            <p className="mb-4 text-[11px] font-semibold tracking-[0.2em] text-[#9c563f] uppercase">
              {activeTab === 'album' ? 'Live Album Cover Preview' : 'Live 4-Cut Strip Preview'}
            </p>

            {activeTab === 'album' ? (
              <div className="album-book-shadow aspect-[3/4] w-[320px] rounded-l-md rounded-r-2xl">
                <AlbumCoverCard
                  coupleNames={event.coupleNames}
                  eventDate={event.eventDate}
                  location={event.location}
                  welcomeMessage={event.welcomeMessage}
                  totalCount={totalCount}
                  theme={draft.album}
                  compact
                />
              </div>
            ) : (
              <PhotoboothStripPreview
                coupleNames={event.coupleNames}
                eventDate={event.eventDate}
                theme={draft.photobooth}
              />
            )}
          </div>
        </div>

        {/* Inline Alerts / Status */}
        {(error || infoNote) && (
          <div className="border-t border-[#e9e2d8] bg-[#faf8f5] px-5 py-2.5">
            {error && (
              <p role="alert" className="text-xs font-medium text-red-700">
                {error}
              </p>
            )}
            {infoNote && !error && (
              <p role="status" className="text-xs font-medium text-[#665e57]">
                {infoNote}
              </p>
            )}
          </div>
        )}

        {/* Sticky Modal Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#e9e2d8] bg-white/95 px-5 py-3.5 pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleResetDefaults}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-3 text-xs font-medium text-[#665e57] transition hover:bg-[#faf8f5] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            Reset to Default
          </button>

          <div className="flex items-center gap-2.5">
            {isDirty && (
              <span className="hidden rounded-full bg-[#fdf4ec] px-2.5 py-1 text-[11px] font-medium text-[#9c563f] sm:inline-flex">
                Unsaved changes
              </span>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={requestClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-4 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] disabled:opacity-40"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isBusy || !isDirty}
              aria-busy={saving}
              onClick={() => void handleSave()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-6 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50"
            >
              {saving ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  Saving…
                </>
              ) : (
                'Save Design'
              )}
            </button>
          </div>
        </div>
      </div>
    </dialog>
  );
}
