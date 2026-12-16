'use client';

import {
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
  type WheelEvent,
} from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  BookOpen,
  Camera,
  Check,
  ChevronsLeft,
  ChevronsRight,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import {
  ALLOWED_THEME_ASSET_MIME_TYPES,
  DEFAULT_EVENT_THEME,
  HEX_COLOR_REGEX,
  MAX_THEME_ASSET_BYTES,
  resolveEventTheme,
  type AlbumFontStyle,
  type AlbumFrameStyle,
  type AlbumTexture,
  type PhotoboothFrameCorners,
  type PhotoboothFrameStyle,
  type PhotoboothPattern,
  type ResolvedEventThemeConfig,
  type ThemeAssetSlot,
  type ThemeTextAlign,
  type UpdateEventThemeInput,
  type WeddingEvent,
} from '@wedsnap/shared';
import { updateEventTheme, uploadThemeAsset } from '@/lib/api';
import { useDialogLightDismissFallback } from '@/lib/dialog';
import {
  ALBUM_COVER_SWATCHES,
  ALBUM_DESIGN_TEMPLATES,
  ALBUM_FONT_OPTIONS,
  ALBUM_FRAME_OPTIONS,
  ALBUM_SPINE_SWATCHES,
  ALBUM_TEXT_SWATCHES,
  ALBUM_TEXTURE_OPTIONS,
  PHOTOBOOTH_DESIGN_TEMPLATES,
  PHOTOBOOTH_FRAME_OPTIONS,
  PHOTOBOOTH_PATTERN_OPTIONS,
  STRIP_BG_SWATCHES,
  STRIP_INK_SWATCHES,
  getAlbumFontClasses,
  getContrastRatio,
  getPhotoboothPatternStyle,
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
const MIN_ZOOM = 0.45;
const MAX_ZOOM = 2.5;
const ZOOM_STEP = 0.25;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function isThemeEqual(a: ResolvedEventThemeConfig, b: ResolvedEventThemeConfig): boolean {
  return (
    a.album.coverColor.toLowerCase() === b.album.coverColor.toLowerCase() &&
    a.album.spineColor.toLowerCase() === b.album.spineColor.toLowerCase() &&
    a.album.texture === b.album.texture &&
    a.album.fontStyle === b.album.fontStyle &&
    (a.album.coverImageKey ?? null) === (b.album.coverImageKey ?? null) &&
    (a.album.subtitle ?? '').trim() === (b.album.subtitle ?? '').trim() &&
    a.album.frameStyle === b.album.frameStyle &&
    (a.album.textColor ?? null)?.toLowerCase() === (b.album.textColor ?? null)?.toLowerCase() &&
    Math.abs(a.album.titleScale - b.album.titleScale) < 0.001 &&
    Math.abs(a.album.subtitleScale - b.album.subtitleScale) < 0.001 &&
    a.album.textAlign === b.album.textAlign &&
    a.album.textOffsetY === b.album.textOffsetY &&
    a.album.showDate === b.album.showDate &&
    a.album.showLocation === b.album.showLocation &&
    a.photobooth.stripBgColor.toLowerCase() === b.photobooth.stripBgColor.toLowerCase() &&
    a.photobooth.textColor.toLowerCase() === b.photobooth.textColor.toLowerCase() &&
    a.photobooth.frameCorners === b.photobooth.frameCorners &&
    a.photobooth.showDate === b.photobooth.showDate &&
    (a.photobooth.footerText ?? '').trim() === (b.photobooth.footerText ?? '').trim() &&
    (a.photobooth.overlayImageKey ?? null) === (b.photobooth.overlayImageKey ?? null) &&
    a.photobooth.frameStyle === b.photobooth.frameStyle &&
    a.photobooth.pattern === b.photobooth.pattern &&
    a.photobooth.fontStyle === b.photobooth.fontStyle &&
    Math.abs(a.photobooth.footerTextSize - b.photobooth.footerTextSize) < 0.001 &&
    a.photobooth.textAlign === b.photobooth.textAlign &&
    a.photobooth.textOffsetY === b.photobooth.textOffsetY &&
    a.photobooth.showCoupleNames === b.photobooth.showCoupleNames &&
    (a.photobooth.headerText ?? '').trim() === (b.photobooth.headerText ?? '').trim()
  );
}

function StudioSlider({
  label,
  value,
  min,
  max,
  step,
  formattedValue,
  defaultValue,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  formattedValue: string;
  defaultValue: number;
  onChange: (next: number) => void;
}) {
  const id = useId();
  const isDefault = Math.abs(value - defaultValue) < 0.001;

  return (
    <div>
      <div className="mb-0.5 flex items-center justify-between gap-2">
        <label htmlFor={id} className="text-xs font-medium text-[#1f1c1a]">
          {label}
        </label>
        <div className="flex items-center gap-2">
          <span className="text-[11px] font-semibold text-[#665e57] tabular-nums">
            {formattedValue}
          </span>
          {!isDefault && (
            <button
              type="button"
              onClick={() => onChange(defaultValue)}
              aria-label={`Reset ${label}`}
              className="rounded-full px-1.5 py-0.5 text-[10px] font-medium text-[#9c563f] hover:bg-[#fdf4ec]"
            >
              Reset
            </button>
          )}
        </div>
      </div>
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={formattedValue}
        onChange={(e) => onChange(Number(e.target.value))}
        className="studio-range"
      />
    </div>
  );
}

function AlignmentPicker({
  label,
  value,
  onChange,
}: {
  label: string;
  value: ThemeTextAlign;
  onChange: (next: ThemeTextAlign) => void;
}) {
  const options: { value: ThemeTextAlign; label: string; Icon: typeof AlignLeft }[] = [
    { value: 'left', label: 'Left', Icon: AlignLeft },
    { value: 'center', label: 'Center', Icon: AlignCenter },
    { value: 'right', label: 'Right', Icon: AlignRight },
  ];

  return (
    <div>
      <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">{label}</p>
      <div
        role="radiogroup"
        aria-label={label}
        className="grid grid-cols-3 gap-1.5 rounded-2xl bg-[#f3ede4] p-1"
      >
        {options.map(({ value: opt, label: optLabel, Icon }) => {
          const active = value === opt;
          return (
            <button
              key={opt}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange(opt)}
              className={[
                'inline-flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-xl py-1 text-[10px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:flex-row sm:gap-1.5 sm:text-xs',
                active
                  ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                  : 'text-[#665e57] hover:text-[#1f1c1a]',
              ].join(' ')}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              {optLabel}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function StudioToggle({
  label,
  sublabel,
  checked,
  ariaLabel,
  onToggle,
}: {
  label: string;
  sublabel?: string;
  checked: boolean;
  ariaLabel: string;
  onToggle: () => void;
}) {
  return (
    <div className="flex min-h-[44px] items-center justify-between rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] px-2.5 py-2 sm:px-4 sm:py-2.5">
      <div className="min-w-0 pr-2 sm:pr-3">
        <p className="text-xs font-semibold text-[#1f1c1a]">{label}</p>
        {sublabel && <p className="truncate text-[11px] text-[#665e57]">{sublabel}</p>}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel}
        onClick={onToggle}
        className={[
          'relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
          checked ? 'bg-[#b86b52]' : 'bg-[#d5cbc0]',
        ].join(' ')}
      >
        <span
          className={[
            'inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform',
            checked ? 'translate-x-6' : 'translate-x-1',
          ].join(' ')}
        />
      </button>
    </div>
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
  const headerLabel = theme.headerText?.trim() || '';
  const radiusClass = theme.frameCorners === 'rounded' ? 'rounded-md' : 'rounded-none';
  const fonts = getAlbumFontClasses(theme.fontStyle);
  const patternStyle = getPhotoboothPatternStyle(theme.pattern, theme.textColor);

  const alignClass =
    theme.textAlign === 'left'
      ? 'items-start text-left'
      : theme.textAlign === 'right'
        ? 'items-end text-right'
        : 'items-center text-center';

  const baseFooterPx = compact ? 8 : 12;
  const footerPx = Math.round(baseFooterPx * theme.footerTextSize * 10) / 10;
  const offsetY = Math.round(theme.textOffsetY * (compact ? 0.5 : 0.6));

  const frameBorderStyle =
    theme.frameStyle === 'gold-foil'
      ? { borderColor: '#D4AF37', boxShadow: 'inset 0 0 0 2px rgba(212,175,55,0.4)' }
      : theme.frameStyle === 'double-line'
        ? { borderColor, boxShadow: `inset 0 0 0 3px ${theme.stripBgColor}, inset 0 0 0 4px ${borderColor}` }
        : { borderColor };

  return (
    <div
      style={{
        backgroundColor: theme.stripBgColor,
        color: theme.textColor,
        ...patternStyle,
        ...frameBorderStyle,
      }}
      className={[
        'relative mx-auto flex flex-col border shadow-lg transition-colors duration-150 motion-reduce:transition-none',
        theme.frameStyle === 'gold-foil' ? 'border-2' : 'border',
        theme.frameStyle === 'film-perforated'
          ? compact
            ? 'w-[112px] px-3 py-1.5'
            : 'w-[196px] px-4 py-2.5'
          : compact
            ? 'w-[104px] p-1.5'
            : 'w-[184px] p-2.5',
      ].join(' ')}
    >
      {/* Film sprocket holes */}
      {theme.frameStyle === 'film-perforated' && (
        <>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1.5 left-1 flex flex-col justify-between"
          >
            {Array.from({ length: compact ? 8 : 11 }).map((_, i) => (
              <span
                key={i}
                style={{
                  backgroundColor: darkBg ? 'rgba(255,253,249,0.24)' : 'rgba(31,28,26,0.22)',
                }}
                className={compact ? 'h-1.5 w-1 rounded-[1px]' : 'h-2.5 w-1.5 rounded-[2px]'}
              />
            ))}
          </div>
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-y-1.5 right-1 flex flex-col justify-between"
          >
            {Array.from({ length: compact ? 8 : 11 }).map((_, i) => (
              <span
                key={i}
                style={{
                  backgroundColor: darkBg ? 'rgba(255,253,249,0.24)' : 'rgba(31,28,26,0.22)',
                }}
                className={compact ? 'h-1.5 w-1 rounded-[1px]' : 'h-2.5 w-1.5 rounded-[2px]'}
              />
            ))}
          </div>
        </>
      )}

      {/* Optional Header Banner */}
      {headerLabel && (
        <p
          className={[
            fonts.heading,
            'mb-1.5 max-w-full truncate font-semibold',
            theme.textAlign === 'left'
              ? 'text-left'
              : theme.textAlign === 'right'
                ? 'text-right'
                : 'text-center',
            compact ? 'text-[6px]' : 'text-[9px]',
          ].join(' ')}
        >
          {headerLabel}
        </p>
      )}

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
            <span className="text-[9px] font-medium opacity-45 tabular-nums">{idx}/4</span>
          </div>
        ))}
      </div>

      <div
        style={{ transform: `translateY(${offsetY}px)` }}
        className={[
          'flex flex-col justify-center transition-transform duration-150 motion-reduce:transition-none',
          alignClass,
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
        {theme.showCoupleNames && (
          <p
            style={{ fontSize: `${footerPx}px` }}
            className={[fonts.heading, 'max-w-full truncate font-semibold leading-tight'].join(' ')}
          >
            {footerLabel}
          </p>
        )}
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
  const stageRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const pointersRef = useRef<Map<number, { x: number; y: number }>>(new Map());
  const lastTapRef = useRef<{ time: number; x: number; y: number } | null>(null);
  const shouldAutoFitRef = useRef(true);
  const transformRef = useRef({ zoom: 1, pan: { x: 0, y: 0 } });

  const titleId = useId();
  const descId = useId();
  const subtitleInputId = useId();
  const headerInputId = useId();
  const footerInputId = useId();
  const customAlbumHexId = useId();

  const savedTheme = useMemo(() => resolveEventTheme(event.themeConfig), [event.themeConfig]);

  const [activeTab, setActiveTab] = useState<StudioTab>('album');
  const [draft, setDraft] = useState<ResolvedEventThemeConfig>(savedTheme);
  const [customHexInput, setCustomHexInput] = useState('');
  const [uploadingSlot, setUploadingSlot] = useState<ThemeAssetSlot | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [infoNote, setInfoNote] = useState<string | null>(null);
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [fitZoom, setFitZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [isInteracting, setIsInteracting] = useState(false);

  const isDirty = useMemo(() => !isThemeEqual(draft, savedTheme), [draft, savedTheme]);
  const isBusy = saving || uploadingSlot !== null;

  useDialogLightDismissFallback(dialogRef, open && !isBusy && !isDirty);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      const resolved = resolveEventTheme(event.themeConfig);
      setDraft(resolved);
      setCustomHexInput(resolved.album.textColor ?? '');
      setError(null);
      setInfoNote(null);
      setConfirmDiscard(false);
      setControlsCollapsed(false);
      if (!dialog.open) {
        dialog.showModal();
      }
    } else if (dialog.open) {
      dialog.close();
    }
  }, [open, event.themeConfig]);

  const clampPan = useCallback((nextPan: { x: number; y: number }, targetZoom: number) => {
    const contentW = contentRef.current?.offsetWidth || 340;
    const contentH = contentRef.current?.offsetHeight || 453;
    const maxX = contentW * targetZoom * 0.5 + 32;
    const maxY = contentH * targetZoom * 0.5 + 32;
    return {
      x: clamp(nextPan.x, -maxX, maxX),
      y: clamp(nextPan.y, -maxY, maxY),
    };
  }, []);

  const applyTransform = useCallback(
    (nextZoom: number, nextPan: { x: number; y: number }) => {
      const clampedZoom = clamp(nextZoom, MIN_ZOOM, MAX_ZOOM);
      const clampedPan = clampPan(nextPan, clampedZoom);
      transformRef.current = { zoom: clampedZoom, pan: clampedPan };
      setZoom(clampedZoom);
      setPan(clampedPan);
    },
    [clampPan]
  );

  const computeFitZoom = useCallback(() => {
    const stage = stageRef.current;
    const content = contentRef.current;
    if (!stage || !content) return 1;
    const stageW = stage.clientWidth;
    const stageH = stage.clientHeight;
    const contentW = content.offsetWidth;
    const contentH = content.offsetHeight;
    if (stageW <= 0 || stageH <= 0 || contentW <= 0 || contentH <= 0) return 1;
    return clamp(Math.min(1, (stageW - 24) / contentW, (stageH - 24) / contentH), MIN_ZOOM, 1);
  }, []);

  useEffect(() => {
    if (!open) return;
    shouldAutoFitRef.current = true;
    const nextFit = computeFitZoom();
    setFitZoom(nextFit);
    applyTransform(nextFit, { x: 0, y: 0 });
  }, [open, activeTab, controlsCollapsed, computeFitZoom, applyTransform]);

  useEffect(() => {
    if (!open) return;
    const stage = stageRef.current;
    const content = contentRef.current;
    if (!stage || !content) return;

    const observer = new ResizeObserver(() => {
      const nextFit = computeFitZoom();
      setFitZoom(nextFit);
      if (shouldAutoFitRef.current) {
        applyTransform(nextFit, { x: 0, y: 0 });
      }
    });

    observer.observe(stage);
    observer.observe(content);
    return () => observer.disconnect();
  }, [open, computeFitZoom, applyTransform]);

  function handleToggleZoomPreset() {
    shouldAutoFitRef.current = false;
    const targetPreset = fitZoom < 0.95 ? 1.0 : 1.5;
    const isNearFit = Math.abs(transformRef.current.zoom - fitZoom) < 0.05;
    const nextZoom = isNearFit ? targetPreset : fitZoom;
    if (!isNearFit) {
      shouldAutoFitRef.current = true;
    }
    applyTransform(nextZoom, { x: 0, y: 0 });
  }

  function handleHudZoomReset() {
    const currZoom = transformRef.current.zoom;
    if (currZoom > 1.02) {
      shouldAutoFitRef.current = true;
      applyTransform(fitZoom, { x: 0, y: 0 });
      return;
    }
    if (Math.abs(currZoom - fitZoom) < 0.05 && fitZoom < 0.95) {
      shouldAutoFitRef.current = false;
      applyTransform(1.0, { x: 0, y: 0 });
      return;
    }
    shouldAutoFitRef.current = true;
    applyTransform(fitZoom, { x: 0, y: 0 });
  }

  function stepZoom(delta: number) {
    shouldAutoFitRef.current = false;
    const { zoom: currZoom, pan: currPan } = transformRef.current;
    applyTransform(currZoom + delta, currPan);
  }

  function handleStagePointerDown(e: PointerEvent<HTMLDivElement>) {
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointersRef.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setIsInteracting(true);
    shouldAutoFitRef.current = false;

    if (e.pointerType !== 'mouse') {
      if (pointersRef.current.size === 1) {
        const now = performance.now();
        const prevTap = lastTapRef.current;
        if (
          prevTap &&
          now - prevTap.time < 300 &&
          Math.hypot(e.clientX - prevTap.x, e.clientY - prevTap.y) < 28
        ) {
          lastTapRef.current = null;
          handleToggleZoomPreset();
        } else {
          lastTapRef.current = { time: now, x: e.clientX, y: e.clientY };
        }
      } else {
        lastTapRef.current = null;
      }
    }
  }

  function handleStagePointerMove(e: PointerEvent<HTMLDivElement>) {
    const pointers = pointersRef.current;
    if (!pointers.has(e.pointerId)) return;

    if (pointers.size === 1) {
      const prev = pointers.get(e.pointerId)!;
      const dx = e.clientX - prev.x;
      const dy = e.clientY - prev.y;
      if (Math.hypot(dx, dy) > 4) {
        lastTapRef.current = null;
      }
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const { zoom: currZoom, pan: currPan } = transformRef.current;
      applyTransform(currZoom, { x: currPan.x + dx, y: currPan.y + dy });
      return;
    }

    if (pointers.size === 2) {
      lastTapRef.current = null;
      const entries = Array.from(pointers.entries());
      const [idA, ptA] = entries[0];
      const [, ptB] = entries[1];
      const prevDist = Math.hypot(ptB.x - ptA.x, ptB.y - ptA.y);
      const prevMid = { x: (ptA.x + ptB.x) / 2, y: (ptA.y + ptB.y) / 2 };

      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const updatedA = idA === e.pointerId ? { x: e.clientX, y: e.clientY } : ptA;
      const updatedB = idA === e.pointerId ? ptB : { x: e.clientX, y: e.clientY };
      const newDist = Math.hypot(updatedB.x - updatedA.x, updatedB.y - updatedA.y);
      const newMid = { x: (updatedA.x + updatedB.x) / 2, y: (updatedA.y + updatedB.y) / 2 };

      if (prevDist > 0 && newDist > 0) {
        const rect = e.currentTarget.getBoundingClientRect();
        const stageCenterX = rect.left + rect.width / 2;
        const stageCenterY = rect.top + rect.height / 2;
        const prevOffsetX = prevMid.x - stageCenterX;
        const prevOffsetY = prevMid.y - stageCenterY;
        const newOffsetX = newMid.x - stageCenterX;
        const newOffsetY = newMid.y - stageCenterY;

        const { zoom: currZoom, pan: currPan } = transformRef.current;
        const nextZoom = clamp(currZoom * (newDist / prevDist), MIN_ZOOM, MAX_ZOOM);
        const actualRatio = nextZoom / currZoom;

        applyTransform(nextZoom, {
          x: newOffsetX - actualRatio * (prevOffsetX - currPan.x),
          y: newOffsetY - actualRatio * (prevOffsetY - currPan.y),
        });
      }
    }
  }

  function handleStagePointerUp(e: PointerEvent<HTMLDivElement>) {
    pointersRef.current.delete(e.pointerId);
    if (e.currentTarget.hasPointerCapture(e.pointerId)) {
      e.currentTarget.releasePointerCapture(e.pointerId);
    }
    if (pointersRef.current.size === 0) {
      setIsInteracting(false);
    }
  }

  function handleStageWheel(e: WheelEvent<HTMLDivElement>) {
    if (e.deltaY === 0) return;
    shouldAutoFitRef.current = false;
    const { zoom: currZoom, pan: currPan } = transformRef.current;
    const factor = Math.exp(-e.deltaY * 0.002);
    applyTransform(currZoom * factor, currPan);
  }

  function handleStageKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const { zoom: currZoom, pan: currPan } = transformRef.current;
    switch (e.key) {
      case '+':
      case '=':
        e.preventDefault();
        stepZoom(ZOOM_STEP);
        break;
      case '-':
      case '_':
        e.preventDefault();
        stepZoom(-ZOOM_STEP);
        break;
      case '0':
        e.preventDefault();
        shouldAutoFitRef.current = true;
        applyTransform(fitZoom, { x: 0, y: 0 });
        break;
      case 'ArrowUp':
        e.preventDefault();
        shouldAutoFitRef.current = false;
        applyTransform(currZoom, { x: currPan.x, y: currPan.y + 24 });
        break;
      case 'ArrowDown':
        e.preventDefault();
        shouldAutoFitRef.current = false;
        applyTransform(currZoom, { x: currPan.x, y: currPan.y - 24 });
        break;
      case 'ArrowLeft':
        e.preventDefault();
        shouldAutoFitRef.current = false;
        applyTransform(currZoom, { x: currPan.x + 24, y: currPan.y });
        break;
      case 'ArrowRight':
        e.preventDefault();
        shouldAutoFitRef.current = false;
        applyTransform(currZoom, { x: currPan.x - 24, y: currPan.y });
        break;
    }
  }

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

  async function handleArtworkUpload(e: ChangeEvent<HTMLInputElement>, slot: ThemeAssetSlot) {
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
      setError(err instanceof Error ? err.message : 'Artwork upload failed. Please try again.');
    } finally {
      setUploadingSlot(null);
    }
  }

  function handleResetDefaults() {
    setError(null);
    setConfirmDiscard(false);
    const resolved = resolveEventTheme(DEFAULT_EVENT_THEME);
    setDraft(resolved);
    setCustomHexInput('');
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
        frameStyle: draft.album.frameStyle,
        textColor: draft.album.textColor ?? null,
        titleScale: draft.album.titleScale,
        subtitleScale: draft.album.subtitleScale,
        textAlign: draft.album.textAlign,
        textOffsetY: draft.album.textOffsetY,
        showDate: draft.album.showDate,
        showLocation: draft.album.showLocation,
      },
      photobooth: {
        stripBgColor: draft.photobooth.stripBgColor,
        textColor: draft.photobooth.textColor,
        frameCorners: draft.photobooth.frameCorners,
        footerText: (draft.photobooth.footerText ?? '').trim(),
        showDate: draft.photobooth.showDate,
        overlayImageKey: draft.photobooth.overlayImageKey ?? null,
        frameStyle: draft.photobooth.frameStyle,
        pattern: draft.photobooth.pattern,
        fontStyle: draft.photobooth.fontStyle,
        footerTextSize: draft.photobooth.footerTextSize,
        textAlign: draft.photobooth.textAlign,
        textOffsetY: draft.photobooth.textOffsetY,
        showCoupleNames: draft.photobooth.showCoupleNames,
        headerText: (draft.photobooth.headerText ?? '').trim(),
      },
    };

    try {
      const updated = await updateEventTheme(event.slug, payload);
      onSaved(updated);
      setConfirmDiscard(false);
      dialogRef.current?.close();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Couldn't save your design. Please try again."
      );
    } finally {
      setSaving(false);
    }
  }

  const albumSubtitle = draft.album.subtitle ?? '';
  const stripHeader = draft.photobooth.headerText ?? '';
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
      className="design-studio-dialog w-full"
    >
      <div className="flex h-full flex-col overflow-hidden rounded-none border-0 bg-white shadow-2xl sm:rounded-[1.75rem] sm:border sm:border-[#e9e2d8]">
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
        <div className="flex items-start justify-between gap-2 border-b border-[#e9e2d8] bg-white px-4 py-3 sm:gap-3 sm:px-5 sm:py-4">
          <div className="min-w-0">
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

          <div className="flex shrink-0 items-center">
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

        {/* Body: Unified Side-by-Side Split (Collapsible Controls Drawer + Full-Size Live Preview Stage) */}
        <div className="flex min-h-0 flex-1 flex-row">
          {/* Left Column: Collapsible Controls Drawer */}
          <aside
            id="studio-controls-panel"
            aria-label="Design studio controls"
            inert={controlsCollapsed}
            className={[
              'order-1 shrink-0 transition-all duration-200 motion-reduce:transition-none',
              controlsCollapsed
                ? 'pointer-events-none w-0 overflow-hidden border-r-0 p-0 opacity-0'
                : 'w-[42%] min-w-[162px] max-w-[180px] overflow-y-auto border-r border-[#e9e2d8] px-2.5 py-3.5 opacity-100 sm:w-[270px] sm:max-w-none sm:px-5 sm:py-4 lg:w-[340px]',
            ].join(' ')}
          >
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
                  'inline-flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-center text-[10px] leading-tight transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm',
                  activeTab === 'album'
                    ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                    : 'text-[#665e57] hover:text-[#1f1c1a]',
                ].join(' ')}
              >
                <BookOpen className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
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
                  'inline-flex min-h-[44px] flex-col items-center justify-center gap-0.5 rounded-full px-1 py-1.5 text-center text-[10px] leading-tight transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:flex-row sm:gap-1.5 sm:px-3 sm:text-sm',
                  activeTab === 'photobooth'
                    ? 'bg-white font-semibold text-[#1f1c1a] shadow-xs'
                    : 'text-[#665e57] hover:text-[#1f1c1a]',
                ].join(' ')}
              >
                <Camera className="h-3.5 w-3.5 shrink-0 sm:h-4 sm:w-4" aria-hidden="true" />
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
                {/* 1-Click Design Templates */}
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1f1c1a]">
                    <Sparkles className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
                    1-Click Templates
                  </p>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {ALBUM_DESIGN_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setError(null);
                          setInfoNote(`Applied "${tpl.name}" template`);
                          setConfirmDiscard(false);
                          setCustomHexInput(tpl.patch.textColor ?? '');
                          setDraft((prev) => ({
                            ...prev,
                            album: { ...prev.album, ...tpl.patch },
                          }));
                        }}
                        className="flex min-h-[44px] items-center gap-2.5 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] px-2.5 py-2 text-left transition hover:border-[#b86b52] hover:bg-[#fdf8f4] sm:px-3.5"
                      >
                        <span
                          style={{
                            backgroundColor: tpl.swatchHex,
                            borderColor: tpl.accentHex,
                          }}
                          className="h-6 w-6 shrink-0 rounded-full border-2 shadow-2xs"
                        />
                        <span className="text-[11px] leading-tight font-semibold text-[#1f1c1a] sm:text-xs">
                          {tpl.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Cover Color */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Cover Color</p>
                  <div
                    role="radiogroup"
                    aria-label="Album cover color"
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2"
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
                            'flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-2 sm:py-2.5',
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
                          <span className="text-[10px] leading-tight font-medium text-[#1f1c1a] sm:text-[11px]">
                            {swatch.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Spine Accent */}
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

                {/* Frames & Borders */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Frame &amp; Border</p>
                  <div
                    role="radiogroup"
                    aria-label="Album frame style"
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2"
                  >
                    {ALBUM_FRAME_OPTIONS.map((opt) => {
                      const active = draft.album.frameStyle === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            updateAlbumField('frameStyle', opt.value as AlbumFrameStyle)
                          }
                          className={[
                            'min-h-[44px] rounded-2xl border px-2 py-2 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'border-[#b86b52] bg-[#fdf8f4] font-semibold text-[#1f1c1a] ring-1 ring-[#b86b52]'
                              : 'border-[#e9e2d8] bg-white text-[#665e57] hover:bg-[#faf8f5]',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Cover Texture */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Cover Texture</p>
                  <div
                    role="radiogroup"
                    aria-label="Album cover texture"
                    className="grid grid-cols-3 gap-1 rounded-2xl bg-[#f3ede4] p-1 sm:gap-2"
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
                            'min-h-[44px] rounded-xl px-1 text-[10px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:text-xs',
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

                {/* 6 Fonts Selector */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Typography</p>
                  <div
                    role="radiogroup"
                    aria-label="Album typography"
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2"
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

                {/* Text Color (Auto + Swatches + Custom Hex) */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#1f1c1a]">Text Color</p>
                    <button
                      type="button"
                      onClick={() => {
                        setCustomHexInput('');
                        updateAlbumField('textColor', null);
                      }}
                      className={[
                        'rounded-full border px-2.5 py-1 text-[11px] font-medium transition',
                        draft.album.textColor === null
                          ? 'border-[#b86b52] bg-[#fdf8f4] text-[#9c563f]'
                          : 'border-[#e9e2d8] bg-white text-[#665e57] hover:text-[#1f1c1a]',
                      ].join(' ')}
                    >
                      Auto Contrast
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    {ALBUM_TEXT_SWATCHES.map((swatch) => {
                      const active =
                        draft.album.textColor?.toLowerCase() === swatch.hex.toLowerCase();
                      const dark = isDarkHex(swatch.hex);
                      return (
                        <button
                          key={swatch.id}
                          type="button"
                          aria-label={swatch.label}
                          title={swatch.label}
                          onClick={() => {
                            setCustomHexInput(swatch.hex);
                            updateAlbumField('textColor', swatch.hex);
                          }}
                          className={[
                            'inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-full border p-1 transition',
                            active ? 'border-[#b86b52] ring-1 ring-[#b86b52]' : 'border-[#e9e2d8]',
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
                        </button>
                      );
                    })}
                    <label htmlFor={customAlbumHexId} className="sr-only">
                      Custom hex text color
                    </label>
                    <input
                      id={customAlbumHexId}
                      type="text"
                      maxLength={7}
                      value={customHexInput}
                      placeholder="#1F1C1A"
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomHexInput(val);
                        if (HEX_COLOR_REGEX.test(val.trim())) {
                          updateAlbumField('textColor', val.trim());
                        }
                      }}
                      className="min-h-[44px] w-24 rounded-xl border border-[#dfd5c8] bg-white px-2.5 text-xs font-mono text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                    />
                  </div>
                </div>

                {/* Canva-like Text Controls: Sliders & Alignment */}
                <div className="space-y-3 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] p-3.5">
                  <StudioSlider
                    label="Title Size"
                    value={draft.album.titleScale}
                    min={0.75}
                    max={1.4}
                    step={0.05}
                    defaultValue={1}
                    formattedValue={`${Math.round(draft.album.titleScale * 100)}%`}
                    onChange={(next) => updateAlbumField('titleScale', next)}
                  />
                  <StudioSlider
                    label="Subtitle Size"
                    value={draft.album.subtitleScale}
                    min={0.75}
                    max={1.4}
                    step={0.05}
                    defaultValue={1}
                    formattedValue={`${Math.round(draft.album.subtitleScale * 100)}%`}
                    onChange={(next) => updateAlbumField('subtitleScale', next)}
                  />
                  <StudioSlider
                    label="Vertical Position"
                    value={draft.album.textOffsetY}
                    min={-36}
                    max={36}
                    step={2}
                    defaultValue={0}
                    formattedValue={`${draft.album.textOffsetY > 0 ? '+' : ''}${draft.album.textOffsetY}px`}
                    onChange={(next) => updateAlbumField('textOffsetY', next)}
                  />
                </div>

                <AlignmentPicker
                  label="Text Alignment"
                  value={draft.album.textAlign}
                  onChange={(next) => updateAlbumField('textAlign', next)}
                />

                {/* Visibility Toggles */}
                <div className="space-y-2">
                  <StudioToggle
                    label="Show Wedding Date"
                    sublabel={event.eventDate}
                    checked={draft.album.showDate}
                    ariaLabel="Show wedding date on album cover"
                    onToggle={() => updateAlbumField('showDate', !draft.album.showDate)}
                  />
                  <StudioToggle
                    label="Show Location"
                    sublabel={event.location || 'No location set'}
                    checked={draft.album.showLocation}
                    ariaLabel="Show location on album cover"
                    onToggle={() => updateAlbumField('showLocation', !draft.album.showLocation)}
                  />
                </div>

                {/* Custom Cover Artwork */}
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

                {/* Custom Subtitle */}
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
                {/* 1-Click Design Templates */}
                <div>
                  <p className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[#1f1c1a]">
                    <Sparkles className="h-3.5 w-3.5 text-[#b86b52]" aria-hidden="true" />
                    1-Click Templates
                  </p>
                  <div className="grid grid-cols-1 gap-2 md:grid-cols-2">
                    {PHOTOBOOTH_DESIGN_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => {
                          setError(null);
                          setInfoNote(`Applied "${tpl.name}" template`);
                          setConfirmDiscard(false);
                          setDraft((prev) => ({
                            ...prev,
                            photobooth: { ...prev.photobooth, ...tpl.patch },
                          }));
                        }}
                        className="flex min-h-[44px] items-center gap-2.5 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] px-2.5 py-2 text-left transition hover:border-[#b86b52] hover:bg-[#fdf8f4] sm:px-3.5"
                      >
                        <span
                          style={{
                            backgroundColor: tpl.swatchHex,
                            borderColor: tpl.accentHex,
                          }}
                          className="h-6 w-6 shrink-0 rounded-full border-2 shadow-2xs"
                        />
                        <span className="text-[11px] leading-tight font-semibold text-[#1f1c1a] sm:text-xs">
                          {tpl.name}
                        </span>
                      </button>
                    ))}
                  </div>
                </div>

                {/* Strip Background */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Strip Background</p>
                  <div
                    role="radiogroup"
                    aria-label="Photobooth strip background"
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2"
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
                            'flex min-h-[44px] flex-col items-center justify-center gap-1 rounded-2xl border px-1 py-2 text-center transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:px-2 sm:py-2.5',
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
                          <span className="text-[10px] leading-tight font-medium text-[#1f1c1a] sm:text-[11px]">
                            {swatch.label}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* WCAG-AA Ink Color */}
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

                {/* Strip Frame Style */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Strip Frame</p>
                  <div
                    role="radiogroup"
                    aria-label="Photobooth frame style"
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2"
                  >
                    {PHOTOBOOTH_FRAME_OPTIONS.map((opt) => {
                      const active = draft.photobooth.frameStyle === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            updatePhotoboothField(
                              'frameStyle',
                              opt.value as PhotoboothFrameStyle
                            )
                          }
                          className={[
                            'min-h-[44px] rounded-2xl border px-2 py-2 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'border-[#b86b52] bg-[#fdf8f4] font-semibold text-[#1f1c1a] ring-1 ring-[#b86b52]'
                              : 'border-[#e9e2d8] bg-white text-[#665e57] hover:bg-[#faf8f5]',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Strip Pattern */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Background Pattern</p>
                  <div
                    role="radiogroup"
                    aria-label="Photobooth background pattern"
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2"
                  >
                    {PHOTOBOOTH_PATTERN_OPTIONS.map((opt) => {
                      const active = draft.photobooth.pattern === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            updatePhotoboothField('pattern', opt.value as PhotoboothPattern)
                          }
                          className={[
                            'min-h-[44px] rounded-2xl border px-2 py-2 text-[11px] font-medium transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                            active
                              ? 'border-[#b86b52] bg-[#fdf8f4] font-semibold text-[#1f1c1a] ring-1 ring-[#b86b52]'
                              : 'border-[#e9e2d8] bg-white text-[#665e57] hover:bg-[#faf8f5]',
                          ].join(' ')}
                        >
                          {opt.label}
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* Frame Corners */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Photo Corners</p>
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

                {/* 6 Fonts Selector */}
                <div>
                  <p className="mb-2 text-xs font-semibold text-[#1f1c1a]">Typography</p>
                  <div
                    role="radiogroup"
                    aria-label="Photobooth typography"
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 sm:gap-2"
                  >
                    {ALBUM_FONT_OPTIONS.map((opt) => {
                      const active = draft.photobooth.fontStyle === opt.value;
                      return (
                        <button
                          key={opt.value}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          onClick={() =>
                            updatePhotoboothField('fontStyle', opt.value as AlbumFontStyle)
                          }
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

                {/* Canva-like Text Controls */}
                <div className="space-y-3 rounded-2xl border border-[#e9e2d8] bg-[#faf8f5] p-3.5">
                  <StudioSlider
                    label="Footer Text Size"
                    value={draft.photobooth.footerTextSize}
                    min={0.75}
                    max={1.5}
                    step={0.05}
                    defaultValue={1}
                    formattedValue={`${Math.round(draft.photobooth.footerTextSize * 100)}%`}
                    onChange={(next) => updatePhotoboothField('footerTextSize', next)}
                  />
                  <StudioSlider
                    label="Vertical Position"
                    value={draft.photobooth.textOffsetY}
                    min={-20}
                    max={20}
                    step={2}
                    defaultValue={0}
                    formattedValue={`${draft.photobooth.textOffsetY > 0 ? '+' : ''}${draft.photobooth.textOffsetY}px`}
                    onChange={(next) => updatePhotoboothField('textOffsetY', next)}
                  />
                </div>

                <AlignmentPicker
                  label="Text Alignment"
                  value={draft.photobooth.textAlign}
                  onChange={(next) => updatePhotoboothField('textAlign', next)}
                />

                {/* Toggles */}
                <div className="space-y-2">
                  <StudioToggle
                    label="Show Couple Names"
                    sublabel={event.coupleNames}
                    checked={draft.photobooth.showCoupleNames}
                    ariaLabel="Show couple names on photobooth strip"
                    onToggle={() =>
                      updatePhotoboothField('showCoupleNames', !draft.photobooth.showCoupleNames)
                    }
                  />
                  <StudioToggle
                    label="Show Wedding Date"
                    sublabel={event.eventDate}
                    checked={draft.photobooth.showDate}
                    ariaLabel="Show wedding date on photobooth strip"
                    onToggle={() => updatePhotoboothField('showDate', !draft.photobooth.showDate)}
                  />
                </div>

                {/* Optional Header Banner */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between">
                    <label
                      htmlFor={headerInputId}
                      className="text-xs font-semibold text-[#1f1c1a]"
                    >
                      Top Header Banner
                    </label>
                    <span className="text-[11px] text-[#665e57] tabular-nums">
                      {stripHeader.length}/40
                    </span>
                  </div>
                  <input
                    id={headerInputId}
                    type="text"
                    maxLength={40}
                    value={stripHeader}
                    onChange={(e) => updatePhotoboothField('headerText', e.target.value)}
                    placeholder="Optional (e.g. THE WEDDING OF)"
                    className="min-h-[44px] w-full rounded-xl border border-[#dfd5c8] bg-white px-3.5 py-2 text-sm text-[#1f1c1a] placeholder:text-[#9b9086] focus:border-[#b86b52] focus:outline-none"
                  />
                </div>

                {/* Custom Footer Text */}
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

                {/* Monogram / Logo PNG */}
                <div>
                  <div className="mb-2 flex items-center justify-between">
                    <p className="text-xs font-semibold text-[#1f1c1a]">Monogram / Logo PNG</p>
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
          </aside>

          {/* Vertical Divider Toggle Handle */}
          <div className="relative order-2 z-20 w-0 shrink-0">
            <button
              type="button"
              onClick={() => setControlsCollapsed((v) => !v)}
              aria-expanded={!controlsCollapsed}
              aria-controls="studio-controls-panel"
              aria-label={controlsCollapsed ? 'Show design tools' : 'Hide design tools'}
              className={[
                'absolute top-1/2 -translate-y-1/2 inline-flex h-11 min-h-[44px] w-7 items-center justify-center border border-[#dfd5c8] bg-white text-[#665e57] shadow-sm transition hover:bg-[#faf8f5] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52]',
                controlsCollapsed
                  ? 'left-0 rounded-r-full border-l-0 pl-0.5 pr-1'
                  : '-translate-x-1/2 rounded-full',
              ].join(' ')}
            >
              {controlsCollapsed ? (
                <ChevronsRight className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
              ) : (
                <ChevronsLeft className="h-4 w-4 text-[#b86b52]" aria-hidden="true" />
              )}
            </button>
          </div>

          {/* Right Column: Unified Live Preview Stage */}
          <div className="studio-cardstock order-3 relative flex min-w-0 flex-1 flex-col overflow-hidden">
            <p className="pointer-events-none shrink-0 px-3 pt-3 pb-1 text-center text-[10px] font-semibold tracking-[0.13em] text-[#9c563f] uppercase sm:pt-5 sm:text-[11px] sm:tracking-[0.2em]">
              {activeTab === 'album' ? 'Live Album Cover Preview' : 'Live 4-Cut Strip Preview'}
            </p>

            <div
              ref={stageRef}
              tabIndex={0}
              role="region"
              aria-label="Live preview stage. Use plus and minus keys to zoom, arrow keys to pan, and 0 to reset."
              onPointerDown={handleStagePointerDown}
              onPointerMove={handleStagePointerMove}
              onPointerUp={handleStagePointerUp}
              onPointerCancel={handleStagePointerUp}
              onDoubleClick={handleToggleZoomPreset}
              onWheel={handleStageWheel}
              onKeyDown={handleStageKeyDown}
              className="relative flex min-h-0 flex-1 w-full items-center justify-center overflow-hidden touch-none select-none cursor-grab active:cursor-grabbing focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-[#b86b52]"
            >
              <div
                ref={contentRef}
                className={[
                  'shrink-0',
                  !isInteracting &&
                    'transition-transform duration-150 ease-out motion-reduce:transition-none',
                ]
                  .filter(Boolean)
                  .join(' ')}
                style={{
                  transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
                  transformOrigin: 'center center',
                  willChange: 'transform',
                }}
              >
                {activeTab === 'album' ? (
                  <div className="w-[310px] sm:w-[340px] shrink-0 aspect-[3/4] rounded-l-md rounded-r-2xl album-book-shadow">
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
                  <div className="shrink-0">
                    <PhotoboothStripPreview
                      coupleNames={event.coupleNames}
                      eventDate={event.eventDate}
                      theme={draft.photobooth}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Minimal Zoom HUD */}
            <div className="absolute bottom-3 right-3 z-10 sm:bottom-4 sm:right-4">
              <div className="inline-flex items-center gap-0.5 rounded-full border border-[#e9e2d8] bg-[#faf8f5]/92 p-1 shadow-sm backdrop-blur-md">
                <button
                  type="button"
                  onClick={() => stepZoom(-ZOOM_STEP)}
                  disabled={zoom <= MIN_ZOOM + 0.001}
                  aria-label="Zoom out preview"
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-[#1f1c1a] transition hover:bg-[#efe8de] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-35 sm:min-h-[40px] sm:min-w-[40px]"
                >
                  <Minus className="h-4 w-4" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleHudZoomReset}
                  aria-label={`Preview zoom ${Math.round(zoom * 100)}%. Activate to toggle or reset zoom.`}
                  className="inline-flex min-h-[36px] min-w-[44px] items-center justify-center rounded-full px-2 text-xs font-semibold tabular-nums text-[#1f1c1a] transition hover:bg-[#efe8de] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] sm:min-h-[40px]"
                >
                  {Math.round(zoom * 100)}%
                </button>
                <button
                  type="button"
                  onClick={() => stepZoom(ZOOM_STEP)}
                  disabled={zoom >= MAX_ZOOM - 0.001}
                  aria-label="Zoom in preview"
                  className="inline-flex min-h-[36px] min-w-[36px] items-center justify-center rounded-full text-[#1f1c1a] transition hover:bg-[#efe8de] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-35 sm:min-h-[40px] sm:min-w-[40px]"
                >
                  <Plus className="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>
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
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[#e9e2d8] bg-white/95 px-4 py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] sm:gap-3 sm:px-5 sm:py-3.5 sm:pb-[calc(0.875rem+env(safe-area-inset-bottom))]">
          <button
            type="button"
            disabled={isBusy}
            onClick={handleResetDefaults}
            className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-[#665e57] transition hover:bg-[#faf8f5] hover:text-[#1f1c1a] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-40 sm:px-3"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>
              Reset<span className="hidden sm:inline"> to Default</span>
            </span>
          </button>

          <div className="flex items-center gap-2 sm:gap-2.5">
            {isDirty && (
              <span className="hidden rounded-full bg-[#fdf4ec] px-2.5 py-1 text-[11px] font-medium text-[#9c563f] sm:inline-flex">
                Unsaved changes
              </span>
            )}
            <button
              type="button"
              disabled={isBusy}
              onClick={requestClose}
              className="inline-flex min-h-[44px] items-center justify-center rounded-full border border-[#dfd5c8] bg-white px-3.5 text-sm font-medium text-[#1f1c1a] transition hover:bg-[#faf8f5] disabled:opacity-40 sm:px-4"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isBusy || !isDirty}
              aria-busy={saving}
              onClick={() => void handleSave()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-full bg-[#b86b52] px-4 text-sm font-semibold text-white transition hover:bg-[#9e533b] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#b86b52] disabled:opacity-50 sm:px-6"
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
