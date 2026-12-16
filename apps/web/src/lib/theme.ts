import type { CSSProperties } from 'react';
import type {
  AlbumFontStyle,
  AlbumFrameStyle,
  AlbumTexture,
  AlbumThemeConfig,
  PhotoboothFrameStyle,
  PhotoboothPattern,
  PhotoboothThemeConfig,
} from '@wedsnap/shared';

export interface ColorSwatchOption {
  id: string;
  label: string;
  hex: string;
  autoInkHex?: string;
}

export const ALBUM_COVER_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'warm-linen', label: 'Warm Linen', hex: '#F5EFE6' },
  { id: 'champagne-blush', label: 'Champagne Blush', hex: '#F4E6E2' },
  { id: 'sage-botanical', label: 'Sage Botanical', hex: '#DDE4DC' },
  { id: 'forest-velvet', label: 'Forest Velvet', hex: '#2C3E35' },
  { id: 'terracotta-clay', label: 'Terracotta Clay', hex: '#A2523A' },
  { id: 'midnight-velvet', label: 'Midnight Velvet', hex: '#1D2432' },
];

export const ALBUM_SPINE_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'warm-sand', label: 'Warm Sand', hex: '#D6C7B2' },
  { id: 'terracotta', label: 'Terracotta', hex: '#9C563F' },
  { id: 'champagne-gold', label: 'Champagne Gold', hex: '#B88A5A' },
  { id: 'forest-sage', label: 'Forest Sage', hex: '#536454' },
  { id: 'midnight', label: 'Midnight', hex: '#181F2C' },
];

export const ALBUM_TEXT_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'charcoal', label: 'Charcoal', hex: '#1F1C1A' },
  { id: 'soft-ivory', label: 'Soft Ivory', hex: '#FAF6EE' },
  { id: 'champagne-gold', label: 'Champagne Gold', hex: '#E2C08D' },
  { id: 'terracotta', label: 'Terracotta', hex: '#9C563F' },
  { id: 'forest-ink', label: 'Forest Ink', hex: '#243828' },
  { id: 'burgundy', label: 'Burgundy', hex: '#5C3A41' },
];

export const STRIP_BG_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'crisp-white', label: 'Crisp White', hex: '#FFFFFF', autoInkHex: '#1F2937' },
  { id: 'classic-cream', label: 'Classic Cream', hex: '#FFFDF9', autoInkHex: '#1F1C1A' },
  { id: 'charcoal-film', label: 'Charcoal Film', hex: '#1F1C1A', autoInkHex: '#FAF8F5' },
  { id: 'blush-rose', label: 'Blush Rose', hex: '#F9ECE8', autoInkHex: '#2C1E1C' },
  { id: 'sage-tint', label: 'Sage Tint', hex: '#EBF0EA', autoInkHex: '#1D271E' },
];

export const STRIP_INK_SWATCHES: readonly ColorSwatchOption[] = [
  { id: 'warm-charcoal', label: 'Charcoal', hex: '#1F2937' },
  { id: 'soft-ivory', label: 'Soft Ivory', hex: '#FAF8F5' },
  { id: 'terracotta', label: 'Terracotta', hex: '#9E4F38' },
  { id: 'deep-forest', label: 'Deep Forest', hex: '#243828' },
];

export const ALBUM_TEXTURE_OPTIONS: readonly { value: AlbumTexture; label: string }[] = [
  { value: 'linen', label: 'Linen' },
  { value: 'smooth', label: 'Smooth' },
  { value: 'paper', label: 'Paper' },
];

export const ALBUM_FONT_OPTIONS: readonly {
  value: AlbumFontStyle;
  label: string;
  previewClass: string;
}[] = [
  { value: 'editorial', label: 'Editorial', previewClass: 'font-editorial font-semibold' },
  { value: 'classic', label: 'Classic', previewClass: 'font-classic font-semibold' },
  { value: 'modern', label: 'Modern', previewClass: 'font-modern font-semibold' },
  { value: 'romantic', label: 'Romantic', previewClass: 'font-romantic font-normal' },
  { value: 'minimal', label: 'Minimal', previewClass: 'font-minimal font-medium' },
  { value: 'artdeco', label: 'Art Deco', previewClass: 'font-artdeco font-semibold' },
];

export const ALBUM_FRAME_OPTIONS: readonly { value: AlbumFrameStyle; label: string }[] = [
  { value: 'classic-double', label: 'Classic Double' },
  { value: 'botanical-arch', label: 'Botanical Arch' },
  { value: 'minimal-line', label: 'Minimal Line' },
  { value: 'ornate-corner', label: 'Ornate Corner' },
  { value: 'velvet-inset', label: 'Velvet Inset' },
  { value: 'none', label: 'None' },
];

export const PHOTOBOOTH_FRAME_OPTIONS: readonly {
  value: PhotoboothFrameStyle;
  label: string;
}[] = [
  { value: 'classic', label: 'Classic' },
  { value: 'film-perforated', label: 'Film Strip' },
  { value: 'polaroid-thin', label: 'Polaroid' },
  { value: 'double-line', label: 'Double Line' },
  { value: 'gold-foil', label: 'Gold Foil' },
];

export const PHOTOBOOTH_PATTERN_OPTIONS: readonly {
  value: PhotoboothPattern;
  label: string;
}[] = [
  { value: 'solid', label: 'Solid' },
  { value: 'checkered', label: 'Checkered' },
  { value: 'dots', label: 'Dots' },
  { value: 'linen', label: 'Linen' },
  { value: 'confetti', label: 'Confetti' },
];

export interface AlbumDesignTemplate {
  id: string;
  name: string;
  swatchHex: string;
  accentHex: string;
  patch: Partial<AlbumThemeConfig>;
}

export const ALBUM_DESIGN_TEMPLATES: readonly AlbumDesignTemplate[] = [
  {
    id: 'botanical-cream',
    name: 'Botanical Cream',
    swatchHex: '#F5EFE6',
    accentHex: '#536454',
    patch: {
      coverColor: '#F5EFE6',
      spineColor: '#536454',
      texture: 'linen',
      fontStyle: 'editorial',
      frameStyle: 'botanical-arch',
      textColor: null,
      textAlign: 'center',
      titleScale: 1,
      subtitleScale: 1,
      textOffsetY: 0,
    },
  },
  {
    id: 'midnight-gold',
    name: 'Midnight Gold',
    swatchHex: '#1D2432',
    accentHex: '#E2C08D',
    patch: {
      coverColor: '#1D2432',
      spineColor: '#B88A5A',
      texture: 'smooth',
      fontStyle: 'artdeco',
      frameStyle: 'ornate-corner',
      textColor: '#E2C08D',
      textAlign: 'center',
      titleScale: 1.05,
      subtitleScale: 1,
      textOffsetY: 0,
    },
  },
  {
    id: 'vintage-burgundy',
    name: 'Vintage Burgundy',
    swatchHex: '#5C3A41',
    accentHex: '#D6C7B2',
    patch: {
      coverColor: '#5C3A41',
      spineColor: '#D6C7B2',
      texture: 'linen',
      fontStyle: 'classic',
      frameStyle: 'velvet-inset',
      textColor: '#FAF6EE',
      textAlign: 'center',
      titleScale: 1.05,
      subtitleScale: 1,
      textOffsetY: 0,
    },
  },
  {
    id: 'minimalist-editorial',
    name: 'Minimalist Editorial',
    swatchHex: '#F5EFE6',
    accentHex: '#181F2C',
    patch: {
      coverColor: '#F5EFE6',
      spineColor: '#181F2C',
      texture: 'paper',
      fontStyle: 'minimal',
      frameStyle: 'minimal-line',
      textColor: '#1F1C1A',
      textAlign: 'left',
      titleScale: 0.95,
      subtitleScale: 0.95,
      textOffsetY: 0,
    },
  },
];

export interface PhotoboothDesignTemplate {
  id: string;
  name: string;
  swatchHex: string;
  accentHex: string;
  patch: Partial<PhotoboothThemeConfig>;
}

export const PHOTOBOOTH_DESIGN_TEMPLATES: readonly PhotoboothDesignTemplate[] = [
  {
    id: 'classic-white',
    name: 'Classic White',
    swatchHex: '#FFFFFF',
    accentHex: '#1F2937',
    patch: {
      stripBgColor: '#FFFFFF',
      textColor: '#1F2937',
      frameStyle: 'classic',
      pattern: 'solid',
      fontStyle: 'editorial',
      frameCorners: 'rounded',
      textAlign: 'center',
      footerTextSize: 1,
      textOffsetY: 0,
    },
  },
  {
    id: 'retro-film',
    name: 'Retro Film',
    swatchHex: '#1F1C1A',
    accentHex: '#FAF8F5',
    patch: {
      stripBgColor: '#1F1C1A',
      textColor: '#FAF8F5',
      frameStyle: 'film-perforated',
      pattern: 'solid',
      fontStyle: 'minimal',
      frameCorners: 'sharp',
      textAlign: 'center',
      footerTextSize: 0.95,
      textOffsetY: 0,
    },
  },
  {
    id: 'gold-foil-gala',
    name: 'Gold Foil Gala',
    swatchHex: '#1F1C1A',
    accentHex: '#D4AF37',
    patch: {
      stripBgColor: '#1F1C1A',
      textColor: '#FAF8F5',
      frameStyle: 'gold-foil',
      pattern: 'confetti',
      fontStyle: 'artdeco',
      frameCorners: 'sharp',
      textAlign: 'center',
      footerTextSize: 1.05,
      textOffsetY: 0,
    },
  },
  {
    id: 'blush-dots',
    name: 'Blush Dots',
    swatchHex: '#F9ECE8',
    accentHex: '#2C1E1C',
    patch: {
      stripBgColor: '#F9ECE8',
      textColor: '#2C1E1C',
      frameStyle: 'polaroid-thin',
      pattern: 'dots',
      fontStyle: 'romantic',
      frameCorners: 'rounded',
      textAlign: 'center',
      footerTextSize: 1.15,
      textOffsetY: 0,
    },
  },
  {
    id: 'checkered-party',
    name: 'Checkered Party',
    swatchHex: '#FFFDF9',
    accentHex: '#1F1C1A',
    patch: {
      stripBgColor: '#FFFDF9',
      textColor: '#1F1C1A',
      frameStyle: 'double-line',
      pattern: 'checkered',
      fontStyle: 'modern',
      frameCorners: 'sharp',
      textAlign: 'center',
      footerTextSize: 1,
      textOffsetY: 0,
    },
  },
];

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  const full =
    clean.length === 3
      ? clean
          .split('')
          .map((c) => c + c)
          .join('')
      : clean;
  const num = Number.parseInt(full, 16);
  if (Number.isNaN(num)) return [245, 239, 230];
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function relativeLuminance(hex: string): number {
  const [r, g, b] = parseHexRgb(hex).map((channel) => {
    const s = channel / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexA);
  const lumB = relativeLuminance(hexB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function isDarkHex(hex: string): boolean {
  return relativeLuminance(hex) < 0.36;
}

export function getAlbumInkPalette(
  coverColor: string,
  customTextColor?: string | null
): {
  primary: string;
  muted: string;
  accent: string;
  frameBorder: string;
  badgeBg: string;
  badgeText: string;
} {
  const darkCover = isDarkHex(coverColor);
  const base = darkCover
    ? {
        primary: '#FAF6EE',
        muted: '#DDD4C8',
        accent: '#E2C08D',
        frameBorder: 'rgba(226, 192, 141, 0.45)',
        badgeBg: 'rgba(255, 253, 249, 0.14)',
        badgeText: '#FAF6EE',
      }
    : {
        primary: '#1F1C1A',
        muted: '#5E564F',
        accent: '#9C563F',
        frameBorder: 'rgba(184, 138, 90, 0.45)',
        badgeBg: 'rgba(31, 28, 26, 0.07)',
        badgeText: '#1F1C1A',
      };

  if (customTextColor) {
    return {
      ...base,
      primary: customTextColor,
      muted: customTextColor,
      accent: customTextColor,
    };
  }

  return base;
}

export function getAlbumTextureClass(texture: AlbumTexture): string {
  if (texture === 'smooth') return 'album-cover-smooth';
  if (texture === 'paper') return 'album-cover-paper';
  return 'album-cover-linen';
}

export function getAlbumFontClasses(fontStyle: AlbumFontStyle): {
  heading: string;
  subtitle: string;
} {
  switch (fontStyle) {
    case 'classic':
      return { heading: 'font-classic', subtitle: 'font-classic' };
    case 'modern':
      return { heading: 'font-modern', subtitle: 'font-modern' };
    case 'romantic':
      return { heading: 'font-romantic', subtitle: 'font-serif-display italic' };
    case 'minimal':
      return { heading: 'font-minimal', subtitle: 'font-minimal' };
    case 'artdeco':
      return { heading: 'font-artdeco', subtitle: 'font-serif-display' };
    case 'editorial':
    default:
      return { heading: 'font-editorial', subtitle: 'font-editorial italic' };
  }
}

export function getCanvasFontFamily(fontStyle: AlbumFontStyle): string {
  switch (fontStyle) {
    case 'classic':
      return 'Georgia, "Baskerville", "Times New Roman", serif';
    case 'modern':
      return '"Plus Jakarta Sans", system-ui, -apple-system, sans-serif';
    case 'romantic':
      return '"Dancing Script", "Brush Script MT", "Segoe Script", cursive';
    case 'minimal':
      return '"DM Mono", ui-monospace, SFMono-Regular, Menlo, monospace';
    case 'artdeco':
      return '"Cinzel", "Playfair Display", Georgia, serif';
    case 'editorial':
    default:
      return '"Playfair Display", Georgia, "Times New Roman", serif';
  }
}

export function getPhotoboothPatternStyle(
  pattern: PhotoboothPattern,
  textColor: string
): CSSProperties {
  const [r, g, b] = parseHexRgb(textColor);
  const tint = `rgba(${r}, ${g}, ${b}, 0.07)`;
  const subtleTint = `rgba(${r}, ${g}, ${b}, 0.04)`;

  switch (pattern) {
    case 'checkered':
      return {
        backgroundImage: `linear-gradient(45deg, ${tint} 25%, transparent 25%), linear-gradient(-45deg, ${tint} 25%, transparent 25%), linear-gradient(45deg, transparent 75%, ${tint} 75%), linear-gradient(-45deg, transparent 75%, ${tint} 75%)`,
        backgroundSize: '16px 16px',
        backgroundPosition: '0 0, 0 8px, 8px -8px, -8px 0',
      };
    case 'dots':
      return {
        backgroundImage: `radial-gradient(${tint} 1.5px, transparent 1.5px)`,
        backgroundSize: '12px 12px',
      };
    case 'linen':
      return {
        backgroundImage: `repeating-linear-gradient(0deg, ${subtleTint} 0px, ${subtleTint} 1px, transparent 1px, transparent 5px), repeating-linear-gradient(90deg, ${subtleTint} 0px, ${subtleTint} 1px, transparent 1px, transparent 5px)`,
      };
    case 'confetti':
      return {
        backgroundImage: `radial-gradient(circle, rgba(212, 175, 55, 0.22) 1.5px, transparent 1.5px), radial-gradient(circle, rgba(184, 107, 82, 0.18) 1.5px, transparent 1.5px), radial-gradient(circle, ${tint} 1px, transparent 1px)`,
        backgroundSize: '24px 24px, 32px 32px, 18px 18px',
        backgroundPosition: '0 0, 12px 14px, 6px 20px',
      };
    case 'solid':
    default:
      return {};
  }
}

export function pickAccessibleStripInk(stripBgHex: string, preferredHex?: string): string {
  if (preferredHex && getContrastRatio(stripBgHex, preferredHex) >= 4.5) {
    return preferredHex;
  }
  const matchedPreset = STRIP_BG_SWATCHES.find(
    (swatch) => swatch.hex.toLowerCase() === stripBgHex.toLowerCase()
  );
  if (matchedPreset?.autoInkHex) {
    return matchedPreset.autoInkHex;
  }
  return isDarkHex(stripBgHex) ? '#FAF8F5' : '#1F2937';
}
